import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, MaxLength, MinLength, Matches } from 'class-validator';

export const CONTACT_STATUSES = ['open', 'in_progress', 'resolved'] as const;

export class CreateContactMessageDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(2) @Matches(/\\S/) @MaxLength(100)
  name!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail() @MaxLength(254)
  email!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(2) @Matches(/\\S/) @MaxLength(120)
  topic!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(10) @Matches(/\\S/) @MaxLength(5000)
  message!: string;
}

export class UpdateContactMessageDto {
  @IsIn(CONTACT_STATUSES)
  status!: typeof CONTACT_STATUSES[number];
}
