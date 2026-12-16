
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

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly prisma: PrismaService) {}

  // CREATE DEPARTMENT
  @Post()
  async createDepartment(
    @Body()
    body: {
      tenantId: string;
      name: string;
    },
  ) {
    const { tenantId, name } = body;

    if (!tenantId || !name || !name.trim()) {
      throw new BadRequestException(
        'Tenant ID and department name are required',
      );
    }

    try {
      const department = await this.prisma.department.create({
        data: {
          tenantId,
          name: name.trim(),
        },
      });

      return {
        message: 'Department created successfully',
        department,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Department already exists in this company',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException('Invalid tenant ID');
      }

      throw error;
    }
  }

  // GET ALL DEPARTMENTS OF A COMPANY
  @Get()
  async getDepartments(
    @Query('tenantId') tenantId: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const departments = await this.prisma.department.findMany({
      where: {
        tenantId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return {
      message: 'Departments retrieved successfully',
      totalDepartments: departments.length,
      departments,
    };
  }

  // UPDATE DEPARTMENT
  @Patch(':id')
  async updateDepartment(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
    },
  ) {
    if (!body || !body.name || !body.name.trim()) {
      throw new BadRequestException(
        'Department name is required',
      );
    }

    const existingDepartment =
      await this.prisma.department.findUnique({
        where: { id },
      });

    if (!existingDepartment) {
      throw new NotFoundException('Department not found');
    }

    try {
      const department = await this.prisma.department.update({
        where: { id },
        data: {
          name: body.name.trim(),
        },
      });

      return {
        message: 'Department updated successfully',
        department,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Department name already exists in this company',
        );
      }

      throw error;
    }
  }

  // GET EMPLOYEES IN A DEPARTMENT
  @Get(':id/employees')
  async getDepartmentEmployees(
    @Param('id') id: string,
  ) {
    const department =
      await this.prisma.department.findUnique({
        where: { id },
        include: {
          employees: {
            orderBy: {
              createdAt: 'desc',
            },
          },
        },
      });

    if (!department) {
      throw new NotFoundException('Department not found');
    }

    return {
      message: 'Department employees retrieved successfully',
      department,
      totalEmployees: department.employees.length,
      employees: department.employees,
    };
  }
}
