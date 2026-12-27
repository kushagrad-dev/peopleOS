import { daysInYear } from './leave-balances';
describe('calendar day balances', () => {
  it('counts inclusive UTC dates and clips across years', () => {
    const start = new Date('2029-12-30');
    const end = new Date('2030-01-03');
    expect(daysInYear(start, end, 2029)).toBe(2);
    expect(daysInYear(start, end, 2030)).toBe(3);
    expect(daysInYear(start, end, 2028)).toBe(0);
    expect(daysInYear(new Date('2028-02-28'), new Date('2028-03-01'), 2028)).toBe(3);
  });
});
