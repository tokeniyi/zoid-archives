import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

export class ListArchivesQueryDto {
  @IsOptional() @IsString() @IsIn(['general', 'football', 'basketball', 'baseball', 'track']) category?: string;
  @IsOptional() @IsUUID() authorId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @IsIn(['newest', 'oldest']) sort: 'newest' | 'oldest' = 'newest';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @IsOptional() @IsString() @MaxLength(256) cursor?: string;
}
export class CreateArchiveStoryDto {
  @IsString() @MinLength(3) @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(120) location!: string;
  @IsInt() @Min(1800) @Max(2200) storyYear!: number;
  @IsString() @IsIn(['football', 'basketball', 'baseball', 'track']) category!: string;
  @IsOptional() @IsString() @MaxLength(120) kit?: string;
  @IsOptional() @IsString() @MaxLength(500) pullQuote?: string;
  @IsString() @MinLength(20) @Matches(/\S/) @MaxLength(30000) content!: string;
  @IsOptional() @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(500) coverImagePath?: string;
}
export class UpdateArchiveStoryDto {
  @ValidateIf((_o,v)=>v!==undefined) @IsString() @MinLength(3) @Matches(/\S/) @MaxLength(160) title?: string;
  @ValidateIf((_o,v)=>v!==undefined) @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(120) location?: string;
  @ValidateIf((_o,v)=>v!==undefined) @IsInt() @Min(1800) @Max(2200) storyYear?: number;
  @ValidateIf((_o,v)=>v!==undefined) @IsString() @IsIn(['football', 'basketball', 'baseball', 'track']) category?: string;
  @ValidateIf((_o,v)=>v!==undefined) @IsOptional() @IsString() @MaxLength(120) kit?: string | null;
  @ValidateIf((_o,v)=>v!==undefined) @IsOptional() @IsString() @MaxLength(500) pullQuote?: string | null;
  @ValidateIf((_o,v)=>v!==undefined) @IsString() @MinLength(20) @Matches(/\S/) @MaxLength(30000) content?: string;
  @ValidateIf((_o,v)=>v!==undefined) @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(500) coverImagePath?: string;
}
export class CreateArchiveCommentDto {
  @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(2000) content!: string;
  @IsOptional() @IsUUID() parentId?: string;
}
export class CreateReportDto {
  @IsIn(['post','archive_story','post_comment','archive_comment']) targetType!: 'post' | 'archive_story' | 'post_comment' | 'archive_comment';
  @IsUUID() targetId!: string;
  @IsString() @Matches(/\S/) @MaxLength(64) reason!: string;
  @IsOptional() @IsString() @MaxLength(2000) details?: string;
}
export class ReviewReportDto {
  @IsIn(['reviewed','dismissed','actioned']) status!: 'reviewed' | 'dismissed' | 'actioned';
  @IsOptional() @IsString() @MaxLength(1000) resolutionNote?: string;
}
export class ModerateContentDto {
  @IsString() @MinLength(3) @Matches(/\S/) @MaxLength(500) reason!: string;
}
