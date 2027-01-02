// Buddy's easter eggs (v1.57.0): what unlocks them, what he wears, and the few things said to him that the app answers
// by itself (no AI). Good news only: nothing here ever nags. Pure, so Node can test it.
import { addDays } from './dates.ts';
import { streak } from './stats.ts';
import type { Drift, FocusSession, Habit, Income, Journal, Spend, Task } from './types.ts';

export type EggId =
  | 'cut' | 'payday' | 'halo' | 'party' | 'crown' | 'wizard' | 'shades'
  | 'tickle' | 'eyes' | 'mustache' | 'wreath' | 'coin' | 'nightcap';

export interface Egg {
  id: EggId;
  name: string;
  /** Shown while it's still a "?" */
  hint: string;
  /** Shown once found */
  how: string;
  /** Buddy can put it back on from the wardrobe */
  wear?: boolean;
}

export const EGGS: Egg[] = [
  { id: 'cut', name: 'Fresh cut', hint: 'Something about your hair.', how: 'Log a haircut in Drift.', wear: true },
  { id: 'payday', name: 'Payday', hint: 'A very good day of the month.', how: 'Log your salary.' },
  { id: 'halo', name: 'Saint Buddy', hint: 'Sometimes the best buy is none.', how: 'A day with no spends.', wear: true },
  { id: 'party', name: 'Party hat', hint: 'Keep something going for a week.', how: 'A habit 7 days in a row.', wear: true },
  { id: 'crown', name: 'Crown', hint: 'Keep something going for a month.', how: 'A habit 30 days in a row.', wear: true },
  { id: 'wizard', name: 'Wizard hat', hint: 'Keep something going for a very long time.', how: 'A habit 100 days in a row.', wear: true },
  { id: 'shades', name: 'Debt collector', hint: 'Friends who settle up.', how: 'Someone pays you back for a split bill.', wear: true },
  { id: 'tickle', name: 'Ticklish', hint: 'Has anyone tried poking him?', how: 'Tap his face 5 times, fast.' },
  { id: 'eyes', name: 'Googly eyes', hint: 'He’s watching your finger.', how: 'Drag across his face.' },
  { id: 'mustache', name: 'The moustache', hint: 'Pure luck.', how: 'One time in 200, he just has it.', wear: true },
  { id: 'wreath', name: 'Laurel wreath', hint: 'Say something a Stoic would.', how: 'Tell him “memento mori”.', wear: true },
  { id: 'coin', name: 'Coin flip', hint: 'Can’t decide?', how: 'Tell him “flip a coin”.' },
  { id: 'nightcap', name: 'Nightcap', hint: 'Be polite at bedtime.', how: 'Tell him “good night”.', wear: true },
];

/** Outfits that are earned, not found (v1.81.0): field missions and beating Buddy at his own bet. Golden Buddy doesn't need them. */
export type PrizeId = 'explorer' | 'detective' | 'captain' | 'astro' | 'cone';
/** Everything he can have on or have found. */
export type WearId = EggId | PrizeId;
export const PRIZES: (Omit<Egg, 'id'> & { id: PrizeId })[] = [
  { id: 'explorer', name: 'Scout hat', hint: '3 field missions.', how: 'Three field missions done.', wear: true },
  { id: 'detective', name: 'Detective', hint: '7 field missions.', how: 'Seven field missions done.', wear: true },
  { id: 'captain', name: 'Captain’s cap', hint: '15 field missions.', how: 'Fifteen field missions done.', wear: true },
  { id: 'astro', name: 'Space helmet', hint: '30 field missions.', how: 'Thirty field missions done.', wear: true },
  { id: 'cone', name: 'Cone of shame', hint: 'Beat Buddy at a weekly bet.', how: 'You won the bet. He wears the cone.', wear: true },
];

export const eggOf = (id: string): Egg | undefined => EGGS.find((e) => e.id === id);
export const wearOf = (id: string): (Omit<Egg, 'id'> & { id: WearId }) | undefined => eggOf(id) ?? PRIZES.find((e) => e.id === id);
/** The record in `prefs` that says an egg was found: one each, so two devices never overwrite each other's finds. */
export const eggRecord = (id: WearId) => `egg-${id}`;
export const MOUSTACHE_ODDS = 1 / 200;

// ---------- unlocked by real life ----------

const HAIRCUT = /\b(hair\s?cut|barber|potong rambut|cukur|salon)\b/i;
const PAYDAY = /\b(salary|gaji(an)?|pay\s?check|pay\s?day|wages?|payroll|got paid)\b|^pay$/i;
export const isPayday = (i: Pick<Income, 'note'>) => PAYDAY.test((i.note ?? '').trim());

export interface EggData {
  drift: Drift[];
  habits: Habit[];
  spends: Spend[];
  incomes: Income[];
  journal: Record<string, Journal | undefined>;
  today: string;
  hour: number;
}

export const STREAKS: { id: EggId; days: number }[] = [{ id: 'wizard', days: 100 }, { id: 'crown', days: 30 }, { id: 'party', days: 7 }];

const gotHaircut = (d: EggData) => d.drift.some((x) => !x.deleted && x.log[0] === d.today && HAIRCUT.test(x.name));
const paidBackToday = (d: EggData) => d.spends.some((s) => !s.deleted && !!s.split && !s.split.by && s.split.shares.some((x) => x.paidOn === d.today));

