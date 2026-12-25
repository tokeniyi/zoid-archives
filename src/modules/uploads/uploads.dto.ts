import { IsIn } from 'class-validator';

export const UPLOAD_PURPOSES = ['posts', 'archives', 'events', 'avatars', 'covers'] as const;
export const UPLOAD_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export class CreateUploadSignatureDto {
  @IsIn(UPLOAD_PURPOSES)
  purpose!: typeof UPLOAD_PURPOSES[number];

  @IsIn(UPLOAD_MIME_TYPES)
  contentType!: typeof UPLOAD_MIME_TYPES[number];
}
