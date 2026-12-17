import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateEventDto, ListEventsQueryDto, UpdateEventDto } from './events.dto';

const EVENT_FIELDS = 'id,title,description,starts_at,ends_at,timezone,location,division,registration_required,capacity,registration_closes_at,image_path,status,created_at,updated_at';

@Injectable()
export class EventsService {
  constructor(private readonly db: SupabaseService) {}

  async list(query: ListEventsQueryDto) {
    const limit = query.limit ?? 20;
    let builder = this.db.createPublicClient().from('events')
      .select(EVENT_FIELDS)
      .eq('status', 'published')
      .order('starts_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit + 1);

    if (query.cursor) {
      const cursor = this.decodeCursor(query.cursor);
      builder = builder.or(`starts_at.gt.${cursor.startsAt},and(starts_at.eq.${cursor.startsAt},id.gt.${cursor.id})`);
    }

    const { data, error } = await builder;
    if (error) throw new BadRequestException('Unable to retrieve events.');
    const rows = data ?? [];
    const page = rows.slice(0, limit);
    const enriched = await this.withAvailability(page);
    const last = page.at(-1);

    return {
      data: enriched,
      pagination: {
        limit,
        nextCursor: rows.length > limit && last
          ? this.encodeCursor(last.starts_at, last.id)
          : null,
      },
    };
  }

  async get(eventId: string) {
    const { data, error } = await this.db.createPublicClient().from('events')
      .select(EVENT_FIELDS)
      .eq('id', eventId)
      .eq('status', 'published')
      .maybeSingle();

    if (error) throw new BadRequestException('Unable to retrieve event.');
    if (!data) throw new NotFoundException('Event not found.');
    return { data: (await this.withAvailability([data]))[0] };
  }

  async create(user: AuthenticatedUser, dto: CreateEventDto) {
    this.validateSchedule(dto.startsAt, dto.endsAt, dto.registrationClosesAt, dto.registrationRequired !== false);
    const payload = this.toDatabasePayload(dto);
    const { data, error } = await this.db.admin.rpc('manage_event', {
      p_admin_id: user.id,
      p_action: 'create',
      p_event_id: null,
      p_payload: payload,
    });
    if (error) this.throwDatabaseError(error);
    return { data: this.mapEvent(data) };
  }

  async update(user: AuthenticatedUser, eventId: string, dto: UpdateEventDto) {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('At least one event field must be supplied.');
    }
    if (dto.startsAt && dto.endsAt) {
      this.validateSchedule(dto.startsAt, dto.endsAt);
    }
    const { data, error } = await this.db.admin.rpc('manage_event', {
      p_admin_id: user.id,
      p_action: 'update',
      p_event_id: eventId,
      p_payload: this.toDatabasePayload(dto),
    });
    if (error) this.throwDatabaseError(error);
    return { data: this.mapEvent(data) };
  }

  async cancel(user: AuthenticatedUser, eventId: string) {
    const { data, error } = await this.db.admin.rpc('manage_event', {
      p_admin_id: user.id,
      p_action: 'cancel',
      p_event_id: eventId,
      p_payload: {},
    });
    if (error) this.throwDatabaseError(error);
    return { data: this.mapEvent(data) };
  }

  async register(user: AuthenticatedUser, eventId: string) {
    const { data, error } = await this.db.admin.rpc('manage_event_rsvp', {
      p_user_id: user.id,
      p_event_id: eventId,
      p_action: 'register',
    });
    if (error) this.throwDatabaseError(error);
    return { data };
  }

  async cancelRsvp(user: AuthenticatedUser, eventId: string) {
    const { data, error } = await this.db.admin.rpc('manage_event_rsvp', {
      p_user_id: user.id,
      p_event_id: eventId,
      p_action: 'cancel',
    });
    if (error) this.throwDatabaseError(error);
    return { data };
  }

  async myRsvp(user: AuthenticatedUser, eventId: string) {
    const event = await this.get(eventId);
    if (!event.data.registrationRequired) return { data: null };
    const { data, error } = await this.db.createUserClient(user.accessToken)
      .from('event_rsvps')
      .select('event_id,user_id,status,created_at,updated_at')
      .eq('event_id', eventId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) throw new BadRequestException('Unable to retrieve your RSVP.');
    return { data: data ? {
      eventId: data.event_id,
      userId: data.user_id,
      status: data.status,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    } : null };
  }

