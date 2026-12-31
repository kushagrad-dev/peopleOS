import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { PayrollService } from './payroll.service';
import { AdjustmentDto, PayrollPeriodDto, PayrollRevisionDto, SalaryDto } from './payroll.dto';

@Controller('payroll')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Get('salaries')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  salaries(@CurrentUser() user: AuthenticatedUser, @Query('period') period: string) {
    return this.payroll.salaries(user, period);
  }

  @Patch('salaries/:employeeId')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  setSalary(@CurrentUser() user: AuthenticatedUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() body: SalaryDto) {
    return this.payroll.setSalary(user, employeeId, body);
  }

  @Patch('adjustments/:id')
  @Roles(Role.OWNER, Role.ADMIN)
  change(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: AdjustmentDto) {
    return this.payroll.adjust(user,id,body);
  }

  @Get('runs')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  runs(@CurrentUser() user: AuthenticatedUser) {
    return this.payroll.listRuns(user);
  }

  @Get('runs/:id')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  run(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payroll.getRun(user, id);
  }

  @Post('runs')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  preview(@CurrentUser() user: AuthenticatedUser, @Body() body: PayrollPeriodDto) {
    return this.payroll.preview(user, body.period);
  }

  @Patch('runs/:id/refresh')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  refresh(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: PayrollRevisionDto) {
    return this.payroll.refresh(user, id, body.revision);
  }

  @Patch('runs/:id/approve')
  @Roles(Role.OWNER, Role.ADMIN)
  @Header('Cache-Control', 'no-store')
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: PayrollRevisionDto) {
    return this.payroll.approve(user, id, body.revision);
  }

  @Get('payslips/my/:id/pdf')
  @Header('Cache-Control', 'no-store')
  download(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.payroll.download(user, id);
  }

  @Get('payslips/my')
  @Header('Cache-Control', 'no-store')
  payslips(@CurrentUser() user: AuthenticatedUser) {
    return this.payroll.myPayslips(user);
  }
}
