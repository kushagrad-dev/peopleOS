import { BadRequestException } from '@nestjs/common';
import { MAX_COMPONENT } from './payroll.dto';

export type Components = { baseMinor: number; allowanceMinor: number; deductionMinor: number };

export function calculatePay({ baseMinor, allowanceMinor, deductionMinor }: Components) {
  if (![baseMinor, allowanceMinor, deductionMinor].every(n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_COMPONENT)) {
    throw new BadRequestException('Salary components must be non-negative integer minor units within the supported range');
  }
  const grossMinor = baseMinor + allowanceMinor;
  if (deductionMinor > grossMinor) throw new BadRequestException('Deductions cannot exceed gross pay');
  return { baseMinor, allowanceMinor, deductionMinor, grossMinor, netMinor: grossMinor - deductionMinor };
}

export function totalsByCurrency(items: (Components & { currency: string; grossMinor: number; netMinor: number })[]) {
  const totals = new Map<string, { currency: string; grossMinor: number; deductionMinor: number; netMinor: number }>();
  for (const item of items) {
    const total = totals.get(item.currency) ?? { currency: item.currency, grossMinor: 0, deductionMinor: 0, netMinor: 0 };
    total.grossMinor += item.grossMinor;
    total.deductionMinor += item.deductionMinor;
    total.netMinor += item.netMinor;
    totals.set(item.currency, total);
  }
  return [...totals.values()];
}
