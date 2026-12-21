
import { Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [EmployeesController],
})
export class EmployeesModule {}
