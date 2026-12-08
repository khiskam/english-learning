import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { CsrfService } from './csrf.service';

type CookieRequest = Omit<Request, 'cookies'> & {
  cookies?: Record<string, string | undefined>;
};

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly csrf: CsrfService,
    private readonly config: ConfigService,
  ) {}
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<CookieRequest>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    const origins = this.config
      .getOrThrow<string>('FRONTEND_ORIGINS')
      .split(',')
      .map((origin) => origin.trim());
    const origin = request.header('origin');
    const cookie = request.cookies?.csrf_token;
    if (
      !origin ||
      !origins.includes(origin) ||
      !cookie ||
      cookie !== request.header('x-csrf-token') ||
      !this.csrf.verify(cookie)
    ) {
      throw new ForbiddenException({
        code: 'CSRF_REJECTED',
        message: 'Проверка безопасности не пройдена',
      });
    }
    return true;
  }
}
