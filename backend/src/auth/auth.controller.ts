import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  CurrentUser,
  TenantId,
  type AuthenticatedUser,
} from '../common/tenant.decorator.js';
import { Public } from './jwt-auth.guard.js';
import { AuthService } from './auth.service.js';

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
