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

  it('rejects general as a stored post category', async () => {
    const dto = Object.assign(new CreatePostDto(), { content: 'A community update', category: 'general' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'category')).toBe(true);
  });

  it('rejects fields that are not part of the post update contract', async () => {
    const dto = Object.assign(new UpdatePostDto(), { role: 'admin' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'role')).toBe(true);
  });

  it('rejects an empty comment', async () => {
    const dto = Object.assign(new CreatePostCommentDto(), { content: '' });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).some((error) => error.property === 'content')).toBe(true);
  });
});
