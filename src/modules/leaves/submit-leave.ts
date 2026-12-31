import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, LeaveRequestStatus, type Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import type { CreateLeaveDto } from './dto/create-leave.dto';

import { enforceBalance, lockLeaves, notifyReviewers } from './leave-balances';
import { recordAudit } from '../audit/audit-event';

export async function submitLeave(tx: Prisma.TransactionClient, user: AuthenticatedUser, body: CreateLeaveDto) {
  const startDate = new Date(`${body.startDate}T00:00:00.000Z`);
  const endDate = new Date(`${body.endDate}T00:00:00.000Z`);

  if (startDate > endDate) {
    throw new BadRequestException(
      'Start date cannot be after end date',
    );
  }

  const reason = body.reason.trim();

  if (!reason) {
    throw new BadRequestException(
      'Leave reason cannot be empty',
    );
  }

  await lockLeaves(tx, user.tenantId);
  const employee = await tx.employee.findFirst({
    where: {
      tenantId: user.tenantId,
      userId: user.userId,
    },
  });

  if (!employee) {
    throw new NotFoundException(
      'Employee profile not found for this account',
    );
  }

  if (employee.archivedAt || employee.status === EmployeeStatus.EXITED) {
    throw new ConflictException('Exited or archived employees cannot submit leave');
  }

  // Prevent overlapping pending or approved leave requests.
  const overlappingLeave =
    await tx.leaveRequest.findFirst({
      where: {
        tenantId: user.tenantId,
        employeeId: employee.id,
        status: {
          in: [
            LeaveRequestStatus.PENDING,
            LeaveRequestStatus.APPROVED,
          ],
        },
        startDate: {
          lte: endDate,
        },
        endDate: {
          gte: startDate,
        },
      },
    });

  if (overlappingLeave) {
    throw new ConflictException(
      'You already have a pending or approved leave request for overlapping dates',
    );
  }

  const charges = await enforceBalance(tx, user.tenantId, employee.id, body.leaveType, startDate, endDate, employee.region);
  const leave = await tx.leaveRequest.create({
    data: {
      tenantId: user.tenantId,
      employeeId: employee.id,
      leaveType: body.leaveType,
      startDate,
      endDate,
      reason,
      ...charges,
    },
  });

  await notifyReviewers(tx, user.tenantId, user.userId, employee.managerUserId, leave.id, 'SUBMITTED');
  await recordAudit(tx, user, 'CREATED', 'LEAVE_REQUEST', leave.id);
  return {
    message: 'Leave request submitted successfully',
    leave,
  };
}
