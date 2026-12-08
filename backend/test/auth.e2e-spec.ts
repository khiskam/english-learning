import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App as SupertestApp } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ApiExceptionFilter } from '../src/common/http/api-exception.filter';

function cookieHeaders(response: {
  headers: Record<string, unknown>;
}): string[] {
  const raw = response.headers['set-cookie'];
  if (Array.isArray(raw))
    return raw.filter((value): value is string => typeof value === 'string');
  return typeof raw === 'string' ? raw.split(/, (?=[^;,]+=)/) : [];
}

describe('Authentication and profile (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const origin =
    process.env.FRONTEND_ORIGINS?.split(',')[0] ?? 'http://127.0.0.1:5173';
  const prefix = `auth-e2e-${Date.now()}-`;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await app?.close();
  });

  it('registers safely, normalizes email, protects profile, rotates refresh once, and revokes logout', async () => {
    const server = app.getHttpServer() as unknown as SupertestApp;
    const agent = request.agent(server);
    const email = `${prefix}Learner@Example.test`;
    const csrfResponse = await agent.get('/api/auth/csrf').expect(200);
    const token = (csrfResponse.body as { token: string }).token;
    const csrfCookie = cookieHeaders(csrfResponse)
      .find((cookie) => cookie.startsWith('csrf_token='))!
      .split(';')[0];
    const registerBody = {
      displayName: 'Test Learner',
      email,
      password: 'Learning-2026!',
      passwordConfirmation: 'Learning-2026!',
    };

    const created = await agent
      .post('/api/auth/register')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .send(registerBody)
      .expect(201);
    const createdUser = created.body as {
      id: string;
      displayName: string;
      email: string;
      passwordHash?: string;
    };
    expect(createdUser.id).toEqual(expect.any(String));
    expect(createdUser.displayName).toBe('Test Learner');
    expect(createdUser.email).toBe(email.toLowerCase());
    expect(createdUser.passwordHash).toBeUndefined();
    await agent
      .post('/api/auth/register')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .send({ ...registerBody, email: email.toUpperCase() })
      .expect(409);

    await request(server).get('/api/auth/me').expect(401);
    await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .send({ email: email.toUpperCase(), password: 'incorrect-password' })
      .expect(401);

    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .send({ email: email.toUpperCase(), password: 'Learning-2026!' })
      .expect(200);
    const loginBody = login.body as {
      user: { email: string };
      accessToken?: string;
      refreshToken?: string;
    };
    expect(loginBody.user.email).toBe(email.toLowerCase());
    expect(loginBody.accessToken).toBeUndefined();
    expect(loginBody.refreshToken).toBeUndefined();
    const loginCookies = cookieHeaders(login);
    const cookies = loginCookies.join(';');
    expect(cookies).toContain('access_token=');
    expect(cookies).toContain('HttpOnly');
    expect(cookies).toContain('SameSite=Lax');
    expect(cookies).toContain('Path=/api/auth');
    const currentUserResponse = await agent.get('/api/auth/me').expect(200);
    const currentUser = currentUserResponse.body as {
      email: string;
      passwordHash?: string;
    };
    expect(currentUser.email).toBe(email.toLowerCase());
    expect(currentUser.passwordHash).toBeUndefined();

    const profileResponse = await agent
      .patch('/api/users/me')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .send({ displayName: 'Updated Learner' })
      .expect(200);
    expect((profileResponse.body as { displayName: string }).displayName).toBe(
      'Updated Learner',
    );

    const refreshCookie = loginCookies
      .find((cookie) => cookie.startsWith('refresh_token='))!
      .split(';')[0];
    const refreshRequest = () =>
      request(server)
        .post('/api/auth/refresh')
        .set('Origin', origin)
        .set('x-csrf-token', token)
        .set('Cookie', `${refreshCookie}; ${csrfCookie}`);
    const rotations = await Promise.all([refreshRequest(), refreshRequest()]);
    expect(rotations.map((response) => response.status).sort()).toEqual([
      200, 401,
    ]);
    const successfulRotation = rotations.find(
      (response) => response.status === 200,
    )!;
    await refreshRequest().expect(401);
    const rotatedCookies = cookieHeaders(successfulRotation);
    const access = rotatedCookies
      .find((cookie) => cookie.startsWith('access_token='))!
      .split(';')[0];
    const refresh = rotatedCookies
      .find((cookie) => cookie.startsWith('refresh_token='))!
      .split(';')[0];
    await request(server)
      .post('/api/auth/logout')
      .set('Origin', origin)
      .set('x-csrf-token', token)
      .set('Cookie', `${access}; ${refresh}; ${csrfCookie}`)
      .expect(204);
    await request(server).get('/api/auth/me').set('Cookie', access).expect(401);
  });

  it('rejects writes without a matching double-submit CSRF token', async () => {
    await request(app.getHttpServer() as unknown as SupertestApp)
      .post('/api/auth/register')
      .set('Origin', origin)
      .send({
        displayName: 'No CSRF',
        email: `${prefix}no-csrf@example.test`,
        password: 'Learning-2026!',
        passwordConfirmation: 'Learning-2026!',
      })
      .expect(403);
  });
});
