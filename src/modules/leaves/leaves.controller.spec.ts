
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  LeaveRequestStatus,
  LeaveType,
  Role,
} from '@prisma/client';

import { LeavesController } from './leaves.controller';
import { PrismaService } from '../../prisma/prisma.services';

describe('LeavesController', () => {
  let controller: LeavesController;

  const user = {
    userId: 'user-1',
    tenantId: 'tenant-1',
    email: 'employee@example.com',
    role: Role.EMPLOYEE,
  };

  const prismaMock = {
    inTenant: jest.fn(),
    $queryRaw: jest.fn(),
    employeeAllowance: { findMany: jest.fn().mockResolvedValue([]) },
    workCalendar: { findFirst: jest.fn().mockResolvedValue(null) },
    leavePolicy: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    leaveNotification: { create: jest.fn(), createMany: jest.fn() },
    auditEvent: { create: jest.fn() },
    employee: {
      findFirst: jest.fn(),
    },
    leaveRequest: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.leaveRequest.findMany.mockResolvedValue([]);
    prismaMock.inTenant.mockImplementation((_tenant, action) => action(prismaMock));

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LeavesController],
      providers: [
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
      ],
    }).compile();

    controller = module.get<LeavesController>(LeavesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createLeave', () => {
    const body = {
      leaveType: LeaveType.CASUAL,
      startDate: '2026-12-28',
      endDate: '2026-12-30',
      reason: 'Personal work',
    };

    it('should create a leave request for the authenticated employee', async () => {
      prismaMock.employee.findFirst.mockResolvedValue({
        id: 'employee-1',
      });

      prismaMock.leaveRequest.create.mockResolvedValue({
        id: 'leave-1',
        tenantId: 'tenant-1',
        employeeId: 'employee-1',
        status: LeaveRequestStatus.PENDING,
      });

      await controller.createLeave(user, body);

      expect(prismaMock.employee.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant-1',
          userId: 'user-1',
        },
      });

      expect(prismaMock.leaveRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenantId: 'tenant-1',
            employeeId: 'employee-1',
            leaveType: LeaveType.CASUAL,
            reason: 'Personal work',
            startDate: new Date('2026-12-28T00:00:00.000Z'),
            endDate: new Date('2026-12-30T00:00:00.000Z'),
          }),
        }),
      );
    });

    it('should reject an invalid date range', async () => {
      await expect(
        controller.createLeave(user, {
          ...body,
          startDate: '2026-12-31',
          endDate: '2026-12-28',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prismaMock.employee.findFirst).not.toHaveBeenCalled();
    });

    it('should reject accounts without an employee profile', async () => {
      prismaMock.employee.findFirst.mockResolvedValue(null);

      await expect(
        controller.createLeave(user, body),
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.leaveRequest.create).not.toHaveBeenCalled();
    });
  });

  describe('getMyLeaves', () => {
    it('should retrieve only the authenticated employee requests', async () => {
      prismaMock.employee.findFirst.mockResolvedValue({
        id: 'employee-1',
      });

      prismaMock.leaveRequest.findMany.mockResolvedValue([
        { id: 'leave-1' },
      ]);

      await controller.getMyLeaves(user);

      expect(prismaMock.leaveRequest.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant-1',
          employeeId: 'employee-1',
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
    });
  });

  describe('getAllLeaves', () => {
    it('should retrieve leave requests only for the authenticated tenant', async () => {
      prismaMock.leaveRequest.findMany.mockResolvedValue([]);

      await controller.getAllLeaves({
        ...user,
        role: Role.HR_MANAGER,
      });

      expect(prismaMock.leaveRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tenantId: 'tenant-1',
          },
        }),
      );
    });
  });

  describe('reviewLeave', () => {
    it('should reject reviewing an employee own leave request', async () => {
      prismaMock.leaveRequest.findFirst.mockResolvedValue({
        id: 'leave-1',
        employee: {
          userId: 'user-1',
        },
      });

      await expect(
        controller.reviewLeave(
          'leave-1',
          { ...user, role: Role.HR_MANAGER },
          { status: LeaveRequestStatus.APPROVED },
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prismaMock.leaveRequest.updateMany).not.toHaveBeenCalled();
    });

    it('should reject a leave request outside the tenant', async () => {
      prismaMock.leaveRequest.findFirst.mockResolvedValue(null);

      await expect(
        controller.reviewLeave(
          'leave-1',
          { ...user, role: Role.HR_MANAGER },
          { status: LeaveRequestStatus.APPROVED },
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.leaveRequest.updateMany).not.toHaveBeenCalled();
    });

    it('should review a pending leave request using tenant-scoped conditions', async () => {
      prismaMock.leaveRequest.findFirst
        .mockResolvedValueOnce({
          id: 'leave-1',
          employee: {
            userId: 'employee-user-1',
          },
        })
        .mockResolvedValueOnce({
          id: 'leave-1',
          status: LeaveRequestStatus.APPROVED,
        });

      prismaMock.leaveRequest.updateMany.mockResolvedValue({
        count: 1,
      });

      await controller.reviewLeave(
        'leave-1',
        { ...user, role: Role.HR_MANAGER },
        {
          status: LeaveRequestStatus.APPROVED,
          reviewNote: 'Approved',
        },
      );

      expect(prismaMock.leaveRequest.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'leave-1',
            tenantId: 'tenant-1',
            status: LeaveRequestStatus.PENDING,
          },
          data: expect.objectContaining({
            status: LeaveRequestStatus.APPROVED,
            reviewedById: 'user-1',
            reviewNote: 'Approved',
          }),
        }),
      );
    });

    it('should reject a request that has already been reviewed', async () => {
      prismaMock.leaveRequest.findFirst.mockResolvedValue({
        id: 'leave-1',
        employee: {
          userId: 'employee-user-1',
        },
      });

      prismaMock.leaveRequest.updateMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        controller.reviewLeave(
          'leave-1',
          { ...user, role: Role.HR_MANAGER },
          { status: LeaveRequestStatus.REJECTED },
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('cancelLeave', () => {
    it('should cancel only the authenticated employee pending request', async () => {
      prismaMock.employee.findFirst.mockResolvedValue({
        id: 'employee-1',
      });

      prismaMock.leaveRequest.updateMany.mockResolvedValue({
        count: 1,
      });

      await controller.cancelLeave('leave-1', user);

      expect(prismaMock.leaveRequest.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'leave-1',
            tenantId: 'tenant-1',
            employeeId: 'employee-1',
            status: LeaveRequestStatus.PENDING,
          },
          data: {
            status: LeaveRequestStatus.CANCELLED,
          },
        }),
      );
    });

    it('should reject cancellation of a request that is not pending or owned by the employee', async () => {
      prismaMock.employee.findFirst.mockResolvedValue({
        id: 'employee-1',
      });

      prismaMock.leaveRequest.updateMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        controller.cancelLeave('leave-1', user),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
