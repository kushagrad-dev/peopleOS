import { IsEnum, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { LeaveType } from '@prisma/client';

export class LeavePolicyDto {
  @IsInt() @Min(2000) @Max(2100)
  year!: number;
  @IsEnum(LeaveType)
  leaveType!: LeaveType;
  @IsInt() @Min(0) @Max(366)
  allowanceDays!: number;
}

export class AssignManagerDto {
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  managerUserId!: string | null;
}
