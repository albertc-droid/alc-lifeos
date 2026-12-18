// Renewals (v1.38.0): the things you own or hold (a car, a passport, a laptop, the house) and the dates that come round for
// them: insurance, road tax, a licence, a warranty, a membership. Where Drift counts the days since, Renewals counts the days
// until, and shows a date on Today only once it's inside its warning window. Pure functions, so Node can test them.
import { addDays, daysBetween, isValidYmd, pad, toDate } from './dates.ts';
import { parseBirthday } from './people.ts';
import type { Asset, AssetKind, RenewalDate } from './types.ts';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_LC = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The kinds of thing, with their icon, the label a new date gets, and how early it shows on Today by default. */
export const KINDS: { kind: AssetKind; label: string; icon: string; date: string; warn: number }[] = [
  { kind: 'vehicle', label: 'Vehicle', icon: 'car-outline', date: 'Renews', warn: 30 },
  { kind: 'document', label: 'Document', icon: 'id-card-outline', date: 'Expires', warn: 90 },
  { kind: 'home', label: 'Home', icon: 'home-outline', date: 'Renews', warn: 30 },
  { kind: 'device', label: 'Device', icon: 'laptop-outline', date: 'Warranty ends', warn: 30 },
  { kind: 'other', label: 'Other', icon: 'albums-outline', date: 'Renews', warn: 30 },
];
export const kindOf = (k?: AssetKind | null) => KINDS.find((x) => x.kind === k) ?? KINDS[KINDS.length - 1];

/** How often a date comes round, in months (null = once). */
export const REPEATS: { months: number | null; label: string }[] = [
  { months: null, label: 'Once' },
  { months: 3, label: 'Every 3 months' },
  { months: 6, label: 'Every 6 months' },
  { months: 12, label: 'Every year' },
  { months: 24, label: 'Every 2 years' },
  { months: 60, label: 'Every 5 years' },
  { months: 120, label: 'Every 10 years' },
];

/** How early it shows on Today (days). */
export const WARNS: { days: number; label: string }[] = [
  { days: 7, label: '1 week before' },
  { days: 14, label: '2 weeks before' },
  { days: 30, label: '1 month before' },
  { days: 60, label: '2 months before' },
  { days: 90, label: '3 months before' },
  { days: 180, label: '6 months before' },
];

export function repeatLabel(months?: number | null): string {
  if (!months) return 'Once';
  const known = REPEATS.find((r) => r.months === months);
  if (known) return known.label;
  if (months % 12 === 0) return `Every ${months / 12} years`;
  return months === 1 ? 'Every month' : `Every ${months} months`;
}

export const warnLabel = (days: number) => WARNS.find((w) => w.days === days)?.label ?? `${days} days before`;

/** The date `n` months on, kept on a real day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}

/** "3 Mar", or "3 Mar 2027" when it isn't this year. */
export function fmtDate(date: string, today: string): string {
  const d = toDate(date);
  return `${d.getDate()} ${MON[d.getMonth()]}${date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : ''}`;
}

export type RenewalStatus = 'late' | 'soon' | 'ok';
export interface RenewalState { status: RenewalStatus; /** days until (negative = passed) */ left: number; warn: number }

export const warnOf = (r: Pick<RenewalDate, 'warnDays'>, kind?: AssetKind | null) => (r.warnDays && r.warnDays > 0 ? r.warnDays : kindOf(kind).warn);

export function renewalState(r: Pick<RenewalDate, 'due' | 'warnDays'>, kind: AssetKind | null | undefined, today: string): RenewalState {
  const left = daysBetween(today, r.due);
  const warn = warnOf(r, kind);
  return { status: left < 0 ? 'late' : left <= warn ? 'soon' : 'ok', left, warn };
}

/** "today", "tomorrow", "in 12 days", "in 3 weeks", "in 4 months", "in 2 years"; "yesterday", "3 days ago"… when passed. */
export function whenText(left: number): string {
  if (left === 0) return 'today';
  if (left === 1) return 'tomorrow';
  if (left === -1) return 'yesterday';
  const a = Math.abs(left);
  const span = a < 21 ? `${a} days` : a < 75 ? `${Math.round(a / 7)} weeks` : a < 700 ? `${Math.round(a / 30.4)} months` : `${Math.round(a / 365)} years`;
  return left > 0 ? `in ${span}` : `${span} ago`;
}

