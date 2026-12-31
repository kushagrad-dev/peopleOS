
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Req,
  Res,
  ForbiddenException,
  HttpCode,
} from '@nestjs/common';

import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { Roles } from './decorators/roles.decorator';
import {
  CurrentUser,
  AuthenticatedUser,
} from './decorators/current-user.decorator';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';

import { Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard';
import { allowedOrigins, REFRESH_COOKIE, refreshCookieOptions } from './session.config';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // PUBLIC: REGISTER USING AN INVITATION TOKEN
  @UseGuards(AuthRateLimitGuard)
  @Post('register')
  async register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }

  // PUBLIC: USER LOGIN
  @UseGuards(AuthRateLimitGuard)
  @Post('login')
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.checkOrigin(req, process.env.NODE_ENV === 'production');
    return this.setSessionCookie(res, await this.authService.login(body));
  }

  @UseGuards(AuthRateLimitGuard)
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.checkOrigin(req, true);
    return this.setSessionCookie(res, await this.authService.refresh(this.readToken(req)));
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.checkOrigin(req, true);
    await this.authService.logout(this.readToken(req));
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
    res.setHeader('Cache-Control', 'no-store');
    return { message: 'Logged out' };
  }

  private checkOrigin(req: Request, required = false) {
    const origin = req.headers.origin;
    if ((!origin && required) || (origin && !allowedOrigins().includes(origin))) {
      throw new ForbiddenException('Untrusted request origin');
    }
  }

  private readToken(req: Request): string | undefined {
    const cookie = req.headers.cookie?.split(';').map((item) => item.trim())
      .find((item) => item.startsWith(REFRESH_COOKIE + '='));
    return cookie?.slice(REFRESH_COOKIE.length + 1);
  }

  private setSessionCookie(res: Response, session: Awaited<ReturnType<AuthService['login']>>) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...refreshCookieOptions(), expires: session.expiresAt,
    });
    res.setHeader('Cache-Control', 'no-store');
    return session.response;
  }

  // PROTECTED: CREATE AN INVITATION
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Post('invitations')
  async createInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateInvitationDto,
  ) {
    return this.authService.createInvitation(
      {
        userId: user.userId,
        tenantId: user.tenantId,
        role: user.role,
      },
      body,
    );
  }

  // PROTECTED: GET CURRENT USER PROFILE
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return {
      message: 'Profile retrieved successfully',
      user,
    };
  }
}
