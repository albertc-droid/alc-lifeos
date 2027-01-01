// Before you meet (v1.72.0): a name in the calendar ("Dinner with Sam, 7pm") that is someone on the People page brings back what
// was last talked about, what was promised, and who owes whom. Worked out on the device. Pure, so Node can test it.
import { fmtAgo, namedIn, sortedJots } from './people.ts';
import { openDebts } from './split.ts';
import { between } from './waiting.ts';
import type { Person, Spend, Task } from './types.ts';

/** How long before it starts the phone buzzes. */
export const MEET_BEFORE = 60;

export interface MeetItem { id: string; title: string; /** YYYY-MM-DD */ date: string; /** Minutes after midnight */ start: number; mins: number }
export interface Meeting extends MeetItem { people: Person[] }

/** A name in one of these isn't somebody you're about to see. */
const NOT_A_MEETING = /\b(?:birthday|bday|b-day|ulang tahun|ultah|anniversary|gift|present|buy|send|email|text|write|pay|order|reminder|remind)\b/i;
/** First names that are also everyday words: only as a capital, and not at the very start of the title. */
const WORDS = new Set(['will', 'may', 'mark', 'grace', 'hope', 'joy', 'faith', 'june', 'april', 'august', 'rose', 'art', 'bill', 'rob', 'pat', 'sue', 'jack', 'frank', 'summer', 'dawn', 'miles', 'chase', 'drew', 'sunny', 'angel', 'star', 'max', 'an', 'in', 'my', 'see']);

function named(p: Person, title: string): boolean {
  if (!namedIn(p, title)) return false;
  const first = p.name.trim().split(/\s+/)[0];
  if (!WORDS.has(first.toLowerCase()) || title.toLowerCase().includes(p.name.trim().toLowerCase()) && /\s/.test(p.name.trim())) return true;
  return new RegExp(`\\S\\s+${first.replace(/[^\p{L}]/gu, '')}\\b`, 'u').test(title);
}

/** Who a title is about. Two people with the same first name and no surname in the title: nobody, rather than the wrong one. */
export function peopleIn(title: string, people: Person[]): Person[] {
  if (NOT_A_MEETING.test(title)) return [];
  const hits = people.filter((p) => !p.deleted && named(p, title));
  const full = (p: Person) => title.toLowerCase().includes(p.name.trim().toLowerCase());
  const first = (p: Person) => p.name.trim().split(/\s+/)[0].toLowerCase();
  return hits.filter((p) => {
    const same = hits.filter((q) => first(q) === first(p));
    if (same.length === 1) return true;
    const exact = same.filter((q) => full(q) && /\s/.test(q.name.trim()));
    return exact.length ? exact.includes(p) : false;
  }).slice(0, 4);
}

export const meetings = (items: MeetItem[], people: Person[]): Meeting[] =>
  items.filter((x) => x.mins > 0).map((x) => ({ ...x, people: peopleIn(x.title, people) })).filter((x) => x.people.length)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);

const clip = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

export interface BriefLine { kind: 'promised' | 'waiting' | 'owes' | 'owe' | 'talked' | 'note'; text: string }

/** What's worth knowing before seeing them. `f` words an amount; without it (a lock screen) there are no amounts. */
export function brief(p: Person, d: { tasks: Task[]; spends: Spend[]; today: string; f?: (n: number) => string }): BriefLine[] {
  const out: BriefLine[] = [];
  const b = between(d.tasks, p.name);
  for (const t of b.promised.slice(0, 2)) out.push({ kind: 'promised', text: `You promised: ${clip(t.title, 60)}` });
  for (const t of b.waiting.slice(0, 2)) out.push({ kind: 'waiting', text: `You’re waiting on: ${clip(t.title, 60)}` });
  const full = p.name.trim().toLowerCase();
  const first = full.split(/\s+/)[0];
  const debts = openDebts(d.spends).filter((x) => { const n = x.name.trim().toLowerCase(); return n === full || n === first; });
  const sum = (mine: boolean) => debts.filter((x) => x.mine === mine).reduce((a, x) => a + x.amount, 0);
  const [theirs, mine] = [sum(false), sum(true)];
  const who = p.name.trim().split(/\s+/)[0];
  if (theirs) out.push({ kind: 'owes', text: d.f ? `${who} owes you ${d.f(theirs)}` : `${who} owes you money` });
  if (mine) out.push({ kind: 'owe', text: d.f ? `You owe ${who} ${d.f(mine)}` : `You owe ${who} money` });
  const talk = [...(p.log ?? [])].filter((c) => c.date <= d.today).sort((a, c) => c.date.localeCompare(a.date));
  const said = talk.find((c) => c.note?.trim());
  if (said) out.push({ kind: 'talked', text: `Last talked about: ${clip(said.note!, 90)} (${fmtAgo(said.date, d.today)})` });
  const jot = sortedJots(p).find((x) => x.text.trim());
  if (jot && out.length < 5) out.push({ kind: 'note', text: clip(jot.text, 90) });
  return out;
}

export const meetTitle = (m: Pick<Meeting, 'people'>): string => {
  const names = m.people.map((p) => p.name.trim().split(/\s+/)[0]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

/** The notification: title and body, no amounts. null when Buddy knows nothing worth a buzz. */
export function meetBuzz(m: Meeting, d: { tasks: Task[]; spends: Spend[]; today: string }): { title: string; body: string } | null {
  const lines = m.people.flatMap((p) => brief(p, d).slice(0, m.people.length > 1 ? 2 : 3).map((l) => (m.people.length > 1 ? `${p.name.trim().split(/\s+/)[0]}: ${l.text[0].toLowerCase()}${l.text.slice(1)}` : l.text)));
  return lines.length ? { title: `${meetTitle(m)} in an hour`, body: clip(lines.slice(0, 4).join(' · '), 220) } : null;
}
