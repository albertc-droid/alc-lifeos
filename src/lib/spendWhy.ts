// What makes you spend (v1.61.0): day-to-day spending set against mood, sleep, energy and the day of the week, all worked out
// on the device. A pattern needs enough days on both sides, and it is a pattern, not proof. Pure, so Node can test it.
import { addDays, daysBetween, toDate } from './dates.ts';
import type { Entry, Health, Journal, Spend } from './types.ts';

export const MIN_DAYS = 4;
/** How far back it looks. */
export const LOOK_DAYS = 180;
/** A difference smaller than this share of the usual day is just noise. */
export const NOISE = 0.2;

export interface Side { label: string; days: number; avg: number; top: string | null }
export interface Factor {
  id: 'mood' | 'sleep' | 'energy' | 'weekend';
  title: string;
  a: Side;
  b: Side;
  /** more: side a spends more; less: side a spends less; same: no real difference; thin: not enough days yet */
  result: 'more' | 'less' | 'same' | 'thin';
  /** a against b, "+38%" as 38 */
  percent: number | null;
}
export interface SpendWhy { from: string | null; days: number; usual: number; factors: Factor[] }

export function spendWhy(d: { spends: Spend[]; journal: Journal[]; entries: Entry[]; health: Health[] }, today: string): SpendWhy {
  // Bills come round whatever the mood, so they stay out.
  const spends = d.spends.filter((s) => !s.deleted && !s.billId && s.date < today);
  const first = spends.reduce<string | null>((m, s) => (m === null || s.date < m ? s.date : m), null);
  const from = first === null ? null : first > addDays(today, -LOOK_DAYS) ? first : addDays(today, -LOOK_DAYS);
  const dates: string[] = [];
  if (from) for (let i = 0, n = daysBetween(from, today); i < n; i++) dates.push(addDays(from, i));
  const total = new Map<string, number>();
  const cats = new Map<string, Map<string, number>>();
  for (const s of spends) {
    total.set(s.date, (total.get(s.date) ?? 0) + s.amount);
    const c = cats.get(s.date) ?? new Map<string, number>();
    c.set(s.categoryId, (c.get(s.categoryId) ?? 0) + s.amount);
    cats.set(s.date, c);
  }
  const usual = dates.length ? dates.reduce((n, x) => n + (total.get(x) ?? 0), 0) / dates.length : 0;

  const journal = new Map(d.journal.filter((j) => !j.deleted).map((j) => [j.date, j]));
  const health = new Map(d.health.filter((h) => !h.deleted).map((h) => [h.date, h]));
  const tapped = new Map(d.entries.filter((e) => !e.deleted && e.kind === 'morning' && e.sleep).map((e) => [e.date, e.sleep!]));

  const side = (label: string, days: string[]): Side => {
    const by = new Map<string, number>();
    for (const x of days) for (const [c, n] of cats.get(x) ?? []) by.set(c, (by.get(c) ?? 0) + n);
    return {
      label, days: days.length, avg: days.length ? days.reduce((n, x) => n + (total.get(x) ?? 0), 0) / days.length : 0,
      top: [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  };
  const factor = (id: Factor['id'], title: string, labels: [string, string], which: (date: string) => 'a' | 'b' | null): Factor => {
    const a = side(labels[0], dates.filter((x) => which(x) === 'a'));
    const b = side(labels[1], dates.filter((x) => which(x) === 'b'));
    if (a.days < MIN_DAYS || b.days < MIN_DAYS) return { id, title, a, b, result: 'thin', percent: null };
    const diff = a.avg - b.avg;
    const percent = b.avg > 0 ? Math.round((diff / b.avg) * 100) : null;
    const real = Math.abs(diff) >= Math.max(usual * NOISE, 1e-9);
    return { id, title, a, b, result: !real ? 'same' : diff > 0 ? 'more' : 'less', percent };
  };

  return {
    from, days: dates.length, usual,
    factors: [
      factor('mood', 'Mood', ['Rough days', 'Good days'], (x) => { const m = journal.get(x)?.mood; return !m ? null : m <= 2 ? 'a' : m >= 4 ? 'b' : null; }),
      factor('sleep', 'Sleep', ['After short sleep', 'After a good night'], (x) => {
        // Apple Health's hours first, else the sleep tapped in the morning guide.
        const mins = health.get(x)?.sleepMinutes;
        if (mins) return mins < 360 ? 'a' : mins >= 420 ? 'b' : null;
        const t = tapped.get(x);
        return !t ? null : t <= 2 ? 'a' : t >= 3 ? 'b' : null;
      }),
      factor('energy', 'Energy', ['Low energy days', 'High energy days'], (x) => { const e = journal.get(x)?.energy; return !e ? null : e <= 2 ? 'a' : e >= 4 ? 'b' : null; }),
      factor('weekend', 'Weekends', ['Weekends', 'Weekdays'], (x) => { const w = toDate(x).getDay(); return w === 0 || w === 6 ? 'a' : 'b'; }),
    ],
  };
}

/** One plain sentence for a factor. `money` words an amount. */
export function factorLine(f: Factor, money: (n: number) => string): string {
  if (f.result === 'thin') {
    const need = [f.a, f.b].filter((s) => s.days < MIN_DAYS).map((s) => `${MIN_DAYS - s.days} more ${s.label.toLowerCase().replace(/^after /, 'days after ')}`);
    return `Not enough days yet: ${need.join(' and ')} to go.`;
  }
  const pair = `${money(f.a.avg)} a day against ${money(f.b.avg)}`;
  if (f.result === 'same') return `No real difference: ${pair}.`;
  const by = f.percent !== null ? `${Math.abs(f.percent)}% ` : '';
  return `${f.a.label}: you spend ${by}${f.result === 'more' ? 'more' : 'less'}, ${pair}.`;
}

/** The strongest finding first, then the flat ones, then the ones still collecting days. */
export function ranked(factors: Factor[]): Factor[] {
  const rank = (f: Factor) => (f.result === 'thin' ? 2 : f.result === 'same' ? 1 : 0);
  return [...factors].sort((a, b) => rank(a) - rank(b) || Math.abs(b.percent ?? 0) - Math.abs(a.percent ?? 0));
}
