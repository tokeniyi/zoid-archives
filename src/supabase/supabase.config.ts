export type SupabaseTarget = 'local' | 'cloud';

export function getSupabaseEnvFilePath(target?: string): string {
  const selectedTarget = target ?? 'local';
  if (selectedTarget !== 'local' && selectedTarget !== 'cloud') {
    throw new Error('SUPABASE_TARGET must be either local or cloud.');
  }
  return `.env.${selectedTarget}`;
}

export interface SupabaseConnectionConfig {
  target: SupabaseTarget;
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export function resolveSupabaseConnection(
  environment: Record<string, unknown>,
): SupabaseConnectionConfig {
  const target = environment.SUPABASE_TARGET ?? 'local';
  const configuredUrl = environment.SUPABASE_URL;
  const anonKey = environment.SUPABASE_ANON_KEY;
  const serviceRoleKey = environment.SUPABASE_SERVICE_ROLE_KEY;
  const nodeEnv = environment.NODE_ENV ?? 'development';

  if (target !== 'local' && target !== 'cloud') {
    throw new Error('SUPABASE_TARGET must be either local or cloud.');
  }

  if (
    typeof configuredUrl !== 'string' ||
    !configuredUrl.trim() ||
    typeof anonKey !== 'string' ||
    !anonKey.trim() ||
    typeof serviceRoleKey !== 'string' ||
    !serviceRoleKey.trim()
  ) {
    throw new Error(
      `Supabase ${target} configuration is incomplete. Check SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.`,
    );
  }

  const url = configuredUrl.trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('SUPABASE_URL must be a valid URL.');
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('SUPABASE_URL must use HTTP or HTTPS.');
  }

  if ((target === 'cloud' || nodeEnv === 'production') && parsedUrl.protocol !== 'https:') {
    throw new Error('Cloud and production Supabase connections must use HTTPS.');
  }

  return Object.freeze({
    target,
    url: url.replace(/\/+$/, ''),
    anonKey,
    serviceRoleKey,
  });
}
