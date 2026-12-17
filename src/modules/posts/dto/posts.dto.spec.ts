import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreatePostDto } from './create-post.dto';
import { UpdatePostDto } from './update-post.dto';
import { CreatePostCommentDto } from './create-post-comment.dto';

describe('Community DTO validation', () => {
  it('accepts a valid post with a stored sport category', async () => {
    const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category: 'football' });
    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });

  it('accepts each supported stored Community category', async () => {
    for (const category of ['football', 'basketball', 'baseball', 'track']) {
      const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category });
      expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
    }
  });

  it('rejects categories outside the backend contract', async () => {
    const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category: 'rugby' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'category')).toBe(true);
  });

  it('rejects general as a stored Community category', async () => {
    const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category: 'general' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'category')).toBe(true);
  });

  it('rejects malformed category slugs', async () => {
    const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category: 'Rugby Union' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'category')).toBe(true);
  });

  it('rejects fields that are not part of the post update contract', async () => {
    const dto = Object.assign(new UpdatePostDto(), { role: 'admin' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'role')).toBe(true);
  });

  it.each(['content', 'category', 'hashtags', 'imagePath'])('rejects null for optional update field %s', async (field) => {
    const dto = Object.assign(new UpdatePostDto(), { [field]: null });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.some((error) => error.property === field)).toBe(true);
  });

  it('accepts an update with no optional fields supplied at DTO-validation time', async () => {
    expect(await validate(new UpdatePostDto(), { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });

  it('rejects an empty comment', async () => {
    const dto = Object.assign(new CreatePostCommentDto(), { content: '' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'content')).toBe(true);
  });
});
