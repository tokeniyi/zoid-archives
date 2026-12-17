import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreatePostCommentDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(2000)
  content!: string;
}
