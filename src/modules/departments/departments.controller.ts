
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

import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  CurrentUser,
  AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';

@Controller('departments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
export class DepartmentsController {
  constructor(private readonly prisma: PrismaService) {}

  // CREATE DEPARTMENT
  @Post()
  async createDepartment(
    @CurrentUser() user: AuthenticatedUser,
    @Body()
    body: {
      name: string;
    },
  ) {
    const { name } = body;

    if (!name || !name.trim()) {
      throw new BadRequestException(
        'Department name is required',
      );
    }

    try {
      const department = await this.prisma.department.create({
        data: {
          tenantId: user.tenantId,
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

      throw error;
    }
  }

  // GET ALL DEPARTMENTS OF AUTHENTICATED TENANT
  @Get()
  async getDepartments(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const departments = await this.prisma.department.findMany({
      where: {
        tenantId: user.tenantId,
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
    @CurrentUser() user: AuthenticatedUser,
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
      await this.prisma.department.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
        },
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
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const department =
      await this.prisma.department.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
        },
        include: {
          employees: {
            where: {
              tenantId: user.tenantId,
            },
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
