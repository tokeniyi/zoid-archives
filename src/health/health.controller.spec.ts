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
    const response = { statusCode: 200 };

    const result = await controller.getReadiness(response);

    expect(response.statusCode).toBe(200);
    expect(result.status).toBe('ok');
    expect(result.checks).toEqual({
      nestjs: { status: 'ok' },
      supabase: { status: 'ok' },
      database: { status: 'ok' },
    });
  });

  it('reports an Auth API failure independently from a healthy database', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockRejectedValue(
      new Error('private upstream detail'),
    );
    (supabase.checkDatabase as jest.Mock).mockResolvedValue(undefined);
    const response = { statusCode: 200 };

    const result = await controller.getReadiness(response);

    expect(response.statusCode).toBe(503);
    expect(result.status).toBe('error');
    expect(result.checks).toEqual({
      nestjs: { status: 'ok' },
      supabase: {
        status: 'error',
        message: 'Supabase Auth API is unavailable',
      },
      database: { status: 'ok' },
    });
    expect(JSON.stringify(result)).not.toContain('private upstream detail');
  });

  it('reports a database failure independently from a healthy Auth API', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockResolvedValue(undefined);
    (supabase.checkDatabase as jest.Mock).mockRejectedValue(
      new Error('private database detail'),
    );
    const response = { statusCode: 200 };

    const result = await controller.getReadiness(response);

    expect(response.statusCode).toBe(503);
    expect(result.checks.supabase.status).toBe('ok');
    expect(result.checks.database.status).toBe('error');
    expect(JSON.stringify(result)).not.toContain('private database detail');
  });

  it('reports both dependency failures independently', async () => {
    (supabase.checkSupabaseApi as jest.Mock).mockRejectedValue(
      new Error('auth unavailable'),
    );
    (supabase.checkDatabase as jest.Mock).mockRejectedValue(
      new Error('database unavailable'),
    );
    const response = { statusCode: 200 };

    const result = await controller.getReadiness(response);

    expect(response.statusCode).toBe(503);
    expect(result.checks.supabase.status).toBe('error');
    expect(result.checks.database.status).toBe('error');
  });
});