/** No spends today: said so (no-spend day), or it's evening and they do log spends (one in the last two weeks). */
export function cleanDay(d: EggData): boolean {
  const live = d.spends.filter((s) => !s.deleted);
  if (live.some((s) => s.date === d.today)) return false;
  if (d.journal[d.today]?.noSpend) return true;
  const since = addDays(d.today, -14);
  return d.hour >= 18 && live.some((s) => s.date >= since && s.date < d.today);
}

/** Everything their own records have earned right now. */
export function earned(d: EggData): EggId[] {
  const out: EggId[] = [];
  if (gotHaircut(d)) out.push('cut');
  if (d.incomes.some((i) => !i.deleted && i.date === d.today && isPayday(i))) out.push('payday');
  if (cleanDay(d)) out.push('halo');
  const best = Math.max(0, ...d.habits.filter((h) => !h.deleted).map((h) => streak(h.log, d.today)));
  for (const s of STREAKS) if (best >= s.days) out.push(s.id);
  if (paidBackToday(d)) out.push('shades');
  return out;
}

/** What he puts on by himself today. A streak hat is only for the day a habit reaches it. */
export function dayOutfit(d: EggData): EggId | null {
  const ticked = d.habits.filter((h) => !h.deleted && h.log[d.today]).map((h) => streak(h.log, d.today));
  for (const s of STREAKS) if (ticked.includes(s.days)) return s.id;
  if (paidBackToday(d)) return 'shades';
  if (gotHaircut(d)) return 'cut';
  if (cleanDay(d)) return 'halo';
  return null;
}

/** Picked from the wardrobe or earned by saying something (for that day) beats the moustache, which beats the day's own. */
export function outfitNow(d: EggData, chosen: { id: string; on: string } | null | undefined, moustache: boolean): WearId | null {
  if (chosen && chosen.on === d.today) return chosen.id === 'none' ? null : wearOf(chosen.id)?.id ?? null;
  return moustache ? 'mustache' : dayOutfit(d);
}

export const allFound = (found: ReadonlySet<string>) => EGGS.every((e) => found.has(e.id));

// ---------- said to him ----------

export type Said = { kind: 'night' } | { kind: 'memento' } | { kind: 'coin'; options: [string, string] | null };

const HI = '(?:(?:hey|ok|okay|alright|so)[,!]?\\s+)?(?:buddy[,:!]?\\s*)?';
const BYE = '(?:[,]?\\s*buddy)?[\\s.!?🌙😴👋]*';
const NIGHT = new RegExp(`^${HI}(?:good ?night|night[- ]night|nighty night|g[’']?night|night(?=[,]?\\s*buddy)|selamat (?:malam|tidur))${BYE}$`, 'iu');
const MEMENTO = new RegExp(`^${HI}memento mori${BYE}$`, 'iu');
const COIN = new RegExp(`^${HI}(?:(?:can|could) you\\s+|please\\s+)?(?:(?:flip|toss) (?:me )?(?:a |the )?coin|heads or tails|lempar koin)(?:\\s+(?:for me|please))?(?:[\\s,:;?-]+(?:(?:for|between)\\s+)?(?<a>.{1,40}?)\\s+(?:or|vs\\.?|atau)\\s+(?<b>.{1,40}?))?${BYE}$`, 'iu');

/** A whole message that is one of the secret phrases; anything more in it goes to the AI as usual. */
export function eggSaid(msg: string): Said | null {
  const t = msg.trim();
  if (NIGHT.test(t)) return { kind: 'night' };
  if (MEMENTO.test(t)) return { kind: 'memento' };
  const c = COIN.exec(t);
  if (c) {
    const a = c.groups?.a?.trim(), b = c.groups?.b?.trim();
    return { kind: 'coin', options: a && b ? [a, b] : null };
  }
  return null;
}

export function coinResult(options: [string, string] | null, roll: number): { side: 'heads' | 'tails'; text: string; title: string } {
  const side = roll < 0.5 ? 'heads' : 'tails';
  const Side = side === 'heads' ? 'Heads' : 'Tails';
  if (!options) return { side, text: `${Side}. No appeals.`, title: `Coin flip: ${side}` };
  const [pick, other] = side === 'heads' ? options : [options[1], options[0]];
  return { side, text: `${Side}: ${pick}. The coin has spoken.`, title: `Coin flip: ${pick} (over ${other})` };
}

/** Public-domain translations (George Long, Richard Gummere). */
export const MEMENTO_LINES = [
  '“Do not act as if thou wert going to live ten thousand years. While thou livest, while it is in thy power, be good.” Marcus Aurelius, 4.17',
  '“Let us order our minds as if we had come to the very end. Let us postpone nothing.” Seneca, Letters 101',
  '“Since it is possible that thou mayest depart from life this very moment, regulate every act and thought accordingly.” Marcus Aurelius, 2.11',
];

/** One nice true thing about today, for "good night". */
export function niceThing(d: { today: string; journal?: Journal; tasks: Task[]; habits: Habit[]; focus: FocusSession[] }): string {
  const win = d.journal?.win?.trim();
  if (win) return `Your win today: ${win}`;
  const done = d.tasks.filter((t) => !t.deleted && t.done && t.doneAt === d.today);
  const habits = d.habits.filter((h) => !h.deleted && h.log[d.today]).length;
  const mins = d.focus.filter((f) => !f.deleted && f.date === d.today).reduce((n, f) => n + (f.mins ?? 0), 0);
  if (done.length > 1) return `You finished ${done.length} things today.`;
  if (done.length === 1) return `You got “${done[0].title}” done today.`;
  if (habits) return `You ticked ${habits} ${habits === 1 ? 'habit' : 'habits'} today.`;
  if (mins) return `You put in ${mins} focused minutes today.`;
  return 'You made it through the day. That counts.';
}
