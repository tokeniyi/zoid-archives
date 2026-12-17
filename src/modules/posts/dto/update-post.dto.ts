import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { POST_CATEGORIES, PostCategory } from './list-posts-query.dto';

export class UpdatePostDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(5000)
  content?: string;

  @IsOptional()
  @IsIn([...POST_CATEGORIES])
  category?: PostCategory;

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
