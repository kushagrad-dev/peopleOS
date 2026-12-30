import { LaunchModule } from './modules/launch/launch.module';
import { FounderModule } from './modules/founder/founder.module';
import { PersonnelModule } from './modules/personnel/personnel.module';
import { AttendanceModule } from './modules/attendance/attendance.module';

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BillingModule } from './modules/billing/billing.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { AssistantModule } from './modules/assistant/assistant.module';
import { AuditModule } from './modules/audit/audit.module';
import { LeavesModule } from './modules/leaves/leaves.module';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    HealthModule,
    PrismaModule,
    TenantsModule,
    EmployeesModule,
    DepartmentsModule,
    AuthModule,
    LeavesModule,
    AuditModule,
    AssistantModule,
    PayrollModule,
    BillingModule,
    AttendanceModule,
    PersonnelModule,
    FounderModule,
    LaunchModule,
  ],
})
export class AppModule {}
