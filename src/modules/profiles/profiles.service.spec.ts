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
          favorite_sports: ['Football'],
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
    expect(result.data).not.toHaveProperty('favoriteSports');
    expect(result.data).not.toHaveProperty('favorite_sports');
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

  function buildUpdateHarness(returnedFavoriteSports: unknown) {
    const update = jest.fn().mockReturnThis();
    const eq = jest.fn().mockReturnThis();
    const select = jest.fn().mockReturnThis();
    const single = jest.fn().mockResolvedValue({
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
        favorite_sports: returnedFavoriteSports,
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
    return { service: new ProfilesService(supabase as never), update };
  }

  const sportsUser = { id: 'user-1', email: 'a@example.com', role: 'member' as const, accessToken: 'token' };

  it('persists favourite sports on update and returns them', async () => {
    const h = buildUpdateHarness(['Football', 'Tennis']);
    const result = await h.service.updateOwnProfile(sportsUser, {
      favoriteSports: ['Football', 'Tennis'],
    });
    expect(h.update).toHaveBeenCalledWith({ favorite_sports: ['Football', 'Tennis'] });
    expect(result.data.favoriteSports).toEqual(['Football', 'Tennis']);
  });

  it('normalizes favourite sports before storing', async () => {
    const h = buildUpdateHarness(['Football']);
    await h.service.updateOwnProfile(sportsUser, {
      favoriteSports: [' football ', 'Football'] as never,
    });
    expect(h.update).toHaveBeenCalledWith({ favorite_sports: ['Football'] });
  });

  it('clears favourite sports when an empty list is supplied', async () => {
    const h = buildUpdateHarness([]);
    const result = await h.service.updateOwnProfile(sportsUser, { favoriteSports: [] });
    expect(h.update).toHaveBeenCalledWith({ favorite_sports: [] });
    expect(result.data.favoriteSports).toEqual([]);
  });

  it('returns normalized favourite sports from the owner profile', async () => {
    const query = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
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
          favorite_sports: ['football', 'Football', 'Quidditch'],
          is_verified: false,
          role: 'member',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-02T00:00:00Z',
        },
        error: null,
      }),
    };
    const supabase = { createUserClient: () => ({ from: () => query }) };
    const service = new ProfilesService(supabase as never);
    const result = await service.getOwnProfile(sportsUser);
    expect(result.data.favoriteSports).toEqual(['Football']);
  });
});

