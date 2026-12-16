import { BadRequestException } from '@nestjs/common';
import { ProfilesService } from './profiles.service';

describe('ProfilesService', () => {
  it('returns only public fields for a public profile', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: {
          id: 'profile-1',
          username: 'runner_1',
          display_name: 'Runner',
          avatar_url: null,
          bio: null,
          location: 'Lagos',
          specialty: 'Track',
          is_verified: false,
          created_at: '2026-01-01T00:00:00Z',
          phone: 'private',
          role: 'admin',
          email: 'private@example.com',
        },
        error: null,
      }),
    };
    const supabase = { createPublicClient: () => ({ from: () => query }) };
    const service = new ProfilesService(supabase as never);
    const result = await service.findPublicProfile('profile-1');
    expect(result.data).not.toHaveProperty('phone');
    expect(result.data).not.toHaveProperty('email');
    expect(result.data).not.toHaveProperty('role');
    expect(result.data.username).toBe('runner_1');
  });

  it('does not forward role or verification fields from profile update input', async () => {
    const update = jest.fn().mockReturnThis();
    const eq = jest.fn().mockReturnThis();
    const select = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
      data: {
        id: 'user-1',
        username: 'new_name',
        display_name: 'New Name',
        avatar_url: null,
        bio: null,
        phone: null,
        location: null,
        specialty: null,
        is_verified: false,
        role: 'member',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
      error: null,
    });
    const supabase = {
      createUserClient: () => ({
        from: () => ({ update, eq, select, single }),
      }),
    };
    const service = new ProfilesService(supabase as never);
    await service.updateOwnProfile(
      { id: 'user-1', email: 'a@example.com', role: 'member', accessToken: 'token' },
      { displayName: 'New Name', role: 'admin', isVerified: true } as never,
    );
    expect(update).toHaveBeenCalledWith({ display_name: 'New Name' });
  });

  it('rejects an empty profile update', async () => {
    const service = new ProfilesService({} as never);
    await expect(service.updateOwnProfile(
      { id: 'user-1', email: undefined, role: 'member', accessToken: 'token' },
      {},
    )).rejects.toBeInstanceOf(BadRequestException);
  });
});
