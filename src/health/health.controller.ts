import { Controller, Get, Logger, Res } from '@nestjs/common';
import { Response } from 'express';
import { SupabaseService } from '../supabase/supabase.service';

type CheckResult = {
  status: 'ok' | 'error';
  message?: string;
};

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly supabase: SupabaseService) {}

  @Get()
  getHealth() {
    return {
      status: 'ok',
      check: 'liveness',
      service: 'zoid-archives-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async getReadiness(@Res({ passthrough: true }) response: Response) {
    const checks: {
      nestjs: CheckResult;
      supabase: CheckResult;
      database: CheckResult;
    } = {
      nestjs: { status: 'ok' },
      supabase: { status: 'ok' },
      database: { status: 'ok' },
    };

    const [supabaseResult, databaseResult] = await Promise.allSettled([
      this.supabase.checkSupabaseApi(),
      this.supabase.checkDatabase(),
    ]);

    if (supabaseResult.status === 'rejected') {
      checks.supabase = {
        status: 'error',
        message: 'Supabase Auth API is unavailable',
      };
      this.logger.error(
        'Readiness check failed: Supabase Auth API is unavailable',
        this.errorDetails(supabaseResult.reason),
      );
    }

    if (databaseResult.status === 'rejected') {
      checks.database = {
        status: 'error',
        message: 'Supabase Data API/database is unavailable',
      };
      this.logger.error(
        'Readiness check failed: Supabase Data API/database is unavailable',
        this.errorDetails(databaseResult.reason),
      );
    }

    const isReady = Object.values(checks).every(
      (check) => check.status === 'ok',
    );
    response.status(isReady ? 200 : 503);

    return {
      status: isReady ? 'ok' : 'error',
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  private errorDetails(reason: unknown): string {
    return reason instanceof Error
      ? reason.stack ?? reason.message
      : String(reason);
  }
}
