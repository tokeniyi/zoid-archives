import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const userClient = {
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          maybeSingle: jest.fn().mockResolvedValue({
            data: { id: 'user-1', role: 'member' },
            error: null,
          }),
        })),
      })),
    })),
  };
  const supabase = {
    admin: {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'user-1', email: 'member@example.com' } },
          error: null,
        }),
      },
    },
    createUserClient: jest.fn(() => userClient),
  };

  beforeEach(() => jest.clearAllMocks());

  it('accepts a valid Supabase token and derives the role from the profile', async () => {
    const service = new AuthService(supabase as never);
    await expect(service.verifyAccessToken('valid-token')).resolves.toEqual({
      id: 'user-1',
      email: 'member@example.com',
      role: 'member',
      accessToken: 'valid-token',
    });
    expect(supabase.admin.auth.getUser).toHaveBeenCalledWith('valid-token');
    expect(supabase.createUserClient).toHaveBeenCalledWith('valid-token');
  });

  it('rejects an invalid or expired token', async () => {
    supabase.admin.auth.getUser.mockResolvedValueOnce({
      data: { user: null },
      error: new Error('expired'),
    });
    const service = new AuthService(supabase as never);
    await expect(service.verifyAccessToken('expired-token')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects accounts without a profile', async () => {
    supabase.createUserClient.mockReturnValueOnce({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          })),
        })),
      })),
    } as never);
    const service = new AuthService(supabase as never);
    await expect(service.verifyAccessToken('valid-token')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns normalized favourite sports from the current-user profile', async () => {
    const profileClient = {
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn().mockResolvedValue({
              data: {
                id: 'user-1',
                username: 'member',
                display_name: 'Member',
                avatar_url: null,
                cover_url: null,
                bio: null,
                phone: null,
                location: null,
                specialty: null,
                favorite_sports: [' football ', 'Tennis', 'Tennis', 'Quidditch'],
                is_verified: false,
                role: 'member',
                created_at: '2026-01-01T00:00:00Z',
                updated_at: '2026-01-02T00:00:00Z',
              },
              error: null,
            }),
          })),
        })),
      })),
    };
    supabase.createUserClient.mockReturnValueOnce(profileClient as never);
    const service = new AuthService(supabase as never);
    const result = await service.getCurrentUser({
      id: 'user-1',
      email: 'member@example.com',
      role: 'member',
      accessToken: 'valid-token',
    });
    expect(result.data.favoriteSports).toEqual(['Football', 'Tennis']);
  });

  it('returns an empty favourite-sports list when none are stored', async () => {
    const profileClient = {
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            single: jest.fn().mockResolvedValue({
              data: {
                id: 'user-1',
                username: 'member',
                display_name: 'Member',
                avatar_url: null,
                cover_url: null,
                bio: null,
                phone: null,
                location: null,
                specialty: null,
                favorite_sports: null,
                is_verified: false,
                role: 'member',
                created_at: '2026-01-01T00:00:00Z',
                updated_at: '2026-01-02T00:00:00Z',
              },
              error: null,
            }),
          })),
        })),
      })),
    };
    supabase.createUserClient.mockReturnValueOnce(profileClient as never);
    const service = new AuthService(supabase as never);
    const result = await service.getCurrentUser({
      id: 'user-1',
      email: 'member@example.com',
      role: 'member',
      accessToken: 'valid-token',
    });
    expect(result.data.favoriteSports).toEqual([]);
  });
});
