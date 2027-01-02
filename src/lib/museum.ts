// Buddy's museum (v1.81.0): a quiet place that fills itself with your own firsts, records and oddities. Nothing is stored but which
// exhibits were seen: each is worked out from the records, on the device. Pure, so Node can test it.
import { addDays, daysBetween, ymd } from './dates.ts';
import { doneMissions, missionLog } from './missions.ts';
import { potSaved } from './money.ts';
import type { Coll, Entities } from './types.ts';

export type Tables = { [K in Coll]?: Record<string, Entities[K]> };
const live = <K extends Coll>(t: Tables, c: K): Entities[K][] => Object.values((t[c] ?? {}) as Record<string, Entities[K]>).filter((x) => !x.deleted);

export type Room = 'firsts' | 'fame' | 'odd';
export const ROOMS: { id: Room; name: string; sub: string }[] = [
  { id: 'firsts', name: 'The Hall of Firsts', sub: 'Everything started somewhere.' },
  { id: 'fame', name: 'The Hall of Fame', sub: 'Your records. Please don’t touch the glass.' },
  { id: 'odd', name: 'The Odd Room', sub: 'The curator can’t explain these.' },
];
export interface Exhibit {
  id: string;
  room: Room;
  icon: string;
  title: string;
  /** The little card beside it */
  placard: string;
  /** The day it's from; a tap takes the time machine there */
  on: string | null;
}
interface Plinth { id: string; room: Room; hint: string; make: (t: Tables, today: string) => Omit<Exhibit, 'id' | 'room'> | null }

const clip = (s: string, n = 60) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const day = (ms: number) => ymd(new Date(ms));
const first = <T,>(xs: T[], on: (x: T) => string | null | undefined): T | undefined => xs.filter((x) => on(x)).sort((a, b) => on(a)!.localeCompare(on(b)!))[0];

/** The longest run of days in a row, and the day it reached its length. */
export function longestRun(days: string[]): { n: number; from: string; to: string } | null {
  const s = [...new Set(days)].sort();
  let best: { n: number; from: string; to: string } | null = null;
  let from = '', prev = '', n = 0;
  for (const d of s) {
    if (prev && addDays(prev, 1) === d) n++; else { from = d; n = 1; }
    prev = d;
    if (!best || n > best.n) best = { n, from, to: d };
  }
  return best;
}
/** The first day any habit reached this many days in a row. */
function reached(t: Tables, days: number): { name: string; on: string } | null {
  const hits = live(t, 'habits').flatMap((h) => {
    const s = Object.keys(h.log).sort();
    let n = 0, prev = '';
    for (const d of s) { n = prev && addDays(prev, 1) === d ? n + 1 : 1; prev = d; if (n === days) return [{ name: h.name, on: d }]; }
    return [];
  });
  return hits.sort((a, b) => a.on.localeCompare(b.on))[0] ?? null;
}
const streakCase = (n: number, title: string, icon: string): Plinth => ({
  id: `streak${n}`, room: 'fame', hint: `A habit, ${n} days in a row.`,
  make: (t) => { const x = reached(t, n); return x ? { icon, title, placard: `“${clip(x.name)}”, ${n} days without a gap. Medium: stubbornness on calendar.`, on: x.on } : null; },
});

