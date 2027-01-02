// People (roadmap step 5, v1.16.0): the people who matter, how often you want to catch up, birthdays, notes and a
// catch-up log. Pure, so Node can test it.
import { addDays, daysBetween, fmtDay } from './dates.ts';
import type { BoxKey, CatchUp, Jot, Person } from './types.ts';

export const RELATIONS = ['Family', 'Partner', 'Friend', 'Work', 'Other'] as const;
export const CADENCES: { days: number | null; label: string }[] = [
  { days: 7, label: 'Weekly' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Monthly' },
  { days: 90, label: 'Every 3 months' },
  { days: null, label: 'No nudge' },
];
export const KINDS: { kind: CatchUp['kind']; label: string; past: string }[] = [
  { kind: 'call', label: 'Called', past: 'called' },
  { kind: 'message', label: 'Messaged', past: 'messaged' },
  { kind: 'meet', label: 'Met', past: 'met' },
];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A birthday from what people type: "14 Mar", "Mar 14", "14 March 1990", "14/03", "14/3/1990", "1990-03-14", "03-14".
 * Returns "MM-DD" or "YYYY-MM-DD", or null. Day-first for numbers (14/03 = 14 March).
 */
export function parseBirthday(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[,.]/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  const ok = (y: number | null, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const probe = new Date(Date.UTC(y ?? 2000, m - 1, d)); // 2000 is a leap year, so 29 Feb is fine without a year
    if (probe.getUTCMonth() !== m - 1) return null;
    if (y !== null && (y < 1900 || y > 2100)) return null;
    return y === null ? `${pad(m)}-${pad(d)}` : `${y}-${pad(m)}-${pad(d)}`;
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})-(\d{1,2})$/);
  if (m) return ok(null, +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[/ ](\d{1,2})(?:[/ ](\d{4}))?$/);
  if (m) return ok(m[3] ? +m[3] : null, +m[2], +m[1]);
  const mon = (w: string) => MONTHS.findIndex((x) => w.startsWith(x)) + 1;
  m = s.match(/^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/);
  if (m && mon(m[2])) return ok(m[3] ? +m[3] : null, mon(m[2]), +m[1]);
  m = s.match(/^([a-z]+) (\d{1,2})(?: (\d{4}))?$/);
  if (m && mon(m[1])) return ok(m[3] ? +m[3] : null, mon(m[1]), +m[2]);
  return null;
}

/** "14 Mar" or "14 Mar 1990" for showing a stored birthday. */
export function fmtBirthday(b?: string | null): string {
  if (!b) return '';
  const p = b.split('-').map(Number);
  const [y, mo, d] = p.length === 3 ? p : [null, p[0], p[1]];
  return `${d} ${MONTHS[mo - 1][0].toUpperCase()}${MONTHS[mo - 1].slice(1)}${y ? ` ${y}` : ''}`;
}

/** The next birthday on or after today: its date, days away and the age they turn (if the year is known). */
export function nextBirthday(b: string | null | undefined, today: string): { date: string; inDays: number; turns: number | null } | null {
  if (!b) return null;
  const parts = b.split('-');
  const md = parts.length === 3 ? `${parts[1]}-${parts[2]}` : b;
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    let date = `${y}-${md}`;
    if (md === '02-29' && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1) date = `${y}-02-28`; // 29 Feb in a non-leap year
    const inDays = daysBetween(today, date);
    if (inDays >= 0) return { date, inDays, turns: parts.length === 3 ? y - Number(parts[0]) : null };
  }
  return null;
}

/** A birthday is mentioned this many days ahead too (v1.80.0), while there's still time for a present. */
export const BIRTHDAY_AHEAD = 7;

/** A task for before someone's birthday: "Get Sam a present: the blue mug", two days ahead (never in the past). */
export function birthdayTask(name: string, birthday: string, today: string, gift?: string): { title: string; due: string } {
  const due = addDays(birthday, -2);
  return { title: gift ? `Get ${name} a present: ${gift.replace(/\s+/g, ' ').trim().slice(0, 80)}` : `Plan something for ${name}’s birthday`, due: due < today ? today : due };
}

