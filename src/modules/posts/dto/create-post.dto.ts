import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreatePostDto {
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(5000)
  content!: string;

  @IsString()
  @IsIn(['football', 'basketball', 'baseball', 'track'])
  @MaxLength(64)
  category!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  hashtags?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  imagePath?: string;
}
