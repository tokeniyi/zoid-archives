import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ListProfilesQueryDto } from './dto/list-profiles-query.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

const PUBLIC_PROFILE_FIELDS = 'id, username, display_name, avatar_url, bio, location, specialty, is_verified, created_at';

@Injectable()
export class ProfilesService {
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
      .select('id, username, display_name, avatar_url, bio, phone, location, specialty, is_verified, role, created_at, updated_at')
      .eq('id', user.id).single();
    if (error || !data) throw new NotFoundException('Profile not found.');
    return {
      data: {
        ...this.serializeProfile(data),
        email: user.email,
        phone: data.phone,
        role: data.role,
        updatedAt: data.updated_at,
      },
    };
  }

  async updateOwnProfile(user: AuthenticatedUser, dto: UpdateProfileDto) {
    const update: Record<string, string> = {};
    if (typeof dto.username === 'string') update.username = dto.username.toLowerCase();
    if (typeof dto.displayName === 'string') update.display_name = dto.displayName;
    if (typeof dto.avatarUrl === 'string') update.avatar_url = dto.avatarUrl;
    if (typeof dto.bio === 'string') update.bio = dto.bio;
    if (typeof dto.phone === 'string') update.phone = dto.phone;
    if (typeof dto.location === 'string') update.location = dto.location;
    if (typeof dto.specialty === 'string') update.specialty = dto.specialty;
    if (!Object.keys(update).length) throw new BadRequestException('At least one editable profile field is required.');

    const { data, error } = await this.supabase.createUserClient(user.accessToken)
      .from('profiles').update(update).eq('id', user.id)
      .select('id, username, display_name, avatar_url, bio, phone, location, specialty, is_verified, role, created_at, updated_at')
      .single();

    if (error?.code === '23505') throw new ConflictException('That username is already in use.');
    if (error || !data) throw new BadRequestException('Unable to update profile.');
    return {
      data: {
        ...this.serializeProfile(data),
        phone: data.phone,
        role: data.role,
        updatedAt: data.updated_at,
      },
    };
  }

  private serializeProfile(profile: Record<string, any>) {
    return {
      id: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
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
