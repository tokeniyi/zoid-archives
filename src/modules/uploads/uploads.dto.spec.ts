import { validate } from 'class-validator';
import { CreateUploadSignatureDto } from './uploads.dto';

describe('Upload DTO validation', () => {
  it('accepts approved purpose and image MIME type', async () => {
    const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: 'posts', contentType: 'image/jpeg' });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('accepts avatar uploads with JPEG, PNG and WebP', async () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: 'avatars', contentType });
      expect(await validate(dto)).toHaveLength(0);
    }
  });

  it('rejects unapproved purpose and SVG MIME type', async () => {
    const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: '../other-user', contentType: 'image/svg+xml' });
    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('rejects SVG even when the avatar purpose is valid', async () => {
    const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: 'avatars', contentType: 'image/svg+xml' });
    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('accepts cover uploads with JPEG, PNG and WebP', async () => {
    for (const contentType of ['image/jpeg', 'image/png', 'image/webp']) {
      const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: 'covers', contentType });
      expect(await validate(dto)).toHaveLength(0);
    }
  });
});
