import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App as SupertestApp } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validateEnvironment } from '../src/common/config/env.schema';

describe('API health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET ??=
      'test-access-secret-at-least-32-characters-long';
    process.env.JWT_REFRESH_SECRET ??=
      'test-refresh-secret-at-least-32-characters';
    process.env.CSRF_SECRET ??= 'test-csrf-secret-at-least-32-characters-long';
    process.env.FRONTEND_ORIGINS ??= 'http://127.0.0.1:5173';
    process.env.TTS_PROVIDER = 'mock';

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns only the public health status', async () => {
    await request(app.getHttpServer() as unknown as SupertestApp)
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('rejects production configuration with mock TTS', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL:
          'postgresql://cards:cards@localhost:5432/english_learning',
        JWT_ACCESS_SECRET: 'a'.repeat(32),
        JWT_REFRESH_SECRET: 'b'.repeat(32),
        CSRF_SECRET: 'c'.repeat(32),
        TTS_PROVIDER: 'mock',
      }),
    ).toThrow(/mock TTS is only available outside production/);
  });
});
