
import {
  Injectable, Optional,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(@Optional() options?: Prisma.PrismaClientOptions) {
    const raw = process.env.DATABASE_URL;
    if (!options && raw) {
      const url = new URL(raw);
      if(!url.searchParams.has('connection_limit'))url.searchParams.set('connection_limit','10');
      if(!url.searchParams.has('pool_timeout'))url.searchParams.set('pool_timeout','8');
      options={datasources:{db:{url:url.toString()}}};
    }
    super(options);
  }
  async onModuleInit() {
    await this.$connect();
    if (process.env.NODE_ENV === 'production') {
      const [role] = await this.$queryRaw<{ safe: boolean }[]>`
        SELECT NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
          AND NOT has_table_privilege(current_user, '"AuditEvent"', 'UPDATE,DELETE,TRUNCATE')
          AND (SELECT count(*) = 23 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity
            AND NOT pg_has_role(current_user, c.relowner, 'MEMBER'))
            FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
            WHERE n.nspname = 'public' AND c.relname IN
              ('Tenant','User','Department','Employee','Invitation','LeaveRequest','AuthSession','AuditEvent','PolicyDocument','AssistantDraft','LeavePolicy','LeaveNotification','SalaryStructure','PayrollRun','PayrollItem','Subscription','BillingEvent','Attendance','WorkCalendar','EmployeeAllowance','PayrollAdjustment','TimePlan','EmployeeRecord'))
          AS safe FROM pg_roles r WHERE r.rolname = current_user
      `;
      if (!role?.safe) throw new Error('Database must use a non-owner runtime role with enforced RLS');
    }
    console.log('PeopleOS database connected successfully');
  }

  inTenant<T>(tenantId: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.scoped(tenantId, '', '', action);
  }

  byInvitation<T>(hash: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.scoped('', hash, '', action);
  }

  bySession<T>(hash: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.scoped('', '', hash, action);
  }

  private scoped<T>(
    tenant: string, invitation: string, session: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${tenant}, true) AS tenant,
        set_config('peopleos.invitation_hash', ${invitation}, true) AS invitation,
        set_config('peopleos.session_hash', ${session}, true) AS session`;
      return action(tx);
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
