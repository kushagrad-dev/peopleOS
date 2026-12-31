
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { PrismaService } from '../../prisma/prisma.services';
import { Role, EmployeeStatus } from '@prisma/client';

describe('EmployeesController', () => {
  let controller: EmployeesController;

  const prismaMock = {
    inTenant: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]),
    subscription: { findUnique: jest.fn().mockResolvedValue(null) },
    auditEvent: { create: jest.fn() },
    employee: {
      create: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    department: {
      findFirst: jest.fn(),
    },
  };

  const user = {
    userId: 'user-1',
    tenantId: 'tenant-1',
    email: 'hr@example.com',
    role: Role.HR_MANAGER,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.inTenant.mockImplementation((_tenant, action) => action(prismaMock));

    const module: TestingModule = await Test.createTestingModule({
      controllers: [EmployeesController],
      providers: [
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    controller = module.get<EmployeesController>(EmployeesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should update an employee using both employee ID and tenant ID', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.employee.findFirst.mockResolvedValue({
      id: 'employee-1',
      tenantId: 'tenant-1',
      fullName: 'Updated Name',
    });

    await controller.updateEmployee(
      'employee-1',
      user,
      { fullName: 'Updated Name' },
    );

    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({ data: { tenantId: 'tenant-1', actorId: 'user-1', action: 'UPDATED', entityType: 'EMPLOYEE', entityId: 'employee-1', changedFields: ['fullName'] } });
    expect(prismaMock.employee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'employee-1',
          tenantId: 'tenant-1',
          archivedAt: null,
        },
      }),
    );
  });

  it('should return 404 when employee update matches no tenant-owned record', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.updateEmployee(
        'employee-1',
        user,
        { fullName: 'Updated Name' },
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('should update employee status using both employee ID and tenant ID', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.employee.findFirst.mockResolvedValue({
      id: 'employee-1',
      tenantId: 'tenant-1',
      status: EmployeeStatus.ACTIVE,
    });

    await controller.updateEmployeeStatus(
      'employee-1',
      user,
      { status: EmployeeStatus.ACTIVE },
    );

    expect(prismaMock.employee.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'employee-1',
          tenantId: 'tenant-1',
          archivedAt: null,
        },
      }),
    );
  });

  it('should return 404 when employee status update matches no tenant-owned record', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.updateEmployeeStatus(
        'employee-1',
        user,
        { status: EmployeeStatus.ACTIVE },
      ),
    ).rejects.toThrow(NotFoundException);
  });
  it('archives only an exited tenant-owned record and writes an audit event', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 1 });
    await controller.archiveEmployee('employee-1', user);
    expect(prismaMock.employee.updateMany).toHaveBeenCalledWith({
      where: { id: 'employee-1', tenantId: 'tenant-1', archivedAt: null, status: EmployeeStatus.EXITED },
      data: { archivedAt: expect.any(Date) },
    });
    expect(prismaMock.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'ARCHIVED', entityId: 'employee-1' }),
    });
  });

  it('does not audit a failed archive', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.employee.findFirst.mockResolvedValue(null);
    await expect(controller.archiveEmployee('other-employee', user)).rejects.toThrow(NotFoundException);
    expect(prismaMock.auditEvent.create).not.toHaveBeenCalled();
  });

  it('restores archived records without changing employment status', async () => {
    prismaMock.employee.updateMany.mockResolvedValue({ count: 1 });
    await controller.restoreEmployee('employee-1', user);
    expect(prismaMock.employee.updateMany).toHaveBeenCalledWith({
      where: { id: 'employee-1', tenantId: 'tenant-1', archivedAt: { not: null } },
      data: { archivedAt: null },
    });
  });
});
