import { CommentsService } from './comments.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('CommentsService', () => {
  const viewer: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'viewer@example.test',
    role: 'member',
    accessToken: 'verified-access-token',
  };
  const postId = '22222222-2222-4222-8222-222222222222';
  const commentId = '33333333-3333-4333-8333-333333333333';
  const authorId = '44444444-4444-4444-8444-444444444444';
  let service: CommentsService;
  let db: any;
  let resourceQuery: any;
  let profileQuery: any;
  let client: any;

  beforeEach(() => {
    resourceQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { id: postId }, error: null }),
    };
    profileQuery = {
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockResolvedValue({
        data: [{ id: authorId, username: 'commenter', display_name: 'Commenter', avatar_url: null, is_verified: false }],
        error: null,
      }),
    };
    client = {
      from: jest.fn((table: string) => table === 'posts' ? resourceQuery : profileQuery),
    };
    db = {
      createPublicClient: jest.fn(() => client),
      createUserClient: jest.fn(),
      admin: { rpc: jest.fn() },
    };
    service = new CommentsService(db as SupabaseService);
  });

  it('returns a batched comment page with counts and viewer state', async () => {
    db.admin.rpc.mockResolvedValue({
      data: [
        {
          comment_id: commentId,
          content_id: postId,
          parent_comment_id: null,
          author_id: authorId,
          content: 'Visible comment',
          created_at: '2026-12-22T10:00:00.000Z',
          updated_at: '2026-12-22T10:00:00.000Z',
          is_deleted: false,
          reply_count: 3,
          like_count: 2,
          liked_by_me: true,
        },
        {
          comment_id: '55555555-5555-4555-8555-555555555555',
          content_id: postId,
          parent_comment_id: null,
          author_id: authorId,
          content: 'Next page sentinel',
          created_at: '2026-12-22T10:01:00.000Z',
          updated_at: '2026-12-22T10:01:00.000Z',
          is_deleted: false,
          reply_count: 0,
          like_count: 0,
          liked_by_me: false,
        },
      ],
      error: null,
    });

    const result = await service.list('post', postId, { limit: 1 }, viewer);

    expect(db.admin.rpc).toHaveBeenCalledTimes(1);
    expect(db.admin.rpc).toHaveBeenCalledWith('get_comment_page', expect.objectContaining({
      p_comment_type: 'post',
      p_content_id: postId,
      p_parent_comment_id: null,
      p_limit: 1,
      p_viewer_id: viewer.id,
    }));
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toEqual(expect.objectContaining({
      id: commentId,
      authorId,
      content: 'Visible comment',
      replyCount: 3,
      likeCount: 2,
      likedByMe: true,
      isDeleted: false,
    }));
    expect(result.pagination.nextCursor).toEqual(expect.any(String));
  });

  it('never returns deleted comment body or author details for a reply-bearing placeholder', async () => {
    db.admin.rpc.mockResolvedValue({
      data: [{
        comment_id: commentId,
        content_id: postId,
        parent_comment_id: null,
        author_id: null,
        content: null,
        created_at: '2026-12-22T10:00:00.000Z',
        updated_at: '2026-12-22T10:00:00.000Z',
        is_deleted: true,
        reply_count: 1,
        like_count: 0,
        liked_by_me: false,
      }],
      error: null,
    });

    const result = await service.list('post', postId, { limit: 20 });

    expect(result.data[0]).toEqual(expect.objectContaining({
      id: commentId,
      authorId: null,
      author: null,
      content: null,
      isDeleted: true,
      replyCount: 1,
      likeCount: 0,
      likedByMe: false,
    }));
    expect(profileQuery.in).not.toHaveBeenCalled();
  });
});
