import { Response } from 'express';
import { SupabaseService } from '../supabase/supabase.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const supabase = {
    checkSupabaseApi: jest.fn(),
    checkDatabase: jest.fn(),
  } as unknown as SupabaseService;

  let controller: HealthController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new HealthController(supabase);
  });

  it('returns liveness without checking dependencies', () => {
    const result = controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.check).toBe('liveness');
    expect(result.service).toBe('zoid-archives-api');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(supabase.checkSupabaseApi).not.toHaveBeenCalled();
    expect(supabase.checkDatabase).not.toHaveBeenCalled();
  });

  it('reports all components healthy when both dependency checks pass', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockResolvedValue(undefined);
    (supabase.checkDatabase as jest.Mock).mockResolvedValue(undefined);
    const response = { status: jest.fn() } as unknown as Response;

    const result = await controller.getReadiness(response);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(result.status).toBe('ok');
    expect(result.checks).toEqual({
      nestjs: { status: 'ok' },
      supabase: { status: 'ok' },
      database: { status: 'ok' },
    });
  });

  it('returns 503 and identifies a failed dependency', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockRejectedValue(new Error('network error'));
    (supabase.checkDatabase as jest.Mock).mockResolvedValue(undefined);
    const response = { status: jest.fn() } as unknown as Response;

    const result = await controller.getReadiness(response);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(result.status).toBe('error');
    expect(result.checks).toEqual({
      nestjs: { status: 'ok' },
      supabase: {
        status: 'error',
        message: 'Supabase Auth API is unavailable',
      },
      database: { status: 'ok' },
    });
  });

  it('reports both dependency failures independently', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockRejectedValue(new Error('auth unavailable'));
    (supabase.checkDatabase as jest.Mock).mockRejectedValue(new Error('database unavailable'));
    const response = { status: jest.fn() } as unknown as Response;

    const result = await controller.getReadiness(response);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(result.checks.supabase.status).toBe('error');
    expect(result.checks.database.status).toBe('error');
  });
});
