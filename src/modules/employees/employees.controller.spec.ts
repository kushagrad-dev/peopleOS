
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { PrismaService } from '../../prisma/prisma.services';
import { Role, EmployeeStatus } from '@prisma/client';

describe('EmployeesController', () => {
  let controller: EmployeesController;

  const prismaMock = {
    inTenant: jest.fn(),
    auditEvent: { create: jest.fn() },
    employee: {
      create: jest.fn(),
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
});
