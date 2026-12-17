import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SupabaseConnectionConfig } from './supabase.config';

const AUTH_OPTIONS = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
} as const;

@Injectable()
export class SupabaseClientFactory {
  /** Privileged server client. Never expose this client to request handlers or browsers. */
  createAdminClient(connection: SupabaseConnectionConfig): SupabaseClient {
    return createClient(connection.url, connection.serviceRoleKey, {
      auth: { ...AUTH_OPTIONS },
    });
  }

  /** Anonymous client. Database access remains subject to anon grants and RLS. */
  createPublicClient(connection: SupabaseConnectionConfig): SupabaseClient {
    return createClient(connection.url, connection.anonKey, {
      auth: { ...AUTH_OPTIONS },
    });
  }

  /** Caller-scoped client. The anon key is retained and the verified user's token is forwarded. */
  createUserClient(
    connection: SupabaseConnectionConfig,
    accessToken: string,
  ): SupabaseClient {
    if (!accessToken?.trim()) {
      throw new Error('A Supabase access token is required.');
    }

    return createClient(connection.url, connection.anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { ...AUTH_OPTIONS },
    });
  }
}
