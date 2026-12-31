// Trip mode (v1.61.0): one trip, one budget. Spends dated inside its days count toward it by themselves (bills don't, and any
// one can be left out). Pure, so Node can test it.
import { daysBetween, isValidYmd } from './dates.ts';
import type { Spend, Trip } from './types.ts';

export type TripPhase = 'ahead' | 'on' | 'over';
export const tripPhase = (t: Trip, today: string): TripPhase => (today < t.from ? 'ahead' : today > t.to ? 'over' : 'on');
export const tripDays = (t: Pick<Trip, 'from' | 'to'>) => daysBetween(t.from, t.to) + 1;
export const validTrip = (name: string, from: string, to: string) => !!name.trim() && isValidYmd(from) && isValidYmd(to) && from <= to && daysBetween(from, to) < 366;

/** The trip on now, else the next one starting within `within` days. */
export function currentTrip(trips: Trip[], today: string, within = 1): Trip | undefined {
  const live = trips.filter((t) => !t.deleted);
  return live.filter((t) => tripPhase(t, today) === 'on').sort((a, b) => b.from.localeCompare(a.from))[0]
    ?? live.filter((t) => tripPhase(t, today) === 'ahead' && daysBetween(today, t.from) <= within).sort((a, b) => a.from.localeCompare(b.from))[0];
}

/** Every spend dated inside the trip that isn't a bill, left-out ones too (the page shows them greyed). */
export function tripSpends(t: Trip, spends: Spend[]): Spend[] {
  return spends.filter((s) => !s.deleted && !s.billId && s.date >= t.from && s.date <= t.to)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export interface TripSummary {
  spent: number;
  count: number;
  /** null = no budget */
  left: number | null;
  /** What's left per day for the days still to go, today included */
  perDay: number | null;
  /** Days of the trip so far (0 before it starts) */
  day: number;
  days: number;
  byCategory: { categoryId: string; amount: number }[];
  /** Splits from this trip not settled: who owes me, and whom I owe */
  owed: { name: string; amount: number }[];
  owe: { name: string; amount: number }[];
}

export function tripSummary(t: Trip, spends: Spend[], today: string): TripSummary {
  const counted = tripSpends(t, spends).filter((s) => !s.noTrip);
  const round = (n: number) => Math.round(n * 100) / 100;
  const spent = round(counted.reduce((n, s) => n + s.amount, 0));
  const cat = new Map<string, number>();
  const owed = new Map<string, number>();
  const owe = new Map<string, number>();
  for (const s of counted) {
    cat.set(s.categoryId, round((cat.get(s.categoryId) ?? 0) + s.amount));
    if (!s.split) continue;
    if (s.split.by) { if (!s.split.settledOn) owe.set(s.split.by, round((owe.get(s.split.by) ?? 0) + s.amount)); continue; }
    for (const x of s.split.shares) if (!x.paidOn) owed.set(x.name, round((owed.get(x.name) ?? 0) + x.amount));
  }
  const phase = tripPhase(t, today);
  const days = tripDays(t);
  const day = phase === 'ahead' ? 0 : phase === 'over' ? days : daysBetween(t.from, today) + 1;
  const left = t.budget ? round(t.budget - spent) : null;
  const toGo = phase === 'over' ? 0 : days - Math.max(0, day - 1);
  const rows = (m: Map<string, number>) => [...m].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  return {
    spent, count: counted.length, left, perDay: left !== null && toGo > 0 ? Math.max(0, Math.floor(left / toGo)) : null, day, days,
    byCategory: [...cat].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount),
    owed: rows(owed), owe: rows(owe),
  };
}

export const PACKING_STARTERS = ['Passport or ID', 'Phone charger', 'Money and cards', 'Toiletries', 'Medicine', 'Clothes'];
