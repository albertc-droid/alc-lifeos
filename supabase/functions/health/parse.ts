// Reading what an Apple Shortcut sends: numbers often arrive as text ("8,432", "7 hr 12 min", "58 count/min"),
// sleep as a list of sample durations. Pure (no Deno or Node APIs), so the app's tests can import it too.

export interface HealthDay { date: string; steps?: number; sleepMinutes?: number; restingHr?: number; activeKcal?: number }

const ymdRe = /^\d{4}-\d{2}-\d{2}$/;
export const isYmd = (s: unknown): s is string => typeof s === 'string' && ymdRe.test(s.trim());
export function prevDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** A plain number from 8432, "8,432", "8.432 steps" (dot as thousands) or "58 count/min". */
export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (/^\d{1,3}([.,]\d{3})+(\D.*)?$/.test(s)) return Number(s.match(/^[\d.,]+/)![0].replace(/[.,]/g, '')); // thousands separators
  const m = s.replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/**
 * Minutes from a duration: "7 hr 12 min", "7h12m", "7:12", "7:12:30", "1 hour", "45 min", "3600 s".
 * A bare number counts as `bare` units ('min' or 's').
 */
export function minutes(v: unknown, bare: 'min' | 's' = 'min'): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? (bare === 's' ? v / 60 : v) : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(',', '.');
  if (!s) return null;
  const clock = s.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) + (clock[3] ? Number(clock[3]) / 60 : 0);
  let total = 0; let found = false;
  for (const [re, f] of [[/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|jam)(?![a-z])/, 60], [/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes|menit)(?![a-z])/, 1], [/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds|detik)(?![a-z])/, 1 / 60]] as const) {
    const m = s.match(re);
    if (m) { total += Number(m[1]) * f; found = true; }
  }
  if (found) return total;
  const n = num(s);
  return n === null ? null : bare === 's' ? n / 60 : n;
}

/** A list from an array or from text with one item per line (or separated by commas/semicolons). */
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n|;|,(?!\d{3})/).filter((x) => x.trim()) : v == null ? [] : [v]);

const inRange = (n: number | null, lo: number, hi: number) => (n !== null && n >= lo && n <= hi ? n : null);

/**
 * The payload → day records. Accepted fields (all optional except a date):
 * date (YYYY-MM-DD, the wake-up day), steps (that day) or steps_yesterday (the day before), sleep_minutes,
 * sleep_hours, sleep ("7 hr 12 min"), sleep_samples (durations of asleep samples; bare numbers = seconds),
 * resting_hr, active_kcal. Returns the records to merge, or an error message.
 */
export function parsePayload(raw: unknown, fallbackDate: string): HealthDay[] | string {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const date = isYmd(b.date) ? (b.date as string).trim() : fallbackDate;
  if (!isYmd(date)) return 'date must look like 2026-12-01';
  const today: HealthDay = { date };
  const yesterday: HealthDay = { date: prevDay(date) };

  let sleep: number | null = null;
  if (b.sleep_minutes != null) sleep = minutes(b.sleep_minutes, 'min');
  else if (b.sleep_hours != null) { const h = num(b.sleep_hours); sleep = h === null ? null : h * 60; }
  else if (b.sleep != null) sleep = minutes(b.sleep, 'min');
  else if (b.sleep_samples != null) {
    const parts = list(b.sleep_samples).map((x) => minutes(x, 's')).filter((x): x is number => x !== null);
    sleep = parts.length ? parts.reduce((a, c) => a + c, 0) : null;
  }
  const s = inRange(sleep, 0, 24 * 60);
  if (s !== null) today.sleepMinutes = Math.round(s);

  const st = inRange(num(b.steps), 0, 200_000);
  if (st !== null) today.steps = Math.round(st);
  const sy = inRange(num(b.steps_yesterday), 0, 200_000);
  if (sy !== null) yesterday.steps = Math.round(sy);
  const hr = inRange(num(b.resting_hr), 25, 220);
  if (hr !== null) today.restingHr = Math.round(hr);
  const kc = inRange(num(b.active_kcal), 0, 20_000);
  if (kc !== null) today.activeKcal = Math.round(kc);

  const out = [today, yesterday].filter((d) => Object.keys(d).length > 1);
  return out.length ? out : 'nothing to save: send steps, steps_yesterday, sleep_minutes / sleep / sleep_samples, resting_hr or active_kcal';
}
