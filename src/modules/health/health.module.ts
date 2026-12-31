
import { OverviewController } from './overview.controller';
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [HealthController, OverviewController],
})
export class HealthModule {}
