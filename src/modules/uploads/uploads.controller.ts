import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateUploadSignatureDto } from './uploads.dto';
import { UploadsService } from './uploads.service';

@Controller('uploads')
@UseGuards(SupabaseAuthGuard)
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post('sign')
  sign(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUploadSignatureDto) {
    return this.uploads.sign(user, dto);
  }
}
