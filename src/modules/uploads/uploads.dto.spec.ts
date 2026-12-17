import { validate } from 'class-validator';
import { CreateUploadSignatureDto } from './uploads.dto';

describe('Upload DTO validation', () => {
  it('accepts approved purpose and image MIME type', async () => {
    const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: 'posts', contentType: 'image/jpeg' });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects unapproved purpose and MIME type', async () => {
    const dto = Object.assign(new CreateUploadSignatureDto(), { purpose: '../other-user', contentType: 'image/svg+xml' });
    expect(await validate(dto)).not.toHaveLength(0);
  });
});
