import { Body, Controller, Get, Header, Headers, HttpCode, Patch, Post, Req, UseGuards, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { BillingEventDto, SandboxPlanDto } from './billing.dto';
import { BillingService } from './billing.service';

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.summary(user);
  }

  @Patch('sandbox/plan')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER)
  change(@CurrentUser() user: AuthenticatedUser, @Body() body: SandboxPlanDto) {
    return this.billing.changeSandboxPlan(user, body.plan);
  }

  @Post('sandbox/events')
  @HttpCode(200)
  receive(@Body() event: BillingEventDto, @Req() request: RawBodyRequest<Request>,
    @Headers('x-billing-timestamp') timestamp?: string, @Headers('x-billing-signature') signature?: string) {
    return this.billing.receive(event, request.rawBody, timestamp, signature);
  }
}
