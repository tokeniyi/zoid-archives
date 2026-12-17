import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateReportDto, ModerateContentDto, ReviewReportDto } from './reports.dto';
@Injectable()
export class ReportsService {
  constructor(private readonly db:SupabaseService){}
  async create(u:AuthenticatedUser,d:CreateReportDto){const table=d.targetType==='post'?'posts':'archive_stories';
    const {data:target,error:lookupError}=await this.db.createPublicClient().from(table).select('id').eq('id',d.targetId).eq('status','published').is('deleted_at',null).maybeSingle();
    if(lookupError)throw new BadRequestException('Unable to verify report target.');if(!target)throw new NotFoundException('Report target not found.');
    const reportId=randomUUID();const {error}=await this.db.createUserClient(u.accessToken).from('content_reports').insert({id:reportId,reporter_id:u.id,target_type:d.targetType,target_id:d.targetId,reason:d.reason.trim(),details:d.details?.trim()??null});
    if(error)throw new BadRequestException('Unable to submit content report.');
    return {data:{id:reportId,targetType:d.targetType,targetId:d.targetId,status:'open'}};}
  async list(){const {data,error}=await this.db.admin.from('content_reports').select('id,reporter_id,target_type,target_id,reason,details,status,reviewed_by,reviewed_at,resolution_note,created_at').order('created_at',{ascending:false}).limit(100);
    if(error)throw new BadRequestException('Unable to retrieve content reports.');return {data:data??[]};}
  async review(u:AuthenticatedUser,id:string,d:ReviewReportDto){const {data,error}=await this.db.admin.rpc('review_content_report',{p_admin_id:u.id,p_report_id:id,p_status:d.status,p_resolution_note:d.resolutionNote?.trim()??null});
    if(error){if(error.code==='P0002')throw new NotFoundException('Report not found.');throw new BadRequestException('Unable to review content report.');}return {data};}
  async moderate(u:AuthenticatedUser,type:string,id:string,d:ModerateContentDto,action:'remove'|'restore'){if(!['post','archive_story'].includes(type))throw new BadRequestException('Unsupported content type.');
    const {data,error}=await this.db.admin.rpc('moderate_content',{p_admin_id:u.id,p_target_type:type,p_target_id:id,p_action:action,p_reason:d.reason.trim()});
    if(error){if(error.code==='P0002')throw new NotFoundException('Content not found or not restorable.');throw new BadRequestException('Unable to moderate content.');}return {data};}
}
