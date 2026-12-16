
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
} from '@nestjs/common';

import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  CurrentUser,
  AuthenticatedUser,
} from './decorators/current-user.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body()
    body: {
      tenantId: string;
      fullName: string;
      email: string;
      password: string;
    },
  ) {
    return this.authService.register(body);
  }

  @Post('login')
  async login(
    @Body()
    body: {
      tenantId: string;
      email: string;
      password: string;
    },
  ) {
    return this.authService.login(body);
  }

  // PROTECTED USER PROFILE
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  getProfile(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      message: 'Profile retrieved successfully',
      user,
    };
  }
}
