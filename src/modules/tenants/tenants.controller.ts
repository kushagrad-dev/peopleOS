import { checkPassword } from '../auth/password-policy';

import {
  Controller,
  Post,
  Body,
  ConflictException,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { Prisma, Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.services';
import { AuthRateLimitGuard } from '../auth/guards/auth-rate-limit.guard';
import { CreateTenantDto } from './dto/create-tenant.dto';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(AuthRateLimitGuard)
  @Post()
  async createTenant(@Body() body: CreateTenantDto) {
    if (Buffer.byteLength(body.password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 UTF-8 bytes');
    }
    checkPassword(body.password);
    const passwordHash = await bcrypt.hash(body.password, 12);

    try {
      const tenantId = randomUUID();
      const result = await this.prisma.inTenant(tenantId, async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            id: tenantId,
            name: body.name,
            slug: body.slug,
          },
        });

        const owner = await tx.user.create({
          data: {
            tenantId: tenant.id,
            fullName: body.fullName,
            email: body.email,
            passwordHash,
            role: Role.OWNER,
            status: UserStatus.ACTIVE,
          },
          select: {
            id: true,
            tenantId: true,
            fullName: true,
            email: true,
            role: true,
            status: true,
            createdAt: true,
          },
        });

        return { tenant, owner };
      });

      return {
        message: 'Company and owner account created successfully',
        ...result,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This company slug or owner email is already taken',
        );
      }

      throw error;
    }
  }
}
