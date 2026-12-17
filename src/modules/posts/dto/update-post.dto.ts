import { ArrayMaxSize, IsArray, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdatePostDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @Matches(/\S/)
  @MaxLength(5000)
  content?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/^(?!general$)[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(64)
  category?: string;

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
