import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private url!: string;
  private anonKey!: string;
  private adminClient!: SupabaseClient;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const url = this.config.get<string>('SUPABASE_URL');
    const anonKey = this.config.get<string>('SUPABASE_ANON_KEY');
    const serviceRoleKey = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');

    if (!url || !anonKey || !serviceRoleKey) {
      throw new Error(
        'SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must be configured.',
      );
    }

    this.url = url;
    this.anonKey = anonKey;
    this.adminClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  /**
   * Privileged client that bypasses RLS. Use only for trusted server-side
   * operations that explicitly require service-role privileges.
   */
  get admin(): SupabaseClient {
    return this.adminClient;
  }

  /**
   * Creates a client scoped to the current user's access token.
   * Supabase evaluates database requests with that user's JWT, so RLS applies.
   * Do not cache this client across requests or users.
   */
  createUserClient(accessToken: string): SupabaseClient {
    if (!accessToken) {
      throw new Error('A Supabase access token is required.');
    }

    return createClient(this.url, this.anonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }
}
