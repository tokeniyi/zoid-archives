import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  getHealth() {
    return {
      status: 'ok',
      service: 'zoid-archives-api',
      timestamp: new Date().toISOString(),
    };
  }
}
