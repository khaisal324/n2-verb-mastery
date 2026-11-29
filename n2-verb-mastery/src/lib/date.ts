/**
 * Local calendar date helpers (YYYY-MM-DD) so daily resets match the user's local midnight.
 */

export function toLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayISO(): string {
  return toLocalISODate(new Date());
}

export function parseLocalISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseLocalISODate(iso);
  dt.setDate(dt.getDate() + days);
  return toLocalISODate(dt);
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const a = parseLocalISODate(fromISO).getTime();
  const b = parseLocalISODate(toISO).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function getLastNDaysISO(todayISO: string, n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    days.push(addDaysISO(todayISO, -i));
  }
  return days;
}

const ID_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const ID_DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function formatIndoShort(iso: string): string {
  const dt = parseLocalISODate(iso);
  return `${dt.getDate()} ${ID_MONTHS_SHORT[dt.getMonth()]}`;
}

export function formatIndoFull(iso: string): string {
  const dt = parseLocalISODate(iso);
  return `${ID_DAYS_SHORT[dt.getDay()]}, ${dt.getDate()} ${ID_MONTHS_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}
