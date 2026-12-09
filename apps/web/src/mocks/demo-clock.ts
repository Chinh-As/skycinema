export const DEMO_TODAY = '2026-12-20';
export const DEMO_DAYS = 7;

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function demoDates() {
  return Array.from({ length: DEMO_DAYS }, (_, index) =>
    addDays(DEMO_TODAY, index),
  );
}
