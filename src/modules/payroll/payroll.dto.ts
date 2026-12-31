import { IsOptional, MaxLength, IsString, IsIn, IsInt, Matches, Max, Min } from 'class-validator';

export const MONTH = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];
export const MAX_COMPONENT = 1_000_000_000;

export class SalaryDto {
  @Matches(MONTH)
  effectiveMonth!: string;

  @IsIn(CURRENCIES)
  currency!: string;

  @IsInt() @Min(0) @Max(MAX_COMPONENT)
  baseMinor!: number;

  @IsInt() @Min(0) @Max(MAX_COMPONENT)
  allowanceMinor!: number;

  @IsInt() @Min(0) @Max(MAX_COMPONENT)
  deductionMinor!: number;
}

export class PayrollPeriodDto {
  @Matches(MONTH)
  period!: string;
}

export class PayrollRevisionDto {
  @IsInt() @Min(1)
  revision!: number;
}

export class AdjustmentDto extends PayrollPeriodDto {
  @IsIn(CURRENCIES) currency!: string;
  @IsInt() @Min(0) @Max(MAX_COMPONENT) bonus!: number;
  @IsInt() @Min(0) @Max(MAX_COMPONENT) reimbursement!: number;
  @IsInt() @Min(-MAX_COMPONENT) @Max(MAX_COMPONENT) correction!: number;
  @IsInt() @Min(0) @Max(MAX_COMPONENT) deduction!: number;
  @IsOptional() @IsInt() @Min(0) @Max(31) payableDays!: number | null;
  @IsString() @Matches(/\S/) @MaxLength(240) reason!: string;
}