export const lastCatchUp = (p: Pick<Person, 'log'>): string | null =>
  (p.log ?? []).reduce<string | null>((best, c) => (!best || c.date > best ? c.date : best), null);

/** "today", "yesterday", "5 days ago", "3 weeks ago", "2 months ago". */
export function fmtAgo(date: string | null, today: string): string {
  if (!date) return 'not yet';
  const d = daysBetween(date, today);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  if (d < 730) return `${Math.round(d / 30)} months ago`;
  return `${Math.round(d / 365)} years ago`;
}

export const cadenceLabel = (days?: number | null) => CADENCES.find((c) => c.days === (days ?? null))?.label ?? `Every ${days} days`;

/** How overdue a catch-up is: 0 = not due; 1 = exactly due; 2 = twice the interval. Never contacted counts as due. */
export function dueRatio(p: Person, today: string): number {
  if (!p.cadenceDays) return 0;
  const last = lastCatchUp(p) ?? (p.createdAt ? new Date(p.createdAt).toISOString().slice(0, 10) : null);
  if (!last) return 1;
  const since = daysBetween(last, today);
  return since >= p.cadenceDays ? since / p.cadenceDays : 0;
}

export interface ReachOut { person: Person; why: 'birthday' | 'due'; text: string; order: number }

/** Today's "Reach out" list: birthdays in the next 7 days first, then the most overdue catch-ups. */
export function reachOut(people: Person[], today: string, max = 3): ReachOut[] {
  const out: ReachOut[] = [];
  for (const p of people) {
    if (p.deleted) continue;
    const nb = nextBirthday(p.birthday, today);
    if (nb && nb.inDays <= 7) {
      const when = nb.inDays === 0 ? 'today' : nb.inDays === 1 ? 'tomorrow' : `on ${fmtDay(nb.date).slice(0, 3)}`;
      out.push({ person: p, why: 'birthday', order: nb.inDays, text: `${p.name}'s birthday is ${when}${nb.turns ? ` (turns ${nb.turns})` : ''}` });
      continue;
    }
    const r = dueRatio(p, today);
    if (r >= 1) out.push({ person: p, why: 'due', order: 100 - Math.min(r, 50), text: `${p.name} · last ${fmtAgo(lastCatchUp(p), today) === 'not yet' ? 'catch-up not logged yet' : `talked ${fmtAgo(lastCatchUp(p), today)}`}` });
  }
  return out.sort((a, b) => a.order - b.order).slice(0, max);
}

const squash = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** Is this person named in the words? Their whole name, or their first name, as a word of its own. */
export function namedIn(p: Pick<Person, 'name'>, said: string): boolean {
  const hay = ` ${fold(said).replace(/'s\b/g, '').replace(/[^\p{L}\d]+/gu, ' ')} `;
  const full = fold(p.name).replace(/[^\p{L}\d]+/gu, ' ').trim();
  const first = full.split(' ')[0] ?? '';
  return !!full && (hay.includes(` ${full} `) || (first.length >= 2 && hay.includes(` ${first} `)));
}

/** What was talked about lately, newest first: "12 Dec: moving house". */
const talks = (p: Person, max: number, chars: number) => [...(p.log ?? [])]
  .filter((c) => c.note?.trim())
  .sort((a, b) => b.date.localeCompare(a.date))
  .slice(0, max)
  .map((c) => `${fmtDay(c.date)}: ${squash(c.note!, chars)}`);

/**
 * The boxes on a person's page. Each keeps a dated list (v1.60.0). `tag`: how Buddy's snapshot names it; null = never sent to
 * an AI. `now`: a newer entry replaces the one before (the job they have today), so only the newest is current. `once` (v1.60.1):
 * filled in one time, so it's a single box in the person's own field, with no dated list.
 */
