import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ArchivesService } from './archives.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('ArchivesService', () => {
  const user: AuthenticatedUser = { id: '11111111-1111-4111-8111-111111111111', email: 'member@example.com', role: 'member', accessToken: 'token' };
  const coverImagePath = `archives/${user.id}/cover.webp`;
  let service: ArchivesService;
  let db: any;

  beforeEach(() => {
    db = { createPublicClient: jest.fn(), createUserClient: jest.fn(), admin: { rpc: jest.fn(), from: jest.fn() } };
    service = new ArchivesService(db as SupabaseService);
  });

  const mockCreate = (row: any) => {
    const single = jest.fn().mockResolvedValue({ data: row, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    const from = jest.fn().mockReturnValue({ insert });
    db.createUserClient.mockReturnValue({ from });
    const inFn = jest.fn().mockResolvedValue({ data: [], error: null });
    const selectProfiles = jest.fn().mockReturnValue({ in: inFn });
    db.createPublicClient.mockReturnValue({ from: () => ({ select: selectProfiles }) });
    return insert;
  };

  const storyDto = (coverImagePath?: string) => ({
    title: 'Story', location: 'Lagos', storyYear: 2020, category: 'football',
    content: 'A sufficiently long athlete story.', ...(coverImagePath === undefined ? {} : { coverImagePath }),
  });

  it('creates and immediately publishes a story with its optional image', async () => {
    const row = { id: '22222222-2222-4222-8222-222222222222', author_id: user.id, title: 'Story', status: 'published', cover_image_path: coverImagePath };
    const insert = mockCreate(row);
    const result = await service.create(user, storyDto(coverImagePath));
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ author_id: user.id, cover_image_path: coverImagePath }));
    expect(result.data.status).toBe('published');
  });

  it('creates and publishes a story with a null image when none is supplied', async () => {
    const row = { id: '22222222-2222-4222-8222-222222222222', author_id: user.id, title: 'Story', status: 'published', cover_image_path: null };
    const insert = mockCreate(row);
    const result = await service.create(user, storyDto());
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ author_id: user.id, cover_image_path: null }));
    expect(result.data.coverImagePath).toBeNull();
  });

  it('rejects a supplied cover path outside the caller namespace', async () => {
    await expect(service.create(user, storyDto('archives/other-user/cover.webp'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.createUserClient).not.toHaveBeenCalled();
  });

  it('rejects editing another member story', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: { id: '22222222-2222-4222-8222-222222222222', author_id: '33333333-3333-4333-8333-333333333333', status: 'published', deleted_at: null }, error: null });
    const eq = jest.fn().mockReturnValue({ maybeSingle });
    const select = jest.fn().mockReturnValue({ eq });
    const from = jest.fn().mockReturnValue({ select });
    db.createUserClient.mockReturnValue({ from });
    await expect(service.update(user, '22222222-2222-4222-8222-222222222222', { title: 'Updated story' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('soft-deletes an owned story through the caller client, not the service-role client', async () => {
    const storyId = '22222222-2222-4222-8222-222222222222';
    const lookup = { eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn().mockResolvedValue({
      data: { id: storyId, author_id: user.id, status: 'published', deleted_at: null }, error: null,
    }) };
    const update = { eq: jest.fn().mockReturnThis(), is: jest.fn().mockReturnThis(), select: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { id: storyId }, error: null }) };
    db.createUserClient
      .mockReturnValueOnce({ from: () => ({ select: () => lookup }) })
      .mockReturnValueOnce({ from: () => ({ update: () => update }) });

    await expect(service.remove(user, storyId)).resolves.toEqual({ data: { id: storyId, deleted: true } });
    expect(db.admin.from).not.toHaveBeenCalled();
  });


  it('rejects a directory-only image path', async () => {
    await expect(service.create(user, storyDto(`archives/${user.id}/`))).rejects.toBeInstanceOf(BadRequestException);
    expect(db.createUserClient).not.toHaveBeenCalled();
  });

  it('rejects whitespace-padded and traversal image paths', async () => {
    await expect(service.create(user, storyDto(`archives/${user.id}/ cover.webp`))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(user, storyDto(`archives/${user.id}/../other/cover.webp`))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(user, storyDto(`archives/${user.id}/./cover.webp`))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(user, storyDto(`archives/${user.id}/folder\\\\cover.webp`))).rejects.toBeInstanceOf(BadRequestException);
    expect(db.createUserClient).not.toHaveBeenCalled();
  });

  it('rejects another member namespace before database access', async () => {
    await expect(service.create(user, storyDto('archives/33333333-3333-4333-8333-333333333333/cover.webp'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.createUserClient).not.toHaveBeenCalled();
  });

  it('rejects an empty update before database access', async () => {
    await expect(service.update(user, '22222222-2222-4222-8222-222222222222', {})).rejects.toBeInstanceOf(BadRequestException);
  });
  it('applies the author filter alongside existing filters and cursor pagination', async () => {
    const storyId = '22222222-2222-4222-8222-222222222222';
    const cursorId = '33333333-3333-4333-8333-333333333333';
    const authorId = '11111111-1111-4111-8111-111111111111';
    const row = {
      id: storyId,
      author_id: authorId,
      title: 'Filtered story',
      location: 'Lagos',
      story_year: 2024,
      category: 'football',
      kit: null,
      pull_quote: null,
      content: 'A sufficiently detailed Archive story for the author filter test.',
      cover_image_path: null,
      status: 'published',
      featured: false,
      created_at: '2026-12-22T10:00:00.000Z',
      updated_at: '2026-12-22T10:00:00.000Z',
    };
    const cursor = Buffer.from(JSON.stringify({
      t: '2026-12-22T09:00:00.000Z',
      id: cursorId,
    })).toString('base64url');
    const query = {
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      then: jest.fn((resolve: (value: any) => unknown, reject: (reason?: unknown) => unknown) =>
        Promise.resolve({ data: [row], error: null }).then(resolve, reject),
      ),
      ilike: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
    };
    const profilesIn = jest.fn().mockResolvedValue({ data: [], error: null });
    const publicClient = {
      from: jest.fn((table: string) => table === 'archive_stories'
        ? { select: jest.fn().mockReturnValue(query) }
        : { select: jest.fn().mockReturnValue({ in: profilesIn }) }),
    };
    db.createPublicClient.mockReturnValue(publicClient);
    db.admin.rpc.mockResolvedValue({
      data: [{ content_id: storyId, like_count: 0, comment_count: 0, liked_by_me: false }],
      error: null,
    });

    const result = await service.list({
      authorId,
      category: 'football',
      q: 'Filtered',
      sort: 'oldest',
      limit: 5,
      cursor,
    }, user);

    expect(query.eq).toHaveBeenCalledWith('status', 'published');
    expect(query.is).toHaveBeenCalledWith('deleted_at', null);
    expect(query.eq).toHaveBeenCalledWith('author_id', authorId);
    expect(query.eq).toHaveBeenCalledWith('category', 'football');
    expect(query.ilike).toHaveBeenCalledWith('title', '%Filtered%');
    expect(query.or).toHaveBeenCalledWith(
      `created_at.gt.2026-12-22T09:00:00.000Z,and(created_at.eq.2026-12-22T09:00:00.000Z,id.gt.${cursorId})`,
    );
    expect(query.order).toHaveBeenNthCalledWith(1, 'created_at', { ascending: true });
    expect(query.order).toHaveBeenNthCalledWith(2, 'id', { ascending: true });
    expect(query.limit).toHaveBeenCalledWith(6);
    expect(result.data.map((story: any) => story.id)).toEqual([storyId]);
    expect(result.pagination).toEqual({ limit: 5, nextCursor: null });
  });

});
