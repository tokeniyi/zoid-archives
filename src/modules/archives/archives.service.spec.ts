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
});
