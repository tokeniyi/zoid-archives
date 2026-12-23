import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

export type CommentType = 'post' | 'archive';
type CommentTable = 'post_comments' | 'archive_comments';
type LikeTable = 'post_comment_likes' | 'archive_comment_likes';
type ResourceTable = 'posts' | 'archive_stories';
type ResourceKey = 'post_id' | 'story_id';

interface CommentConfig {
  commentTable: CommentTable;
  likeTable: LikeTable;
  resourceTable: ResourceTable;
  resourceKey: ResourceKey;
}

interface CommentPageQuery {
  limit?: number;
  cursor?: string;
}

interface Cursor {
  createdAt: string;
  id: string;
}

const CONFIG: Record<CommentType, CommentConfig> = {
  post: {
    commentTable: 'post_comments',
    likeTable: 'post_comment_likes',
    resourceTable: 'posts',
    resourceKey: 'post_id',
  },
  archive: {
    commentTable: 'archive_comments',
    likeTable: 'archive_comment_likes',
    resourceTable: 'archive_stories',
    resourceKey: 'story_id',
  },
};

@Injectable()
export class CommentsService {
  constructor(private readonly db: SupabaseService) {}

  async list(type: CommentType, resourceId: string, query: CommentPageQuery, viewer?: AuthenticatedUser) {
    await this.ensureVisibleResource(type, resourceId);
    return this.page(type, resourceId, null, query, viewer);
  }

  async replies(
    type: CommentType,
    resourceId: string,
    commentId: string,
    query: CommentPageQuery,
    viewer?: AuthenticatedUser,
  ) {
    await this.ensureVisibleResource(type, resourceId);
    const config = CONFIG[type];
    const { data: parent, error } = await this.db.admin.from(config.commentTable)
      .select('id,parent_comment_id')
      .eq('id', commentId)
      .eq(config.resourceKey, resourceId)
      .maybeSingle();

    if (error) throw new BadRequestException('Unable to verify the parent comment.');
    if (!parent || parent.parent_comment_id) {
      throw new NotFoundException('Top-level comment not found.');
    }

    return this.page(type, resourceId, commentId, query, viewer);
  }

  async create(
    user: AuthenticatedUser,
    type: CommentType,
    resourceId: string,
    content: string,
    parentId?: string,
  ) {
    await this.ensureVisibleResource(type, resourceId);
    const config = CONFIG[type];

    if (parentId) {
      const { data: parent, error: parentError } = await this.db.createPublicClient()
        .from(config.commentTable)
        .select('id,parent_comment_id')
        .eq('id', parentId)
        .eq(config.resourceKey, resourceId)
        .eq('status', 'published')
        .maybeSingle();

      if (parentError) throw new BadRequestException('Unable to verify the parent comment.');
      if (!parent || parent.parent_comment_id) {
        throw new BadRequestException('Replies must target an active top-level comment on the same content.');
      }
    }

    const insert = {
      [config.resourceKey]: resourceId,
      author_id: user.id,
      content: content.trim(),
      parent_comment_id: parentId ?? null,
    };
    const { data, error } = await this.db.createUserClient(user.accessToken)
      .from(config.commentTable)
      .insert(insert)
      .select('id,parent_comment_id,author_id,content,created_at,updated_at')
      .single();

    if (error || !data) {
      if (error?.code === '23503' || error?.code === '23514') {
        throw new BadRequestException('The selected parent comment is no longer available for replies.');
      }
      throw new BadRequestException('Unable to create comment.');
    }

    const authors = await this.commentAuthors([data.author_id]);
    return {
      data: {
        id: data.id,
        resourceId,
        parentId: data.parent_comment_id,
        authorId: data.author_id,
        author: authors.get(data.author_id) ?? null,
        content: data.content,
        isDeleted: false,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        replyCount: 0,
        likeCount: 0,
        likedByMe: false,
      },
    };
  }

  async setLike(
    user: AuthenticatedUser,
    type: CommentType,
    resourceId: string,
    commentId: string,
    enabled: boolean,
  ) {
    await this.ensureVisibleResource(type, resourceId);
    const config = CONFIG[type];
    const { data: comment, error: lookupError } = await this.db.createPublicClient()
      .from(config.commentTable)
      .select('id')
      .eq('id', commentId)
      .eq(config.resourceKey, resourceId)
      .eq('status', 'published')
      .maybeSingle();

    if (lookupError) throw new BadRequestException('Unable to verify the comment.');
    if (!comment) throw new NotFoundException('Comment not found.');

    const client = this.db.createUserClient(user.accessToken);
    if (enabled) {
      const { error } = await client.from(config.likeTable).upsert(
        { comment_id: commentId, user_id: user.id },
        { onConflict: 'comment_id,user_id', ignoreDuplicates: true },
      );
      if (error) throw new BadRequestException('Unable to like the comment.');
    } else {
      const { error } = await client.from(config.likeTable)
        .delete()
        .eq('comment_id', commentId)
        .eq('user_id', user.id);
      if (error) throw new BadRequestException('Unable to remove the comment like.');
    }

    return { data: { commentId, active: enabled } };
  }

