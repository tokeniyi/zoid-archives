import { Global, Module } from '@nestjs/common';
import { SupabaseClientFactory } from './supabase-client.factory';
import { SupabaseService } from './supabase.service';

@Global()
@Module({
  providers: [SupabaseClientFactory, SupabaseService],
  exports: [SupabaseClientFactory, SupabaseService],
})
export class SupabaseModule {}
