import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateArchiveStoryDto, ListArchivesQueryDto, UpdateArchiveStoryDto } from './archives.dto';
import { CreateReportDto, ReviewReportDto } from '../reports/reports.dto';

describe('Phase 4 DTO validation', () => {
  const validStory = {
    title: 'Athlete story',
    location: 'Lagos',
    storyYear: 2020,
    category: 'football',
    content: 'A sufficiently detailed athlete story.',
    coverImagePath: 'archives/11111111-1111-4111-8111-111111111111/cover.webp',
  };

  it('validates an optional Archive author filter as a UUID', async () => {
    const valid = Object.assign(new ListArchivesQueryDto(), {
      authorId: '11111111-1111-4111-8111-111111111111',
    });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = Object.assign(new ListArchivesQueryDto(), { authorId: 'not-a-uuid' });
    expect((await validate(invalid)).some((error) => error.property === 'authorId')).toBe(true);
  });

  it('accepts a valid Archive submission with an image', async () => {
    expect(await validate(Object.assign(new CreateArchiveStoryDto(), validStory))).toHaveLength(0);
  });

  it('accepts an Archive submission without an image', async () => {
    const { coverImagePath: _coverImagePath, ...withoutImage } = validStory;
    expect(await validate(Object.assign(new CreateArchiveStoryDto(), withoutImage))).toHaveLength(0);
  });

  it('rejects a supplied blank image path', async () => {
    expect((await validate(Object.assign(new CreateArchiveStoryDto(), { ...validStory, coverImagePath: ' ' }))).some(e => e.property === 'coverImagePath')).toBe(true);
  });

  it('accepts each supported stored Archive category', async () => {
    for (const category of ['football', 'basketball', 'baseball', 'track']) {
      expect(await validate(Object.assign(new CreateArchiveStoryDto(), { ...validStory, category }))).toHaveLength(0);
    }
  });

  it('rejects categories outside the backend contract', async () => {
    expect((await validate(Object.assign(new CreateArchiveStoryDto(), { ...validStory, category: 'rugby' }))).some(e => e.property === 'category')).toBe(true);
  });

  it('rejects general as a stored Archive category', async () => {
    expect((await validate(Object.assign(new CreateArchiveStoryDto(), { ...validStory, category: 'general' }))).some(e => e.property === 'category')).toBe(true);
  });

  it('rejects malformed category slugs', async () => {
    expect((await validate(Object.assign(new CreateArchiveStoryDto(), { ...validStory, category: 'Rugby Union' }))).some(e => e.property === 'category')).toBe(true);
  });

  it('rejects fields that could spoof author or moderation state', async () => {
    const dto = Object.assign(new UpdateArchiveStoryDto(), { authorId: '22222222-2222-4222-8222-222222222222', status: 'removed' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length).toBeGreaterThan(0);
  });

  it('rejects unsupported report target types', async () => {
    const dto = Object.assign(new CreateReportDto(), { targetType: 'event', targetId: '22222222-2222-4222-8222-222222222222', reason: 'Spam' });
    expect((await validate(dto)).some(e => e.property === 'targetType')).toBe(true);
  });

  it('rejects unsupported report review statuses', async () => {
    const dto = Object.assign(new ReviewReportDto(), { status: 'deleted' });
    expect((await validate(dto)).some(e => e.property === 'status')).toBe(true);
  });
});
