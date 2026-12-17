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
});
