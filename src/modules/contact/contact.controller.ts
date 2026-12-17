import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateContactMessageDto, UpdateContactMessageDto } from './contact.dto';
import { ContactService } from './contact.service';

@Controller()
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Post('contact/messages')
  create(@Body() dto: CreateContactMessageDto, @Req() request: Request) {
    // Use the connection peer address; do not trust caller-controlled X-Forwarded-For.
    return this.contact.create(dto, request.socket.remoteAddress ?? 'unknown');
  }

  @Get('admin/contact/messages')
  @UseGuards(SupabaseAuthGuard, RolesGuard)
  @Roles('admin')
  list() {
    return this.contact.list();
  }

  @Patch('admin/contact/messages/:messageId')
  @UseGuards(SupabaseAuthGuard, RolesGuard)
  @Roles('admin')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: UpdateContactMessageDto,
  ) {
    return this.contact.update(user, messageId, dto);
  }
}
