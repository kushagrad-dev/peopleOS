
import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.services';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  getHealth() {
    return {
      status: 'ok',
      message: 'PeopleOS API is running',
    };
  }

  @Get('database')
  async checkDatabase() {
    await this.prisma.$queryRaw`SELECT 1`;

    return {
      status: 'connected',
      message: 'PeopleOS database query successful',
    };
  }
}
