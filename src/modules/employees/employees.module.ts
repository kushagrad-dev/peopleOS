import { RecordsController } from './records.controller';
import { TransferController } from './transfer.controller';

import { Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [RecordsController, TransferController, EmployeesController],
})
export class EmployeesModule {}
