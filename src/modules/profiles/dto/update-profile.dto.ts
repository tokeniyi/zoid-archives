import { IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { ValidateIf } from 'class-validator';

/** Gradient covers the frontend offers as presets (see `COVERS` in zoidData.ts). */
export const PROFILE_COVER_PRESETS = [
  'linear-gradient(135deg,#d92626,#800707)',
  'linear-gradient(135deg,#2c3340,#7f8fa6)',
  'linear-gradient(135deg,#3a4a3c,#9aa27a)',
  'linear-gradient(135deg,#4a3a2c,#c79a6a)',
  '#6b3a52',
  '#1f2022',
] as const;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9_]+$/, { message: 'username may contain only letters, numbers and underscores.' })
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName?: string;

  /**
   * Avatar: a canonical zoid-media public URL for an object in the
   * caller's own `avatars/` folder (verified in ProfilesService), or
   * an empty string to remove the avatar (the stored file is deleted).
   */
  @IsOptional()
  @ValidateIf((_o, v) => v !== '')
  @IsString()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  avatarUrl?: string;

  /**
   * Profile cover: either a preset CSS value from PROFILE_COVER_PRESETS
   * or a canonical zoid-media public URL for an object in the caller's
   * own `covers/` folder (verified in ProfilesService). Empty string
   * clears the cover.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cover?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  specialty?: string;
}
