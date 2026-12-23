import { HttpException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ContactService } from './contact.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('ContactService', () => {
  const admin: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@example.com',
    role: 'admin',
    accessToken: 'admin-token',
  };
  let service: ContactService;
  let db: any;

  beforeEach(() => {
    db = { admin: { rpc: jest.fn(), from: jest.fn() } };
    service = new ContactService(db as SupabaseService);
  });

  it('submits a normalized enquiry using a hash of the effective client IP', async () => {
    db.admin.rpc.mockResolvedValue({
      data: { rateLimited: false, data: { id: '22222222-2222-4222-8222-222222222222', status: 'open', created_at: '2026-12-17T12:00:00Z' } },
      error: null,
    });
    const result = await service.create({
      name: '  Ada Lovelace ', email: ' ADA@EXAMPLE.COM ', topic: ' General ', message: ' Please contact me about this. ',
    }, '127.0.0.1');
    expect(db.admin.rpc).toHaveBeenCalledWith('submit_contact_message', expect.objectContaining({
      p_name: 'Ada Lovelace',
      p_email: 'ada@example.com',
      p_topic: 'General',
      p_message: 'Please contact me about this.',
      p_ip_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    }));
    expect(result.data.status).toBe('open');
  });

  it('returns 429 when the database rate limiter rejects the request', async () => {
    db.admin.rpc.mockResolvedValue({ data: { rateLimited: true }, error: null });
    const error = await service.create({
      name: 'Ada', email: 'ada@example.com', topic: 'Help', message: 'Please help me with this issue.',
    }, '127.0.0.1').catch((caught) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
  });

  it('returns 500 when the contact submission RPC fails', async () => {
    db.admin.rpc.mockResolvedValue({ data: null, error: { message: 'database unavailable' } });
    await expect(service.create({
      name: 'Ada', email: 'ada@example.com', topic: 'Help', message: 'Please help me with this issue.',
    }, '127.0.0.1')).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('returns 500 when the contact submission RPC returns an invalid result', async () => {
    db.admin.rpc.mockResolvedValue({ data: { rateLimited: false }, error: null });
    await expect(service.create({
      name: 'Ada', email: 'ada@example.com', topic: 'Help', message: 'Please help me with this issue.',
    }, '127.0.0.1')).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('lists enquiries through the privileged server client', async () => {
    const order = jest.fn().mockResolvedValue({ data: [], error: null });
    const select = jest.fn().mockReturnValue({ order: jest.fn().mockReturnValue({ limit: order }) });
    db.admin.from.mockReturnValue({ select });
    await expect(service.list()).resolves.toEqual({ data: [] });
    expect(db.admin.from).toHaveBeenCalledWith('contact_messages');
  });

  it('returns 500 when enquiry listing fails', async () => {
    const limit = jest.fn().mockResolvedValue({ data: null, error: { message: 'database unavailable' } });
    const order = jest.fn().mockReturnValue({ limit });
    const select = jest.fn().mockReturnValue({ order });
    db.admin.from.mockReturnValue({ select });
    await expect(service.list()).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('updates status using the verified admin identity', async () => {
    db.admin.rpc.mockResolvedValue({ data: { id: '22222222-2222-4222-8222-222222222222', status: 'resolved' }, error: null });
    await service.update(admin, '22222222-2222-4222-8222-222222222222', { status: 'resolved' });
    expect(db.admin.rpc).toHaveBeenCalledWith('update_contact_message_status', expect.objectContaining({ p_admin_id: admin.id, p_status: 'resolved' }));
  });

  it('maps a database permission denial to 403', async () => {
    db.admin.rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    const error = await service.update(admin, '22222222-2222-4222-8222-222222222222', { status: 'resolved' }).catch((caught) => caught);
    expect(error.getStatus()).toBe(403);
  });

  it('maps missing enquiry to 404', async () => {
    db.admin.rpc.mockResolvedValue({ data: null, error: { code: 'P0002' } });
    await expect(service.update(admin, '22222222-2222-4222-8222-222222222222', { status: 'resolved' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns 500 for unexpected status update failures', async () => {
    db.admin.rpc.mockResolvedValue({ data: null, error: { code: '08006' } });
    await expect(service.update(admin, '22222222-2222-4222-8222-222222222222', { status: 'resolved' })).rejects.toBeInstanceOf(InternalServerErrorException);
  });
});
