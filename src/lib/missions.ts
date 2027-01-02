// Field missions (v1.81.0): now and then a sealed envelope with one tiny thing to do in real life, mostly from your own records.
// The app picks by itself (no AI). Never a nag: left shut it just waits, and an open one quietly self-destructs. Pure.
import { addDays, daysBetween, ymd } from './dates.ts';
import { driftState } from './drift.ts';
import { dueRatio, fmtAgo, lastCatchUp } from './people.ts';
import { shuffled } from './seed.ts';
import type { Decision, Drift, Experiment, Fact, Gear, Goal, Letter, Mission, Note, Person, Prefs, Read, Spark, Task, Want } from './types.ts';

export const MISSION = 'mission-';
/** Days between envelopes, and how long an open mission lasts */
export const EVERY_DAYS = 3;
export const LASTS_DAYS = 3;
/** The same mission doesn't come back for this long */
const REST_DAYS = 60;

export interface MissionData {
  people: Person[]; tasks: Task[]; reads: Read[]; sparks: Spark[]; wants: Want[]; drift: Drift[]; notes: Note[]; goals: Goal[];
  letters: Letter[]; experiments: Experiment[]; decisions: Decision[]; facts: Fact[]; gear: Gear[];
}
type Idea = Pick<Mission, 'key' | 'name' | 'brief' | 'go' | 'ref'> & { from: 'life' | 'world' | 'toy' };

const live = <T extends { deleted?: boolean }>(a: T[] | undefined) => (a ?? []).filter((x) => !x.deleted);
const clip = (s: string, n = 70) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const to = (path: string, id: string) => `${path}?id=${encodeURIComponent(id)}`;

/** Out in the world: needs nothing but a day. */
const WORLD: [string, string, string][] = [
  ['hunt', 'The colour hunt', 'Pick a colour. Find five things outside in exactly that colour, and photograph the best one.'],
  ['detour', 'The long way home', 'Take one street you’ve never walked down. Report back on what’s there.'],
  ['compliment', 'The drive-by', 'Give a real compliment to someone who isn’t expecting one. Then leave, mysteriously.'],
  ['taste', 'The chef’s gamble', 'Eat something you’ve never tried. Brave counts more than tasty.'],
  ['album', 'Side A, side B', 'Play one whole album, start to finish, in order. No skipping. Like it’s 1974.'],
  ['drawer', 'The archaeologist', 'Empty one drawer. Keep what you’d buy again. Something in there is from another era.'],
  ['sky', 'Appointment with the sky', 'Be outside for sunset or sunrise. Ten minutes, phone in your pocket.'],
  ['hour', 'Radio silence', 'One hour with every screen off. You may be unreachable. That’s the point.'],
  ['question', 'The better question', 'Ask someone “what’s been the best part of your week?” and only listen.'],
  ['thanks', 'The late thank-you', 'Thank someone for something they did long ago. They’ve probably forgotten. You haven’t.'],
  ['window', 'The regular', 'Sit in a café or on a bench for 15 minutes and do nothing but watch. Make up one person’s backstory.'],
  ['ordinary', 'The ordinary museum', 'Photograph something so ordinary nobody ever would. Give it a title.'],
];

