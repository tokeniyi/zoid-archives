import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

describe('ReportsService', () => {
  const user: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'member@example.com',
    role: 'member',
    accessToken: 'token',
  };
  const targetId = '22222222-2222-4222-8222-222222222222';
  const reportId = '33333333-3333-4333-8333-333333333333';

  let service: ReportsService;
  let db: any;

  beforeEach(() => {
    db = {
      createPublicClient: jest.fn(),
      createUserClient: jest.fn(),
      admin: { rpc: jest.fn() },
    };
    service = new ReportsService(db as SupabaseService);
  });

  function mockTargetLookup(result: { data: unknown; error: unknown }) {
    const maybeSingle = jest.fn().mockResolvedValue(result);
    const is = jest.fn().mockReturnValue({ maybeSingle });
    const eqStatus = jest.fn().mockReturnValue({ is });
    const eqId = jest.fn().mockReturnValue({ eq: eqStatus });
    const select = jest.fn().mockReturnValue({ eq: eqId });
    const fromTarget = jest.fn().mockReturnValue({ select });
    db.createPublicClient.mockReturnValue({ from: fromTarget });
    return { fromTarget, select, eqId, eqStatus, is, maybeSingle };
  }

  it('creates a report using the verified reporter and the database-generated ID', async () => {
    const single = jest.fn().mockResolvedValue({ data: { id: reportId }, error: null });
    const selectInserted = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select: selectInserted });
    const fromReports = jest.fn().mockReturnValue({ insert });
    db.createUserClient.mockReturnValue({ from: fromReports });
    const lookup = mockTargetLookup({ data: { id: targetId }, error: null });

    const result = await service.create(user, {
      targetType: 'post',
      targetId,
      reason: ' Spam ',
      details: '  Repeated content  ',
    });

    expect(lookup.fromTarget).toHaveBeenCalledWith('posts');
    expect(lookup.select).toHaveBeenCalledWith('id');
    expect(lookup.eqId).toHaveBeenCalledWith('id', targetId);
    expect(lookup.eqStatus).toHaveBeenCalledWith('status', 'published');
    expect(lookup.is).toHaveBeenCalledWith('deleted_at', null);
    expect(fromReports).toHaveBeenCalledWith('content_reports');
    expect(insert).toHaveBeenCalledWith({
      reporter_id: user.id,
      target_type: 'post',
      target_id: targetId,
      reason: 'Spam',
      details: 'Repeated content',
    });
    expect(selectInserted).toHaveBeenCalledWith('id');
    expect(result).toEqual({
      data: { id: reportId, targetType: 'post', targetId, status: 'open' },
    });
  });

  it('rejects a missing or non-published target without inserting a report', async () => {
    mockTargetLookup({ data: null, error: null });
    const fromReports = jest.fn();
    db.createUserClient.mockReturnValue({ from: fromReports });

    await expect(service.create(user, {
      targetType: 'archive_story',
      targetId,
      reason: 'Spam',
    })).rejects.toBeInstanceOf(NotFoundException);

    expect(fromReports).not.toHaveBeenCalled();
  });

  it('surfaces target lookup failures without inserting a report', async () => {
    mockTargetLookup({ data: null, error: { message: 'database unavailable' } });
    const fromReports = jest.fn();
    db.createUserClient.mockReturnValue({ from: fromReports });

    await expect(service.create(user, {
      targetType: 'post',
      targetId,
      reason: 'Spam',
    })).rejects.toBeInstanceOf(BadRequestException);

    expect(fromReports).not.toHaveBeenCalled();
  });

  it('returns an error when the report insert fails', async () => {
    const single = jest.fn().mockResolvedValue({ data: null, error: { code: '42501' } });
    const selectInserted = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select: selectInserted });
    db.createUserClient.mockReturnValue({
      from: jest.fn().mockReturnValue({ insert }),
    });
    mockTargetLookup({ data: { id: targetId }, error: null });

    await expect(service.create(user, {
      targetType: 'post',
      targetId,
      reason: 'Spam',
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unsupported moderation target before using the privileged client', async () => {
    await expect(service.moderate(
      user,
      'other',
      targetId,
      { reason: 'Policy violation' },
      'remove',
    )).rejects.toThrow();
    expect(db.admin.rpc).not.toHaveBeenCalled();
  });
});
