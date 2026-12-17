import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateUploadSignatureDto } from './uploads.dto';

const BUCKET = 'zoid-media';
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class UploadsService {
  constructor(private readonly db: SupabaseService) {}

  async sign(user: AuthenticatedUser, dto: CreateUploadSignatureDto) {
    if (!['posts', 'archives', 'events'].includes(dto.purpose)) {
      throw new BadRequestException('Unsupported upload purpose.');
    }
    const extension = EXTENSIONS[dto.contentType];
    if (!extension) throw new BadRequestException('Unsupported upload content type.');

    const path = `${dto.purpose}/${user.id}/${randomUUID()}.${extension}`;
    const { data, error } = await this.db.admin.storage.from(BUCKET)
      .createSignedUploadUrl(path, { upsert: false });

    if (error || !data?.signedUrl || !data.token) {
      throw new InternalServerErrorException('Unable to create a signed upload target.');
    }

    return {
      data: {
        bucket: BUCKET,
        path,
        contentType: dto.contentType,
        maxFileSizeBytes: 5 * 1024 * 1024,
        signedUrl: data.signedUrl,
        token: data.token,
      },
    };
  }
}
