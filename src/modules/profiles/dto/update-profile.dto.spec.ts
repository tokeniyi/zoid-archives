import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto';

describe('UpdateProfileDto', () => {
  it('accepts supported editable fields', async () => {
    const dto = plainToInstance(UpdateProfileDto, {
      username: 'zoid_member',
      displayName: 'Zoid Member',
      bio: 'Community member',
    });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('rejects attempts to change protected role or verification fields', async () => {
    const dto = plainToInstance(UpdateProfileDto, {
      displayName: 'Zoid Member',
      role: 'admin',
      isVerified: true,
    });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.map((error) => error.property)).toEqual(expect.arrayContaining(['role', 'isVerified']));
  });

  it('rejects invalid usernames', async () => {
    const dto = plainToInstance(UpdateProfileDto, { username: 'x!' });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'username')).toBe(true);
  });

  it('accepts a preset cover and an uploaded cover URL', async () => {
    const preset = plainToInstance(UpdateProfileDto, {
      cover: 'linear-gradient(135deg,#d92626,#800707)',
    });
    await expect(validate(preset, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);

    const uploaded = plainToInstance(UpdateProfileDto, {
      cover: 'https://supabase.example/storage/v1/object/public/zoid-media/covers/user-1/cover.png',
    });
    await expect(validate(uploaded, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('accepts an empty cover to clear the profile cover', async () => {
    const dto = plainToInstance(UpdateProfileDto, { cover: '' });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('accepts an empty avatarUrl to remove the avatar', async () => {
    const dto = plainToInstance(UpdateProfileDto, { avatarUrl: '' });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('still rejects a non-URL avatarUrl', async () => {
    const dto = plainToInstance(UpdateProfileDto, { avatarUrl: 'not a url' });
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'avatarUrl')).toBe(true);
  });
});