export const BOXES: { key: BoxKey; label: string; hint: string; tag: string | null; now?: boolean; once?: boolean }[] = [
  { key: 'job', label: 'What they do', hint: 'Job, studies, what keeps them busy', tag: 'what they do', now: true },
  { key: 'contact', label: 'Contact', hint: 'Phone, email, Instagram…', tag: null, now: true },
  { key: 'met', label: 'How you met', hint: 'Where, when, through whom', tag: 'met', once: true },
  { key: 'lives', label: 'Where they live', hint: 'City or neighbourhood', tag: 'lives', now: true },
  { key: 'family', label: 'Family and pets', hint: 'Partner, kids, parents, the dog', tag: 'family' },
  { key: 'likes', label: 'Likes', hint: 'Food, hobbies, what lights them up', tag: 'likes' },
  { key: 'dislikes', label: 'Dislikes', hint: 'What to avoid, allergies', tag: 'dislikes' },
  { key: 'gifts', label: 'Gift ideas', hint: 'Things they would love', tag: 'gift ideas' },
  { key: 'notes', label: 'Anything else', hint: 'Longer notes', tag: 'notes' },
];

const newestFirst = (jots: Jot[]) => [...jots].reverse().sort((a, b) => b.date.localeCompare(a.date));
/** What was typed into a box before boxes kept dates lives in the person's own field, and is shown under this id. */
const firstId = (key: BoxKey) => `first-${key}`;

/** A box's entries, newest first; one from before dates comes last. */
export function entries(p: Pick<Person, 'jots' | BoxKey>, key: BoxKey): Jot[] {
  const old = p[key]?.trim() ? [{ id: firstId(key), date: '', text: p[key]!, about: key }] : [];
  return [...newestFirst((p.jots ?? []).filter((j) => j.about === key)), ...old];
}
/** The newest thing a box says, e.g. the job they have now. */
export const latest = (p: Pick<Person, 'jots' | BoxKey>, key: BoxKey): string => entries(p, key).find((e) => e.text.trim())?.text.trim() ?? '';

/** A fill-once box's words. Lines added while it kept a list (v1.60.0) are shown with it, oldest first. */
export function onceText(p: Pick<Person, 'jots' | BoxKey>, key: BoxKey): string {
  if (!(p.jots ?? []).some((j) => j.about === key)) return p[key] ?? '';
  return entries(p, key).reverse().map((e) => e.text).filter((t) => t.trim()).join('\n');
}
/** Typing in it writes the person's own field, and takes in any such lines. */
export const setOnce = (p: Person, key: BoxKey, text: string): Partial<Person> => ({ [key]: text, jots: (p.jots ?? []).filter((j) => j.about !== key) });

/** Change one entry. An old undated one moves in with the others, so clearing it to retype doesn't make it vanish. */
export function editEntry(p: Person, id: string, text: string): Partial<Person> {
  const old = BOXES.find((b) => firstId(b.key) === id && !(p.jots ?? []).some((j) => j.id === id));
  if (old) return { [old.key]: '', jots: [{ id, date: '', text, about: old.key }, ...(p.jots ?? [])] };
  return { jots: (p.jots ?? []).map((j) => (j.id === id ? { ...j, text } : j)) };
}
export function removeEntry(p: Person, id: string): Partial<Person> {
  const old = BOXES.find((b) => firstId(b.key) === id && !(p.jots ?? []).some((j) => j.id === id));
  return old ? { [old.key]: '' } : { jots: (p.jots ?? []).filter((j) => j.id !== id) };
}

/** The little notes (not filed under a box), newest first; on one day, the one added last comes first. */
export const sortedJots = (p: Pick<Person, 'jots'>): Jot[] => newestFirst((p.jots ?? []).filter((j) => !j.about));

/** Is this already written down about them? */
export const hasJot = (p: Pick<Person, 'jots' | 'notes'>, text: string) =>
  (p.jots ?? []).some((j) => !j.about && fold(j.text) === fold(text)) || fold(p.notes ?? '').includes(fold(text));

/** What one change from chat added to a person, so Undo takes back that and nothing typed since. */
export interface PersonUndo {
  id: string; created: boolean; log?: string; jot?: string; jobJot?: string;
  /** Cards made by 1.59 wrote the job into the person's own field */
  job?: { now: string; was: string | null };
}