export const PLINTHS: Plinth[] = [
  { id: 'entry', room: 'firsts', hint: 'Write something in the journal.', make: (t) => {
    const x = first(live(t, 'entries').filter((e) => e.body?.trim() || e.answers?.some((a) => a.a.trim())), (e) => e.date);
    return x ? { icon: 'pencil-outline', title: 'The First Words', placard: `“${clip(x.body?.trim() || x.answers!.find((a) => a.a.trim())!.a, 90)}”`, on: x.date } : null;
  } },
  { id: 'task', room: 'firsts', hint: 'Finish one task.', make: (t) => {
    const x = first(live(t, 'tasks').filter((k) => k.done && !k.id.startsWith('onboard')), (k) => k.doneAt);
    return x ? { icon: 'checkmark-outline', title: 'The Original Tick', placard: `“${clip(x.title)}”. The first of many.`, on: x.doneAt! } : null;
  } },
  { id: 'goal', room: 'firsts', hint: 'Achieve a goal.', make: (t) => {
    const x = live(t, 'goals').filter((g) => g.status === 'achieved').sort((a, b) => a.updatedAt - b.updatedAt)[0];
    return x ? { icon: 'flag-outline', title: 'Flag on a Summit', placard: `“${clip(x.title)}”. Oxygen was thin. Spirits were high.`, on: x.milestones.map((m) => m.doneAt).filter(Boolean).sort().at(-1) ?? null } : null;
  } },
  { id: 'book', room: 'firsts', hint: 'Finish something on your reading list.', make: (t) => {
    const x = first(live(t, 'reads').filter((r) => r.status === 'done'), (r) => r.finishedOn);
    return x ? { icon: 'book-outline', title: 'The Last Page', placard: `${clip(x.title)}${x.by ? `, ${clip(x.by, 30)}` : ''}. The first one you finished here.`, on: x.finishedOn! } : null;
  } },
  { id: 'trip', room: 'firsts', hint: 'Come home from a trip.', make: (t, today) => {
    const x = first(live(t, 'trips').filter((p) => p.to < today), (p) => p.from);
    return x ? { icon: 'airplane-outline', title: 'Boarding Pass', placard: `${clip(x.name)}. ${daysBetween(x.from, x.to) + 1} days. Gift shop on your left.`, on: x.from } : null;
  } },
  { id: 'letter', room: 'firsts', hint: 'Open a letter from past you.', make: (t) => {
    const x = first(live(t, 'letters'), (l) => l.openedOn);
    return x ? { icon: 'mail-open-outline', title: 'Letter from a Stranger', placard: `The stranger was you, ${daysBetween(x.writtenOn, x.openedOn!)} days earlier.`, on: x.openedOn! } : null;
  } },
  { id: 'experiment', room: 'firsts', hint: 'Give an experiment its verdict.', make: (t) => {
    const x = first(live(t, 'experiments').filter((e) => e.verdict), (e) => e.verdict!.on);
    return x ? { icon: 'flask-outline', title: 'Specimen No. 1', placard: `“${clip(x.name)}”. Verdict: ${{ keep: 'kept', drop: 'dropped', unsure: 'science shrugged' }[x.verdict!.pick]}.`, on: x.verdict!.on } : null;
  } },
  { id: 'pot', room: 'firsts', hint: 'Fill a savings pot to the top.', make: (t) => {
    const x = live(t, 'pots').find((p) => p.target && potSaved(p) >= p.target);
    return x ? { icon: 'cash-outline', title: 'The Full Jar', placard: `“${clip(x.name)}”, filled to the brim. Do not shake.`, on: [...x.log].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.date ?? null } : null;
  } },

  streakCase(7, 'Seven in a Row', 'flame-outline'),
  streakCase(30, 'The Iron Month', 'trophy-outline'),
  streakCase(100, 'The Century', 'ribbon-outline'),
  { id: 'busiest', room: 'fame', hint: 'Finish five tasks in one day.', make: (t) => {
    const n = new Map<string, number>();
    for (const x of live(t, 'tasks')) if (x.done && x.doneAt) n.set(x.doneAt, (n.get(x.doneAt) ?? 0) + 1);
    const best = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return best && best[1] >= 5 ? { icon: 'flash-outline', title: 'The Unstoppable Day', placard: `${best[1]} tasks. Witnesses report a blur.`, on: best[0] } : null;
  } },
  { id: 'steps', room: 'fame', hint: 'Walk 15,000 steps in a day.', make: (t) => {
    const x = live(t, 'health').filter((h) => h.steps).sort((a, b) => b.steps! - a.steps!)[0];
    return x && x.steps! >= 15000 ? { icon: 'walk-outline', title: 'Worn-out Soles', placard: `${new Intl.NumberFormat('en-US').format(x.steps!)} steps in one day. The shoes have asked not to be named.`, on: x.date } : null;
  } },
  { id: 'focus', room: 'fame', hint: 'Focus for three hours in one day.', make: (t) => {
    const n = new Map<string, number>();
    for (const f of live(t, 'focus')) if (f.mins) n.set(f.date, (n.get(f.date) ?? 0) + f.mins);
    const best = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return best && best[1] >= 180 ? { icon: 'hourglass-outline', title: 'Deep Water', placard: `${Math.floor(best[1] / 60)}h ${best[1] % 60}m of focus in one day. Visitors whisper here.`, on: best[0] } : null;
  } },
  { id: 'frugal', room: 'fame', hint: 'Three no-spend days in a row.', make: (t) => {
    const spent = new Set(live(t, 'spends').map((s) => s.date));
    const run = longestRun(live(t, 'journal').filter((j) => j.noSpend && !spent.has(j.date)).map((j) => j.date));
    return run && run.n >= 3 ? { icon: 'lock-closed-outline', title: 'The Unopened Wallet', placard: `${run.n} days without spending. The moths were thriving.`, on: run.to } : null;
  } },
  { id: 'words', room: 'fame', hint: 'Write 300 words in one journal entry.', make: (t) => {
    const n = (e: Entities['entries']) => [e.body ?? '', ...(e.answers ?? []).map((a) => a.a)].join(' ').trim().split(/\s+/).filter(Boolean).length;
    const x = live(t, 'entries').map((e) => ({ e, n: n(e) })).sort((a, b) => b.n - a.n)[0];
    return x && x.n >= 300 ? { icon: 'document-text-outline', title: 'The Long Scroll', placard: `${x.n} words in one sitting. You had things to say.`, on: x.e.date } : null;
  } },
  { id: 'call', room: 'fame', hint: 'Make a decision that turns out better than you hoped.', make: (t) => {
    const x = first(live(t, 'decisions').filter((d) => d.review?.outcome === 'better'), (d) => d.review!.on);
    return x ? { icon: 'git-branch-outline', title: 'The Good Call', placard: `“${clip(x.title)}”. It turned out better than you expected.`, on: x.review!.on } : null;
  } },
  { id: 'friend', room: 'fame', hint: 'Catch up with one person ten times.', make: (t) => {
    const x = live(t, 'people').sort((a, b) => (b.log?.length ?? 0) - (a.log?.length ?? 0))[0];
    return x && (x.log?.length ?? 0) >= 10 ? { icon: 'heart-outline', title: 'The Regular', placard: `${clip(x.name, 40)}. ${x.log.length} catch-ups and counting. Priceless; not for sale.`, on: [...x.log].map((c) => c.date).sort()[0] } : null;
  } },

  { id: 'dodged', room: 'odd', hint: 'Finally do something you pushed back five times.', make: (t) => {
    const x = live(t, 'tasks').filter((k) => k.done && (k.moved?.n ?? 0) >= 5).sort((a, b) => b.moved!.n - a.moved!.n)[0];
    return x ? { icon: 'refresh-outline', title: 'The Great Avoidance', placard: `“${clip(x.title)}”, postponed ${x.moved!.n} times, then done anyway. Curators wept.`, on: x.doneAt ?? null } : null;
  } },
  { id: 'grave', room: 'odd', hint: 'Give a task a proper funeral.', make: (t) => {
    const x = Object.values(t.tasks ?? {}).filter((k) => k.buried).sort((a, b) => a.buried!.on.localeCompare(b.buried!.on))[0];
    return x ? { icon: 'flower-outline', title: 'Tomb of the Unknown Task', placard: `“${clip(x.title)}”. It died as it lived: undone.`, on: x.buried!.on } : null;
  } },
  { id: 'night', room: 'odd', hint: 'Write a note after 2 in the morning.', make: (t) => {
    const x = live(t, 'notes').filter((n) => { const h = new Date(n.createdAt).getHours(); return h >= 2 && h < 5 && n.text.trim(); }).sort((a, b) => a.createdAt - b.createdAt)[0];
    return x ? { icon: 'moon-outline', title: 'The 3 a.m. Idea', placard: `“${clip(x.text.split('\n')[0], 80)}”. It made perfect sense at the time.`, on: day(x.createdAt) } : null;
  } },
  { id: 'resisted', room: 'odd', hint: 'Let the wait list talk you out of something.', make: (t) => {
    const x = live(t, 'wants').filter((w) => w.decision === 'skipped').sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0];
    return x ? { icon: 'bag-remove-outline', title: 'Empty Display Case', placard: `Here stands the ${clip(x.name, 40)} you didn’t buy.`, on: x.decidedOn ?? null } : null;
  } },
  { id: 'twins', room: 'odd', hint: 'Buy the same thing ten times.', make: (t) => {
    const n = new Map<string, { n: number; on: string; note: string }>();
    for (const s of live(t, 'spends')) { const k = s.note?.trim().toLowerCase(); if (!k || s.billId) continue; const x = n.get(k); n.set(k, { n: (x?.n ?? 0) + 1, on: !x || s.date < x.on ? s.date : x.on, note: x?.note ?? s.note!.trim() }); }
    const best = [...n.values()].sort((a, b) => b.n - a.n)[0];
    return best && best.n >= 10 ? { icon: 'copy-outline', title: 'Study in Repetition', placard: `“${clip(best.note, 40)}”, bought ${best.n} times. The artist was clearly obsessed.`, on: best.on } : null;
  } },
  { id: 'agent', room: 'odd', hint: 'Complete five field missions.', make: (t) => {
    const done = doneMissions(missionLog(t.prefs));
    return done.length >= 5 ? { icon: 'finger-print-outline', title: 'Classified', placard: `${done.length} missions completed. Most of this card has been ██████ for your safety.`, on: done.at(-1)!.m.doneOn ?? null } : null;
  } },
];

export const exhibits = (t: Tables, today: string): Exhibit[] =>
  PLINTHS.flatMap((p) => { const x = p.make(t, today); return x ? [{ id: p.id, room: p.room, ...x }] : []; });
/** Hints for a few empty plinths, a couple a room, so there's always something to look for. */
export const emptyPlinths = (got: Exhibit[], room: Room, max = 2): string[] =>
  PLINTHS.filter((p) => p.room === room && !got.some((x) => x.id === p.id)).slice(0, max).map((p) => p.hint);
