import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ListProfilesQueryDto } from './dto/list-profiles-query.dto';
import { normalizeFavoriteSports, PROFILE_COVER_PRESETS, UpdateProfileDto } from './dto/update-profile.dto';

const PUBLIC_PROFILE_FIELDS = 'id, username, display_name, avatar_url, cover_url, bio, location, specialty, is_verified, created_at';
const MEDIA_BUCKET = 'zoid-media';
const AVATAR_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const COVER_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MEDIA_FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;
const MEDIA_PUBLIC_URL_MARKER = '/storage/v1/object/public/zoid-media/';
// favorite_sports is owner-only (Item 3): selected here and in
// AuthService.getCurrentUser, never in PUBLIC_PROFILE_FIELDS.
const OWN_PROFILE_FIELDS = 'id, username, display_name, avatar_url, cover_url, bio, phone, location, specialty, favorite_sports, is_verified, role, created_at, updated_at';

@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(private readonly supabase: SupabaseService) {}

  async findPublicProfile(profileId: string) {
    const { data, error } = await this.supabase.createPublicClient()
      .from('profiles').select(PUBLIC_PROFILE_FIELDS).eq('id', profileId).maybeSingle();
    if (error) throw new BadRequestException('Unable to retrieve profile.');
    if (!data) throw new NotFoundException('Profile not found.');
    return { data: this.serializeProfile(data) };
  }

  async listPublicProfiles(query: ListProfilesQueryDto) {
    const limit = query.limit ?? 20;
    let builder = this.supabase.createPublicClient().from('profiles')
      .select(PUBLIC_PROFILE_FIELDS)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (query.q) {
      const term = query.q.replace(/[^a-zA-Z0-9 _-]/g, '').trim();
      if (term) builder = builder.or(`username.ilike.%${term}%,display_name.ilike.%${term}%`);
    }
    if (query.cursor) {
      const decoded = this.decodeCursor(query.cursor);
      builder = builder.or(`created_at.lt.${decoded.createdAt},and(created_at.eq.${decoded.createdAt},id.lt.${decoded.id})`);
    }

    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve profiles.');
    const rows = data ?? [];
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      data: page.map((profile) => this.serializeProfile(profile)),
      pagination: {
        limit,
        nextCursor: rows.length > limit && last
          ? Buffer.from(JSON.stringify({ createdAt: last.created_at, id: last.id })).toString('base64url')
          : null,
      },
    };
  }

  async getOwnProfile(user: AuthenticatedUser) {
    const { data, error } = await this.supabase.createUserClient(user.accessToken)
      .from('profiles')
      .select(OWN_PROFILE_FIELDS)
      .eq('id', user.id).single();
    if (error || !data) throw new NotFoundException('Profile not found.');
    return {
      data: {
        ...this.serializeProfile(data),
        email: user.email,
        phone: data.phone,
        favoriteSports: normalizeFavoriteSports(data.favorite_sports),
        role: data.role,
        updatedAt: data.updated_at,
      },
    };
  }

  async updateOwnProfile(user: AuthenticatedUser, dto: UpdateProfileDto) {
    const update: Record<string, string> = {};
    if (typeof dto.username === 'string') update.username = dto.username.toLowerCase();
    if (typeof dto.displayName === 'string') update.display_name = dto.displayName;
    if (typeof dto.bio === 'string') update.bio = dto.bio;
    if (typeof dto.phone === 'string') update.phone = dto.phone;
    if (typeof dto.location === 'string') update.location = dto.location;
    if (typeof dto.specialty === 'string') update.specialty = dto.specialty;
    if (Array.isArray(dto.favoriteSports)) {
      update.favorite_sports = normalizeFavoriteSports(dto.favoriteSports) as unknown as string;
    }

    if (
      !Object.keys(update).length &&
      typeof dto.avatarUrl !== 'string' &&
      typeof dto.cover !== 'string'
    ) {
      throw new BadRequestException('At least one editable profile field is required.');
    }

    const userClient = this.supabase.createUserClient(user.accessToken);
    let previousAvatarUrl: string | null = null;
    let nextAvatarPath: string | null = null;
    let previousCoverUrl: string | null = null;
    let nextCoverPath: string | null = null;
    let coverChanged = false;

    if (typeof dto.avatarUrl === 'string') {
      const { data: existingProfile, error: profileError } = await userClient
        .from('profiles')
        .select('avatar_url')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError || !existingProfile) throw new NotFoundException('Profile not found.');
      previousAvatarUrl = existingProfile.avatar_url ?? null;

      if (dto.avatarUrl === '') {
        // Removing the avatar: clear the column; the previous uploaded
        // file is deleted after the update succeeds (below), so no
        // orphaned objects keep taking up Storage space.
        update.avatar_url = null as unknown as string;
      } else if (dto.avatarUrl !== previousAvatarUrl) {
        const candidatePath = this.extractMediaStoragePath(dto.avatarUrl);
        if (candidatePath && this.isValidMediaPathForUser(candidatePath, 'avatars', user.id)) {
          await this.verifyMediaObject(candidatePath, user.id, 'avatars', AVATAR_MAX_FILE_SIZE_BYTES);
          nextAvatarPath = candidatePath;
        } else if (candidatePath && this.isInOwnMediaFolder(candidatePath, 'avatars', user.id)) {
          await this.rejectInvalidMedia(
            candidatePath,
            'avatars',
            user.id,
            'The avatar path is not a valid server-issued upload path.',
          );
        } else {
          throw new BadRequestException(
            'New avatars must use a server-issued upload in your own avatar folder.',
          );
        }
        update.avatar_url = dto.avatarUrl;
      }
      // Unchanged legacy URLs are intentionally grandfathered. New URLs must
      // always pass the signed-path, ownership, size and signature checks.

      if (dto.avatarUrl !== '' && dto.avatarUrl === previousAvatarUrl) {
        update.avatar_url = dto.avatarUrl;
      }
    }

    if (typeof dto.cover === 'string') {
      const { data: existingProfile, error: profileError } = await userClient
        .from('profiles')
        .select('cover_url')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError || !existingProfile) throw new NotFoundException('Profile not found.');
      previousCoverUrl = existingProfile.cover_url ?? null;

      if (dto.cover === '') {
        // Clearing the cover is an explicit edit.
        update.cover_url = null as unknown as string;
        coverChanged = true;
      } else if ((PROFILE_COVER_PRESETS as readonly string[]).includes(dto.cover)) {
        update.cover_url = dto.cover;
        coverChanged = dto.cover !== previousCoverUrl;
      } else if (dto.cover !== previousCoverUrl) {
        // Uploaded covers arrive as canonical public URLs; anything else
        // (external URLs, another member's folder, data URLs) is rejected.
        let candidatePath: string | null = null;
        try {
          candidatePath = this.extractMediaStoragePath(dto.cover);
        } catch {
          candidatePath = null;
        }
        if (candidatePath && this.isValidMediaPathForUser(candidatePath, 'covers', user.id)) {
          await this.verifyMediaObject(candidatePath, user.id, 'covers', COVER_MAX_FILE_SIZE_BYTES);
          nextCoverPath = candidatePath;
        } else if (candidatePath && this.isInOwnMediaFolder(candidatePath, 'covers', user.id)) {
          await this.rejectInvalidMedia(
            candidatePath,
            'covers',
            user.id,
            'The cover path is not a valid server-issued upload path.',
          );
        } else {
          throw new BadRequestException(
            'New covers must be a preset or a server-issued upload in your own cover folder.',
          );
        }
        update.cover_url = dto.cover;
        coverChanged = true;
      } else {
        // Unchanged stored value (e.g. a legacy cover URL): keep it.
        update.cover_url = dto.cover;
      }
    }

    if (!Object.keys(update).length) {
      throw new BadRequestException('At least one editable profile field is required.');
    }

    const { data, error } = await userClient
      .from('profiles').update(update).eq('id', user.id)
      .select(OWN_PROFILE_FIELDS)
      .single();

    if (error?.code === '23505') {
      if (nextAvatarPath) await this.removeOwnedAvatarObject(nextAvatarPath, user.id);
      if (nextCoverPath) await this.removeOwnedMediaObject(nextCoverPath, 'covers', user.id);
      throw new ConflictException('That username is already in use.');
    }
    if (error || !data) {
      if (nextAvatarPath) await this.removeOwnedAvatarObject(nextAvatarPath, user.id);
      if (nextCoverPath) await this.removeOwnedMediaObject(nextCoverPath, 'covers', user.id);
      throw new BadRequestException('Unable to update profile.');
    }

    // A replaced or removed uploaded avatar is deleted only after the
    // profile row has been updated successfully, freeing the Storage
    // space. Legacy/external URLs have no object to delete.
    if (previousAvatarUrl && previousAvatarUrl !== dto.avatarUrl) {
      const previousAvatarPath = previousAvatarUrl
        ? this.tryExtractMediaStoragePath(previousAvatarUrl)
        : null;
      if (
        previousAvatarPath &&
        previousAvatarPath !== nextAvatarPath &&
        this.isInOwnMediaFolder(previousAvatarPath, 'avatars', user.id)
      ) {
        await this.removeOwnedAvatarObject(previousAvatarPath, user.id);
      }
    }

    // A replaced or cleared uploaded cover is removed only after the
    // profile row has been updated successfully.
    if (coverChanged && previousCoverUrl) {
      const previousCoverPath = this.tryExtractMediaStoragePath(previousCoverUrl);
      if (
        previousCoverPath &&
        previousCoverPath !== nextCoverPath &&
        this.isInOwnMediaFolder(previousCoverPath, 'covers', user.id)
      ) {
        await this.removeOwnedMediaObject(previousCoverPath, 'covers', user.id);
      }
    }

    return {
      data: {
        ...this.serializeProfile(data),
        phone: data.phone,
        favoriteSports: normalizeFavoriteSports(data.favorite_sports),
        role: data.role,
        updatedAt: data.updated_at,
      },
    };
  }

  private async verifyMediaObject(
    path: string,
    userId: string,
    purpose: 'avatars' | 'covers',
    maxFileSizeBytes: number,
  ): Promise<void> {
    const publicUrl = this.supabase.admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
    let response: Response;
    try {
      response = await fetch(publicUrl, {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new InternalServerErrorException(`Unable to verify the uploaded ${purpose === 'avatars' ? 'avatar' : 'cover'} object.`);
    }

    if (!response.ok) {
      const message = await response.text().catch(() => '');
      if (response.status === 404 || /not found|no such key|does not exist/i.test(message)) {
        throw new BadRequestException(`The uploaded ${purpose === 'avatars' ? 'avatar' : 'cover'} object does not exist.`);
      }
      throw new InternalServerErrorException(`Unable to verify the uploaded ${purpose === 'avatars' ? 'avatar' : 'cover'} object.`);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length <= 0 || bytes.length > maxFileSizeBytes) {
      const limitLabel = purpose === 'avatars' ? '2 MiB' : '5 MiB';
      const noun = purpose === 'avatars' ? 'Avatars' : 'Covers';
      await this.rejectInvalidMedia(path, purpose, userId, `${noun} must be non-empty and no larger than ${limitLabel}.`);
    }
    if (!this.hasValidImageSignature(bytes, path)) {
      await this.rejectInvalidMedia(
        path,
        purpose,
        userId,
        `The uploaded ${purpose === 'avatars' ? 'avatar' : 'cover'} must have a matching JPEG, PNG or WebP file signature.`,
      );
    }
  }

  private hasValidImageSignature(bytes: Buffer, path: string): boolean {
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    if (extension === 'jpg') {
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (extension === 'png') {
      return bytes.length >= 8 && bytes.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
    }
    if (extension === 'webp') {
      return bytes.length >= 12 &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP';
    }
    return false;
  }

  private async rejectInvalidMedia(
    path: string,
    purpose: 'avatars' | 'covers',
    userId: string,
    message: string,
  ): Promise<never> {
    await this.removeOwnedMediaObject(path, purpose, userId);
    throw new BadRequestException(message);
  }

  private async removeOwnedAvatarObject(path: string, userId: string): Promise<void> {
    return this.removeOwnedMediaObject(path, 'avatars', userId);
  }

  private async removeOwnedMediaObject(
    path: string,
    purpose: 'avatars' | 'covers',
    userId: string,
  ): Promise<void> {
    if (!this.isInOwnMediaFolder(path, purpose, userId)) return;
    try {
      const { error } = await this.supabase.admin.storage.from(MEDIA_BUCKET).remove([path]);
      if (error) this.logger.error(`Unable to remove ${purpose} object ${path}: ${error.message}`);
    } catch (error) {
      this.logger.error(
        `Unable to remove ${purpose} object ${path}: ${error instanceof Error ? error.message : 'unknown Storage error'}`,
      );
    }
  }

  private isValidMediaPathForUser(path: string, purpose: 'avatars' | 'covers', userId: string): boolean {
    const parts = path.split('/');
    return parts.length === 3 &&
      parts[0] === purpose &&
      parts[1] === userId &&
      MEDIA_FILE_PATTERN.test(parts[2]);
  }

  private isInOwnMediaFolder(path: string, purpose: 'avatars' | 'covers', userId: string): boolean {
    const parts = path.split('/');
    return parts.length === 3 &&
      parts[0] === purpose &&
      parts[1] === userId &&
      Boolean(parts[2]) &&
      parts[2] !== '.' &&
      parts[2] !== '..';
  }

  private extractMediaStoragePath(mediaUrl: string): string | null {
    const parsed = new URL(mediaUrl);
    const markerIndex = parsed.pathname.indexOf(MEDIA_PUBLIC_URL_MARKER);
    if (markerIndex < 0) return null;

    const encodedPath = parsed.pathname.slice(markerIndex + MEDIA_PUBLIC_URL_MARKER.length);
    if (!encodedPath) throw new BadRequestException('The media URL does not identify a Storage object.');

    let path: string;
    try {
      path = decodeURIComponent(encodedPath);
    } catch {
      throw new BadRequestException('The media URL contains an invalid Storage path.');
    }

    const expectedUrl = this.supabase.admin.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
    const expected = new URL(expectedUrl);
    if (
      parsed.origin !== expected.origin ||
      parsed.pathname !== expected.pathname
    ) {
      throw new BadRequestException('The avatar URL is not a canonical zoid-media public URL.');
    }
    return path;
  }

  private tryExtractMediaStoragePath(mediaUrl: string): string | null {
    try {
      return this.extractMediaStoragePath(mediaUrl);
    } catch {
      return null;
    }
  }

  private serializeProfile(profile: Record<string, any>) {
    return {
      id: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      coverUrl: profile.cover_url ?? null,
      bio: profile.bio,
      location: profile.location,
      specialty: profile.specialty,
      isVerified: profile.is_verified,
      createdAt: profile.created_at,
    };
  }

  private decodeCursor(cursor: string): { createdAt: string; id: string } {
    try {
      const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      if (typeof parsed.createdAt !== 'string' || typeof parsed.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(parsed.createdAt) || Number.isNaN(Date.parse(parsed.createdAt))) {
        throw new Error('Invalid cursor');
      }
      return parsed;
    } catch {
      throw new BadRequestException('The profile pagination cursor is invalid.');
    }
  }
}
