import { workDay, minutes } from './time';

it('rolls over at midnight IST', () => {
  expect(workDay(new Date('2026-12-31T18:29:59Z'))).toEqual(new Date('2026-12-31'));
  expect(workDay(new Date('2026-12-31T18:30:00Z'))).toEqual(new Date('2027-01-01'));
});
it('counts complete minutes across midnight', () => {
  expect(minutes(new Date('2026-12-31T17:00Z'), new Date('2027-01-01T01:30:59Z'))).toBe(510);
});
