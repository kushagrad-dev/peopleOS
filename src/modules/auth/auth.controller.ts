
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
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

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // PUBLIC: REGISTER USING AN INVITATION TOKEN
  @Post('register')
  async register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }

  // PUBLIC: USER LOGIN
  @Post('login')
  async login(@Body() body: LoginDto) {
    return this.authService.login(body);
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