/** 'remove' when the change made the person and nothing else has been put on them; else the fields to set. */
export function undoPerson(p: Person, u: PersonUndo): 'remove' | Partial<Person> {
  const log = (p.log ?? []).filter((c) => c.id !== u.log);
  const jots = (p.jots ?? []).filter((j) => j.id !== u.jot && j.id !== u.jobJot);
  const job = u.job && p.job === u.job.now ? u.job.was : p.job ?? null;
  const bare = !log.length && !jots.length && !job && !p.notes?.trim() && !p.birthday && !p.relation && !p.cadenceDays && BOXES.every((b) => b.key === 'job' || !p[b.key]?.trim());
  return u.created && bare ? 'remove' : { log, jots, job };
}

/** One box as the snapshot says it: the current value (and, up close, what it was), or everything in it. */
function boxLine(p: Person, box: (typeof BOXES)[number], close: boolean): string {
  const all = box.tag ? entries(p, box.key).map((e) => e.text.trim()).filter(Boolean) : [];
  if (!all.length) return '';
  const text = !box.now ? all.join('; ') : close && all.length > 1 ? `${all[0]} (before: ${all.slice(1, 3).join(', ')})` : all[0];
  return `${box.tag}: ${squash(text, box.key === 'notes' ? (close ? 600 : 140) : box.key === 'job' ? 160 : close ? 200 : 60)}`;
}

/**
 * For Buddy's snapshot: who matters, what they do, what was talked about, when they last talked, who's due, birthdays soon.
 * People named in `said` come first and in more detail. `onlyNamed` (v1.59.0, the short snapshot): nobody else.
 */
export function peopleSummary(people: Person[], today: string, opts: { said?: string; onlyNamed?: boolean } = {}): string[] {
  const live = people.filter((p) => !p.deleted);
  const named = new Set(opts.said ? live.filter((p) => namedIn(p, opts.said!)).map((p) => p.id) : []);
  return live
    .filter((p) => !opts.onlyNamed || named.has(p.id))
    .sort((a, b) => Number(named.has(b.id)) - Number(named.has(a.id)) || dueRatio(b, today) - dueRatio(a, today))
    .slice(0, opts.onlyNamed ? 4 : 25)
    .map((p) => {
      const nb = nextBirthday(p.birthday, today);
      const close = named.has(p.id);
      const said = talks(p, close ? 8 : 2, close ? 200 : 80);
      const bits = [
        p.relation ?? '',
        boxLine(p, BOXES[0], close),
        p.cadenceDays ? `wants to catch up ${cadenceLabel(p.cadenceDays).toLowerCase()}` : '',
        `last catch-up ${fmtAgo(lastCatchUp(p), today)}`,
        dueRatio(p, today) >= 1 ? 'DUE' : '',
        nb && nb.inDays <= 30 ? `birthday in ${nb.inDays} days${nb.turns ? ` (turns ${nb.turns})` : ''}` : '',
        ...BOXES.slice(1).map((box) => boxLine(p, box, close)),
        sortedJots(p).length ? `little notes: ${sortedJots(p).slice(0, close ? 10 : 2).map((j) => `${fmtDay(j.date)}: ${squash(j.text, close ? 140 : 80)}`).join(' | ')}` : '',
        said.length ? `talked about: ${said.join(' | ')}` : '',
      ].filter(Boolean);
      return `- ${p.name}: ${bits.join('; ')}`;
    });
}

// ---------- notes about people, from chat (v1.59.0) ----------
export const JOB_MAX = 100;
export const PERSON_NOTE_MAX = 500;

/** Words that start a sentence like a name would, but aren't one. */
const NOT_A_NAME = new Set(('i he she they we it you me him her them us my our your his their the a an this that these those there here what who when where why how ' +
  'someone somebody anyone nobody everyone everybody nothing something anything buddy today tonight tomorrow yesterday monday tuesday wednesday ' +
  'thursday friday saturday sunday january february march april may june july august september october november december ' +
  'also and but so then now just please remember note log work team client boss none null unknown person people').split(' '));

