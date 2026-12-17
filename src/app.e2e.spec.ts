import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

describe('Application foundation (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SUPABASE_TARGET = 'local';
    process.env.PORT = '3000';
    process.env.API_PREFIX = 'api/v1';
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_ANON_KEY = 'test-anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

    const { AppModule } = require('./app.module') as typeof import('./app.module');
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.listen(0);
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves liveness under the configured API prefix', async () => {
    const response = await fetch(`${await app.getUrl()}/api/v1/health`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: 'ok',
      check: 'liveness',
      service: 'zoid-archives-api',
    });
  });

  it('returns a structured 404 response for unknown routes', async () => {
    const response = await fetch(`${await app.getUrl()}/api/v1/not-a-route`);
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toMatchObject({
      statusCode: 404,
      message: 'Cannot GET /api/v1/not-a-route',
    });
    expect(body.timestamp).toBeDefined();
  });
});
