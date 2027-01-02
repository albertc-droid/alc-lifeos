// The time machine (v1.81.0): any past day on one page, put together from every part of Buddy. Worked out on the device, nothing
// goes to an AI, and sealed letters stay sealed. Pure, so Node can test it.
import { addDays, daysBetween, fmtDay, isValidYmd, ymd } from './dates.ts';
import { checkInWritten, entryText, isEmptyEntry, KIND_LABEL, SLEEP } from './journal.ts';
import { ENERGY, MOODS } from './labels.ts';
import { KINDS } from './people.ts';
import { hash } from './seed.ts';
import { fmtRange } from './time.ts';
import type { Coll, Entities, Media } from './types.ts';

export type Tables = { [K in Coll]?: Record<string, Entities[K]> };
const live = <K extends Coll>(t: Tables, c: K): Entities[K][] => Object.values((t[c] ?? {}) as Record<string, Entities[K]>).filter((x) => !x.deleted);

export interface DayLine { text: string; sub?: string; /** Money: shown through the eye's dots */ amount?: number; path?: string }
export interface DaySection { id: string; label: string; icon: string; lines: DayLine[] }
export interface DayPage { date: string; mood: number | null; energy: number | null; feelings: string[]; sections: DaySection[]; media: Media[]; spent: number; empty: boolean }

