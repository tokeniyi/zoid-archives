import { createHash } from 'crypto';
import { HttpException, HttpStatus, Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateContactMessageDto, UpdateContactMessageDto } from './contact.dto';

@Injectable()
export class ContactService {
  constructor(private readonly db: SupabaseService) {}

  async create(dto: CreateContactMessageDto, clientIpAddress: string) {
    const ipHash = createHash('sha256').update(clientIpAddress || 'unknown').digest('hex');
    const { data, error } = await this.db.admin.rpc('submit_contact_message', {
      p_ip_hash: ipHash,
      p_name: dto.name.trim(),
      p_email: dto.email.trim().toLowerCase(),
      p_topic: dto.topic.trim(),
      p_message: dto.message.trim(),
    });

    if (error) throw new InternalServerErrorException('Unable to submit contact message.');
    if (data?.rateLimited === true) {
      throw new HttpException('Too many contact submissions. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!data?.data?.id) throw new InternalServerErrorException('Contact submission returned an invalid result.');
    return { data: { id: data.data.id, status: data.data.status, createdAt: data.data.created_at } };
  }

  async list() {
    const { data, error } = await this.db.admin.from('contact_messages')
      .select('id,name,email,topic,message,status,created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new InternalServerErrorException('Unable to retrieve contact messages.');
    return { data: data ?? [] };
  }

  async update(user: AuthenticatedUser, messageId: string, dto: UpdateContactMessageDto) {
    const { data, error } = await this.db.admin.rpc('update_contact_message_status', {
      p_admin_id: user.id,
      p_message_id: messageId,
      p_status: dto.status,
    });
    if (error) {
      if (error.code === 'P0002') throw new NotFoundException('Contact message not found.');
      if (error.code === '42501') throw new HttpException('You do not have permission to update contact messages.', HttpStatus.FORBIDDEN);
      throw new InternalServerErrorException('Unable to update contact message.');
    }
    return { data };
  }
}
