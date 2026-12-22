import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';
import { OptionalSupabaseAuthGuard } from './guards/optional-supabase-auth.guard';
import { RolesGuard } from './guards/roles.guard';

@Module({
  controllers: [AuthController],
  providers: [AuthService, SupabaseAuthGuard, OptionalSupabaseAuthGuard, RolesGuard],
  exports: [AuthService, SupabaseAuthGuard, OptionalSupabaseAuthGuard, RolesGuard],
})
export class AuthModule {}
