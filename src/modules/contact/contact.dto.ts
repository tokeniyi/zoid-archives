import { IsEmail, IsIn, IsString, MaxLength, MinLength, Matches } from 'class-validator';

export const CONTACT_STATUSES = ['open', 'in_progress', 'resolved'] as const;

export class CreateContactMessageDto {
  @IsString() @MinLength(2) @Matches(/\\S/) @MaxLength(100)
  name!: string;

  @IsEmail() @MaxLength(254)
  email!: string;

  @IsString() @MinLength(2) @Matches(/\\S/) @MaxLength(120)
  topic!: string;

  @IsString() @MinLength(10) @Matches(/\\S/) @MaxLength(5000)
  message!: string;
}

export class UpdateContactMessageDto {
  @IsIn(CONTACT_STATUSES)
  status!: typeof CONTACT_STATUSES[number];
}