/** The line under a date: "Renews in 12 days", "Expires today", "Passed 3 days ago". */
export function statusText(r: Pick<RenewalDate, 'label' | 'due' | 'warnDays'>, kind: AssetKind | null | undefined, today: string): string {
  const s = renewalState(r, kind, today);
  if (s.left < 0) return `Passed ${whenText(s.left)}`;
  return `${r.label} ${whenText(s.left)}`;
}

/** Every live date with its thing, the thing first. */
export interface Flat { asset: Asset; date: RenewalDate }
export function flatten(assets: Asset[]): Flat[] {
  return assets.filter((a) => !a.deleted).flatMap((asset) => (asset.dates ?? []).filter((d) => isValidYmd(d.due)).map((date) => ({ asset, date })));
}

/** Soonest first. */
export const byDue = (xs: Flat[]) => [...xs].sort((a, b) => a.date.due.localeCompare(b.date.due) || a.asset.name.localeCompare(b.asset.name));

/** What Today shows: passed dates and dates inside their warning window, soonest first. Nothing otherwise, so it never nags. */
export function comingUp(assets: Asset[], today: string, max = 3): Flat[] {
  return byDue(flatten(assets).filter((x) => renewalState(x.date, x.asset.kind, today).status !== 'ok')).slice(0, max);
}

/** A thing's nearest date (for its row and search). */
export const nearest = (a: Asset): RenewalDate | null => [...(a.dates ?? [])].filter((d) => isValidYmd(d.due)).sort((x, y) => x.due.localeCompare(y.due))[0] ?? null;

/**
 * The next date after renewing on `on`: one repeat on from the old date (insurance keeps its anniversary), or from the day it
 * was renewed when that's still not in the future (it had lapsed). null when it doesn't repeat.
 */
export function nextDue(r: Pick<RenewalDate, 'due' | 'everyMonths'>, on: string): string | null {
  if (!r.everyMonths) return null;
  const next = addMonths(r.due, r.everyMonths);
  return next > on ? next : addMonths(on, r.everyMonths);
}

/** Renew it on `on`: the next date (given, or worked out), and the old one kept so it can be undone. */
export function renewed(r: RenewalDate, on: string, due?: string | null): RenewalDate {
  const next = due ?? nextDue(r, on);
  if (!next) return r;
  return { ...r, due: next, log: [{ on, was: r.due }, ...(r.log ?? []).filter((x) => x.on !== on)].slice(0, 12) };
}

/** Take back a renewal made on `on`: the date goes back to what it was. */
export function unrenewed(r: RenewalDate, on: string): RenewalDate {
  const hit = (r.log ?? []).find((x) => x.on === on);
  return hit ? { ...r, due: hit.was, log: (r.log ?? []).filter((x) => x !== hit) } : r;
}

export const renewedOn = (r: Pick<RenewalDate, 'log'>, on: string) => (r.log ?? []).some((x) => x.on === on);

// ---------- reading typed dates and lines ----------

/**
 * A date typed for when something renews or expires: "3 Mar 2027", "3 March", "Mar 3", "3/3/2027", "2027-03-03", "May 2029",
 * "in 3 months", "next year". Without a year it's the next one coming (today or later). null when it can't be read.
 */
export function parseDueDate(input: string, today: string): string | null {
  const s = input.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/^(on|by|until|til|till)\s+/, '').replace(/[.,]+$/, '').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  if (s === 'next year') return addMonths(today, 12);
  const rel = s.match(/^in (\d{1,3}|a|an|one|two|three|six) (days?|weeks?|months?|years?)$/);
  if (rel) {
    const n = ({ a: 1, an: 1, one: 1, two: 2, three: 3, six: 6 } as Record<string, number>)[rel[1]] ?? Number(rel[1]);
    const u = rel[2][0];
    return u === 'd' ? addDays(today, n) : u === 'w' ? addDays(today, 7 * n) : addMonths(today, u === 'm' ? n : 12 * n);
  }
  const my = s.match(/^([a-z]+) (\d{4})$/);
  if (my) {
    const m = MON_LC.findIndex((x) => my[1].startsWith(x));
    if (m >= 0 && my[1].length >= 3) return `${my[2]}-${pad(m + 1)}-01`;
  }
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const b = dmy ? parseBirthday(`${dmy[1]}/${dmy[2]}/${dmy[3]}`) : parseBirthday(s);
  if (!b) return null;
  if (b.length === 10) return isValidYmd(b) ? b : null;
  const y = Number(today.slice(0, 4));
  const d = `${y}-${b}` >= today ? `${y}-${b}` : `${y + 1}-${b}`;
  return isValidYmd(d) && addDays(d, 0) === d ? d : null;
}

