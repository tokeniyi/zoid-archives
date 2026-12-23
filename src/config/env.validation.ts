const REQUIRED_VARIABLES = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

type Environment = Record<string, unknown>;

export function validateEnvironment(config: Environment): Environment {
  const errors: string[] = [];

  const supabaseTarget = config.SUPABASE_TARGET ?? 'local';
  const trustRailwayProxy = config.TRUST_RAILWAY_PROXY ?? 'false';
  if (trustRailwayProxy !== 'true' && trustRailwayProxy !== 'false') {
    errors.push('TRUST_RAILWAY_PROXY must be either true or false.');
  }
  if (supabaseTarget !== 'local' && supabaseTarget !== 'cloud') {
    errors.push('SUPABASE_TARGET must be either local or cloud.');
  }

  for (const key of REQUIRED_VARIABLES) {
    if (typeof config[key] !== 'string' || !config[key].trim()) {
      errors.push(`${key} is required.`);
    }
  }

  const supabaseUrl = config.SUPABASE_URL;
  if (typeof supabaseUrl === 'string' && supabaseUrl.trim()) {
    try {
      const parsed = new URL(supabaseUrl.trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.push('SUPABASE_URL must use HTTP or HTTPS.');
      }
      if ((supabaseTarget === 'cloud' || config.NODE_ENV === 'production') && parsed.protocol !== 'https:') {
        errors.push('Cloud and production Supabase connections must use HTTPS.');
      }
    } catch {
      errors.push('SUPABASE_URL must be a valid URL.');
    }
  }

  const port = config.PORT === undefined ? '3000' : String(config.PORT);
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    errors.push('PORT must be an integer between 1 and 65535.');
  }

  const nodeEnv = config.NODE_ENV ?? 'development';
  if (!['development', 'production', 'test'].includes(String(nodeEnv))) {
    errors.push('NODE_ENV must be development, production or test.');
  }

  const apiPrefix = config.API_PREFIX ?? 'api/v1';
  if (
    typeof apiPrefix !== 'string' ||
    !/^[a-zA-Z0-9/_-]+$/.test(apiPrefix) ||
    apiPrefix.startsWith('/') ||
    apiPrefix.endsWith('/')
  ) {
    errors.push('API_PREFIX must be a relative URL path without leading or trailing slashes.');
  }

  const corsOrigin =
    config.CORS_ORIGIN === undefined
      ? 'http://localhost:5173'
      : String(config.CORS_ORIGIN);
  const origins = corsOrigin.split(',').map((origin) => origin.trim());

  if (!origins.length || origins.some((origin) => !origin)) {
    errors.push('CORS_ORIGIN must contain one or more comma-separated origins.');
  } else {
    for (const origin of origins) {
      try {
        const parsed = new URL(origin);
        if (
          !['http:', 'https:'].includes(parsed.protocol) ||
          parsed.origin !== origin
        ) {
          errors.push(`CORS_ORIGIN contains an invalid origin: ${origin}.`);
        }
      } catch {
        errors.push(`CORS_ORIGIN contains an invalid origin: ${origin}.`);
      }
    }
  }

  if (errors.length) {
    throw new Error(`Invalid environment configuration: ${errors.join(' ')}`);
  }

  return {
    ...config,
    SUPABASE_TARGET: supabaseTarget,
    TRUST_RAILWAY_PROXY: trustRailwayProxy === 'true',
    SUPABASE_URL: typeof config.SUPABASE_URL === 'string' ? config.SUPABASE_URL.trim().replace(/\/+$/, '') : config.SUPABASE_URL,
    NODE_ENV: nodeEnv,
    PORT: Number(port),
    API_PREFIX: apiPrefix,
    CORS_ORIGIN: origins.join(','),
  };
}