  private async withAvailability(rows: any[]) {
    if (!rows.length) return [];
    const { data, error } = await this.db.createPublicClient().rpc('get_event_availability', {
      p_event_ids: rows.map((row) => row.id),
    });
    if (error) throw new BadRequestException('Unable to retrieve event availability.');
    const counts = new Map<string, number>(
      (data ?? []).map((row: any): [string, number] => [row.event_id, Number(row.confirmed_count)]),
    );
    return rows.map((row) => {
      const confirmedRsvps = counts.get(row.id) ?? 0;
      return {
        ...this.mapEvent(row),
        confirmedRsvps,
        spotsRemaining: !row.registration_required || row.capacity === null ? null : Math.max(0, row.capacity - confirmedRsvps),
      };
    });
  }

  private mapEvent(row: any) {
    if (!row || typeof row !== 'object') throw new BadRequestException('The event operation returned an invalid result.');
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      timezone: row.timezone,
      location: row.location,
      division: row.division,
      registrationRequired: row.registration_required,
      capacity: row.capacity,
      registrationClosesAt: row.registration_closes_at,
      imagePath: row.image_path,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toDatabasePayload(dto: CreateEventDto | UpdateEventDto) {
    const fields: Record<string, string> = {
      title: 'title',
      description: 'description',
      startsAt: 'starts_at',
      endsAt: 'ends_at',
      timezone: 'timezone',
      location: 'location',
      division: 'division',
      registrationRequired: 'registration_required',
      capacity: 'capacity',
      registrationClosesAt: 'registration_closes_at',
      imagePath: 'image_path',
      status: 'status',
    };
    const payload: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(fields)) {
      if (Object.prototype.hasOwnProperty.call(dto, key)) {
        payload[column] = (dto as any)[key] ?? null;
      }
    }
    return payload;
  }

  private validateSchedule(startsAt: string, endsAt: string, deadline?: string | null, registrationRequired = true) {
    if (Date.parse(startsAt) >= Date.parse(endsAt)) {
      throw new BadRequestException('Event end time must be later than its start time.');
    }
    this.validateDeadline(deadline, startsAt, registrationRequired);
  }

  private validateDeadline(deadline?: string | null, startsAt?: string, registrationRequired = true) {
    if (registrationRequired && deadline && startsAt && Date.parse(deadline) > Date.parse(startsAt)) {
      throw new BadRequestException('Registration must close at or before the event start time.');
    }
  }

  private throwDatabaseError(error: { code?: string; message?: string }): never {
    const message = error.message ?? '';
    if (message.includes('REGISTRATION_NOT_REQUIRED')) {
      throw new ConflictException('REGISTRATION_NOT_REQUIRED');
    }
    if (message.includes('EVENT_FULL')) throw new ConflictException('EVENT_FULL');
    if (message.includes('REGISTRATION_CLOSED')) throw new ConflictException('REGISTRATION_CLOSED');
    if (message.includes('EVENT_NOT_AVAILABLE')) throw new ConflictException('EVENT_NOT_AVAILABLE');
    if (message.includes('CAPACITY_BELOW_CONFIRMED_RSVPS')) throw new ConflictException('CAPACITY_BELOW_CONFIRMED_RSVPS');
    if (error.code === 'P0002') throw new NotFoundException('Event not found.');
    if (error.code === '42501') throw new ForbiddenException('You do not have permission to manage this event.');
    if (error.code === '23514' || error.code === '22023') {
      throw new BadRequestException('Event data violates a database constraint.');
    }
    throw new BadRequestException('Unable to complete the event operation.');
  }

  private encodeCursor(startsAt: string, id: string) {
    return Buffer.from(JSON.stringify({ startsAt, id })).toString('base64url');
  }

  private decodeCursor(value: string): { startsAt: string; id: string } {
    try {
      const decoded = JSON.parse(Buffer.from(value, 'base64url').toString());
      if (
        typeof decoded.startsAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(decoded.startsAt) ||
        Number.isNaN(Date.parse(decoded.startsAt)) ||
        typeof decoded.id !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(decoded.id)
      ) throw new Error();
      return decoded;
    } catch {
      throw new BadRequestException('The event pagination cursor is invalid.');
    }
  }
}
