import { Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.services';
import { OverviewController } from './overview.controller';

describe('workspace overview', () => {
  const actor = {
    tenantId: 'workspace',
    userId: 'person',
    email: 'one@example.test',
  };
  function setup() {
    const tx = {
      tenant: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Workspace' }),
      },
      leaveNotification: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'notice', event: 'APPROVED', privateNote: 'internal' },
          ]),
        count: jest.fn().mockResolvedValue(1),
      },
      employee: { findMany: jest.fn().mockResolvedValue([{ id: 'one' }]) },
      department: { count: jest.fn().mockResolvedValue(2) },
      leaveRequest: {
        groupBy: jest.fn().mockResolvedValue([
          { status: 'APPROVED', _count: 3 },
          { status: 'PENDING', _count: 2 },
        ]),
      },
    };
    const inTenant = jest.fn((_tenant, fn) => fn(tx));
    const api = new OverviewController({
      inTenant,
    } as unknown as PrismaService);
    return { tx, api, inTenant };
  }

  it.each([Role.OWNER, Role.ADMIN, Role.HR_MANAGER])(
    'provides scoped counts to %s',
    async (role) => {
      const { tx, api, inTenant } = setup();
      const result = await api.get({ ...actor, role });
      expect(inTenant).toHaveBeenCalledWith('workspace', expect.any(Function));
      expect(result).toMatchObject({
        employees: 1,
        departments: 2,
        requests: 5,
        pending: 2,
        unread: 1,
      });
      expect(tx.employee.findMany.mock.calls[0][0].where).toEqual({
        tenantId: 'workspace',
        archivedAt: null,
      });
      expect(result.notifications[0]).not.toHaveProperty('privateNote');
      expect(tx.leaveNotification.findMany.mock.calls[0][0].where).toEqual({
        tenantId: 'workspace',
        userId: 'person',
      });
    },
  );

  it.each([Role.EMPLOYEE, Role.MANAGER])(
    'omits directory data for %s',
    async (role) => {
      const { tx, api } = setup();
      tx.leaveRequest.groupBy.mockResolvedValue([]);
      const result = await api.get({ ...actor, role });
      expect(result).toMatchObject({
        directory: [],
        departments: null,
        employees: null,
        pending: 0,
        requests: 0,
      });
      expect(tx.employee.findMany).not.toHaveBeenCalled();
      expect(tx.department.count).not.toHaveBeenCalled();
      const scope = tx.leaveRequest.groupBy.mock.calls[0][0].where;
      expect(scope.tenantId).toBe(actor.tenantId);
      if (role === Role.EMPLOYEE)
        expect(scope.employee).toEqual({ userId: actor.userId });
      else
        expect(scope.employee).toMatchObject({
          managerUserId: actor.userId,
          manager: {
            employee: { is: { archivedAt: null, status: { not: 'EXITED' } } },
          },
        });
    },
  );
});
