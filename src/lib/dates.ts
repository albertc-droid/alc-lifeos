// Local-date helpers. All dates are 'YYYY-MM-DD' strings in the device's time zone.
// Noon is used internally so DST shifts never move a date.

export const pad = (n: number) => String(n).padStart(2, '0');

export function ymd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toDate(s: string): Date {
  return new Date(`${s}T12:00:00`);
}

export function addDays(s: string, n: number): string {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Monday of the week containing `s`. */
export function weekStart(s: string): string {
  const d = toDate(s);
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return ymd(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000);
}

export const isValidYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toDate(s).getTime());

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDay(s: string): string {
  const d = toDate(s);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fmtLong(s: string): string {
  const d = toDate(s);
  const long = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return `${long[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export const dayInitial = (s: string) => DAYS[toDate(s).getDay()][0];

/** Human label for a due date relative to today. */
export function dueLabel(due: string, today: string): { text: string; late: boolean } {
  const diff = daysBetween(today, due);
  if (diff < 0) return { text: diff === -1 ? 'Yesterday' : `${-diff}d overdue`, late: true };
  if (diff === 0) return { text: 'Today', late: false };
  if (diff === 1) return { text: 'Tomorrow', late: false };
  if (diff < 7) return { text: DAYS[toDate(due).getDay()], late: false };
  return { text: fmtDay(due), late: false };
}

/**
 * A past day as people say it, for something that already happened (a spend): "Yesterday", "Friday" within the week, then
 * "Fri 12 Dec". Never "overdue" (v1.35.7: a spend card said "5d overdue").
 */
export function pastDayLabel(day: string, today: string): string {
  const diff = daysBetween(today, day);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff < 0 && diff > -7) return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][toDate(day).getDay()];
  return fmtDay(day);
}

export function greeting(d: Date = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
