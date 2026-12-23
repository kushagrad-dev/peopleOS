
import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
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

import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';

@Controller('departments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.OWNER, Role.ADMIN, Role.HR_MANAGER)
export class DepartmentsController {
  constructor(private readonly prisma: PrismaService) {}

  // CREATE DEPARTMENT
  @Post()
  async createDepartment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateDepartmentDto,
  ) {
    try {
      const department = await this.prisma.department.create({
        data: {
          tenantId: user.tenantId,
          name: body.name,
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
    @Body() body: UpdateDepartmentDto,
  ) {
    try {
      const result = await this.prisma.department.updateMany({
        where: {
          id,
          tenantId: user.tenantId,
        },
        data: {
          name: body.name,
        },
      });

      if (result.count !== 1) {
        throw new NotFoundException('Department not found');
      }

      const department = await this.prisma.department.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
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
    const department = await this.prisma.department.findFirst({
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
