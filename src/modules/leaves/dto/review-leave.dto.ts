import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { LeaveRequestStatus } from '@prisma/client';

export class ReviewLeaveDto {
  @IsIn([
    LeaveRequestStatus.APPROVED,
    LeaveRequestStatus.REJECTED,
  ])
  status!: LeaveRequestStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNote?: string;
}