describe('ProfilesService avatar validation', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const otherUserId = '22222222-2222-4222-8222-222222222222';
  const user = { id: userId, email: 'member@example.com', role: 'member' as const, accessToken: 'member-token' };
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const urlFor = (path: string) => `https://supabase.example/storage/v1/object/public/zoid-media/${path}`;

  function buildHarness(
    currentAvatarUrl: string | null,
    storedBytes: Buffer | null,
    options: { responseStatus?: number; updateError?: unknown; currentCoverUrl?: string | null } = {},
  ) {
    const order: string[] = [];
    const currentCoverUrl = options.currentCoverUrl ?? null;
    const currentProfileQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockImplementation(async () => {
        const selected = currentProfileQuery.select.mock.calls.at(-1)?.[0] as string | undefined;
        if (selected?.includes('cover_url')) {
          return { data: { cover_url: currentCoverUrl }, error: null };
        }
        return { data: { avatar_url: currentAvatarUrl }, error: null };
      }),
    };
    const updateBuilder = {
      eq: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      single: jest.fn().mockImplementation(async () => {
        order.push('profile-update-result');
        if (options.updateError) return { data: null, error: options.updateError };
        return {
          data: {
            id: userId,
            username: 'member',
            display_name: 'Member',
            avatar_url: update.mock.calls[0]?.[0]?.avatar_url ?? currentAvatarUrl,
            cover_url: update.mock.calls[0]?.[0]?.cover_url ?? currentCoverUrl,
            bio: update.mock.calls[0]?.[0]?.bio ?? null,
            phone: null,
            location: null,
            specialty: null,
            is_verified: false,
            role: 'member',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-02T00:00:00Z',
          },
          error: null,
        };
      }),
    };
    const update = jest.fn().mockImplementation(() => {
      order.push('profile-update');
      return updateBuilder;
    });
    let queryIndex = 0;
    const userClient = {
      from: jest.fn(() => {
        queryIndex += 1;
        return queryIndex === 1
          ? currentProfileQuery
          : { update, ...updateBuilder };
      }),
    };
    const remove = jest.fn().mockImplementation(async () => {
      order.push('storage-remove');
      return { data: [], error: null };
    });
    const getPublicUrl = jest.fn((path: string) => ({ data: { publicUrl: urlFor(path) } }));
    const storage = { remove, getPublicUrl };
    const supabase = {
      createUserClient: () => userClient,
      admin: { storage: { from: jest.fn().mockReturnValue(storage) } },
    };

    const status = options.responseStatus ?? (storedBytes ? 200 : 404);
    const response = {
      ok: status >= 200 && status < 300,
      status,
      text: jest.fn().mockResolvedValue(status === 404 ? 'Object not found' : ''),
      arrayBuffer: jest.fn().mockResolvedValue(
        storedBytes
          ? storedBytes.buffer.slice(storedBytes.byteOffset, storedBytes.byteOffset + storedBytes.byteLength)
          : new ArrayBuffer(0),
      ),
    } as unknown as Response;
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(response);

    return {
      service: new ProfilesService(supabase as never),
      update,
      remove,
      getPublicUrl,
      fetchMock,
      order,
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const validImageSignatures: Array<[string, string, Buffer]> = [
    ['JPEG', 'jpg', Buffer.from([0xff, 0xd8, 0xff, 0x00])],
    ['PNG', 'png', pngBytes],
    ['WebP', 'webp', Buffer.from('RIFF0000WEBP')],
  ];

  it.each(validImageSignatures)(
    'accepts a stored %s whose signature matches its generated extension',
    async (_label, extension, bytes) => {
    const path = `avatars/${userId}/33333333-3333-4333-8333-333333333333.${extension}`;
    const avatarUrl = urlFor(path);
    const h = buildHarness(null, bytes);

    const result = await h.service.updateOwnProfile(user, { avatarUrl });

    expect(h.fetchMock).toHaveBeenCalledWith(avatarUrl, expect.objectContaining({ cache: 'no-store' }));
    expect(h.update).toHaveBeenCalledWith({ avatar_url: avatarUrl });
    expect(result.data.avatarUrl).toBe(avatarUrl);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('deletes and rejects a fake extension even when the upload MIME type was declared as PNG', async () => {
    const path = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const fakePng = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const h = buildHarness(null, fakePng);

    await expect(h.service.updateOwnProfile(user, { avatarUrl: urlFor(path) }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(h.remove).toHaveBeenCalledWith([path]);
    expect(h.update).not.toHaveBeenCalled();
  });

  it('deletes and rejects an avatar larger than 2 MiB', async () => {
    const path = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const largeBytes = Buffer.alloc(2 * 1024 * 1024 + 1);
    pngBytes.copy(largeBytes, 0);
    const h = buildHarness(null, largeBytes);

    await expect(h.service.updateOwnProfile(user, { avatarUrl: urlFor(path) }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(h.remove).toHaveBeenCalledWith([path]);
    expect(h.update).not.toHaveBeenCalled();
  });

  it('rejects a missing object without attempting to delete it', async () => {
    const path = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const h = buildHarness(null, null);

    await expect(h.service.updateOwnProfile(user, { avatarUrl: urlFor(path) }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it('rejects another user avatar path without reading or deleting that object', async () => {
    const path = `avatars/${otherUserId}/33333333-3333-4333-8333-333333333333.png`;
    const h = buildHarness(null, pngBytes);

    await expect(h.service.updateOwnProfile(user, { avatarUrl: urlFor(path) }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it('preserves a legacy workaround URL when it is left unchanged', async () => {
    const legacyUrl = 'https://legacy.example.com/member/avatar.png';
    const h = buildHarness(legacyUrl, null);

    const result = await h.service.updateOwnProfile(user, { avatarUrl: legacyUrl, bio: 'Keep my existing avatar.' });

    expect(h.update).toHaveBeenCalledWith({ bio: 'Keep my existing avatar.', avatar_url: legacyUrl });
    expect(result.data.avatarUrl).toBe(legacyUrl);
    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('removes the previous avatar only after a successful replacement update', async () => {
    const oldPath = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const newPath = `avatars/${userId}/44444444-4444-4444-8444-444444444444.png`;
    const h = buildHarness(urlFor(oldPath), pngBytes);

    await h.service.updateOwnProfile(user, { avatarUrl: urlFor(newPath) });

    expect(h.order).toEqual(['profile-update', 'profile-update-result', 'storage-remove']);
    expect(h.remove).toHaveBeenCalledWith([oldPath]);
  });

  it('keeps the old avatar and removes only the uncommitted new upload when the profile update fails', async () => {
    const oldPath = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const newPath = `avatars/${userId}/44444444-4444-4444-8444-444444444444.png`;
    const h = buildHarness(urlFor(oldPath), pngBytes, { updateError: { message: 'write rejected' } });

    await expect(h.service.updateOwnProfile(user, { avatarUrl: urlFor(newPath) }))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(h.remove).toHaveBeenCalledWith([newPath]);
    expect(h.remove).not.toHaveBeenCalledWith([oldPath]);
  });

  it('clears the avatar and deletes the previous uploaded file only after a successful removal', async () => {
    const oldPath = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const h = buildHarness(urlFor(oldPath), pngBytes);

    await h.service.updateOwnProfile(user, { avatarUrl: '' });

    expect(h.update).toHaveBeenCalledWith({ avatar_url: null });
    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.order).toEqual(['profile-update', 'profile-update-result', 'storage-remove']);
    expect(h.remove).toHaveBeenCalledWith([oldPath]);
  });

  it('keeps the uploaded avatar file when removing the avatar fails', async () => {
    const oldPath = `avatars/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const h = buildHarness(urlFor(oldPath), pngBytes, { updateError: { message: 'write rejected' } });

    await expect(h.service.updateOwnProfile(user, { avatarUrl: '' }))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(h.remove).not.toHaveBeenCalled();
  });

  it('accepts a preset gradient cover without contacting Storage', async () => {
    const preset = 'linear-gradient(135deg,#2c3340,#7f8fa6)';
    const h = buildHarness(null, null);

    const result = await h.service.updateOwnProfile(user, { cover: preset });

    expect(h.update).toHaveBeenCalledWith({ cover_url: preset });
    expect(result.data.coverUrl).toBe(preset);
    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('accepts a verified uploaded cover in the caller covers folder', async () => {
    const path = `covers/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const coverUrl = urlFor(path);
    const h = buildHarness(null, pngBytes);

    const result = await h.service.updateOwnProfile(user, { cover: coverUrl });

    expect(h.update).toHaveBeenCalledWith({ cover_url: coverUrl });
    expect(result.data.coverUrl).toBe(coverUrl);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('clears the cover when an empty string is supplied', async () => {
    const h = buildHarness(null, null);

    await h.service.updateOwnProfile(user, { cover: '' });

    expect(h.update).toHaveBeenCalledWith({ cover_url: null });
  });

  it('rejects an uploaded cover from another member folder without reading it', async () => {
    const path = `covers/${otherUserId}/33333333-3333-4333-8333-333333333333.png`;
    const h = buildHarness(null, pngBytes);

    await expect(h.service.updateOwnProfile(user, { cover: urlFor(path) }))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(h.fetchMock).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it('rejects an external cover URL', async () => {
    const h = buildHarness(null, pngBytes);

    await expect(h.service.updateOwnProfile(user, { cover: 'https://example.com/cover.png' }))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(h.update).not.toHaveBeenCalled();
  });

  it('removes the previous uploaded cover only after a successful replacement', async () => {
    const oldPath = `covers/${userId}/33333333-3333-4333-8333-333333333333.png`;
    const newPath = `covers/${userId}/44444444-4444-4444-8444-444444444444.png`;
    const h = buildHarness(null, pngBytes, { currentCoverUrl: urlFor(oldPath) });

    await h.service.updateOwnProfile(user, { cover: urlFor(newPath) });

    expect(h.order).toEqual(['profile-update', 'profile-update-result', 'storage-remove']);
    expect(h.remove).toHaveBeenCalledWith([oldPath]);
  });
});
