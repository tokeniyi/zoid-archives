import { validate } from 'class-validator';
import { CreateContactMessageDto, UpdateContactMessageDto } from './contact.dto';

describe('Contact DTO validation', () => {
  it('accepts a valid contact message', async () => {
    const dto = Object.assign(new CreateContactMessageDto(), {
      name: 'Ada Lovelace', email: 'ada@example.com', topic: 'General enquiry', message: 'Please contact me about the community.',
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects invalid email and out-of-range fields', async () => {
    const dto = Object.assign(new CreateContactMessageDto(), {
      name: 'A', email: 'not-an-email', topic: 'x', message: 'short',
    });
    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('accepts only the documented enquiry statuses', async () => {
    const valid = Object.assign(new UpdateContactMessageDto(), { status: 'in_progress' });
    const invalid = Object.assign(new UpdateContactMessageDto(), { status: 'deleted' });
    expect(await validate(valid)).toHaveLength(0);
    expect(await validate(invalid)).not.toHaveLength(0);
  });
});