/** A name a model or the user gave, tidied; null for "he", "none", a whole sentence and the like. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim().replace(/^p:/, '').replace(/['’]s$/i, '').replace(/[.,:;!]+$/, '').trim();
  if (!s || s.length > 60 || s.split(' ').length > 4 || /\d/.test(s) || NOT_A_NAME.has(fold(s))) return null;
  return s[0].toUpperCase() + s.slice(1);
}

/**
 * Who a name means: their whole name, else the only one with that first name. `unsure`: several people fit, so the most
 * recently touched is offered on a card to confirm rather than written to.
 */
export function matchPerson(name: string, people: Person[]): { person: Person; unsure: boolean } | null {
  const want = fold(name);
  const live = people.filter((p) => !p.deleted);
  let hits = live.filter((p) => fold(p.name) === want);
  if (!hits.length) {
    const first = want.split(' ')[0];
    // "Sam" finds "Sam Lee"; "Sam Lee" finds a plain "Sam", but never "Sam Tan".
    hits = live.filter((p) => { const n = fold(p.name); return want === first ? n.split(' ')[0] === first : n === first; });
  }
  if (!hits.length) return null;
  const best = hits.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  return { person: best, unsure: hits.length > 1 };
}

export interface PersonSaid { name: string; job?: string; note?: string; talked?: CatchUp['kind'] }

