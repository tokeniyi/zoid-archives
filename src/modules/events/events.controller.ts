import {
  Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put,
  Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateEventDto, ListEventsQueryDto, UpdateEventDto } from './events.dto';
import { EventsService } from './events.service';

@Controller()
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('events')
  list(@Query() query: ListEventsQueryDto) {
    return this.events.list(query);
  }

  @Get('events/:eventId')
  get(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.events.get(eventId);
  }

  @Post('admin/events')
  @UseGuards(SupabaseAuthGuard, RolesGuard)
  @Roles('admin')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateEventDto) {
    return this.events.create(user, dto);
  }

  @Patch('admin/events/:eventId')
  @UseGuards(SupabaseAuthGuard, RolesGuard)
  @Roles('admin')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.events.update(user, eventId, dto);
  }

  @Delete('admin/events/:eventId')
  @UseGuards(SupabaseAuthGuard, RolesGuard)
  @Roles('admin')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.events.cancel(user, eventId);
  }

  @Put('events/:eventId/rsvp')
  @UseGuards(SupabaseAuthGuard)
  register(@CurrentUser() user: AuthenticatedUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.events.register(user, eventId);
  }

  @Delete('events/:eventId/rsvp')
  @UseGuards(SupabaseAuthGuard)
  cancelRsvp(@CurrentUser() user: AuthenticatedUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.events.cancelRsvp(user, eventId);
  }

  @Get('events/:eventId/rsvp/me')
  @UseGuards(SupabaseAuthGuard)
  myRsvp(@CurrentUser() user: AuthenticatedUser, @Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.events.myRsvp(user, eventId);
  }
}
