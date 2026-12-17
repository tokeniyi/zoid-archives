import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { EventsService } from './events.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('EventsService', () => {
  const admin: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@example.com',
    role: 'admin',
    accessToken: 'admin-token',
  };
  const member: AuthenticatedUser = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'member@example.com',
    role: 'member',
    accessToken: 'member-token',
  };
  const eventId = '33333333-3333-4333-8333-333333333333';
  const eventRow = {
    id: eventId,
    title: 'Track morning',
    description: 'Community track session',
    starts_at: '2027-01-10T06:30:00.000Z',
    ends_at: '2027-01-10T08:30:00.000Z',
    timezone: 'Africa/Lagos',
    location: 'Lagos',
    division: 'ZOID TRACK',
    registration_required: true,
    capacity: 10,
    registration_closes_at: null,
    image_path: null,
    status: 'published',
    created_at: '2026-12-17T12:00:00.000Z',
    updated_at: '2026-12-17T12:00:00.000Z',
  };

  let service: EventsService;
  let db: any;

  beforeEach(() => {
    db = {
      createPublicClient: jest.fn(),
      createUserClient: jest.fn(),
      admin: { rpc: jest.fn() },
    };
    service = new EventsService(db as SupabaseService);
  });

  it('calculates public RSVP availability from database counts', async () => {
    const nonRegistrationEvent = {
      ...eventRow,
      id: '44444444-4444-4444-8444-444444444444',
      registration_required: false,
      capacity: 1,
    };
    const rpc = jest.fn().mockResolvedValue({
      data: [
        { event_id: eventId, confirmed_count: '3' },
        { event_id: nonRegistrationEvent.id, confirmed_count: '0' },
      ],
      error: null,
    });
    db.createPublicClient.mockReturnValue({ rpc });

    const result = await (service as any).withAvailability([eventRow, nonRegistrationEvent]);

    expect(rpc).toHaveBeenCalledWith('get_event_availability', {
      p_event_ids: [eventId, nonRegistrationEvent.id],
    });
    expect(result[0].confirmedRsvps).toBe(3);
    expect(result[0].spotsRemaining).toBe(7);
    expect(result[1].confirmedRsvps).toBe(0);
    expect(result[1].spotsRemaining).toBeNull();
  });

  it('creates an event through the trusted RPC using the verified admin id', async () => {
    db.admin.rpc.mockResolvedValue({ data: eventRow, error: null });
    const result = await service.create(admin, {
      title: 'Track morning',
      description: 'Community track session',
      startsAt: eventRow.starts_at,
      endsAt: eventRow.ends_at,
      timezone: 'Africa/Lagos',
      location: 'Lagos',
      division: 'ZOID TRACK',
      registrationRequired: true,
      status: 'published',
    });

    expect(db.admin.rpc).toHaveBeenCalledWith('manage_event', expect.objectContaining({
      p_admin_id: admin.id,
      p_action: 'create',
      p_payload: expect.objectContaining({ registration_required: true, status: 'published' }),
    }));
    expect(result.data.registrationRequired).toBe(true);
  });

  it('rejects an invalid event schedule before calling the database', async () => {
    await expect(service.create(admin, {
      title: 'Track morning',
      description: 'Community track session',
      startsAt: '2027-01-10T08:30:00.000Z',
      endsAt: '2027-01-10T06:30:00.000Z',
      timezone: 'Africa/Lagos',
      location: 'Lagos',
      division: 'ZOID TRACK',
      registrationRequired: true,
      status: 'draft',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.admin.rpc).not.toHaveBeenCalled();
  });

  it('rejects empty event updates', async () => {
    await expect(service.update(admin, eventId, {})).rejects.toBeInstanceOf(BadRequestException);
    expect(db.admin.rpc).not.toHaveBeenCalled();
  });

  it('registers with the verified member id through the atomic database operation', async () => {
    db.admin.rpc.mockResolvedValue({
      data: { eventId, status: 'confirmed', alreadyRegistered: false },
      error: null,
    });
    await service.register(member, eventId);
    expect(db.admin.rpc).toHaveBeenCalledWith('manage_event_rsvp', {
      p_user_id: member.id,
      p_event_id: eventId,
      p_action: 'register',
    });
  });

  it('returns the existing RSVP for an idempotent duplicate registration', async () => {
    const existing = { eventId, status: 'confirmed', alreadyRegistered: true };
    db.admin.rpc.mockResolvedValue({ data: existing, error: null });
    await expect(service.register(member, eventId)).resolves.toEqual({ data: existing });
  });

  it('cancels the caller RSVP through the same serialized database operation', async () => {
    db.admin.rpc.mockResolvedValue({
      data: { eventId, status: 'cancelled', changed: true },
      error: null,
    });
    await service.cancelRsvp(member, eventId);
    expect(db.admin.rpc).toHaveBeenCalledWith('manage_event_rsvp', {
      p_user_id: member.id,
      p_event_id: eventId,
      p_action: 'cancel',
    });
  });

  it('updates registration mode and capacity together through one database transaction', async () => {
    db.admin.rpc.mockResolvedValue({ data: eventRow, error: null });
    await service.update(admin, eventId, { registrationRequired: false, capacity: 2 });
    expect(db.admin.rpc).toHaveBeenCalledWith('manage_event', expect.objectContaining({
      p_action: 'update',
      p_event_id: eventId,
      p_payload: { registration_required: false, capacity: 2 },
    }));
  });

  it('does not expose retained RSVP history as active when registration is disabled', async () => {
    jest.spyOn(service, 'get').mockResolvedValue({
      data: { registrationRequired: false },
    } as any);
    await expect(service.myRsvp(member, eventId)).resolves.toEqual({ data: null });
    expect(db.createUserClient).not.toHaveBeenCalled();
  });

  it('maps non-registration events to the stable 409 conflict', async () => {
    db.admin.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'REGISTRATION_NOT_REQUIRED' },
    });
    const error = await service.register(member, eventId).catch((caught) => caught);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getStatus()).toBe(409);
    expect((error as ConflictException).getResponse()).toMatchObject({
      statusCode: 409,
      message: 'REGISTRATION_NOT_REQUIRED',
    });
  });

  it('maps full-capacity errors to a conflict rather than a generic server error', async () => {
    db.admin.rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'EVENT_FULL' },
    });
    await expect(service.register(member, eventId)).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an admin operation if the database reports a non-admin actor', async () => {
    db.admin.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'insufficient privilege' },
    });
    await expect(service.create(member, {
      title: 'Track morning',
      description: 'Community track session',
      startsAt: eventRow.starts_at,
      endsAt: eventRow.ends_at,
      timezone: 'Africa/Lagos',
      location: 'Lagos',
      division: 'ZOID TRACK',
      registrationRequired: true,
      status: 'draft',
    })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
