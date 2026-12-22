
import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UseGuards,
} from '@nestjs/common';

import { Prisma, Role, EmployeeStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';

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
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateEmployeeDto,
  ) {
    if (Object.keys(body).length === 0) {
      throw new BadRequestException(
        'At least one field is required to update',
      );
    }

    const existingEmployee = await this.prisma.employee.findFirst({
      where: { id, tenantId: user.tenantId },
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
      const department = await this.prisma.department.findFirst({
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

      throw error;
    }
  }

  // UPDATE EMPLOYEE STATUS
  @Patch(':id/status')
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async updateEmployeeStatus(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateEmployeeStatusDto,
  ) {
    const existingEmployee = await this.prisma.employee.findFirst({
      where: { id, tenantId: user.tenantId },
    });

    if (!existingEmployee) {
      throw new NotFoundException('Employee not found');
    }

    const employee = await this.prisma.employee.update({
      where: { id },
      data: { status: body.status },
    });

    return {
      message: 'Employee status updated successfully',
      employee,
    };
  }

  // CREATE EMPLOYEE
  @Post()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async createEmployee(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateEmployeeDto,
  ) {
    const {
      employeeCode,
      fullName,
      workEmail,
      departmentId,
      jobTitle,
      joiningDate,
    } = body;

    if (departmentId) {
      const department = await this.prisma.department.findFirst({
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

    try {
      const employee = await this.prisma.employee.create({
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
  }

  // GET EMPLOYEES FOR AUTHENTICATED TENANT
  @Get()
  @Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
  async getEmployees(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const employees = await this.prisma.employee.findMany({
      where: {
        tenantId: user.tenantId,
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