/** "as a designer at Acme" → "Designer at Acme"; "at Acme" → "Works at Acme". */
export function tidyJob(text: string): string {
  let s = squash(text, 200).replace(/^["“”']+|["“”']+$/g, '').replace(/[.!\s]+$/, '').replace(/\s+(?:now|these days|currently)$/i, '');
  const placeFirst = /^(at|for|in) (.+?) as (?:an? |the )?(.+)$/i.exec(s);
  if (placeFirst) s = `${placeFirst[3]} ${placeFirst[1] === 'for' ? 'for' : placeFirst[1].toLowerCase()} ${placeFirst[2]}`;
  else if (/^as /i.test(s)) s = s.replace(/^as (?:an? |the )?/i, '');
  else if (/^(?:at|for|in) /i.test(s)) s = `Works ${s}`;
  else s = s.replace(/^(?:an? |the )/i, '');
  s = s.slice(0, JOB_MAX).trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

// Matched without minding capitals; whether the name really is one is checked afterwards (`asName`).
const LEAD = /^\s*(?:(?:hey|ok|okay|hi|oh|and|also|please|pls|buddy|so|btw|fyi)\b[\s,]*)*(?:(?:remember|note|log|save)(?: that)?\b[\s,:]+(?!(?:about|on|for|to)\b))?/i;
/** "my boss Sam": the words in between are left out of the name. */
const MY = String.raw`(?:my (?:new )?(?:friend|boss|manager|coworker|co-worker|colleague|cousin|uncle|aunt|neighbou?r|mentor|client|classmate|flatmate|roommate) )?`;
const NAME = String.raw`(?<name>[\p{L}'-]+(?: [\p{L}'-]+){0,3}?)`;
const WHEN = String.raw`(?: (?:today|tonight|yesterday|earlier|this (?:morning|afternoon|evening|week)|last (?:night|week)|on (?:mon|tues|wednes|thurs|fri|satur|sun)day))*`;
const I = String.raw`(?:(?:i|i've|i have)(?: (?:just|also))? |just )?`;
const DID = String.raw`(?<did>talked|spoke|chatted|caught up|met up|met|hung out|had (?:coffee|lunch|dinner|breakfast|drinks|a chat|a call|a meeting)|called|phoned|messaged|texted|ngobrol|ketemu)`;
const WITH = String.raw`(?: (?:to|with|sama|dengan))?`;
const ABOUT = String.raw`(?:,? (?:and )?(?:we )?(?:talked|spoke|chatted) about| about| soal| tentang|,? (?:she|he|they) (?:said|mentioned|told me)(?: that)?)`;
/** Words that start a plain detail about someone: "likes matcha", "has a dog". */
const DETAIL = String.raw`(?:'s [\p{L} ]{2,30}? is| (?:really |also )?(?:likes|loves|hates|enjoys|dislikes|prefers|lives in|drinks|eats|is allergic to|is into|is from|is moving to|is learning|has (?:a|an|two|three|four|\d+)))`;
const re = (body: string) => new RegExp(body, 'iu');
/** In the order they're tried. */
const FORMS: { kind: 'talk' | 'job' | 'note' | 'detail'; form: RegExp }[] = [
  { kind: 'talk', form: re(`^${I}${DID}${WITH} ${MY}${NAME}${WHEN}${ABOUT} (?<rest>.+)$`) },
  { kind: 'talk', form: re(`^${MY}${NAME} (?:and|&) I ${DID}${WHEN}${ABOUT} (?<rest>.+)$`) },
  { kind: 'talk', form: re(`^${I}(?<did>talked|spoke|chatted) about (?<rest>.+?) with ${MY}${NAME}${WHEN}[.!]?$`) },
  { kind: 'job', form: re(`^${MY}${NAME} (?:now |currently )?(?:works|is working) (?<job>(?:as|at|in|for) (?!(?:me|us|you|him|her|them|now)\\b)[^.!;]+)`) },
  { kind: 'job', form: re(`^${MY}${NAME}'s job is (?<job>[^.!;]+)`) },
  { kind: 'note', form: re(`^(?:add )?(?:a )?(?:little )?(?:note )?(?:about|on|for|to) ${MY}${NAME} ?[:,-] (?<rest>.+)$`) },
  // Only for someone already in People: these words start too many other sentences.
  { kind: 'detail', form: re(`^(?<rest>${MY}${NAME}${DETAIL} .+)$`) },
];

const kindOf = (did: string): CatchUp['kind'] => (/call|phone/i.test(did) ? 'call' : /messag|text/i.test(did) ? 'message' : /met|coffee|lunch|dinner|breakfast|drinks|hung|meeting|ketemu/i.test(did) ? 'meet' : 'other');

/** The rest of the message, up to where it turns to something else to do. */
function upToNextAsk(text: string): string {
  const cut = text.search(/(?:[.!?;]\s+|,\s+(?:and |also )?|\s+(?:and also|also)\s+)(?=(?:remind me|add (?:a )?task|log |spent |i spent |i paid |start )\b)/i);
  return squash(cut < 0 ? text : text.slice(0, cut), PERSON_NOTE_MAX).replace(/[.\s]+$/, '');
}

/**
 * What a message says about someone, read by the app so it works whichever AI answers (and when one only says "Got it!"):
 * "Talked to Sam about moving house", "Sam works at Acme as a designer", "note about Sam: allergic to peanuts",
 * "Sam likes matcha". A name must be capitalised or already in People. Questions and anything else give null.
 */
export function personSaid(said: string | undefined, people: Pick<Person, 'name' | 'deleted'>[] = []): PersonSaid | null {
  const text = (said ?? '').replace(/[’‘]/g, "'").trim();
  if (!text || /\?\s*$/.test(text)) return null;
  const body = text.replace(LEAD, '');
  const known = new Set(people.filter((p) => !p.deleted).flatMap((p) => [fold(p.name), fold(p.name).split(' ')[0]]));
  const asName = (raw: string) => (known.has(fold(raw)) || raw.split(' ').every((w) => /^\p{Lu}/u.test(w)) ? cleanName(raw) : null);
  for (const { kind, form } of FORMS) {
    const g = form.exec(body)?.groups;
    const name = g ? asName(g.name) : null;
    if (!g || !name || (kind === 'detail' && !known.has(fold(name)))) continue;
    if (kind === 'job') {
      const job = tidyJob(g.job);
      if (job) return { name, job };
      continue;
    }
    const note = upToNextAsk(g.rest);
    if (note) return kind === 'talk' ? { name, note, talked: kindOf(g.did) } : { name, note };
  }
  return null;
}

/** A new catch-up entry. */
export const newCatchUp = (id: string, kind: CatchUp['kind'], date: string, note?: string): CatchUp => ({ id, kind, date, ...(note?.trim() ? { note: note.trim() } : {}) });

export const yesterdayOf = (d: string) => addDays(d, -1);
