import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientAddressRequest, getClientIpAddress } from '../../common/http/client-ip-address';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateContactMessageDto, UpdateContactMessageDto } from './contact.dto';
import { ContactService } from './contact.service';

@Controller()
export class ContactController {
  constructor(
    private readonly contact: ContactService,
    private readonly config: ConfigService,
  ) {}

  @Post('contact/messages')
  create(@Body() dto: CreateContactMessageDto, @Req() request: ClientAddressRequest) {
    const trustRailwayProxy = this.config.get<boolean>('TRUST_RAILWAY_PROXY', false);
    return this.contact.create(dto, getClientIpAddress(request, trustRailwayProxy));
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
