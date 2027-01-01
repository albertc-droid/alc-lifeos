// Price in hours (v1.72.0): what something costs in hours of your own work. From the pay set in Money → Settings, else the last
// salary logged, over the hours you work. Worked out on the device; no AI is told the pay. Pure, so Node can test it.
import type { MoneySettings } from './types.ts';

export const DEFAULT_WEEK = 40;

export interface Work { /** Money for one hour */ rate: number; /** Hours in a working week */ week: number; /** The pay was typed in, not read off a salary */ set: boolean }

/** null when there's no pay to go on. `salary`: the last one logged, taken as a month's. */
export function workRate(m: Pick<MoneySettings, 'work'> | null | undefined, salary: number): Work | null {
  const week = m?.work?.hours && m.work.hours > 0 ? Math.min(m.work.hours, 120) : DEFAULT_WEEK;
  const pay = m?.work?.pay && m.work.pay > 0 ? m.work.pay : salary;
  return pay > 0 ? { rate: (pay * 12) / (52 * week), week, set: !!(m?.work?.pay && m.work.pay > 0) } : null;
}

const half = (n: number) => { const r = Math.round(n * 2) / 2; return r % 1 ? `${Math.floor(r) || ''}½` : String(r); };

/** "20 minutes", "3½ hours", "24 hours", "3 weeks (120 hours)". */
export function workText(price: number, w: Work): string {
  const hours = price / w.rate;
  if (hours < 0.96) { const m = Math.max(1, Math.round(hours * 60)); return m === 1 ? 'a minute' : `${m} minutes`; }
  if (hours < 9.75) { const t = half(hours); return t === '1' ? '1 hour' : `${t} hours`; }
  const whole = Math.round(hours);
  if (hours <= w.week * 1.5) return `${whole} hours`;
  const weeks = hours / w.week;
  return `${weeks < 10 ? half(weeks) : Math.round(weeks)} weeks (${whole.toLocaleString('en-US')} hours)`;
}
