import { adjustedPay, calculatePay, totalsByCurrency } from './payroll-calculation';

describe('payroll calculations', () => {
  it('adds earnings and subtracts deductions exactly in minor units', () => {
    expect(calculatePay({ baseMinor: 12345, allowanceMinor: 555, deductionMinor: 100 })).toEqual({
      baseMinor: 12345, allowanceMinor: 555, deductionMinor: 100, grossMinor: 12900, netMinor: 12800,
    });
  });
  it.each([-1, 0.1, Infinity, 1000000001])('rejects invalid component %s', baseMinor => {
    expect(() => calculatePay({ baseMinor, allowanceMinor: 0, deductionMinor: 0 })).toThrow();
  });
  it('rejects negative net pay and supports zero net pay', () => {
    expect(() => calculatePay({ baseMinor: 100, allowanceMinor: 0, deductionMinor: 101 })).toThrow();
    expect(calculatePay({ baseMinor: 100, allowanceMinor: 0, deductionMinor: 100 }).netMinor).toBe(0);
  });
  it('keeps currencies separate', () => {
    const pay = calculatePay({ baseMinor: 100, allowanceMinor: 20, deductionMinor: 10 });
    expect(totalsByCurrency([{ ...pay, currency: 'INR' }, { ...pay, currency: 'USD' }, { ...pay, currency: 'INR' }])).toEqual([
      { currency: 'INR', grossMinor: 240, deductionMinor: 20, netMinor: 220 },
      { currency: 'USD', grossMinor: 120, deductionMinor: 10, netMinor: 110 },
    ]);
  });
});

it('prorates only base pay and keeps one-time items in their month',()=>{
  const salary={currency:'INR',baseMinor:2900,allowanceMinor:200,deductionMinor:10};
  const change={period:'2028-02',currency:'INR',bonus:100,reimbursement:50,correction:-20,deduction:10,reason:'review',payableDays:14};
  expect(adjustedPay(salary,change).netMinor).toBe(1710);
  expect(()=>adjustedPay(salary,{...change,payableDays:30})).toThrow();
  expect(()=>adjustedPay(salary,{...change,currency:'USD'})).toThrow();
});
