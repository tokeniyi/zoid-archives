import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateReportDto, ModerateContentDto, ReviewReportDto } from './reports.dto';
import { ReportsService } from './reports.service';
@Controller()
@UseGuards(SupabaseAuthGuard)
export class ReportsController {
  constructor(private readonly service: ReportsService) {}
  @Post('reports') create(@CurrentUser() u:AuthenticatedUser,@Body() d:CreateReportDto){return this.service.create(u,d);}
  @Get('admin/reports') @UseGuards(RolesGuard) @Roles('admin') list(){return this.service.list();}
  @Patch('admin/reports/:id') @UseGuards(RolesGuard) @Roles('admin')
  review(@CurrentUser() u:AuthenticatedUser,@Param('id',ParseUUIDPipe) id:string,@Body() d:ReviewReportDto){return this.service.review(u,id,d);}
  @Post('admin/content/:type/:id/remove') @UseGuards(RolesGuard) @Roles('admin')
  remove(@CurrentUser() u:AuthenticatedUser,@Param('type') type:string,@Param('id',ParseUUIDPipe) id:string,@Body() d:ModerateContentDto){return this.service.moderate(u,type,id,d,'remove');}
  @Post('admin/content/:type/:id/restore') @UseGuards(RolesGuard) @Roles('admin')
  restore(@CurrentUser() u:AuthenticatedUser,@Param('type') type:string,@Param('id',ParseUUIDPipe) id:string,@Body() d:ModerateContentDto){return this.service.moderate(u,type,id,d,'restore');}
}
