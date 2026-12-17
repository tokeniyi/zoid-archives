import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseClientFactory } from './supabase-client.factory';
import {
  resolveSupabaseConnection,
  SupabaseConnectionConfig,
} from './supabase.config';

const HEALTH_CHECK_TIMEOUT_MS = 5_000;

@Injectable()
export class SupabaseService implements OnModuleInit {
  private connection!: SupabaseConnectionConfig;
  private adminClient!: SupabaseClient;

  constructor(
    private readonly config: ConfigService,
    private readonly clients: SupabaseClientFactory,
  ) {}

  onModuleInit(): void {
    this.connection = resolveSupabaseConnection({
      SUPABASE_TARGET: this.config.get<string>('SUPABASE_TARGET'),
      SUPABASE_URL: this.config.get<string>('SUPABASE_URL'),
      SUPABASE_ANON_KEY: this.config.get<string>('SUPABASE_ANON_KEY'),
      SUPABASE_SERVICE_ROLE_KEY: this.config.get<string>(
        'SUPABASE_SERVICE_ROLE_KEY',
      ),
    });
    this.adminClient = this.clients.createAdminClient(this.connection);
  }

  async checkSupabaseApi(): Promise<void> {
    const response = await fetch(`${this.connection.url}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: this.connection.anonKey },
      signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(
        `Supabase Auth health endpoint returned HTTP ${response.status}`,
      );
    }
  }

  async checkDatabase(): Promise<void> {
    const response = await fetch(`${this.connection.url}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: this.connection.serviceRoleKey,
        Authorization: `Bearer ${this.connection.serviceRoleKey}`,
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

  /** Privileged client that bypasses RLS; reserve for trusted server operations. */
  get admin(): SupabaseClient {
    return this.adminClient;
  }

  /** Public anon client; database access remains subject to anon grants and RLS. */
  createPublicClient(): SupabaseClient {
    return this.clients.createPublicClient(this.connection);
  }

  /** Per-request client scoped to the caller's access token. Never cache across users. */
  createUserClient(accessToken: string): SupabaseClient {
    return this.clients.createUserClient(this.connection, accessToken);
  }
}
