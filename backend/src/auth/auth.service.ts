import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

export type PublicUser = { id: string; displayName: string; email: string };
export type SessionClaims = {
  sub: string;
  sid: string;
  jti: string;
  type: 'access' | 'refresh';
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterDto): Promise<PublicUser> {
    if (input.password !== input.passwordConfirmation)
      throw new ConflictException({
        code: 'PASSWORD_MISMATCH',
        message: 'Пароли не совпадают',
      });
    const email = input.email.trim().toLowerCase();
    const displayName = input.displayName.trim();
    if (!displayName || !email)
      throw new ConflictException({
        code: 'INVALID_PROFILE',
        message: 'Имя и email обязательны',
      });
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });
    try {
      const user = await this.prisma.user.create({
        data: { displayName, email, passwordHash },
      });
      return { id: user.id, displayName: user.displayName, email: user.email };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'Пользователь с таким email уже существует',
        });
      }
      throw error;
    }
  }

  async login(
    input: LoginDto,
  ): Promise<{ user: PublicUser; accessToken: string; refreshToken: string }> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = user
      ? await argon2.verify(user.passwordHash, input.password)
      : false;
    if (!user || !valid)
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Неверный email или пароль',
      });
    const sessionId = randomUUID();
    const refreshToken = await this.signToken(user.id, sessionId, 'refresh');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.authSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: this.hash(refreshToken),
        expiresAt,
      },
    });
    return {
      user: { id: user.id, displayName: user.displayName, email: user.email },
      accessToken: await this.signToken(user.id, sessionId, 'access'),
      refreshToken,
    };
  }

  async refresh(
    token: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const claims = await this.verifyToken(token, 'refresh');
    const nextRefreshToken = await this.signToken(
      claims.sub,
      claims.sid,
      'refresh',
    );
    const now = new Date();
    const result = await this.prisma.authSession.updateMany({
      where: {
        id: claims.sid,
        userId: claims.sub,
        refreshTokenHash: this.hash(token),
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        refreshTokenHash: this.hash(nextRefreshToken),
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    if (result.count !== 1)
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Сессия истекла',
      });
    return {
      accessToken: await this.signToken(claims.sub, claims.sid, 'access'),
      refreshToken: nextRefreshToken,
    };
  }

  async verifyToken(
    token: string,
    expectedType: SessionClaims['type'],
  ): Promise<SessionClaims> {
    try {
      const claims = await this.jwt.verifyAsync<SessionClaims>(token, {
        secret: this.secret(expectedType),
      });
      if (
        claims.type !== expectedType ||
        !claims.sub ||
        !claims.sid ||
        !claims.jti
      )
        throw new Error('Invalid token claims');
      return claims;
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_SESSION',
        message: 'Требуется войти в систему',
      });
    }
  }

  async revoke(sessionId: string, userId: string): Promise<void> {
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private signToken(
    sub: string,
    sid: string,
    type: SessionClaims['type'],
  ): Promise<string> {
    return this.jwt.signAsync(
      { sub, sid, jti: randomUUID(), type },
      {
        secret: this.secret(type),
        expiresIn: type === 'access' ? '15m' : '7d',
      },
    );
  }
  private secret(type: SessionClaims['type']): string {
    return this.config.getOrThrow<string>(
      type === 'access' ? 'JWT_ACCESS_SECRET' : 'JWT_REFRESH_SECRET',
    );
  }
  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
