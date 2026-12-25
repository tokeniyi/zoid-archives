import { Injectable, UnauthorizedException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { normalizeFavoriteSports } from '../profiles/dto/update-profile.dto';
import { AuthenticatedUser, ApplicationRole } from './interfaces/authenticated-user.interface';

@Injectable()
export class AuthService {
  constructor(private readonly supabase: SupabaseService) {}

  async verifyAccessToken(accessToken: string): Promise<AuthenticatedUser> {
    const { data, error } = await this.supabase.admin.auth.getUser(accessToken);

    if (error || !data.user) {
      throw new UnauthorizedException('The access token is invalid or expired.');
    }

    const userClient = this.supabase.createUserClient(accessToken);
    const { data: profile, error: profileError } = await userClient
      .from('profiles')
      .select('id, role')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      throw new UnauthorizedException('The account profile is unavailable.');
    }

    const role = profile.role as ApplicationRole;
    if (role !== 'member' && role !== 'admin') {
      throw new UnauthorizedException('The account role is invalid.');
    }

    return {
      id: data.user.id,
      email: data.user.email,
      role,
      accessToken,
    };
  }

  async getCurrentUser(user: AuthenticatedUser) {
    const userClient = this.supabase.createUserClient(user.accessToken);
    const { data, error } = await userClient
      .from('profiles')
      .select('id, username, display_name, avatar_url, cover_url, bio, phone, location, specialty, favorite_sports, is_verified, role, created_at, updated_at')
      .eq('id', user.id)
      .single();

    if (error || !data) {
      throw new UnauthorizedException('The account profile is unavailable.');
    }

    return {
      data: {
        id: data.id,
        email: user.email,
        role: data.role,
        username: data.username,
        displayName: data.display_name,
        avatarUrl: data.avatar_url,
        coverUrl: data.cover_url ?? null,
        bio: data.bio,
        phone: data.phone,
        location: data.location,
        specialty: data.specialty,
        // Owner-only preferences (Item 3); normalized defensively so
        // an older backend response or legacy row can never leak
        // non-canonical values to the frontend.
        favoriteSports: normalizeFavoriteSports(data.favorite_sports),
        isVerified: data.is_verified,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    };
  }
}
