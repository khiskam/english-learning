import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CsrfService } from '../common/security/csrf.service';
import { AuthGuard } from './auth.guard';
import type { CurrentUserContext } from './auth.guard';
import { CurrentUser } from './current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UsersService } from '../users/users.service';

type CookieRequest = Omit<Request, 'cookies'> & {
  cookies?: Record<string, string | undefined>;
};

@ApiTags('auth')
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly csrf: CsrfService,
    private readonly config: ConfigService,
    private readonly users: UsersService,
  ) {}

  @Get('csrf')
  getCsrf(@Res({ passthrough: true }) response: Response) {
    const token = this.csrf.issue();
    response.cookie('csrf_token', token, this.cookieOptions('/api'));
    return { token };
  }

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(@Body() input: RegisterDto) {
    return this.auth.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(input);
    response.cookie(
      'access_token',
      result.accessToken,
      this.cookieOptions('/api', 15 * 60 * 1000),
    );
    response.cookie(
      'refresh_token',
      result.refreshToken,
      this.cookieOptions('/api/auth', 7 * 24 * 60 * 60 * 1000),
    );
    return { user: result.user };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: CookieRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.refresh_token;
    if (!token) return this.auth.verifyToken('', 'refresh');
    const result = await this.auth.refresh(token);
    response.cookie(
      'access_token',
      result.accessToken,
      this.cookieOptions('/api', 15 * 60 * 1000),
    );
    response.cookie(
      'refresh_token',
      result.refreshToken,
      this.cookieOptions('/api/auth', 7 * 24 * 60 * 60 * 1000),
    );
    return { status: 'ok' };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth('access_token')
  @UseGuards(AuthGuard)
  async logout(
    @CurrentUser() user: CurrentUserContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.revoke(user.sessionId, user.id);
    response.clearCookie('access_token', this.cookieOptions('/api'));
    response.clearCookie('refresh_token', this.cookieOptions('/api/auth'));
    response.clearCookie('csrf_token', this.cookieOptions('/api'));
  }

  @Get('me')
  @ApiCookieAuth('access_token')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: CurrentUserContext) {
    return this.users.getProfile(user.id);
  }

  private cookieOptions(path: string, maxAge?: number) {
    return {
      httpOnly: true,
      secure: this.config.get<string>('NODE_ENV') === 'production',
      sameSite: 'lax' as const,
      path,
      ...(maxAge ? { maxAge } : {}),
    };
  }
}
