import { ArrayMaxSize, IsArray, IsIn, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { POST_CATEGORIES, PostCategory } from './list-posts-query.dto';

export class UpdatePostDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @Matches(/\\S/)
  @MaxLength(5000)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn([...POST_CATEGORIES])
  category?: PostCategory;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  hashtags?: string[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(500)
  imagePath?: string;
}
