import { AccountSecurityController } from './account-security';

import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { PrismaModule } from '../../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard';
import { RolesGuard } from './guards/roles.guard';

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.getOrThrow<string>('JWT_SECRET');
        if (!secret || (process.env.NODE_ENV === 'production' && Buffer.byteLength(secret) < 32)) {
          throw new Error('Configure a strong JWT_SECRET');
        }
        return { secret, signOptions: { expiresIn: '15m' as const, algorithm: 'HS256' as const } };
      },
    }),
  ],
  controllers: [AccountSecurityController, AuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard, RolesGuard, AuthRateLimitGuard],
  exports: [AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
