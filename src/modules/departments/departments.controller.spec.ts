
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { DepartmentsController } from './departments.controller';
import { PrismaService } from '../../prisma/prisma.services';
import { Role } from '@prisma/client';

describe('DepartmentsController', () => {
  let controller: DepartmentsController;

  const prismaMock = {
    inTenant: jest.fn(),
    auditEvent: { create: jest.fn() },
    department: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    employee: {
      findMany: jest.fn(),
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
      controllers: [DepartmentsController],
      providers: [
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    controller = module.get<DepartmentsController>(DepartmentsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should update a department using both department ID and tenant ID', async () => {
    prismaMock.department.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.department.findFirst.mockResolvedValue({
      id: 'department-1',
      tenantId: 'tenant-1',
      name: 'Engineering',
    });

    await controller.updateDepartment(
      'department-1',
      user,
      { name: 'Engineering' },
    );

    expect(prismaMock.department.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'department-1',
          tenantId: 'tenant-1',
        },
      }),
    );
  });

  it('should return 404 when department update matches no tenant-owned record', async () => {
    prismaMock.department.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      controller.updateDepartment(
        'department-1',
        user,
        { name: 'Engineering' },
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
