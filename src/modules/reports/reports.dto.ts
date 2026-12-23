import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateReportDto {
  @IsIn(['post', 'archive_story', 'post_comment', 'archive_comment'])
  targetType!: 'post' | 'archive_story' | 'post_comment' | 'archive_comment';

  @IsUUID()
  targetId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(64)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  details?: string;
}

export class ReviewReportDto {
  @IsIn(['reviewed', 'dismissed', 'actioned'])
  status!: 'reviewed' | 'dismissed' | 'actioned';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}

export class ModerateContentDto {
  @IsString()
  @MinLength(3)
  @Matches(/\S/)
  @MaxLength(500)
  reason!: string;
}
