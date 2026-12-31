import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';

@Controller('overview')
@UseGuards(JwtAuthGuard)
export class OverviewController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  get(@CurrentUser() user: AuthenticatedUser) {
    const { tenantId, userId, role } = user;
    const hr = role === Role.OWNER || role === Role.ADMIN || role === Role.HR_MANAGER;
    const where: Prisma.LeaveRequestWhereInput = { tenantId };
    if (!hr) where.employee = role === Role.MANAGER
      ? { managerUserId: userId, manager: { employee: { is: { archivedAt: null, status: { not: 'EXITED' } } } } }
      : { userId };
    return this.prisma.inTenant(tenantId, async tx => {
      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { name: true } });
      const notices = await tx.leaveNotification.findMany({
        where: { tenantId, userId }, orderBy: { createdAt: 'desc' }, take: 5,
      });
      const directory = hr ? await tx.employee.findMany({
        where: { tenantId, archivedAt: null }, orderBy: { fullName: 'asc' },
        select: { id: true, fullName: true, employeeCode: true, status: true, jobTitle: true,
          department: { select: { name: true } }, manager: { select: { id: true, fullName: true } } },
      }) : [];
      const leaveCounts = await tx.leaveRequest.groupBy({ by: ['status'], where, _count: true });
      return {
        directory, leaveCounts,
        workspace: tenant.name,
        employees: hr ? directory.length : null,
        departments: hr ? await tx.department.count({ where: { tenantId } }) : null,
        requests: leaveCounts.reduce((n,group)=>n+group._count,0),
        pending: leaveCounts.find(group=>group.status==='PENDING')?._count ?? 0,
        unread: await tx.leaveNotification.count({ where: { tenantId, userId, readAt: null } }),
        notifications: notices.map(({ id, event, createdAt, readAt }) => ({
          id, createdAt, readAt, type: event, title: 'Leave request ' + event.toLowerCase(),
        })),
      };
    });
  }
}