/** Everything that could be in the envelope on this day. */
export function missionIdeas(d: MissionData, today: string): Idea[] {
  const out: Idea[] = [];
  for (const p of live(d.people)) {
    if (!p.cadenceDays || dueRatio(p, today) < 1) continue;
    const last = lastCatchUp(p);
    out.push({ key: `person:${p.id}`, from: 'life', name: 'Operation Hello', brief: last ? `Get a message to ${p.name}. Last contact: ${fmtAgo(last, today)}. A terrible meme counts.` : `Make contact with ${p.name}. A terrible meme counts.`,
      go: { label: `Open ${clip(p.name, 24)}`, path: to('/person', p.id) }, ref: { kind: 'person', id: p.id } });
  }
  for (const t of live(d.tasks)) {
    if (t.done || !t.promisedTo) continue;
    out.push({ key: `promise:${t.id}`, from: 'life', name: 'A matter of honour', brief: `You promised ${t.promisedTo}: “${clip(t.title)}”. Do it, or tell them when.`, go: { label: 'Open it', path: to('/task', t.id) }, ref: { kind: 'task', id: t.id } });
  }
  for (const r of live(d.reads)) {
    if (r.status === 'reading') out.push({ key: `read:${r.id}`, from: 'life', name: 'Ten more pages', brief: `“${clip(r.title)}” is still open somewhere. Read ten pages (or ten minutes) and keep one line you like.`, go: { label: 'Keep a line', path: `${to('/read', r.id)}&add=1` } });
    const h = r.highlights.find((x) => x.fav && !x.hidden) ?? r.highlights.find((x) => !x.hidden);
    if (h) out.push({ key: `share:${h.id}`, from: 'life', name: 'Pass it on', brief: `You kept this: “${clip(h.text, 110)}”. Send it to the one person who needs it.`, go: { label: 'Open it', path: to('/read', r.id) } });
  }
  for (const s of live(d.sparks)) out.push({ key: `spark:${s.id}`, from: 'life', name: 'Strike a match', brief: `You once wrote that this lights you up: “${clip(s.text)}”. Do a small version of it.` });
  for (const w of live(d.wants)) if (!w.decision && w.until <= today) out.push({ key: `want:${w.id}`, from: 'life', name: 'The verdict', brief: `“${clip(w.name)}” has waited long enough. Buy it or bin it, no more hovering.`, go: { label: 'Decide', path: '/money?tab=wait' } });
  for (const x of live(d.drift)) if (driftState(x, today).status === 'overdue') out.push({ key: `drift:${x.id}`, from: 'life', name: 'Long overdue', brief: `${clip(x.name)}. You know it, I know it. Book it or do it.`, go: { label: 'Open Drift', path: '/drift' } });
  for (const n of live(d.notes)) {
    const old = daysBetween(ymd(new Date(n.createdAt)), today);
    if (old >= 30 && !n.became && n.text.trim()) out.push({ key: `note:${n.id}`, from: 'life', name: 'The cold case', brief: `${Math.round(old / 30) <= 1 ? 'A month' : `${Math.round(old / 30)} months`} ago you wrote: “${clip(n.text.trim().split('\n')[0])}”. Take one step on it, or let it go.`, go: { label: 'Reopen the case', path: to('/note', n.id) } });
  }
  for (const g of live(d.goals)) {
    const next = g.status === 'active' ? g.milestones.find((m) => !m.done) : undefined;
    if (next) out.push({ key: `goal:${next.id}`, from: 'life', name: 'One inch forward', brief: `Goal: ${clip(g.title)}. Spend 15 minutes on “${clip(next.title)}”. Only 15.`, go: { label: 'Start 15 minutes', path: '/focus?mins=15' } });
  }
  for (const [key, name, brief] of WORLD) out.push({ key: `world:${key}`, from: 'world', name, brief });
  // Corners of Buddy they haven't been to yet.
  const toy = (key: string, name: string, brief: string, label: string, path: string, ref?: Mission['ref']) => out.push({ key: `toy:${key}`, from: 'toy', name, brief, go: { label, path }, ref });
  if (!live(d.letters).length) toy('letter', 'Message in a bottle', 'Write three lines to yourself, to open in six months. Be nice. They’ve been through things.', 'Write it', '/letters', { kind: 'letter' });
  if (!live(d.experiments).length) toy('experiment', 'Mad scientist', 'Change one tiny thing for a week and see what it does to your mood.', 'To the lab', '/experiments', { kind: 'experiment' });
  if (!live(d.decisions).length) toy('decision', 'Fortune teller', 'Write down a decision you just made and what you expect. Future you will mark your homework.', 'Write it down', '/decisions', { kind: 'decision' });
  if (!live(d.facts).length) toy('fact', 'Spill the beans', 'Tell me one thing about you I should never forget.', 'Tell Buddy', '/memory', { kind: 'fact' });
  if (!live(d.gear).length) toy('gear', 'The accountant', 'Pick one thing you own and find out what it costs you each time you use it. Brace yourself.', 'Work it out', '/gear', { kind: 'gear' });
  toy('machine', 'The time traveller', 'Let the time machine drop you on a random day. Stay a minute. Write one line about it.', 'Get in', '/time-machine?random=1');
  return out;
}