const MONTH_WORD = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RES = [
  /\b\d{4}-\d{2}-\d{2}\b/i,
  /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/i,
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)? ${MONTH_WORD}(?:,? \\d{4})?\\b`, 'i'),
  new RegExp(`\\b${MONTH_WORD} \\d{1,2}(?:st|nd|rd|th)?(?:,? \\d{4})?\\b`, 'i'),
  new RegExp(`\\b${MONTH_WORD} \\d{4}\\b`, 'i'),
  /\bin (?:\d{1,3}|a|an|one|two|three|six) (?:days?|weeks?|months?|years?)\b/i,
  /\bnext year\b/i,
];

const NUMW: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, other: 2 };

/** "every year", "yearly", "every 5 years", "every 6 months", "annually" → months, or null. Also days (365 → 12) from chat. */
export function parseRepeat(text: string): number | null {
  const s = text.toLowerCase();
  if (/\b(yearly|annually|annual|every year|each year|per year|a year)\b/.test(s)) return 12;
  if (/\b(monthly|every month)\b/.test(s)) return 1;
  if (/\bquarterly\b/.test(s)) return 3;
  const m = s.match(/\bevery (\d{1,2}|a|an|one|two|three|four|five|six|ten|other) (months?|years?)\b/);
  if (!m) return null;
  const n = NUMW[m[1]] ?? Number(m[1]);
  const months = m[2].startsWith('y') ? n * 12 : n;
  return months > 0 && months <= 240 ? months : null;
}

/** A repeat given in days (a model's every_days) → months: 365 → 12, 1825 → 60, 182 → 6. */
export const daysToMonths = (days: number): number | null => (days >= 25 && days <= 7300 ? Math.max(1, Math.round(days / 30.44)) : null);

const KIND_WORDS: [AssetKind, RegExp][] = [
  ['vehicle', /\b(car|cars|motor|motorbike|motorcycle|scooter|bike|vehicle|truck|van|suv|stnk|bpkb|plate|road tax|registration|yaris|fortuner|avanza|innova|civic|corolla|camry|tesla|bmw|honda|toyota)\b/i],
  ['document', /\b(passport|paspor|licen[cs]e|sim|ktp|kitas|kitap|visa|id card|identity|permit|npwp|certificate)\b/i],
  ['device', /\b(laptop|macbook|iphone|ipad|phone|computer|pc|tv|camera|watch|warranty|applecare|fridge|washing machine|aircon|ac unit)\b/i],
  ['home', /\b(house|home|apartment|flat|rent|lease|rumah|apartemen|property|mortgage|home insurance)\b/i],
];

/** A guess at what kind of thing it is, from its words. */
export function guessKind(text: string): AssetKind {
  return KIND_WORDS.find(([, re]) => re.test(text))?.[0] ?? 'other';
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export interface RenewalLine { thing: string; label: string | null; due: string | null; everyMonths: number | null; kind: AssetKind }

/**
 * One line from the add box: "Car insurance 3 Mar every year", "Passport expires May 2029", "Yaris: road tax 12 Aug yearly".
 * "Thing: what" names both; otherwise the whole name is the thing and the date gets its kind's label.
 */
export function parseRenewalLine(text: string, today: string): RenewalLine {
  let rest = text.replace(/\s+/g, ' ').trim();
  const everyMonths = parseRepeat(rest);
  rest = rest.replace(/[,(-]?\s*\b(every (?:\d{1,2}|a|an|one|two|three|four|five|six|ten|other) (?:months?|years?)|every (?:year|month)|each year|per year|yearly|annually|annual|monthly|quarterly)\b\)?/i, ' ');
  let due: string | null = null;
  for (const re of DATE_RES) {
    const m = rest.match(re);
    if (!m) continue;
    const got = parseDueDate(m[0], today);
    if (!got) continue;
    due = got;
    rest = rest.replace(m[0], ' ');
    break;
  }
  rest = rest.replace(/\b(renews?|renewal|renewing|expires?|expiry|expiring|ends?|due|until|on|by|is|are|in)\b\s*$/i, '')
    .replace(/\s+(renews?|renewal|expires?|expiry|ends?|due)(\s+(on|in|by))?\s*$/i, '')
    .replace(/[\s,–-]+$/, '').replace(/\s+/g, ' ').trim();
  // Trailing "renews"/"expires" can sit before the date we took out: take those words off the end again.
  rest = rest.replace(/\s+(renews?|expires?|ends?|due)(\s+(on|in|by))?$/i, '').trim();
  const colon = rest.indexOf(':');
  const thing = cap((colon > 0 ? rest.slice(0, colon) : rest).trim());
  const label = colon > 0 ? cap(rest.slice(colon + 1).trim()) || null : null;
  return { thing, label, due, everyMonths, kind: guessKind(text) };
}

// ---------- matching names from chat ----------

const STOP = new Set(['a', 'an', 'the', 'my', 'our', 'his', 'her', 'their', 'of', 'for', 'to', 'and', 'on', 'in', 'at', 'with', 'renew', 'renewed', 'renews', 'renewal', 'expire', 'expires', 'expiry', 'date', 'due', 'end', 'ends', 'new', 'next', 'got', 'did', 'just', 'one', 'thing']);
const SYN: Record<string, string> = { license: 'licence', licenses: 'licence', insurances: 'insurance', tax: 'tax', stnk: 'tax' };
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => SYN[w] ?? w.replace(/s$/, ''));
const KIND_SYN: Record<AssetKind, string[]> = { vehicle: ['car', 'vehicle', 'motor'], document: ['document'], device: ['device'], home: ['home', 'house'], other: [] };

export interface RenewalHit { asset: Asset; date: RenewalDate | null }

/**
 * Which date a name from chat means ("car insurance" → Yaris Cross · Insurance, "passport" → Passport · Expires), or the thing
 * alone when it names a thing but no one date of it. `r:<date id>` names a date exactly. null when nothing fits or it's unclear.
 */
export function matchRenewal(said: string, assets: Asset[]): RenewalHit | null {
  const live = assets.filter((a) => !a.deleted);
  const id = said.trim().match(/^r:(\S+)$/);
  if (id) {
    for (const a of live) { const d = (a.dates ?? []).find((x) => x.id === id[1]); if (d) return { asset: a, date: d }; }
    return null;
  }
  const q = words(said);
  if (!q.length) return null;
  const flat = flatten(live);
  const label = (x: Flat) => new Set([...words(x.asset.name), ...words(x.date.label), ...KIND_SYN[x.asset.kind ?? 'other']]);
  const full = flat.filter((x) => { const w = label(x); return q.every((t) => w.has(t)); });
  if (full.length === 1) return full[0];
  if (full.length > 1) {
    // One date of one thing whose own label is named ("passport" for a passport with one date, "insurance" on the one car).
    const named = full.filter((x) => words(x.date.label).some((t) => q.includes(t)));
    if (named.length === 1) return named[0];
    const things = [...new Set(full.map((x) => x.asset))];
    if (things.length === 1) return things[0].dates.length === 1 ? { asset: things[0], date: things[0].dates[0] } : { asset: things[0], date: null };
    return null;
  }
  // The thing alone ("my car" when the car has no date with that name yet).
  const thing = live.filter((a) => { const w = new Set([...words(a.name), ...KIND_SYN[a.kind ?? 'other']]); return q.some((t) => w.has(t)) && words(a.name).every((t) => q.includes(t)); });
  return thing.length === 1 ? { asset: thing[0], date: null } : null;
}

/** Lines for Buddy's snapshot, soonest first (r:id so a tool call can name the date). Never the notes, which may hold numbers. */
export function renewalSummary(assets: Asset[], today: string, max = 20): string[] {
  return byDue(flatten(assets)).slice(0, max).map(({ asset, date }) => {
    const s = renewalState(date, asset.kind, today);
    const bits = [
      `${date.label.toLowerCase()} ${date.due} (${s.left < 0 ? `passed ${whenText(s.left)}` : whenText(s.left)})`,
      date.everyMonths ? repeatLabel(date.everyMonths).toLowerCase() : 'once',
      s.status === 'late' ? 'PASSED' : s.status === 'soon' ? 'COMING UP' : '',
    ].filter(Boolean);
    return `- r:${date.id} ${asset.name}: ${bits.join(', ')}`;
  });
}

/** A new date for a thing. */
export const newDate = (id: string, kind: AssetKind, due: string, opts: { label?: string | null; everyMonths?: number | null } = {}): RenewalDate =>
  ({ id, label: opts.label?.trim() || kindOf(kind).date, due, everyMonths: opts.everyMonths ?? null, warnDays: null, log: [] });

/** Ideas offered on an empty page. */
export const IDEAS = ['Car insurance every year', 'Road tax every year', 'Driving licence every 5 years', 'Passport', 'Laptop warranty', 'Home insurance every year'];

/** Months between two dates, rounded (for "every n years" from two typed dates). */
export const monthsBetween = (a: string, b: string) => Math.round(daysBetween(a, b) / 30.44);
