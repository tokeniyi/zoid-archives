import { ConfigService } from '@nestjs/config';
import { SupabaseClientFactory } from './supabase-client.factory';
import { SupabaseService } from './supabase.service';

describe('SupabaseService', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch> | undefined;

  afterEach(() => {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
  });

  it('checks Auth and Data API endpoints on the selected cloud project', async () => {
    const values: Record<string, string> = {
      SUPABASE_TARGET: 'cloud',
      SUPABASE_URL: 'https://project-ref.supabase.co/',
      SUPABASE_ANON_KEY: 'cloud-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'cloud-service-role-key',
    };
    const config = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const service = new SupabaseService(config, new SupabaseClientFactory());
    service.onModuleInit();

    fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    await service.checkSupabaseApi();
    await service.checkDatabase();

    if (!fetchSpy) throw new Error('The fetch spy was not initialized.');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const authCall = fetchSpy.mock.calls[0];
    const databaseCall = fetchSpy.mock.calls[1];

    expect(String(authCall[0])).toBe(
      'https://project-ref.supabase.co/auth/v1/health',
    );
    expect(new Headers(authCall[1]?.headers).get('apikey')).toBe(
      'cloud-anon-key',
    );

    expect(String(databaseCall[0])).toBe(
      'https://project-ref.supabase.co/rest/v1/',
    );
    expect(new Headers(databaseCall[1]?.headers).get('apikey')).toBe(
      'cloud-service-role-key',
    );
    expect(new Headers(databaseCall[1]?.headers).get('authorization')).toBe(
      'Bearer cloud-service-role-key',
    );
  });

  it('rejects incomplete connection configuration during initialization', () => {
    const config = {
      get: jest.fn((key: string) =>
        key === 'SUPABASE_TARGET' ? 'local' : undefined,
      ),
    } as unknown as ConfigService;
    const service = new SupabaseService(config, new SupabaseClientFactory());

    expect(() => service.onModuleInit()).toThrow(
      'Supabase local configuration is incomplete',
    );
  });
});
