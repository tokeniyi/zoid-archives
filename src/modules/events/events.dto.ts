import { Transform, Type } from 'class-transformer';
import {
  IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsTimeZone, Matches, Max,
  MaxLength, Min, MinLength, ValidateIf,
} from 'class-validator';

const DIVISIONS = ['ZOID TRACK', 'ZOID SPORTS', 'ZOID COURT'] as const;
const STATUSES = ['draft', 'published', 'cancelled'] as const;
const CREATE_STATUSES = ['draft', 'published'] as const;

export class CreateEventDto {
  @IsString() @MinLength(3) @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(5000) description!: string;
  @IsISO8601({ strict: true }) @Matches(/Z$/) startsAt!: string;
  @IsISO8601({ strict: true }) @Matches(/Z$/) endsAt!: string;
  @IsString() @IsTimeZone() @MinLength(1) @Matches(/\S/) @MaxLength(64) timezone!: string;
  @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(240) location!: string;
  @IsIn(DIVISIONS) division!: typeof DIVISIONS[number];
  @ValidateIf((_o, v) => v !== undefined) @IsBoolean() registrationRequired = true;
  @IsOptional() @Transform(({ value }) => value === null || value === '' ? value : Number(value)) @IsInt() @Min(0) capacity?: number | null;
  @IsOptional() @IsISO8601({ strict: true }) @Matches(/Z$/) registrationClosesAt?: string | null;
  @IsOptional() @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(500) imagePath?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsIn(CREATE_STATUSES) status: typeof CREATE_STATUSES[number] = 'draft';
}

export class UpdateEventDto {
  @ValidateIf((_o, v) => v !== undefined) @IsString() @MinLength(3) @Matches(/\S/) @MaxLength(160) title?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(5000) description?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsISO8601({ strict: true }) @Matches(/Z$/) startsAt?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsISO8601({ strict: true }) @Matches(/Z$/) endsAt?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsString() @IsTimeZone() @MinLength(1) @Matches(/\S/) @MaxLength(64) timezone?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(240) location?: string;
  @ValidateIf((_o, v) => v !== undefined) @IsIn(DIVISIONS) division?: typeof DIVISIONS[number];
  @ValidateIf((_o, v) => v !== undefined) @IsBoolean() registrationRequired?: boolean;
  @ValidateIf((_o, v) => v !== undefined) @IsOptional() @Transform(({ value }) => value === null || value === '' ? value : Number(value)) @IsInt() @Min(0) capacity?: number | null;
  @ValidateIf((_o, v) => v !== undefined) @IsOptional() @IsISO8601({ strict: true }) @Matches(/Z$/) registrationClosesAt?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsOptional() @IsString() @MinLength(1) @Matches(/\S/) @MaxLength(500) imagePath?: string | null;
  @ValidateIf((_o, v) => v !== undefined) @IsIn(STATUSES) status?: typeof STATUSES[number];
}

export class ListEventsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @IsOptional() @IsString() @MaxLength(256) cursor?: string;
}
