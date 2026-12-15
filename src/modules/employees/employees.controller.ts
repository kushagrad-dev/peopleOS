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
} from '@nestjs/common';

import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly prisma: PrismaService) {}

  // CREATE EMPLOYEE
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
      throw new BadRequestException(
        'Tenant ID is required',
      );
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
