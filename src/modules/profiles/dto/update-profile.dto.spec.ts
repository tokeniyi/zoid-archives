import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { normalizeFavoriteSports, PROFILE_SPORTS, UpdateProfileDto } from './update-profile.dto';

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

  it('accepts every supported favourite sport', async () => {
    const dto = plainToInstance(UpdateProfileDto, { favoriteSports: [...PROFILE_SPORTS] });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('accepts an empty favourite-sports list (clears preferences)', async () => {
    const dto = plainToInstance(UpdateProfileDto, { favoriteSports: [] });
    await expect(validate(dto, { whitelist: true, forbidNonWhitelisted: true })).resolves.toHaveLength(0);
  });

  it('rejects a sport outside the supported list', async () => {
    const dto = plainToInstance(UpdateProfileDto, { favoriteSports: ['Football', 'Quidditch'] });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.some((error) => error.property === 'favoriteSports')).toBe(true);
  });

  it('rejects non-canonical casing at the DTO boundary', async () => {
    const dto = plainToInstance(UpdateProfileDto, { favoriteSports: ['football'] });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.some((error) => error.property === 'favoriteSports')).toBe(true);
  });

  it('rejects more sports than the supported list', async () => {
    const dto = plainToInstance(UpdateProfileDto, {
      favoriteSports: [...PROFILE_SPORTS, 'Football'],
    });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.some((error) => error.property === 'favoriteSports')).toBe(true);
  });

  it('rejects a non-array favourite-sports value', async () => {
    const dto = plainToInstance(UpdateProfileDto, { favoriteSports: 'Football' });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.some((error) => error.property === 'favoriteSports')).toBe(true);
  });
});

describe('normalizeFavoriteSports', () => {
  it('canonicalizes casing and whitespace and de-duplicates', () => {
    expect(normalizeFavoriteSports([' football ', 'FOOTBALL', 'Table   Tennis', 'Tennis'])).toEqual([
      'Football',
      'Table Tennis',
      'Tennis',
    ]);
  });

  it('drops unknown entries and non-strings', () => {
    expect(normalizeFavoriteSports(['Quidditch', 42, null, 'Rugby'])).toEqual(['Rugby']);
  });

  it('returns an empty list for missing or non-array values', () => {
    expect(normalizeFavoriteSports(undefined)).toEqual([]);
    expect(normalizeFavoriteSports(null)).toEqual([]);
    expect(normalizeFavoriteSports('Football')).toEqual([]);
  });
});
