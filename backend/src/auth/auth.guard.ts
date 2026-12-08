import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

export type CurrentUserContext = { id: string; sessionId: string };
export type AuthenticatedRequest = Omit<Request, 'cookies'> & {
  currentUser?: CurrentUserContext;
  cookies?: Record<string, string | undefined>;
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.access_token;
    if (!token)
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Требуется войти в систему',
      });
    const claims = await this.auth.verifyToken(token, 'access');
    const session = await this.prisma.authSession.findFirst({
      where: {
        id: claims.sid,
        userId: claims.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!session)
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Сессия недействительна',
      });
    request.currentUser = { id: claims.sub, sessionId: claims.sid };
    return true;
  }
}
