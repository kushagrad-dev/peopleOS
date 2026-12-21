
import { Module } from '@nestjs/common';
import { DepartmentsController } from './departments.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],//prisma provides the database connection and AuthModule provides authentication and authorization functionalities
  controllers: [DepartmentsController],
})
export class DepartmentsModule {}
