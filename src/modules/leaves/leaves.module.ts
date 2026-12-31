import { PlanningController } from './planning.controller';
import { TimeController } from './time.controller';
import { Module } from '@nestjs/common';
import { LeavesController } from './leaves.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [PlanningController, TimeController, LeavesController],
})
export class LeavesModule {}