export interface Logged { id: string; on: string; m: Mission }
/** Every envelope so far, newest first. */
export const missionLog = (prefs: Record<string, Prefs> | undefined): Logged[] =>
  Object.values(prefs ?? {}).filter((p) => !p.deleted && p.id.startsWith(MISSION) && p.mission).map((p) => ({ id: p.id, on: p.id.slice(MISSION.length), m: p.mission! }))
    .sort((a, b) => b.on.localeCompare(a.on));
export const doneMissions = (log: Logged[]) => log.filter((x) => x.m.state === 'done');

/** One for this day: the same on every device. About half from their own life, then the world, then an unopened toy. */
export function pickMission(d: MissionData, log: Logged[], today: string, not: string[] = []): Idea {
  const rested = new Set([...log.filter((x) => daysBetween(x.on, today) < REST_DAYS).map((x) => x.m.key), ...not]);
  const ideas = missionIdeas(d, today).filter((i) => !rested.has(i.key));
  const seed = `${today}|${not.length}`;
  const wheel: Idea['from'][] = ['life', 'world', 'life', 'toy', 'life', 'world'];
  const turn = doneMissions(log).length + log.length + not.length;
  const first = wheel[turn % wheel.length];
  for (const from of [first, 'life', 'world', 'toy'] as const) {
    const pool = shuffled(ideas.filter((i) => i.from === from), (i) => i.key, seed);
    if (pool[0]) return pool[0];
  }
  const [key, name, brief] = WORLD[0];
  return { key: `world:${key}`, from: 'world', name, brief };
}

/** What Today shows: an envelope to open, the one that's open, or nothing. */
export function missionNow(log: Logged[], today: string): { show: 'envelope' } | { show: 'open'; x: Logged; daysLeft: number } | null {
  const last = log.find((x) => x.on <= today);
  if (!last) return { show: 'envelope' };
  const age = daysBetween(last.on, today);
  if (last.m.state === 'open' && age < LASTS_DAYS) return { show: 'open', x: last, daysLeft: LASTS_DAYS - age };
  return age >= EVERY_DAYS ? { show: 'envelope' } : null;
}
export const nextEnvelope = (log: Logged[]): string | null => (log[0] ? addDays(log[0].on, EVERY_DAYS) : null);

/** Done by itself: they got in touch, ticked the promise, wrote the letter… */
export function noticed(x: Logged, d: MissionData): boolean {
  const r = x.m.ref;
  if (!r || x.m.state !== 'open') return false;
  if (r.kind === 'person') return live(d.people).some((p) => p.id === r.id && (p.log ?? []).some((c) => c.date >= x.on));
  if (r.kind === 'task') return live(d.tasks).some((t) => t.id === r.id && t.done);
  const list: { createdAt: number; deleted?: boolean }[] = { letter: d.letters, experiment: d.experiments, decision: d.decisions, fact: d.facts, gear: d.gear }[r.kind];
  return live(list).some((y) => y.createdAt >= x.m.at);
}

export const RANKS = [
  { at: 0, name: 'Recruit', wear: null }, { at: 1, name: 'Rookie', wear: null }, { at: 3, name: 'Scout', wear: 'explorer' }, { at: 7, name: 'Detective', wear: 'detective' },
  { at: 15, name: 'Captain', wear: 'captain' }, { at: 30, name: 'Astronaut', wear: 'astro' },
] as const;
export function rankOf(n: number): { name: string; next: { name: string; left: number; dressed: boolean } | null } {
  const i = RANKS.findLastIndex((r) => n >= r.at);
  const next = RANKS[i + 1];
  return { name: RANKS[i].name, next: next ? { name: next.name, left: next.at - n, dressed: !!next.wear } : null };
}
/** What this many missions have put in the wardrobe. */
export const earnedBy = (n: number) => RANKS.flatMap((r) => (r.wear && n >= r.at ? [r.wear] : []));

export const PRAISE = ['Mission accomplished. This report will be framed.', 'Done. I knew you had it in you. I told no one I doubted it.', 'Excellent work, agent.', 'Stamped, sealed, legendary.', 'Done. Somewhere, a tiny trumpet plays.'];
