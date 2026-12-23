import { validateEnvironment } from './env.validation';

const validEnvironment = {
  SUPABASE_TARGET: 'local',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

describe('validateEnvironment', () => {
  it('applies safe defaults and normalizes the port and CORS origins', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        CORS_ORIGIN: 'http://localhost:5173, https://example.com',
      }),
    ).toMatchObject({
      SUPABASE_TARGET: 'local',
      TRUST_RAILWAY_PROXY: false,
      NODE_ENV: 'development',
      PORT: 3000,
      API_PREFIX: 'api/v1',
      CORS_ORIGIN: 'http://localhost:5173,https://example.com',
    });
  });

  it('defaults Railway proxy trust to false and enables it only for the explicit true value', () => {
    expect(validateEnvironment(validEnvironment).TRUST_RAILWAY_PROXY).toBe(false);
    expect(validateEnvironment({ ...validEnvironment, TRUST_RAILWAY_PROXY: 'true' }).TRUST_RAILWAY_PROXY).toBe(true);
    expect(validateEnvironment({ ...validEnvironment, TRUST_RAILWAY_PROXY: 'false' }).TRUST_RAILWAY_PROXY).toBe(false);
  });

  it('rejects an invalid Railway proxy trust setting', () => {
    expect(() => validateEnvironment({ ...validEnvironment, TRUST_RAILWAY_PROXY: 'yes' })).toThrow(
      'TRUST_RAILWAY_PROXY must be either true or false',
    );
  });

  it('defaults the Supabase target to local when it is omitted', () => {
    const { SUPABASE_TARGET: _target, ...withoutTarget } = validEnvironment;
    expect(validateEnvironment(withoutTarget).SUPABASE_TARGET).toBe('local');
  });

  it('accepts a cloud target only with an HTTPS project URL', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        SUPABASE_TARGET: 'cloud',
        SUPABASE_URL: 'https://project-ref.supabase.co',
      }).SUPABASE_TARGET,
    ).toBe('cloud');

    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        SUPABASE_TARGET: 'cloud',
        SUPABASE_URL: 'http://project-ref.supabase.co',
      }),
    ).toThrow('Cloud and production Supabase connections must use HTTPS');
  });

  it('normalizes whitespace and trailing slashes in the Supabase URL', () => {
    expect(validateEnvironment({ ...validEnvironment, SUPABASE_URL: '  http://127.0.0.1:54321///  ' }).SUPABASE_URL).toBe('http://127.0.0.1:54321');
  });

  it('requires HTTPS for production even if the local target is selected', () => {
    expect(() => validateEnvironment({ ...validEnvironment, NODE_ENV: 'production' })).toThrow('Cloud and production Supabase connections must use HTTPS');
  });

  it('rejects unsupported Supabase targets', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        SUPABASE_TARGET: 'staging',
      }),
    ).toThrow('SUPABASE_TARGET must be either local or cloud');
  });

  it('rejects missing Supabase configuration', () => {
    expect(() =>
      validateEnvironment({
        SUPABASE_URL: validEnvironment.SUPABASE_URL,
      }),
    ).toThrow('SUPABASE_ANON_KEY is required');
  });

  it('rejects invalid ports and API prefixes', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        PORT: '70000',
      }),
    ).toThrow('PORT must be an integer');

    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        API_PREFIX: '/api/v1/',
      }),
    ).toThrow('API_PREFIX must be a relative URL path');
  });

  it('rejects wildcard and malformed CORS origins', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        CORS_ORIGIN: '*',
      }),
    ).toThrow('CORS_ORIGIN contains an invalid origin');
  });
});
