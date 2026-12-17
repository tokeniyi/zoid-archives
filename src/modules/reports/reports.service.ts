import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateReportDto, ModerateContentDto, ReviewReportDto } from './reports.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly db: SupabaseService) {}

  async create(user: AuthenticatedUser, dto: CreateReportDto) {
    const table = dto.targetType === 'post' ? 'posts' : 'archive_stories';
    const { data: target, error: lookupError } = await this.db.createPublicClient()
      .from(table)
      .select('id')
      .eq('id', dto.targetId)
      .eq('status', 'published')
      .is('deleted_at', null)
      .maybeSingle();

    if (lookupError) throw new BadRequestException('Unable to verify report target.');
    if (!target) throw new NotFoundException('Report target not found.');

    // Let PostgreSQL generate the report ID: authenticated INSERT grants intentionally
    // exclude the id column, and the response must use the ID actually persisted.
    const { data: report, error } = await this.db.createUserClient(user.accessToken)
      .from('content_reports')
      .insert({
        reporter_id: user.id,
        target_type: dto.targetType,
        target_id: dto.targetId,
        reason: dto.reason.trim(),
        details: dto.details?.trim() ?? null,
      })
      .select('id')
      .single();

    if (error || !report) throw new BadRequestException('Unable to submit content report.');
    return {
      data: {
        id: report.id,
        targetType: dto.targetType,
        targetId: dto.targetId,
        status: 'open',
      },
    };
  }

  async list() {
    const { data, error } = await this.db.admin.from('content_reports')
      .select('id,reporter_id,target_type,target_id,reason,details,status,reviewed_by,reviewed_at,resolution_note,created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new BadRequestException('Unable to retrieve content reports.');
    return { data: data ?? [] };
  }

  async review(user: AuthenticatedUser, id: string, dto: ReviewReportDto) {
    const { data, error } = await this.db.admin.rpc('review_content_report', {
      p_admin_id: user.id,
      p_report_id: id,
      p_status: dto.status,
      p_resolution_note: dto.resolutionNote?.trim() ?? null,
    });
    if (error) {
      if (error.code === 'P0002') throw new NotFoundException('Report not found.');
      throw new BadRequestException('Unable to review content report.');
    }
    return { data };
  }

  async moderate(
    user: AuthenticatedUser,
    type: string,
    id: string,
    dto: ModerateContentDto,
    action: 'remove' | 'restore',
  ) {
    if (!['post', 'archive_story'].includes(type)) {
      throw new BadRequestException('Unsupported content type.');
    }
    const { data, error } = await this.db.admin.rpc('moderate_content', {
      p_admin_id: user.id,
      p_target_type: type,
      p_target_id: id,
      p_action: action,
      p_reason: dto.reason.trim(),
    });
    if (error) {
      if (error.code === 'P0002') throw new NotFoundException('Content not found or not restorable.');
      throw new BadRequestException('Unable to moderate content.');
    }
    return { data };
  }
}
