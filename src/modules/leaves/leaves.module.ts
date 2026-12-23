import { Module } from '@nestjs/common';
import { LeavesController } from './leaves.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [LeavesController],
})
export class LeavesModule {}