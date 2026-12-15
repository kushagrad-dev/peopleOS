
import {
  Controller,
  Post,
  Body,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.services';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  async createTenant(
    @Body() body: { name: string; slug: string },
  ) {
    const name = body.name?.trim();
    const slug = body.slug?.trim().toLowerCase();

    if (!name || !slug) {
      throw new BadRequestException(
        'Company name and slug are required',
      );
    }

    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug },
    });

    if (existingTenant) {
      throw new BadRequestException(
        'This company slug is already taken',
      );
    }

    const tenant = await this.prisma.tenant.create({
      data: {
        name,
        slug,
      },
    });

    return {
      message: 'Company created successfully',
      tenant,
    };
  }
}
