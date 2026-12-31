// Waiting on someone (v1.61.0): "Leo owes me the photos". A waiting item is an ordinary task with `waitingOn`, whose day is
// the day to chase them, so it shows on Today and buzzes like any other. Pure, so Node can test it.
import { addDays } from './dates.ts';

/** Days until Buddy brings it back when no day was named. */
export const CHASE_AFTER = 3;
export const chaseDay = (today: string) => addDays(today, CHASE_AFTER);

export interface WaitingSaid { who: string; what: string; /** the line with the person taken out, for reading a day from */ rest: string }

/** Words that name no one to chase. */
const NOBODY = /^(?:i|me|we|us|you|it|that|this|the|a|an|my|he|she|they|them|who|nobody|no\s?one|someone|somebody|everyone)$/i;
const NAME = String.raw`((?:my\s+)?[\p{L}][\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*)?)`;
const LINES: RegExp[] = [
  // "waiting on Leo: the photos", "waiting for Priya for the contract", "waiting on Sam to send the keys"
  new RegExp(String.raw`^(?:i(?:['’]?m| am)\s+)?(?:still\s+)?waiting\s+(?:on|for)\s+${NAME}\s*(?::|-|–|\s+for\s+|\s+to\s+(?:send|give|return|bring|pay|reply|share|finish|confirm)\s+(?:me\s+)?)\s*(.+)$`, 'iu'),
  // "Leo owes me the photos"
  new RegExp(String.raw`^${NAME}\s+(?:still\s+)?owes\s+me\s+(.+)$`, 'iu'),
  // "the photos (waiting on Leo)", "the contract, waiting on Priya"
  new RegExp(String.raw`^(?<what>.+?)\s*(?:,|\(|-|–)\s*(?:i(?:['’]?m| am)\s+)?(?:still\s+)?waiting\s+(?:on|for)\s+(?<who>(?:my\s+)?[\p{L}][\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*)?)\)?\.?$`, 'iu'),
];
/** Money owed is a split bill's or a spend's business, not a thing to chase here. */
const MONEY = /(?:^|\s)(?:rp\.?\s?|\$|€|£|¥)?\d[\d.,]*\s?(?:k|rb|jt|m|bucks|dollars|usd|idr|rupiah)?(?=\s|$)|\bmoney\b/i;

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function waitingSaid(text: string | undefined): WaitingSaid | null {
  const t = (text ?? '').trim().replace(/^(?:buddy[,:]?\s*)/i, '').replace(/[.!]+$/, '');
  if (!t || t.length > 200 || t.includes('?')) return null;
  for (const re of LINES) {
    const m = t.match(re);
    if (!m) continue;
    const who = (m.groups?.who ?? m[1]).replace(/^my\s+/i, '').trim();
    const what = (m.groups?.what ?? m[2]).trim();
    if (!who || !what || NOBODY.test(who) || MONEY.test(what)) return null;
    return { who: cap(who), what: cap(what), rest: what };
  }
  return null;
}

/** Everyone being waited on, with their open items, longest list first. */
export function waitingBy<T extends { waitingOn?: string | null; done: boolean; deleted?: boolean }>(tasks: T[]): { who: string; tasks: T[] }[] {
  const by = new Map<string, { who: string; tasks: T[] }>();
  for (const t of tasks) {
    if (t.done || t.deleted || !t.waitingOn) continue;
    const key = t.waitingOn.toLowerCase();
    if (!by.has(key)) by.set(key, { who: t.waitingOn, tasks: [] });
    by.get(key)!.tasks.push(t);
  }
  return [...by.values()].sort((a, b) => b.tasks.length - a.tasks.length || a.who.localeCompare(b.who));
}
