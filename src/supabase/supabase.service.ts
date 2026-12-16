import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const HEALTH_CHECK_TIMEOUT_MS = 5_000;

@Injectable()
export class SupabaseService implements OnModuleInit {
  private url!: string;
  private anonKey!: string;
  private serviceRoleKey!: string;
  private adminClient!: SupabaseClient;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const url = this.config.get<string>('SUPABASE_URL');
    const anonKey = this.config.get<string>('SUPABASE_ANON_KEY');
    const serviceRoleKey = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY');

    if (!url || !anonKey || !serviceRoleKey) {
      throw new Error(
        'Supabase configuration is incomplete. Check the required environment variables.',
      );
    }

    this.url = url.replace(/\/+$/, '');
    this.anonKey = anonKey;
    this.serviceRoleKey = serviceRoleKey;
    this.adminClient = createClient(this.url, this.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  }

  /** Checks the Supabase Auth API independently from database readiness. */
  async checkSupabaseApi(): Promise<void> {
    const response = await fetch(`${this.url}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: this.anonKey },
      signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(
        `Supabase Auth health endpoint returned HTTP ${response.status}`,
      );
    }
  }

  /**
   * Checks the Supabase Data API by requesting its schema document.
   * PostgREST must connect to and introspect the configured database schema.
   */
  async checkDatabase(): Promise<void> {
    const response = await fetch(`${this.url}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: this.serviceRoleKey,
        Authorization: `Bearer ${this.serviceRoleKey}`,
        Accept: 'application/openapi+json',
      },
      signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(
        `Supabase Data API health check returned HTTP ${response.status}`,
      );
    }
  }

  /** Privileged client that bypasses RLS; use only for trusted operations. */
  get admin(): SupabaseClient {
    return this.adminClient;
  }

  /**
   * Creates a client scoped to the current user's access token.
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
