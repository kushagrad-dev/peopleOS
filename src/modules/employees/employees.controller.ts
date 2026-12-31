
import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  ParseUUIDPipe,
  Body,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import { EmployeeStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';
import { lockSeats, requireSeat } from '../billing/entitlements';
import { recordAudit } from '../audit/audit-event';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

import {
  CurrentUser,
  AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';

import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { UpdateEmployeeStatusDto } from './dto/update-employee-status.dto';

@Controller('employees')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EmployeesController {
  constructor(private readonly prisma: PrismaService) {}

  // UPDATE EMPLOYEE
  @Patch(':id')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async updateEmployee(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateEmployeeDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      if (Object.keys(body).length === 0) {
        throw new BadRequestException(
          'At least one field is required to update',
        );
      }

      const data: Prisma.EmployeeUncheckedUpdateInput = {};

      if (body.employeeCode !== undefined) {
        data.employeeCode = body.employeeCode.trim();
      }

      if (body.fullName !== undefined) {
        data.fullName = body.fullName.trim();
      }

      if (body.workEmail !== undefined) {
        data.workEmail = body.workEmail.trim().toLowerCase();
      }

      if (body.departmentId !== undefined) {
        const department = await tx.department.findFirst({
          where: {
            id: body.departmentId,
            tenantId: user.tenantId,
          },
        });

        if (!department) {
          throw new BadRequestException(
            'Invalid department for this tenant',
          );
        }

        data.departmentId = body.departmentId;
      }

      if (body.jobTitle !== undefined) {
        data.jobTitle = body.jobTitle.trim();
      }

      if (body.joiningDate !== undefined) {
        data.joiningDate = new Date(body.joiningDate);
      }

      try {
        const result = await tx.employee.updateMany({
          where: {
            id,
            tenantId: user.tenantId,
            archivedAt: null,
          },
          data,
        });

        if (result.count !== 1) {
          throw new NotFoundException('Employee not found');
        }

        const employee = await tx.employee.findFirst({
          where: {
            id,
            tenantId: user.tenantId,
            archivedAt: null,
          },
        });

        await recordAudit(tx, user, 'UPDATED', 'EMPLOYEE', id, Object.keys(data));
        return {
          message: 'Employee updated successfully',
          employee,
        };
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            'Employee code or work email already exists for this company',
          );
        }

        throw error;
      }
    });
  }

  // UPDATE EMPLOYEE STATUS
  @Patch(':id/status')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async updateEmployeeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateEmployeeStatusDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      await lockSeats(tx, user.tenantId);
      const current = await tx.employee.findFirst({ where: { id, tenantId: user.tenantId, archivedAt: null }, select: {
        status: true, user: { select: { id: true, role: true, status: true, tenantId: true } },
      } });
      const account = current?.user;
      const changed = ['status'];
      if (account && (body.status === EmployeeStatus.EXITED || current.status === EmployeeStatus.EXITED)) {
        const exiting = body.status === EmployeeStatus.EXITED;
        if (account.tenantId !== user.tenantId || account.id === user.userId || account.role === Role.OWNER ||
            (user.role !== Role.OWNER && (!exiting || account.role === Role.ADMIN || account.role === Role.HR_MANAGER))) {
          throw new ForbiddenException('This account requires an authorized workspace owner.');
        }
        const identity = { id: account.id, tenantId: user.tenantId };
        if (exiting) {
          await tx.user.updateMany({
            where: identity,
            data: { ...(account.status === 'ACTIVE' ? { status: 'OFFBOARDED' as const } : {}),
              resetHash: null, resetUntil: null, emailNotices: false },
          });
          await tx.authSession.updateMany({
            where: { tenantId: user.tenantId, userId: account.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          changed.push('accessRevoked');
        } else if (account.status === 'OFFBOARDED') {
          await tx.user.updateMany({ where: { ...identity, status: 'OFFBOARDED' }, data: { status: 'ACTIVE' } });
          changed.push('accessRestored');
        }
      }
      if (current?.status === EmployeeStatus.EXITED && body.status !== EmployeeStatus.EXITED) await requireSeat(tx, user.tenantId);
      const result = await tx.employee.updateMany({
        where: {
          id,
          tenantId: user.tenantId,
          archivedAt: null,
        },
        data: {
          status: body.status,
          ...(body.status === EmployeeStatus.EXITED ? {monthlyCredit: 0, creditStart: null, creditActor: null} : {}),
        },
      });

      if (result.count !== 1) {
        throw new NotFoundException('Employee not found');
      }

      const employee = await tx.employee.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
          archivedAt: null,
        },
      });

      await recordAudit(tx, user, 'STATUS_CHANGED', 'EMPLOYEE', id, changed);
      return {
        message: 'Employee status updated successfully',
        employee,
      };
    });
  }

  // CREATE EMPLOYEE
  @Post()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async createEmployee(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateEmployeeDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const {
        employeeCode,
        fullName,
        workEmail,
        departmentId,
        jobTitle,
        joiningDate,
      } = body;

      if (departmentId) {
        const department = await tx.department.findFirst({
          where: {
            id: departmentId,
            tenantId: user.tenantId,
          },
        });

        if (!department) {
          throw new BadRequestException(
            'Invalid department for this tenant',
          );
        }
      }

      await lockSeats(tx, user.tenantId);
      await requireSeat(tx, user.tenantId);
      try {
        const employee = await tx.employee.create({
          data: {
            tenantId: user.tenantId,
            employeeCode,
            fullName,
            workEmail,
            departmentId,
            jobTitle,
            joiningDate: joiningDate
              ? new Date(joiningDate)
              : undefined,
          },
        });

        await recordAudit(tx, user, 'CREATED', 'EMPLOYEE', employee.id);
        return {
          message: 'Employee created successfully',
          employee,
        };
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            'Employee code or work email already exists for this company',
          );
        }

        throw error;
      }
    });
  }

  @Patch(':id/archive')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  archiveEmployee(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.setArchived(id, user, true);
  }

  @Patch(':id/restore')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  restoreEmployee(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.setArchived(id, user, false);
  }

  private setArchived(id: string, user: AuthenticatedUser, archive: boolean) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      await lockSeats(tx, user.tenantId);
      const where = { id, tenantId: user.tenantId };
      const result = await tx.employee.updateMany({
        where: { ...where, archivedAt: archive ? null : { not: null },
          ...(archive ? { status: EmployeeStatus.EXITED } : {}) },
        data: { archivedAt: archive ? new Date() : null },
      });
      if (result.count !== 1) {
        const employee = await tx.employee.findFirst({ where, select: { id: true } });
        if (!employee) throw new NotFoundException('Employee not found');
        throw new ConflictException(archive
          ? 'Only unarchived, exited employees can be archived'
          : 'Employee is not archived');
      }
      await recordAudit(tx, user, archive ? 'ARCHIVED' : 'RESTORED', 'EMPLOYEE', id, ['archivedAt']);
      return { message: archive ? 'Employee archived successfully' : 'Employee restored successfully' };
    });
  }

  @Get('archived')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async getArchivedEmployees(@CurrentUser() user: AuthenticatedUser) {
    const employees = await this.prisma.inTenant(user.tenantId, (tx) =>
      tx.employee.findMany({
        where: { tenantId: user.tenantId, archivedAt: { not: null } },
        orderBy: { archivedAt: 'desc' },
      }),
    );
    return { totalEmployees: employees.length, employees };
  }

  // GET EMPLOYEES FOR AUTHENTICATED TENANT
  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async getEmployees(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const employees = await tx.employee.findMany({
        where: {
          tenantId: user.tenantId,
          archivedAt: null,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      return {
        message: 'Employees retrieved successfully',
        totalEmployees: employees.length,
        employees,
      };
    });
  }
}
