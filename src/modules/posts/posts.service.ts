import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreatePostCommentDto } from './dto/create-post-comment.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { ListPostsQueryDto } from './dto/list-posts-query.dto';
import { UpdatePostDto } from './dto/update-post.dto';

const POST_FIELDS = 'id, author_id, content, category, hashtags, image_path, status, created_at, updated_at';
const COMMENT_FIELDS = 'id, post_id, author_id, content, status, created_at, updated_at';

type InteractionTable = 'post_likes' | 'post_reposts' | 'post_bookmarks';
type FollowDirection = 'followers' | 'following';

@Injectable()
export class PostsService {
  constructor(private readonly supabase: SupabaseService) {}

  async listPosts(query: ListPostsQueryDto, viewer?: AuthenticatedUser) {
    const limit = query.limit ?? 20;
    let builder = this.supabase.createPublicClient().from('posts')
      .select(POST_FIELDS)
      .eq('status', 'published').is('deleted_at', null)
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .limit(limit + 1);
    if (query.category && query.category !== 'general') builder = builder.eq('category', query.category);
    if (query.authorId) builder = builder.eq('author_id', query.authorId);
    if (query.tag) builder = builder.contains('hashtags', [query.tag.trim().startsWith('#') ? query.tag.trim() : `#${query.tag.trim()}`]);
    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);
      builder = builder.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`);
    }
    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve Community posts.');
    const posts = await this.attachPostAuthors(data ?? []);
    return this.page(await this.attachEngagement(posts, viewer?.id), limit, (post) => post);
  }

  async getPost(postId: string, viewer?: AuthenticatedUser) {
    const { data, error } = await this.supabase.createPublicClient().from('posts')
      .select(POST_FIELDS)
      .eq('id', postId).eq('status', 'published').is('deleted_at', null).maybeSingle();
    if (error) throw new BadRequestException('Unable to retrieve the Community post.');
    if (!data) throw new NotFoundException('Post not found.');
    const posts = await this.attachPostAuthors([data]);
    return { data: (await this.attachEngagement(posts, viewer?.id))[0] };
  }

  async listComments(postId: string, query: ListPostsQueryDto) {
    await this.ensureVisiblePost(postId);
    const limit = query.limit ?? 20;
    let builder = this.supabase.createPublicClient().from('post_comments')
      .select(COMMENT_FIELDS)
      .eq('post_id', postId).eq('status', 'published')
      .order('created_at', { ascending: true }).order('id', { ascending: true }).limit(limit + 1);
    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);
      builder = builder.or(`created_at.gt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.gt.${cursor.id})`);
    }
    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve post comments.');
    return this.page(await this.attachCommentAuthors(data ?? []), limit, (comment) => comment);
  }

  async createPost(user: AuthenticatedUser, dto: CreatePostDto) {
    this.validateImagePath(dto.imagePath, user.id);
    const { data, error } = await this.supabase.createUserClient(user.accessToken).from('posts')
      .insert({
        author_id: user.id, content: dto.content.trim(), category: dto.category,
        hashtags: dto.hashtags ?? [], image_path: dto.imagePath ?? null,
      }).select(POST_FIELDS).single();
    if (error || !data) throw new BadRequestException('Unable to create Community post.');
    return { data: (await this.attachPostAuthors([data]))[0] };
  }

  async updatePost(user: AuthenticatedUser, postId: string, dto: UpdatePostDto) {
    if (!Object.keys(dto).length) throw new BadRequestException('At least one editable post field is required.');
    if (dto.imagePath !== undefined) this.validateImagePath(dto.imagePath, user.id);
    await this.assertPostOwner(user, postId);
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (dto.content !== undefined) update.content = dto.content.trim();
    if (dto.category !== undefined) update.category = dto.category;
    if (dto.hashtags !== undefined) update.hashtags = dto.hashtags;
    if (dto.imagePath !== undefined) update.image_path = dto.imagePath;
    const { data, error } = await this.supabase.createUserClient(user.accessToken).from('posts')
      .update(update).eq('id', postId).eq('author_id', user.id)
      .select(POST_FIELDS).single();
    if (error || !data) throw new BadRequestException('Unable to update Community post.');
    return { data: this.serializePost(data) };
  }

  async deletePost(user: AuthenticatedUser, postId: string) {
    const post = await this.getPostForMutation(user, postId);
    if (post.author_id !== user.id && user.role !== 'admin') {
      throw new ForbiddenException('You can only delete your own Community posts.');
    }

    if (user.role === 'admin') {
      const { error } = await this.supabase.admin.rpc('moderate_content', {
        p_admin_id: user.id,
        p_target_type: 'post',
        p_target_id: postId,
        p_action: 'remove',
        p_reason: 'Admin deleted Community post',
      });
      if (error) throw new BadRequestException('Unable to delete Community post.');
    } else {
      const now = new Date().toISOString();
      const { data, error } = await this.supabase.createUserClient(user.accessToken).from('posts')
        .update({ status: 'deleted', deleted_at: now, updated_at: now })
        .eq('id', postId).eq('author_id', user.id).eq('status', 'published').is('deleted_at', null)
        .select('id').maybeSingle();
      if (error) throw new BadRequestException('Unable to delete Community post.');
      if (!data) throw new NotFoundException('Community post is no longer available.');
    }
    return { data: { id: postId, deleted: true } };
  }

  async createComment(user: AuthenticatedUser, postId: string, dto: CreatePostCommentDto) {
    await this.ensureVisiblePost(postId);
    const { data, error } = await this.supabase.createUserClient(user.accessToken).from('post_comments')
      .insert({ post_id: postId, author_id: user.id, content: dto.content.trim() })
      .select(COMMENT_FIELDS).single();
    if (error || !data) throw new BadRequestException('Unable to create post comment.');
    return { data: (await this.attachCommentAuthors([data]))[0] };
  }

  async setInteraction(user: AuthenticatedUser, postId: string, table: InteractionTable, enabled: boolean) {
    await this.ensureVisiblePost(postId);
    const client = this.supabase.createUserClient(user.accessToken);
    if (enabled) {
      const { error } = await client.from(table).upsert(
        { post_id: postId, user_id: user.id }, { onConflict: 'post_id,user_id', ignoreDuplicates: true },
      );
      if (error) throw new BadRequestException('Unable to save the post interaction.');
    } else {
      const { error } = await client.from(table).delete().eq('post_id', postId).eq('user_id', user.id);
      if (error) throw new BadRequestException('Unable to remove the post interaction.');
    }
    return { data: { postId, active: enabled } };
  }

  async listBookmarks(user: AuthenticatedUser, query: ListPostsQueryDto) {
    const limit = query.limit ?? 20;
    let builder = this.supabase.createUserClient(user.accessToken).from('post_bookmarks')
       .select(`post_id, created_at, post:posts!inner(${POST_FIELDS})`)
      .eq('user_id', user.id).eq('post.status', 'published').is('post.deleted_at', null)
      .order('created_at', { ascending: false }).order('post_id', { ascending: false }).limit(limit + 1);
    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);
      builder = builder.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},post_id.lt.${cursor.id})`);
    }
    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve saved posts.');
    const rows = data ?? [];
    const posts = await this.attachPostAuthors(rows.map((row) => row.post));
    return this.page(rows.map((row, index) => ({ ...row, post: posts[index] })), limit, (row) => row.post);
  }

  async setFollow(user: AuthenticatedUser, profileId: string, enabled: boolean) {
    if (user.id === profileId) throw new ConflictException('You cannot follow yourself.');
    const client = this.supabase.createUserClient(user.accessToken);
    if (enabled) {
      const { data: profile, error: profileError } = await this.supabase.createPublicClient().from('profiles')
        .select('id').eq('id', profileId).maybeSingle();
      if (profileError || !profile) throw new NotFoundException('Profile not found.');
      const { error } = await client.from('follows')
        .upsert({ follower_id: user.id, following_id: profileId }, { onConflict: 'follower_id,following_id', ignoreDuplicates: true });
      if (error) throw new BadRequestException('Unable to follow this member.');
    } else {
      const { error } = await client.from('follows').delete()
        .eq('follower_id', user.id).eq('following_id', profileId);
      if (error) throw new BadRequestException('Unable to unfollow this member.');
    }
    return { data: { profileId, following: enabled } };
  }

  async listFollowProfiles(profileId: string, direction: FollowDirection, query: ListPostsQueryDto) {
    const limit = query.limit ?? 20;
    const client = this.supabase.createPublicClient();
    const column = direction === 'followers' ? 'following_id' : 'follower_id';
    let builder = client.from('follows').select('follower_id, following_id, created_at')
      .eq(column, profileId).order('created_at', { ascending: false }).order(direction === 'followers' ? 'follower_id' : 'following_id', { ascending: false })
      .limit(limit + 1);
    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);
      const idColumn = direction === 'followers' ? 'follower_id' : 'following_id';
      builder = builder.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},${idColumn}.lt.${cursor.id})`);
    }
    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve member relationships.');
    const rows = data ?? [];
    const ids = rows.map((row) => direction === 'followers' ? row.follower_id : row.following_id);
    const { data: profiles, error: profilesError } = ids.length
      ? await this.supabase.createPublicClient().from('profiles')
        .select('id, username, display_name, avatar_url, is_verified').in('id', ids)
      : { data: [], error: null };
    if (profilesError) throw new BadRequestException('Unable to retrieve member profiles.');
    const byId = new Map<string, Record<string, any>>((profiles ?? []).map((profile) => [profile.id, profile] as [string, Record<string, any>]));
    const mapped = rows.map((row) => ({
      ...row,
      id: direction === 'followers' ? row.follower_id : row.following_id,
      profile: byId.get(direction === 'followers' ? row.follower_id : row.following_id) ?? null,
    }));
    return this.page(mapped, limit, (row) => row.profile);
  }

  private async attachPostAuthors(posts: Record<string, any>[]) {
    const ids = [...new Set(posts.map((post) => post.author_id))];
    const { data, error } = ids.length
      ? await this.supabase.createPublicClient().from('profiles')
        .select('id, username, display_name, avatar_url, is_verified').in('id', ids)
      : { data: [], error: null };
    if (error) throw new BadRequestException('Unable to retrieve post authors.');
    const authors = new Map<string, Record<string, any>>((data ?? []).map((profile) => [profile.id, profile] as [string, Record<string, any>]));
    return posts.map((post) => this.serializePost({ ...post, author: authors.get(post.author_id) ?? null }));
  }

  private async attachEngagement(posts: Record<string, any>[], viewerId?: string) {
    if (!posts.length) return posts;
    const { data, error } = await this.supabase.admin.rpc('get_content_engagement', {
      p_post_ids: posts.map((post) => post.id), p_archive_ids: [], p_viewer_id: viewerId ?? null,
    });
    if (error) throw new BadRequestException('Unable to retrieve post engagement.');
    const byId = new Map<string, Record<string, any>>((data ?? []).map((row: Record<string, any>) => [row.content_id, row] as [string, Record<string, any>]));
    return posts.map((post) => {
      const stats = byId.get(post.id);
      return { ...post, likeCount: Number(stats?.like_count ?? 0), commentCount: Number(stats?.comment_count ?? 0), likedByMe: stats?.liked_by_me === true };
    });
  }

  private async attachCommentAuthors(comments: Record<string, any>[]) {
    const ids = [...new Set(comments.map((comment) => comment.author_id))];
    const { data, error } = ids.length
      ? await this.supabase.createPublicClient().from('profiles')
        .select('id, username, display_name, avatar_url, is_verified').in('id', ids)
      : { data: [], error: null };
    if (error) throw new BadRequestException('Unable to retrieve comment authors.');
    const authors = new Map((data ?? []).map((profile) => [profile.id, profile]));
    return comments.map((comment) => this.serializeComment({ ...comment, author: authors.get(comment.author_id) ?? null }));
  }

  private async ensureVisiblePost(postId: string) {
    const { data, error } = await this.supabase.createPublicClient().from('posts')
      .select('id').eq('id', postId).eq('status', 'published').is('deleted_at', null).maybeSingle();
    if (error) throw new BadRequestException('Unable to verify Community post.');
    if (!data) throw new NotFoundException('Post not found.');
  }

  private async assertPostOwner(user: AuthenticatedUser, postId: string) {
    const post = await this.getPostForMutation(user, postId);
    if (post.author_id !== user.id) throw new ForbiddenException('You can only edit your own Community posts.');
  }

  private async getPostForMutation(user: AuthenticatedUser, postId: string) {
    const client = user.role === 'admin' ? this.supabase.admin : this.supabase.createUserClient(user.accessToken);
    const { data, error } = await client.from('posts').select('id, author_id, status, deleted_at')
      .eq('id', postId).maybeSingle();
    if (error) throw new BadRequestException('Unable to retrieve Community post.');
    if (!data || data.deleted_at || data.status !== 'published') throw new NotFoundException('Post not found.');
    return data;
  }

  private validateImagePath(path: string | undefined, userId: string) {
    if (path !== undefined && !path.startsWith(`posts/${userId}/`)) {
      throw new ForbiddenException('Post images must belong to the authenticated member.');
    }
  }

  private serializePost(post: Record<string, any>) {
    return {
      id: post.id, authorId: post.author_id, author: post.author,
      content: post.content, category: post.category, hashtags: post.hashtags ?? [],
      imagePath: post.image_path, status: post.status,
      createdAt: post.created_at, updatedAt: post.updated_at,
    };
  }

  private serializeComment(comment: Record<string, any>) {
    return {
      id: comment.id, postId: comment.post_id, authorId: comment.author_id,
      author: comment.author, content: comment.content,
      createdAt: comment.created_at, updatedAt: comment.updated_at,
    };
  }

  private page<T, R>(rows: T[], limit: number, map: (row: any) => R) {
    const page = rows.slice(0, limit);
    const last: any = page.at(-1);
    return {
      data: page.map(map),
      pagination: {
        limit,
        nextCursor: rows.length > limit && last
          ? this.encodeCursor(last)
          : null,
      },
    };
  }

  private encodeCursor(row: Record<string, any>) {
    const id = row.id ?? row.post_id ?? row.post?.id;
    return Buffer.from(JSON.stringify({ createdAt: row.created_at ?? row.createdAt, id })).toString('base64url');
  }

  private decodeCursor(value: string): { createdAt: string; id: string } {
    try {
      const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
      if (typeof parsed.createdAt !== 'string' || Number.isNaN(Date.parse(parsed.createdAt)) ||
        typeof parsed.id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id)) {
        throw new Error('Invalid cursor');
      }
      return parsed;
    } catch {
      throw new BadRequestException('The pagination cursor is invalid.');
    }
  }
}
