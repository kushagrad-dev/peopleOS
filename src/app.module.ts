import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { EmployeesModule } from './modules/employees/employees.module';

@Module({
  imports: [HealthModule, PrismaModule, TenantsModule, EmployeesModule],
})
export class AppModule {}