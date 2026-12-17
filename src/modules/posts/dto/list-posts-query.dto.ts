import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export const POST_CATEGORIES = ['football', 'basketball', 'baseball', 'track'] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];

export class ListPostsQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['general', ...POST_CATEGORIES])
  category?: 'general' | PostCategory;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  tag?: string;

  @IsOptional()
  @IsUUID()
  authorId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  cursor?: string;
}
