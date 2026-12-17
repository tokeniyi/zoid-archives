import {
  getSupabaseEnvFilePath,
  resolveSupabaseConnection,
} from './supabase.config';

describe('getSupabaseEnvFilePath', () => {
  it('defaults to the local environment file', () => {
    expect(getSupabaseEnvFilePath()).toBe('.env.local');
  });

  it('selects the Cloud environment file explicitly', () => {
    expect(getSupabaseEnvFilePath('cloud')).toBe('.env.cloud');
  });

  it('rejects an unsupported target before loading an environment file', () => {
    expect(() => getSupabaseEnvFilePath('staging')).toThrow(
      'SUPABASE_TARGET must be either local or cloud',
    );
  });
});

describe('resolveSupabaseConnection', () => {
  const localEnvironment = {
    SUPABASE_TARGET: 'local',
    SUPABASE_URL: 'http://127.0.0.1:54321/',
    SUPABASE_ANON_KEY: 'local-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'local-service-role-key',
  };

  it('resolves and normalizes the local Supabase CLI connection', () => {
    expect(resolveSupabaseConnection(localEnvironment)).toEqual({
      target: 'local',
      url: 'http://127.0.0.1:54321',
      anonKey: 'local-anon-key',
      serviceRoleKey: 'local-service-role-key',
    });
  });

  it('resolves a Cloud connection without retaining local credentials', () => {
    expect(
      resolveSupabaseConnection({
        SUPABASE_TARGET: 'cloud',
        SUPABASE_URL: 'https://project-ref.supabase.co/',
        SUPABASE_ANON_KEY: 'cloud-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'cloud-service-role-key',
      }),
    ).toEqual({
      target: 'cloud',
      url: 'https://project-ref.supabase.co',
      anonKey: 'cloud-anon-key',
      serviceRoleKey: 'cloud-service-role-key',
    });
  });

  it('defaults to local when no target is supplied', () => {
    const { SUPABASE_TARGET: _target, ...environment } = localEnvironment;
    expect(resolveSupabaseConnection(environment).target).toBe('local');
  });

  it('rejects an unsupported target instead of silently selecting a project', () => {
    expect(() =>
      resolveSupabaseConnection({
        ...localEnvironment,
        SUPABASE_TARGET: 'staging',
      }),
    ).toThrow('SUPABASE_TARGET must be either local or cloud');
  });

  it('rejects incomplete connection credentials', () => {
    expect(() =>
      resolveSupabaseConnection({
        SUPABASE_TARGET: 'cloud',
        SUPABASE_URL: 'https://project-ref.supabase.co',
        SUPABASE_ANON_KEY: 'cloud-anon-key',
      }),
    ).toThrow('Supabase cloud configuration is incomplete');
  });

  it('rejects an insecure URL in production even when local target is selected', () => {
    expect(() => resolveSupabaseConnection({ ...localEnvironment, NODE_ENV: 'production' })).toThrow('Cloud and production Supabase connections must use HTTPS');
  });

  it('rejects an insecure Cloud URL', () => {
    expect(() =>
      resolveSupabaseConnection({
        SUPABASE_TARGET: 'cloud',
        SUPABASE_URL: 'http://project-ref.supabase.co',
        SUPABASE_ANON_KEY: 'cloud-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'cloud-service-role-key',
      }),
    ).toThrow('Cloud and production Supabase connections must use HTTPS');
  });
});