  async remove(user: AuthenticatedUser, type: CommentType, resourceId: string, commentId: string) {
    const config = CONFIG[type];
    await this.ensureVisibleResource(type, resourceId);
    // Preflight ownership for a clear 403. The authenticated SECURITY DEFINER RPC
    // re-checks auth.uid(), content ownership and active parent state atomically.
    const { data: existing, error: lookupError } = await this.db.createPublicClient()
      .from(config.commentTable)
      .select('id,author_id')
      .eq('id', commentId)
      .eq(config.resourceKey, resourceId)
      .eq('status', 'published')
      .maybeSingle();

    if (lookupError) throw new BadRequestException('Unable to verify the comment.');
    if (!existing) throw new NotFoundException('Comment not found or no longer available.');
    if (existing.author_id !== user.id) {
      throw new ForbiddenException('You can only delete your own comments.');
    }

    const { data, error } = await this.db.createUserClient(user.accessToken)
      .rpc('soft_delete_comment', {
        p_comment_type: type,
        p_content_id: resourceId,
        p_comment_id: commentId,
      });

    if (error) {
      if (error.code === 'P0002') {
        throw new NotFoundException('Comment is no longer available for deletion.');
      }
      throw new BadRequestException('Unable to delete the comment.');
    }
    return { data: data ?? { id: commentId, deleted: true } };
  }

  private async page(
    type: CommentType,
    resourceId: string,
    parentCommentId: string | null,
    query: CommentPageQuery,
    viewer?: AuthenticatedUser,
  ) {
    const limit = query.limit ?? 20;
    const cursor = query.cursor ? this.decodeCursor(query.cursor) : null;
    const { data, error } = await this.db.admin.rpc('get_comment_page', {
      p_comment_type: type,
      p_content_id: resourceId,
      p_parent_comment_id: parentCommentId,
      p_limit: limit,
      p_cursor_created_at: cursor?.createdAt ?? null,
      p_cursor_id: cursor?.id ?? null,
      p_viewer_id: viewer?.id ?? null,
    });

    if (error) throw new BadRequestException('Unable to retrieve comments.');
    const rows = (data ?? []) as Record<string, any>[];
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    const authorIds = [...new Set(pageRows.map((row) => row.author_id).filter(Boolean))] as string[];
    const authors = await this.commentAuthors(authorIds);

    return {
      data: pageRows.map((row) => ({
        id: row.comment_id,
        resourceId: row.content_id,
        parentId: row.parent_comment_id,
        authorId: row.author_id,
        author: row.author_id ? authors.get(row.author_id) ?? null : null,
        content: row.content,
        isDeleted: row.is_deleted === true,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        replyCount: Number(row.reply_count ?? 0),
        likeCount: Number(row.like_count ?? 0),
        likedByMe: row.liked_by_me === true,
      })),
      pagination: {
        limit,
        nextCursor: hasMore && pageRows.length
          ? this.encodeCursor(pageRows[pageRows.length - 1])
          : null,
      },
    };
  }

  private async ensureVisibleResource(type: CommentType, resourceId: string) {
    const config = CONFIG[type];
    const { data, error } = await this.db.createPublicClient()
      .from(config.resourceTable)
      .select('id')
      .eq('id', resourceId)
      .eq('status', 'published')
      .is('deleted_at', null)
      .maybeSingle();

    if (error) throw new BadRequestException('Unable to verify the content.');
    if (!data) throw new NotFoundException('Content not found.');
  }

  private async commentAuthors(ids: string[]) {
    if (!ids.length) return new Map<string, Record<string, any>>();
    const { data, error } = await this.db.createPublicClient()
      .from('profiles')
      .select('id,username,display_name,avatar_url,is_verified')
      .in('id', ids);
    if (error) throw new BadRequestException('Unable to retrieve comment authors.');
    return new Map<string, Record<string, any>>(
      (data ?? []).map((profile: Record<string, any>) => [profile.id, profile]),
    );
  }

  private encodeCursor(row: Record<string, any>) {
    return Buffer.from(JSON.stringify({
      createdAt: row.created_at,
      id: row.comment_id,
    })).toString('base64url');
  }

  private decodeCursor(value: string): Cursor {
    try {
      const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
      if (
        typeof parsed.createdAt !== 'string' ||
        Number.isNaN(Date.parse(parsed.createdAt)) ||
        typeof parsed.id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id)
      ) {
        throw new Error('Invalid cursor');
      }
      return parsed;
    } catch {
      throw new BadRequestException('The comment pagination cursor is invalid.');
    }
  }
}
