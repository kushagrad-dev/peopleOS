import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.services';
import { PayrollService } from './payroll.service';

describe('payroll review', () => {
  const owner = {
    tenantId: 'tenant',
    userId: 'owner',
    role: Role.OWNER,
    email: 'owner@example.test',
  };
  const period = '2027-01';
  const person = { id: 'staff', fullName: 'Sample Person', employeeCode: 'E1' };
  const salary = {
    employeeId: 'staff',
    currency: 'INR',
    baseMinor: 50000,
    allowanceMinor: 1000,
    deductionMinor: 200,
    effectiveMonth: period,
  };
  const item = {
    ...salary,
    employeeCode: 'E1',
    employeeName: person.fullName,
    grossMinor: 51000,
    netMinor: 50800,
    adjustment: null,
  };
  const draft = {
    id: 'run',
    period,
    status: 'DRAFT',
    revision: 1,
    items: [item],
  };
  function setup() {
    const tx = {
      $queryRaw: jest.fn(),
      employee: {
        findMany: jest.fn().mockResolvedValue([person]),
        findFirst: jest.fn().mockResolvedValue(person),
      },
      payrollAdjustment: {
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({ id: 'change' }),
      },
      salaryStructure: {
        findMany: jest.fn().mockResolvedValue([salary]),
        upsert: jest.fn().mockResolvedValue({ id: 'salary' }),
      },
      payrollRun: {
        findUnique: jest.fn().mockResolvedValue(draft),
        create: jest.fn().mockResolvedValue(draft),
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([draft]),
      },
      payrollItem: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      auditEvent: { create: jest.fn() },
    };
    const inTenant = jest.fn((_scope, fn) => fn(tx));
    return {
      tx,
      inTenant,
      api: new PayrollService({ inTenant } as unknown as PrismaService),
    };
  }
  it.each([Role.EMPLOYEE, Role.HR_MANAGER, Role.MANAGER])(
    'denies %s before any database access',
    (role) => {
      const { api, inTenant } = setup();
      expect(() => api.salaries({ ...owner, role }, period)).toThrow(
        ForbiddenException,
      );
      expect(() => api.preview({ ...owner, role }, period)).toThrow(
        ForbiddenException,
      );
      expect(() => api.approve({ ...owner, role }, 'run', 1)).toThrow(
        ForbiddenException,
      );
      expect(inTenant).not.toHaveBeenCalled();
    },
  );
  it('joins adjustments and effective salary by employee', async () => {
    const { tx, api } = setup();
    tx.payrollAdjustment.findMany.mockResolvedValue([
      { employeeId: 'other', bonus: 50 },
      { employeeId: 'staff', bonus: 20 },
    ]);
    expect((await api.salaries(owner, period)).employees[0]).toMatchObject({
      salary,
      adjustment: { bonus: 20 },
    });
    expect(tx.salaryStructure.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 'tenant',
      employeeId: { in: ['staff'] },
      effectiveMonth: { lte: period },
    });
  });
  it('creates a scoped preview with an audit event', async () => {
    const { tx, api } = setup();
    tx.payrollRun.findUnique.mockResolvedValueOnce(null);
    const preview = await api.preview(owner, period);
    expect(preview.totals[0].netMinor).toBe(50800);
    expect(tx.payrollItem.createMany.mock.calls[0][0].data[0]).toMatchObject({
      tenantId: 'tenant',
      employeeId: 'staff',
      runId: 'run',
      netMinor: 50800,
    });
    expect(tx.auditEvent.create.mock.calls[0][0].data).toMatchObject({
      entityId: 'run',
      actorId: 'owner',
      action: 'CREATED',
    });
  });
  it('returns the stored snapshot on another preview', async () => {
    const { tx, api } = setup();
    expect((await api.preview(owner, period)).run).toEqual(draft);
    expect(tx.payrollRun.create).not.toHaveBeenCalled();
  });
  it.each(['salary', 'eligibility', 'name', 'currency'])(
    'requires review after a change in %s',
    async (field) => {
      const { tx, api } = setup();
      if (field === 'salary')
        tx.salaryStructure.findMany.mockResolvedValue([
          { ...salary, baseMinor: 50100 },
        ]);
      if (field === 'eligibility') tx.employee.findMany.mockResolvedValue([]);
      if (field === 'name')
        tx.employee.findMany.mockResolvedValue([
          { ...person, fullName: 'New name' },
        ]);
      if (field === 'currency')
        tx.salaryStructure.findMany.mockResolvedValue([
          { ...salary, currency: 'EUR' },
        ]);
      await expect(api.approve(owner, 'run', 1)).rejects.toThrow(
        ConflictException,
      );
      expect(tx.payrollRun.update).not.toHaveBeenCalled();
    },
  );
  it('refreshes only the requested draft and advances its revision', async () => {
    const { tx, api } = setup();
    await api.refresh(owner, 'run', 1);
    expect(tx.payrollItem.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant', runId: 'run' },
    });
    expect(tx.payrollRun.update.mock.calls[0][0].data).toEqual({
      revision: { increment: 1 },
    });
  });
  it('allows an unchanged approval and ignores repeat submissions', async () => {
    const { tx, api } = setup();
    tx.payrollRun.findUnique
      .mockResolvedValueOnce(draft)
      .mockResolvedValue({ ...draft, status: 'APPROVED' });
    await api.approve(owner, 'run', 1);
    await api.approve(owner, 'run', 1);
    expect(tx.payrollRun.update).toHaveBeenCalledTimes(1);
    expect(tx.auditEvent.create).toHaveBeenCalledTimes(1);
  });
  it('limits download and history to approved personal payslips', async () => {
    const { tx, api } = setup();
    await expect(api.download(owner, 'unknown')).rejects.toThrow(
      NotFoundException,
    );
    await api.myPayslips(owner);
    const scope = {
      tenantId: 'tenant',
      employee: { userId: 'owner' },
      run: { status: 'APPROVED' },
    };
    expect(tx.payrollItem.findFirst.mock.calls[0][0].where).toEqual({
      ...scope,
      id: 'unknown',
    });
    expect(tx.payrollItem.findMany.mock.calls[0][0].where).toEqual(scope);
    expect(tx.auditEvent.create).not.toHaveBeenCalled();
  });
  it('refuses a missing salary when building a draft', async () => {
    const { tx, api } = setup();
    tx.salaryStructure.findMany.mockResolvedValue([]);
    await expect(api.refresh(owner, 'run', 1)).rejects.toThrow(
      ConflictException,
    );
    expect(tx.payrollItem.deleteMany).not.toHaveBeenCalled();
  });
  it('requires a current employee before saving salary', async () => {
    const { tx, api } = setup();
    tx.employee.findFirst.mockResolvedValue(null);
    await expect(api.setSalary(owner, person.id, salary)).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.salaryStructure.upsert).not.toHaveBeenCalled();
  });
});

// These tests stop at authorization. Keep the ESM font renderer outside Jest.
jest.mock('pdfkit', () => jest.fn(() => { throw new Error('Unexpected PDF rendering'); }));
