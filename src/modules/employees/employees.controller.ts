
import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  Query,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly prisma: PrismaService) {}

  // UPDATE EMPLOYEE
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Patch(':id')
  async updateEmployee(
    @Param('id') id: string,
    @Body()
    body: {
      employeeCode?: string;
      fullName?: string;
      workEmail?: string;
      departmentId?: string;
      jobTitle?: string;
      joiningDate?: string;
    },
  ) {
    if (!body || Object.keys(body).length === 0) {
      throw new BadRequestException(
        'At least one field is required to update',
      );
    }

    const existingEmployee =
      await this.prisma.employee.findUnique({
        where: { id },
      });

    if (!existingEmployee) {
      throw new NotFoundException('Employee not found');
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
      data.departmentId = body.departmentId;
    }

    if (body.jobTitle !== undefined) {
      data.jobTitle = body.jobTitle;
    }

    if (body.joiningDate !== undefined) {
      const date = new Date(body.joiningDate);

      if (isNaN(date.getTime())) {
        throw new BadRequestException('Invalid joining date');
      }

      data.joiningDate = date;
    }

    try {
      const employee = await this.prisma.employee.update({
        where: { id },
        data,
      });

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

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException('Invalid department ID');
      }

      throw error;
    }
  }

  // UPDATE EMPLOYEE STATUS
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Patch(':id/status')
  async updateEmployeeStatus(
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    const allowedStatuses = ['ACTIVE', 'ON_LEAVE', 'EXITED'];

    if (!body || !allowedStatuses.includes(body.status)) {
      throw new BadRequestException(
        'Invalid status. Allowed values: ACTIVE, ON_LEAVE, EXITED',
      );
    }

    const existingEmployee =
      await this.prisma.employee.findUnique({
        where: { id },
      });

    if (!existingEmployee) {
      throw new NotFoundException('Employee not found');
    }

    const employee = await this.prisma.employee.update({
      where: { id },
      data: {
        status: body.status as Prisma.EmployeeUpdateInput['status'],
      },
    });

    return {
      message: 'Employee status updated successfully',
      employee,
    };
  }

  // CREATE EMPLOYEE
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  @Post()
  async createEmployee(
    @Body()
    body: {
      tenantId: string;
      employeeCode: string;
      fullName: string;
      workEmail: string;
      departmentId?: string;
      jobTitle?: string;
      joiningDate?: string;
    },
  ) {
    const {
      tenantId,
      employeeCode,
      fullName,
      workEmail,
      departmentId,
      jobTitle,
      joiningDate,
    } = body;

    if (!tenantId || !employeeCode || !fullName || !workEmail) {
      throw new BadRequestException(
        'Tenant ID, employee code, full name, and work email are required',
      );
    }

    try {
      const employee = await this.prisma.employee.create({
        data: {
          tenantId,
          employeeCode: employeeCode.trim(),
          fullName: fullName.trim(),
          workEmail: workEmail.trim().toLowerCase(),
          departmentId,
          jobTitle,
          joiningDate: joiningDate
            ? new Date(joiningDate)
            : undefined,
        },
      });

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

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'Invalid tenant ID or department ID',
        );
      }

      throw error;
    }
  }

  // GET ALL EMPLOYEES OF A COMPANY
  @Get()
  async getEmployees(
    @Query('tenantId') tenantId: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const employees = await this.prisma.employee.findMany({
      where: {
        tenantId,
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
  }
}
