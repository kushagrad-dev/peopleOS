import { Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [EmployeesController],
})
export class EmployeesModule {}