export function workDay(now: Date) {
  const local = new Date(now.getTime() + 330 * 60000);
  local.setUTCHours(0, 0, 0, 0);
  return local;
}

export function minutes(start: Date, end: Date) {
  return Math.floor((end.getTime() - start.getTime()) / 60000);
}
