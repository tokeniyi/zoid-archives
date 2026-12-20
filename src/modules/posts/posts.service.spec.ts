import { ForbiddenException } from '@nestjs/common';
import { PostsService } from './posts.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('PostsService', () => {
  const user: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'member@example.com',
    role: 'member',
    accessToken: 'access-token',
  };

  let service: PostsService;
  let supabase: { createPublicClient: jest.Mock; createUserClient: jest.Mock; admin: any };

  beforeEach(() => {
    supabase = {
      createPublicClient: jest.fn(),
      createUserClient: jest.fn(),
      admin: { from: jest.fn() },
    };
    service = new PostsService(supabase as unknown as SupabaseService);
  });

  it('creates a post using the verified caller id', async () => {
    const created = {
      id: '22222222-2222-4222-8222-222222222222',
      author_id: user.id,
      content: 'Community update',
      category: 'football',
      hashtags: [],
      image_path: null,
      status: 'published',
      created_at: '2026-12-17T10:00:00.000Z',
      updated_at: '2026-12-17T10:00:00.000Z',
    };
    const single = jest.fn().mockResolvedValue({ data: created, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    const from = jest.fn().mockReturnValue({ insert });
    supabase.createUserClient.mockReturnValue({ from });
    const inProfiles = jest.fn().mockResolvedValue({ data: [], error: null });
    const selectProfiles = jest.fn().mockReturnValue({ in: inProfiles });
    const fromProfiles = jest.fn().mockReturnValue({ select: selectProfiles });
    supabase.createPublicClient.mockReturnValue({ from: fromProfiles });

    const result = await service.createPost(user, { content: 'Community update', category: 'football' });

    expect(from).toHaveBeenCalledWith('posts');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ author_id: user.id }));
    expect(result.data.authorId).toBe(user.id);
  });

  it('rejects editing another member post', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({
      data: { id: '22222222-2222-4222-8222-222222222222', author_id: '33333333-3333-4333-8333-333333333333', status: 'published', deleted_at: null },
      error: null,
    });
    const eq = jest.fn().mockReturnValue({ maybeSingle });
    const select = jest.fn().mockReturnValue({ eq });
    const from = jest.fn().mockReturnValue({ select });
    supabase.createUserClient.mockReturnValue({ from });

    await expect(service.updatePost(user, '22222222-2222-4222-8222-222222222222', { content: 'Changed' }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects image paths outside the caller namespace', async () => {
    await expect(service.createPost(user, {
      content: 'Community update', category: 'football', imagePath: 'posts/someone-else/photo.webp',
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(supabase.createUserClient).not.toHaveBeenCalled();
  });

  it('routes administrator deletion through atomic moderation audit RPC', async () => {
    const admin: AuthenticatedUser = { ...user, role: 'admin' };
    const maybeSingle = jest.fn().mockResolvedValue({
      data: { id: '22222222-2222-4222-8222-222222222222', author_id: '33333333-3333-4333-8333-333333333333', status: 'published', deleted_at: null },
      error: null,
    });
    const eq = jest.fn().mockReturnValue({ maybeSingle });
    const select = jest.fn().mockReturnValue({ eq });
    const update = jest.fn();
    const from = jest.fn().mockReturnValue({ select, update });
    const rpc = jest.fn().mockResolvedValue({ error: null });
    supabase.admin = { from, rpc };

    await expect(service.deletePost(admin, '22222222-2222-4222-8222-222222222222'))
      .resolves.toEqual({ data: { id: '22222222-2222-4222-8222-222222222222', deleted: true } });

    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('posts');
    expect(update).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('moderate_content', {
      p_admin_id: admin.id,
      p_target_type: 'post',
      p_target_id: '22222222-2222-4222-8222-222222222222',
      p_action: 'remove',
      p_reason: 'Admin deleted Community post',
    });
  });

  it('soft-deletes an owned post through the caller client, never the service-role client', async () => {
    const postId = '22222222-2222-4222-8222-222222222222';
    const maybeSingle = jest.fn()
      .mockResolvedValueOnce({ data: { id: postId, author_id: user.id, status: 'published', deleted_at: null }, error: null })
      .mockResolvedValueOnce({ data: { id: postId }, error: null });
    const selectResult = { maybeSingle };
    const select = jest.fn().mockReturnValue({ eq: jest.fn().mockReturnValue({ maybeSingle }) });
    const update = jest.fn().mockReturnValue({
      eq: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            is: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue(selectResult),
            }),
          }),
        }),
      }),
    });
    const from = jest.fn().mockReturnValue({ select, update });
    supabase.createUserClient.mockReturnValue({ from });
    supabase.admin.from = jest.fn();

    await expect(service.deletePost(user, postId))
      .resolves.toEqual({ data: { id: postId, deleted: true } });

    expect(supabase.createUserClient).toHaveBeenCalledWith(user.accessToken);
    expect(from).toHaveBeenCalledWith('posts');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'deleted', deleted_at: expect.any(String) }));
    expect(supabase.admin.from).not.toHaveBeenCalled();
  });

  it('rejects a member attempting to delete another member post without a privileged write', async () => {
    const postId = '22222222-2222-4222-8222-222222222222';
    const maybeSingle = jest.fn().mockResolvedValue({
      data: { id: postId, author_id: '33333333-3333-4333-8333-333333333333', status: 'published', deleted_at: null },
      error: null,
    });
    const from = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({ eq: jest.fn().mockReturnValue({ maybeSingle }) }),
    });
    supabase.createUserClient.mockReturnValue({ from });
    supabase.admin.from = jest.fn();

    await expect(service.deletePost(user, postId)).rejects.toBeInstanceOf(ForbiddenException);
    expect(supabase.admin.from).not.toHaveBeenCalled();
  });
});
