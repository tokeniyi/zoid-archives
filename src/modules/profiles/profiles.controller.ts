import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ListProfilesQueryDto } from './dto/list-profiles-query.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ProfilesService } from './profiles.service';

@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Get()
  list(@Query() query: ListProfilesQueryDto) {
    return this.profilesService.listPublicProfiles(query);
  }

  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  getOwnProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.profilesService.getOwnProfile(user);
  }

  @Patch('me')
  @UseGuards(SupabaseAuthGuard)
  updateOwnProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.profilesService.updateOwnProfile(user, dto);
  }

  @Get(':profileId')
  getPublicProfile(@Param('profileId', new ParseUUIDPipe()) profileId: string) {
    return this.profilesService.findPublicProfile(profileId);
  }
}
