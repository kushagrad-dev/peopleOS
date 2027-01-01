import { BadRequestException } from '@nestjs/common';
import { MONTH, CURRENCIES, MAX_COMPONENT } from './payroll.dto';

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

export function adjustedPay(base: Components & {currency:string}, change: import('./payroll.dto').AdjustmentDto) {
  if (!MONTH.test(change.period) || !CURRENCIES.includes(change.currency)) {
    throw new BadRequestException('Invalid payroll period or currency');
  }
  calculatePay(base);
  const unsigned = [change.bonus, change.reimbursement, change.deduction, Math.abs(change.correction)];
  if (!Number.isSafeInteger(change.correction) ||
      unsigned.some(amount => !Number.isSafeInteger(amount) || amount < 0 || amount > MAX_COMPONENT)) {
    throw new BadRequestException('Invalid adjustment amount');
  }
  const [year,month]=change.period.split('-').map(Number);
  const days=new Date(Date.UTC(year,month,0)).getUTCDate();
  const payable=change.payableDays??days;
  if(!Number.isInteger(payable) || payable < 0 || payable>days || base.currency!==change.currency) throw new BadRequestException('Check payable days and currency');
  return calculatePay({
    baseMinor:Math.round(base.baseMinor*payable/days),
    allowanceMinor:base.allowanceMinor+change.bonus+change.reimbursement+Math.max(change.correction,0),
    deductionMinor:base.deductionMinor+change.deduction+Math.max(-change.correction,0)
  });
}
