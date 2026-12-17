import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { EventsController } from './events.controller';

describe('EventsController authorization metadata', () => {
  const handlers = EventsController.prototype;

  it('keeps public event browsing unauthenticated', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, handlers.list)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, handlers.get)).toBeUndefined();
  });

  it('requires both authentication and admin role for event management', () => {
    for (const handler of [handlers.create, handlers.update, handlers.cancel]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([SupabaseAuthGuard, RolesGuard]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['admin']);
    }
  });

  it('requires authentication for member RSVP operations without requiring admin role', () => {
    for (const handler of [handlers.register, handlers.cancelRsvp, handlers.myRsvp]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([SupabaseAuthGuard]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toBeUndefined();
    }
  });
});
