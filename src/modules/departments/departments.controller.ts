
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
import { recordAudit } from '../audit/audit-event';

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
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      try {
        const department = await tx.department.create({
          data: {
            tenantId: user.tenantId,
            name: body.name,
          },
        });

        await recordAudit(tx, user, 'CREATED', 'DEPARTMENT', department.id);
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
    });
  }

  // GET ALL DEPARTMENTS OF AUTHENTICATED TENANT
  @Get()
  async getDepartments(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const departments = await tx.department.findMany({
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
    });
  }

  // UPDATE DEPARTMENT
  @Patch(':id')
  async updateDepartment(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateDepartmentDto,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      try {
        const result = await tx.department.updateMany({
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

        const department = await tx.department.findFirst({
          where: {
            id,
            tenantId: user.tenantId,
          },
        });

        await recordAudit(tx, user, 'UPDATED', 'DEPARTMENT', id, ['name']);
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
    });
  }

  // GET EMPLOYEES IN A DEPARTMENT
  @Get(':id/employees')
  async getDepartmentEmployees(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prisma.inTenant(user.tenantId, async (tx) => {
      const department = await tx.department.findFirst({
        where: {
          id,
          tenantId: user.tenantId,
        },
        include: {
          employees: {
            where: {
              tenantId: user.tenantId,
              archivedAt: null,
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
    });
  }
}
