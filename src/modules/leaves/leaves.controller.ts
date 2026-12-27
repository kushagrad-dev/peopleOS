
import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import {
  EmployeeStatus,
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
      const startDate = new Date(`${body.startDate}T00:00:00.000Z`);
      const endDate = new Date(`${body.endDate}T00:00:00.000Z`);

      if (startDate > endDate) {
        throw new BadRequestException(
          'Start date cannot be after end date',
        );
      }

      const reason = body.reason.trim();

      if (!reason) {
        throw new BadRequestException(
          'Leave reason cannot be empty',
        );
      }

      const employee = await tx.employee.findFirst({
        where: {
          tenantId: user.tenantId,
          userId: user.userId,
        },
      });

      if (!employee) {
        throw new NotFoundException(
          'Employee profile not found for this account',
        );
      }

      if (employee.archivedAt || employee.status === EmployeeStatus.EXITED) {
        throw new ConflictException('Exited or archived employees cannot submit leave');
      }

      // Prevent overlapping pending or approved leave requests.
      const overlappingLeave =
        await tx.leaveRequest.findFirst({
          where: {
            tenantId: user.tenantId,
            employeeId: employee.id,
            status: {
              in: [
                LeaveRequestStatus.PENDING,
                LeaveRequestStatus.APPROVED,
              ],
            },
            startDate: {
              lte: endDate,
            },
            endDate: {
              gte: startDate,
            },
          },
        });

      if (overlappingLeave) {
        throw new ConflictException(
          'You already have a pending or approved leave request for overlapping dates',
        );
      }

      const leave = await tx.leaveRequest.create({
        data: {
          tenantId: user.tenantId,
          employeeId: employee.id,
          leaveType: body.leaveType,
          startDate,
          endDate,
          reason,
        },
      });

      return {
        message: 'Leave request submitted successfully',
        leave,
      };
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

  // GET ALL LEAVE REQUESTS FOR HR
  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async getAllLeaves(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const leaves = await tx.leaveRequest.findMany({
        where: {
          tenantId: user.tenantId,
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
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async reviewLeave(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ReviewLeaveDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const leave = await tx.leaveRequest.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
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

      return {
        message: 'Leave request cancelled successfully',
      };
    });
  }
}