const made = (x: { createdAt: number }, date: string) => ymd(new Date(x.createdAt)) === date;
const to = (path: string, id: string) => `${path}?id=${encodeURIComponent(id)}`;
const clip = (s: string, n: number) => { const t = s.trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

export function dayPage(t: Tables, date: string): DayPage {
  const j = live(t, 'journal').find((x) => x.date === date);
  const entries = live(t, 'entries').filter((e) => e.date === date && !isEmptyEntry(e)).sort((a, b) => a.createdAt - b.createdAt);
  const notes = live(t, 'notes').filter((n) => made(n, date) && n.text.trim());
  const health = live(t, 'health').find((h) => h.date === date);
  const money = live(t, 'money')[0];
  const cat = (id: string) => money?.categories?.find((c) => c.id === id)?.name ?? 'Other';
  const spends = live(t, 'spends').filter((s) => s.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const focus = live(t, 'focus').filter((f) => f.date === date && f.mins);
  const mins = focus.reduce((n, f) => n + (f.mins ?? 0), 0);
  const trip = live(t, 'trips').find((x) => x.from <= date && date <= x.to);

  const sections: DaySection[] = [
    { id: 'words', label: 'What you wrote', icon: 'book-outline', lines: [
      ...(j?.win?.trim() ? [{ text: j.win.trim(), sub: 'Your win' }] : []),
      ...(j?.grateful?.trim() ? [{ text: j.grateful.trim(), sub: 'Grateful for' }] : []),
      ...entries.map((e) => ({ text: clip(entryText(e), 280) || (e.media?.length ? 'A photo or voice note' : KIND_LABEL[e.kind]), sub: e.title || KIND_LABEL[e.kind], path: to('/entry', e.id) })),
      ...notes.map((n) => ({ text: clip(n.text, 200), sub: 'Note', path: to('/note', n.id) })),
      ...live(t, 'friction').filter((f) => f.date === date).map((f) => ({ text: f.text, sub: 'Bugged you' })),
    ] },
    { id: 'people', label: 'Who you saw', icon: 'people-outline', lines: live(t, 'people').flatMap((p) => [
      ...(p.log ?? []).filter((c) => c.date === date).map((c) => ({ text: p.name, sub: [KINDS.find((k) => k.kind === c.kind)?.label ?? 'Talked', c.note?.trim()].filter(Boolean).join(': '), path: to('/person', p.id) })),
      ...(p.jots ?? []).filter((x) => x.date === date).map((x) => ({ text: p.name, sub: clip(x.text, 120), path: to('/person', p.id) })),
    ]) },
    { id: 'done', label: 'What got done', icon: 'checkmark-done-outline', lines: [
      ...live(t, 'goals').flatMap((g) => g.milestones.filter((m) => m.done && m.doneAt === date).map((m) => ({ text: m.title, sub: `Step for ${g.title}` }))),
      ...live(t, 'tasks').filter((x) => x.done && x.doneAt === date).map((x) => ({ text: x.title, ...(x.promisedTo ? { sub: `Promised ${x.promisedTo}` } : {}) })),
      ...live(t, 'reads').filter((r) => r.finishedOn === date).map((r) => ({ text: r.title, sub: 'Finished it', path: to('/read', r.id) })),
      ...live(t, 'drift').filter((x) => x.log.includes(date)).map((x) => ({ text: x.name, sub: 'Every so often' })),
      ...live(t, 'decisions').filter((x) => x.date === date).map((x) => ({ text: x.title, sub: 'You decided', path: to('/decision', x.id) })),
    ] },
    { id: 'habits', label: 'Habits', icon: 'repeat-outline', lines: live(t, 'habits').filter((h) => h.log[date]).map((h) => ({ text: h.name })) },
    { id: 'plan', label: 'The plan', icon: 'time-outline', lines: [
      ...live(t, 'blocks').filter((b) => b.date === date).sort((a, b) => a.start - b.start).map((b) => ({ text: b.title, sub: fmtRange(b.start, b.mins) })),
      ...(mins ? [{ text: `${mins} focused minutes`, sub: [...new Set(focus.map((f) => f.title).filter(Boolean))].join(', ') || undefined }] : []),
    ] },
    { id: 'money', label: 'Money', icon: 'wallet-outline', lines: [
      ...live(t, 'incomes').filter((x) => x.date === date).map((x) => ({ text: x.note || 'Money in', sub: 'Came in', amount: x.amount })),
      ...spends.map((s) => ({ text: s.note || cat(s.categoryId), sub: s.note ? cat(s.categoryId) : undefined, amount: s.amount })),
    ] },
    { id: 'body', label: 'Body', icon: 'heart-outline', lines: [
      ...(health?.sleepMinutes ? [{ text: `Slept ${Math.floor(health.sleepMinutes / 60)}h ${health.sleepMinutes % 60}m` }] : entries.filter((e) => e.sleep).slice(0, 1).map((e) => ({ text: SLEEP[e.sleep! - 1] }))),
      ...(health?.steps ? [{ text: `${new Intl.NumberFormat('en-US').format(health.steps)} steps` }] : []),
    ] },
  ].filter((s) => s.lines.length);
  if (trip) sections.unshift({ id: 'trip', label: 'Where you were', icon: 'airplane-outline', lines: [{ text: trip.name, sub: `Day ${daysBetween(trip.from, date) + 1} of ${daysBetween(trip.from, trip.to) + 1}`, path: to('/trip', trip.id) }] });

  const feelings = [...new Set([...(j?.feelings ?? []), ...entries.flatMap((e) => e.feelings ?? [])])];
  const media = [...entries, ...notes].flatMap((x) => x.media ?? []);
  return {
    date, mood: j?.mood ?? null, energy: j?.energy ?? null, feelings, sections, media,
    spent: Math.round(spends.reduce((n, s) => n + s.amount, 0) * 100) / 100,
    empty: !sections.some((s) => s.id !== 'trip') && !j?.mood && !j?.energy && !feelings.length && !media.length,
  };
}

/** "Felt Good, energy High" */
export const feltLine = (p: Pick<DayPage, 'mood' | 'energy' | 'feelings'>) =>
  [p.mood ? `Felt ${MOODS[p.mood - 1].toLowerCase()}` : null, p.energy ? `${p.mood ? 'energy' : 'Energy'} ${ENERGY[p.energy - 1].toLowerCase()}` : null, p.feelings.length ? p.feelings.join(', ').toLowerCase() : null].filter(Boolean).join(' · ');

/** Every day there's something to see, oldest first, up to today. */
export function daysWithLife(t: Tables, today: string): string[] {
  const s = new Set<string>();
  const add = (d?: string | null) => { if (d && d <= today && isValidYmd(d)) s.add(d); };
  for (const j of live(t, 'journal')) if (checkInWritten(j) || j.energy || j.feelings?.length) add(j.date);
  for (const e of live(t, 'entries')) if (!isEmptyEntry(e)) add(e.date);
  for (const n of live(t, 'notes')) if (n.text.trim()) add(ymd(new Date(n.createdAt)));
  for (const x of live(t, 'tasks')) if (x.done) add(x.doneAt);
  for (const h of live(t, 'habits')) for (const d of Object.keys(h.log)) add(d);
  for (const x of live(t, 'drift')) x.log.forEach(add);
  for (const c of ['spends', 'incomes', 'friction', 'decisions', 'blocks'] as const) for (const x of live(t, c)) add(x.date);
  for (const f of live(t, 'focus')) if (f.mins) add(f.date);
  for (const p of live(t, 'people')) { p.log?.forEach((c) => add(c.date)); p.jots?.forEach((c) => add(c.date)); }
  for (const h of live(t, 'health')) if (h.steps || h.sleepMinutes) add(h.date);
  for (const r of live(t, 'reads')) add(r.finishedOn);
  for (const g of live(t, 'goals')) g.milestones.forEach((m) => { if (m.done) add(m.doneAt); });
  return [...s].sort();
}

/** A day to be dropped on: not today or yesterday (you remember those), and not where you are now. */
export function randomDay(days: string[], today: string, seed: string, now?: string): string | null {
  const pool = days.filter((d) => d < addDays(today, -1) && d !== now);
  return pool.length ? pool[hash(seed) % pool.length] : null;
}

/** The same date a month, six months and years back, when there's something there. */
export function echoes(days: string[], today: string): { date: string; label: string }[] {
  const has = new Set(days);
  const [y, m, d] = today.split('-').map(Number);
  const back = (months: number) => {
    const n = y * 12 + (m - 1) - months;
    const date = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return isValidYmd(date) ? date : null;
  };
  return [[1, 'A month ago'], [6, 'Six months ago'], [12, 'A year ago'], ...[2, 3, 4, 5].map((n) => [n * 12, `${n} years ago`])]
    .flatMap(([n, label]) => { const date = back(n as number); return date && has.has(date) ? [{ date, label: label as string }] : []; });
}

/** "3 weeks ago", with the weekday: "Tue 8 Dec 2026" */
export const dayTitle = (date: string, today: string) => `${fmtDay(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;
