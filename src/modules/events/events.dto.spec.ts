import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEventDto, UpdateEventDto } from './events.dto';

describe('Events DTO validation', () => {
  const valid = {
    title: 'Community track morning',
    description: 'An open community track session for members.',
    startsAt: '2027-01-10T06:30:00.000Z',
    endsAt: '2027-01-10T08:30:00.000Z',
    timezone: 'Africa/Lagos',
    location: 'Lagos',
    division: 'ZOID TRACK',
  };

  it('accepts valid event data and defaults registration to required', async () => {
    const dto = Object.assign(new CreateEventDto(), valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.registrationRequired).toBe(true);
    expect(dto.status).toBe('draft');
  });

  it('accepts a non-registration event and an optional capacity/deadline', async () => {
    const dto = Object.assign(new CreateEventDto(), {
      ...valid,
      registrationRequired: false,
      capacity: 0,
      registrationClosesAt: '2027-01-10T09:30:00.000Z',
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('requires UTC timestamps with a Z suffix', async () => {
    const dto = Object.assign(new CreateEventDto(), {
      ...valid,
      startsAt: '2027-01-10T06:30:00+01:00',
    });
    expect((await validate(dto)).some((error) => error.property === 'startsAt')).toBe(true);
  });

  it('rejects unsupported divisions and negative capacity', async () => {
    const divisionErrors = await validate(Object.assign(new CreateEventDto(), { ...valid, division: 'ZOID COURT SPORTS' }));
    const capacityErrors = await validate(Object.assign(new CreateEventDto(), { ...valid, capacity: -1 }));
    expect(divisionErrors.some((error) => error.property === 'division')).toBe(true);
    expect(capacityErrors.some((error) => error.property === 'capacity')).toBe(true);
  });

  it('rejects client-supplied audit and ownership fields', async () => {
    const dto = Object.assign(new CreateEventDto(), {
      ...valid,
      createdBy: '11111111-1111-4111-8111-111111111111',
      id: '22222222-2222-4222-8222-222222222222',
    });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length).toBeGreaterThan(0);
  });

  it('rejects a blank capacity instead of coercing it to zero', async () => {
    const dto = plainToInstance(UpdateEventDto, { capacity: '' });
    expect((await validate(dto)).some((error) => error.property === 'capacity')).toBe(true);
  });

  it('preserves null capacity so an admin can remove the RSVP limit', async () => {
    const dto = plainToInstance(UpdateEventDto, { capacity: null });
    expect(dto.capacity).toBeNull();
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects invalid status values in updates', async () => {
    const dto = Object.assign(new UpdateEventDto(), { status: 'deleted' });
    expect((await validate(dto)).some((error) => error.property === 'status')).toBe(true);
  });
});
