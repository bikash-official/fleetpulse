import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  CurrentUser,
  TenantId,
  type AuthenticatedUser,
} from '../common/tenant.decorator.js';
import { Public } from './jwt-auth.guard.js';
import { AuthService } from './auth.service.js';

function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  register(
    @Body()
    body: {
      companyName: string;
      abn?: string;
      gstRegistered?: boolean;
      name: string;
      email: string;
      password: string;
    },
    @Req() req: Request,
  ) {
    return this.authService.register(
      body,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Public()
  @Post('login')
  login(
    @Body() body: { email: string; password: string; tenantId?: string },
    @Req() req: Request,
  ) {
    return this.authService.login(body, req.ip, req.headers['user-agent']);
  }

  @Public()
  @Get('google')
  googleStart(@Req() req: Request, @Res() res: Response) {
    const { configured, url, state } = this.authService.buildGoogleAuthUrl();
    const wantsJson = (req.headers.accept ?? '').includes('application/json');
    if (!configured || !url || !state) {
      if (wantsJson) {
        res.status(503).json({
          statusCode: 503,
          message: 'Google OAuth is not configured.',
        });
        return;
      }
      res.redirect(
        302,
        `${this.authService.getFrontendBaseUrl()}/login?error=google_not_configured`,
      );
      return;
    }

    const isSecure = this.authService.getAuthRedirectBase().startsWith('https://');
    res.cookie('fp_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      maxAge: 10 * 60_000,
      path: '/api/auth/google/callback',
    });
    res.redirect(302, url);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const wantsJson = (req.headers.accept ?? '').includes('application/json');
    const cookieState = readCookie(req.headers.cookie, 'fp_oauth_state');
    res.clearCookie('fp_oauth_state', { path: '/api/auth/google/callback' });

    try {
      const result = await this.authService.handleGoogleCallback(
        code,
        state,
        cookieState,
        req.ip,
        req.headers['user-agent'],
      );
      if (wantsJson) {
        res.status(200).json(result);
        return;
      }
      const base = this.authService.getFrontendBaseUrl();
      res.redirect(
        302,
        `${base}/login#oauth_token=${encodeURIComponent(result.accessToken)}&refresh_token=${encodeURIComponent(result.refreshToken)}`,
      );
    } catch (err) {
      const status = err instanceof HttpException ? err.getStatus() : 500;
      const response = err instanceof HttpException ? err.getResponse() : null;
      const rawMsg =
        response && typeof response === 'object' && 'message' in response
          ? (response as { message?: unknown }).message
          : undefined;
      const message =
        typeof response === 'string'
          ? response
          : typeof rawMsg === 'string'
            ? rawMsg
            : err instanceof Error
              ? err.message
              : 'Google sign-in failed.';
      if (wantsJson) {
        res.status(status).json({ statusCode: status, message });
        return;
      }
      const base = this.authService.getFrontendBaseUrl();
      res.redirect(302, `${base}/login?error=${encodeURIComponent(message)}`);
    }
  }

  @Public()
  @HttpCode(200)
  @Post('forgot-password')
  forgotPassword(@Body() body: { email?: string }) {
    return this.authService.forgotPassword(body?.email);
  }

  @Public()
  @HttpCode(200)
  @Post('reset-password')
  resetPassword(@Body() body: { token?: string; newPassword?: string }) {
    return this.authService.resetPassword(body?.token, body?.newPassword);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() body: { refreshToken: string }) {
    return this.authService.refresh(body.refreshToken);
  }

  @Post('change-password')
  changePassword(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @TenantId() tenantId: string,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    if (!user) {
      throw new UnauthorizedException('Sign in required to change password.');
    }
    return this.authService.changePassword(
      user.userId,
      tenantId,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('me')
  me(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @TenantId() tenantId: string,
  ) {
    if (!user) {
      throw new UnauthorizedException('Valid bearer token required.');
    }
    return this.authService.me(user, tenantId);
  }
}
