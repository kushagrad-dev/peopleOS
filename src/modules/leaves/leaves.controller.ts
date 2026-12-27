
import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
  Body,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import {
  EmployeeStatus,
  LeaveType,
  UserStatus,
  LeaveRequestStatus,
  Role,
} from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.services';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

import {
  CurrentUser,
  AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';

import { balances, checkYear, lockLeaves, notifyReviewers } from './leave-balances';
import { recordAudit } from '../audit/audit-event';
import { LeavePolicyDto, AssignManagerDto } from './dto/leave-settings.dto';
import { submitLeave } from './submit-leave';
import { CreateLeaveDto } from './dto/create-leave.dto';
import { ReviewLeaveDto } from './dto/review-leave.dto';

@Controller('leaves')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LeavesController {
  constructor(private readonly prisma: PrismaService) {}

  // CREATE A LEAVE REQUEST
  @Post()
  async createLeave(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateLeaveDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      return submitLeave(tx, user, body);
    });
  }

  // GET LEAVE REQUESTS FOR CURRENT EMPLOYEE
  @Get('my')
  async getMyLeaves(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const employee = await tx.employee.findFirst({
        where: {
          tenantId: user.tenantId,
          userId: user.userId,
        },
      });

      if (!employee) {
        throw new NotFoundException('Employee profile not found');
      }

      const leaves = await tx.leaveRequest.findMany({
        where: {
          tenantId: user.tenantId,
          employeeId: employee.id,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return {
        totalRequests: leaves.length,
        leaves,
      };
    });
  }

  @Get('balances/my')
  async myBalances(@CurrentUser() user: AuthenticatedUser, @Query('year') year?: string) {
    const selectedYear = checkYear(year === undefined ? new Date().getUTCFullYear() : Number(year));
    return this.prisma.inTenant(user.tenantId, async tx => {
      const employee = await tx.employee.findFirst({ where: { tenantId: user.tenantId, userId: user.userId } });
      if (!employee) throw new NotFoundException('Employee profile not found');
      return { year: selectedYear, balances: await balances(tx, user.tenantId, employee.id, selectedYear) };
    });
  }

  @Get('policies')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  policies(@CurrentUser() user: AuthenticatedUser, @Query('year') year?: string) {
    const selectedYear = checkYear(year === undefined ? new Date().getUTCFullYear() : Number(year));
    return this.prisma.inTenant(user.tenantId, async tx => ({
      policies: await tx.leavePolicy.findMany({ where: { tenantId: user.tenantId, year: selectedYear } }),
    }));
  }

  @Patch('policies')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  setPolicy(@CurrentUser() user: AuthenticatedUser, @Body() body: LeavePolicyDto) {
    if (body.leaveType === LeaveType.UNPAID) throw new BadRequestException('Unpaid leave has no allowance');
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lockLeaves(tx, user.tenantId);
      const key = { tenantId: user.tenantId, year: body.year, leaveType: body.leaveType };
      const policy = await tx.leavePolicy.upsert({
        where: { tenantId_year_leaveType: key },
        create: { ...key, allowanceDays: body.allowanceDays },
        update: { allowanceDays: body.allowanceDays },
      });
      await recordAudit(tx, user, 'UPDATED', 'LEAVE_POLICY', policy.id, ['allowanceDays']);
      return { policy };
    });
  }

  @Get('reporting')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  reporting(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const employees = await tx.employee.findMany({
        where: { tenantId: user.tenantId, archivedAt: null, status: { not: EmployeeStatus.EXITED } },
        select: { id: true, fullName: true, userId: true, managerUserId: true, user: { select: { role: true, status: true } } },
        orderBy: { fullName: 'asc' },
      });
      return { employees, managers: employees.filter(e => e.user?.role === Role.MANAGER && e.user.status === UserStatus.ACTIVE) };
    });
  }

  @Patch('reporting/:employeeId')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  assignManager(@CurrentUser() user: AuthenticatedUser, @Param('employeeId', ParseUUIDPipe) employeeId: string, @Body() body: AssignManagerDto) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lockLeaves(tx, user.tenantId);
      const employee = await tx.employee.findFirst({ where: { id: employeeId, tenantId: user.tenantId, archivedAt: null, status: { not: EmployeeStatus.EXITED } } });
      if (!employee) throw new NotFoundException('Employee not found');
      if (body.managerUserId !== null) {
        const manager = await tx.employee.findFirst({ where: {
          tenantId: user.tenantId, userId: body.managerUserId, archivedAt: null, status: { not: EmployeeStatus.EXITED },
          user: { role: Role.MANAGER, status: UserStatus.ACTIVE },
        } });
        if (!manager || manager.id === employee.id) throw new BadRequestException('Choose another active manager in this workspace');
      }
      await tx.employee.update({ where: { id: employeeId, tenantId: user.tenantId }, data: { managerUserId: body.managerUserId } });
      await recordAudit(tx, user, 'UPDATED', 'EMPLOYEE', employeeId, ['managerUserId']);
      return { message: 'Reporting manager updated' };
    });
  }

  @Get('notifications')
  notifications(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.inTenant(user.tenantId, async tx => ({
      notifications: await tx.leaveNotification.findMany({
        where: { tenantId: user.tenantId, userId: user.userId }, orderBy: { createdAt: 'desc' }, take: 100,
      }),
    }));
  }

  @Patch('notifications/:id/read')
  readNotification(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const result = await tx.leaveNotification.updateMany({ where: { id, tenantId: user.tenantId, userId: user.userId }, data: { readAt: new Date() } });
      if (!result.count) throw new NotFoundException('Notification not found');
      return { message: 'Notification read' };
    });
  }

  // GET ALL LEAVE REQUESTS FOR HR OR DIRECT REPORTS
  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER, Role.MANAGER)
  async getAllLeaves(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const leaves = await tx.leaveRequest.findMany({
        where: {
          tenantId: user.tenantId,
          ...(user.role === Role.MANAGER ? { employee: { managerUserId: user.userId, manager: { employee: { is: { archivedAt: null, status: { not: EmployeeStatus.EXITED } } } } } } : {}),
        },
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              fullName: true,
              workEmail: true,
            },
          },
          reviewedBy: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return {
        totalRequests: leaves.length,
        leaves,
      };
    });
  }

  // APPROVE OR REJECT A LEAVE REQUEST
  @Patch(':id/review')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER, Role.MANAGER)
  async reviewLeave(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ReviewLeaveDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      await lockLeaves(tx, user.tenantId);
      const leave = await tx.leaveRequest.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
          ...(user.role === Role.MANAGER ? { employee: { managerUserId: user.userId, manager: { employee: { is: { archivedAt: null, status: { not: EmployeeStatus.EXITED } } } } } } : {}),
        },
        select: {
          id: true,
          employee: {
            select: {
              userId: true,
            },
          },
        },
      });

      if (!leave) {
        throw new NotFoundException('Leave request not found');
      }

      if (leave.employee.userId === user.userId) {
        throw new BadRequestException(
          'You cannot review your own leave request',
        );
      }

      const result = await tx.leaveRequest.updateMany({
        where: {
          id,
          tenantId: user.tenantId,
          status: LeaveRequestStatus.PENDING,
        },
        data: {
          status: body.status,
          reviewedById: user.userId,
          reviewedAt: new Date(),
          reviewNote: body.reviewNote?.trim() || null,
        },
      });

      if (result.count !== 1) {
        throw new ConflictException(
          'Leave request has already been reviewed or cancelled',
        );
      }

      if (leave.employee.userId) await tx.leaveNotification.create({ data: {
        tenantId: user.tenantId, userId: leave.employee.userId, leaveId: id, event: body.status,
      } });
      await recordAudit(tx, user, 'STATUS_CHANGED', 'LEAVE_REQUEST', id, ['status']);
      const updatedLeave = await tx.leaveRequest.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
        },
        include: {
          employee: {
            select: {
              id: true,
              fullName: true,
              employeeCode: true,
            },
          },
        },
      });

      return {
        message: `Leave request ${body.status.toLowerCase()} successfully`,
        leave: updatedLeave,
      };
    });
  }

  // CANCEL OWN PENDING LEAVE REQUEST
  @Patch(':id/cancel')
  async cancelLeave(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      await lockLeaves(tx, user.tenantId);
      const employee = await tx.employee.findFirst({
        where: {
          tenantId: user.tenantId,
          userId: user.userId,
        },
      });

      if (!employee) {
        throw new NotFoundException('Employee profile not found');
      }

      const result = await tx.leaveRequest.updateMany({
        where: {
          id,
          tenantId: user.tenantId,
          employeeId: employee.id,
          status: LeaveRequestStatus.PENDING,
        },
        data: {
          status: LeaveRequestStatus.CANCELLED,
        },
      });

      if (result.count !== 1) {
        throw new NotFoundException(
          'Pending leave request not found',
        );
      }

      await notifyReviewers(tx, user.tenantId, user.userId, employee.managerUserId, id, 'CANCELLED');
      await recordAudit(tx, user, 'STATUS_CHANGED', 'LEAVE_REQUEST', id, ['status']);
      return {
        message: 'Leave request cancelled successfully',
      };
    });
  }
}
