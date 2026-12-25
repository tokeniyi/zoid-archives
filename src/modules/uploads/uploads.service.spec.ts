import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { UploadsService } from './uploads.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('UploadsService', () => {
  const member: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'member@example.com',
    role: 'member',
    accessToken: 'member-token',
  };
  let service: UploadsService;
  let createSignedUploadUrl: jest.Mock;

  beforeEach(() => {
    createSignedUploadUrl = jest.fn().mockResolvedValue({
      data: { signedUrl: 'https://storage.example/signed', token: 'signed-token' },
      error: null,
    });
    const db = {
      admin: { storage: { from: jest.fn().mockReturnValue({ createSignedUploadUrl }) } },
    };
    service = new UploadsService(db as unknown as SupabaseService);
  });

  it('creates a path scoped to the verified user and approved purpose', async () => {
    const result = await service.sign(member, { purpose: 'archives', contentType: 'image/webp' });
    const path = createSignedUploadUrl.mock.calls[0][0];
    expect(path).toMatch(new RegExp('^archives/' + member.id + '/[0-9a-f-]+\\.webp$'));
    expect(createSignedUploadUrl).toHaveBeenCalledWith(path, { upsert: false });
    expect(result.data.maxFileSizeBytes).toBe(5 * 1024 * 1024);
    expect(result.data.bucket).toBe('zoid-media');
  });

  it('issues a server-generated avatar path in the verified user folder with a 2 MiB limit', async () => {
    const result = await service.sign(member, { purpose: 'avatars', contentType: 'image/png' });
    const path = createSignedUploadUrl.mock.calls[0][0];
    expect(path).toMatch(new RegExp('^avatars/' + member.id + '/[0-9a-f-]+\\.png$'));
    expect(createSignedUploadUrl).toHaveBeenCalledWith(path, { upsert: false });
    expect(result.data.maxFileSizeBytes).toBe(2 * 1024 * 1024);
    expect(result.data.contentType).toBe('image/png');
    expect(result.data.bucket).toBe('zoid-media');
  });

  it('keeps the 5 MiB limit for non-avatar uploads', async () => {
    const result = await service.sign(member, { purpose: 'posts', contentType: 'image/jpeg' });
    expect(result.data.maxFileSizeBytes).toBe(5 * 1024 * 1024);
  });

  it('issues a server-generated cover path in the verified user folder with a 5 MiB limit', async () => {
    const result = await service.sign(member, { purpose: 'covers', contentType: 'image/webp' });
    const path = createSignedUploadUrl.mock.calls[0][0];
    expect(path).toMatch(new RegExp('^covers/' + member.id + '/[0-9a-f-]+\\.webp$'));
    expect(result.data.maxFileSizeBytes).toBe(5 * 1024 * 1024);
  });

  it('rejects unsupported content types before contacting Storage', async () => {
    await expect(service.sign(member, { purpose: 'posts', contentType: 'image/gif' as any })).rejects.toBeInstanceOf(BadRequestException);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it('rejects unapproved upload purposes before contacting Storage', async () => {
    await expect(service.sign(member, { purpose: '../other-user' as any, contentType: 'image/jpeg' })).rejects.toBeInstanceOf(BadRequestException);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it('returns 500 when Storage cannot issue a signed upload target', async () => {
    createSignedUploadUrl.mockResolvedValue({ data: null, error: { message: 'storage unavailable' } });
    await expect(service.sign(member, { purpose: 'posts', contentType: 'image/jpeg' })).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('returns 500 when Storage returns an incomplete signed upload target', async () => {
    createSignedUploadUrl.mockResolvedValue({ data: { signedUrl: null, token: null }, error: null });
    await expect(service.sign(member, { purpose: 'posts', contentType: 'image/jpeg' })).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
