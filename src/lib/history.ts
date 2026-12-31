// Ask your history (v1.61.0): "when did I last see Sam?", "how much have I spent on coffee since November?". The app answers
// these itself from every record, so the numbers are exact, nothing is sent to any AI and it works offline. Only clear
// questions are taken; anything else returns null and Buddy's AI answers as usual. Pure, so Node can test it.
import { guessCategory } from './buddy.ts';
import { addDays, fmtDay, toDate, weekStart, ymd } from './dates.ts';
import { entryText, KIND_LABEL } from './journal.ts';
import { fmtMoney } from './money.ts';
import type { Decision, Drift, Entry, Friction, Habit, Journal, MoneyCategory, Note, Person, Read, Spend, Task } from './types.ts';

export interface HistoryData {
  tasks: Task[]; habits: Habit[]; drift: Drift[]; spends: Spend[]; people: Person[]; notes: Note[]; entries: Entry[];
  journal: Journal[]; friction: Friction[]; decisions: Decision[]; reads: Read[];
  categories: MoneyCategory[]; currency?: string | null;
  /** Money → "Buddy can see my money" switched off */
  moneyOff?: boolean;
}

export interface Range { from: string | null; to: string; label: string }

export type HistoryAsk =
  | { kind: 'spent'; what: string; range: Range }
  | { kind: 'count'; what: string; range: Range }
  | { kind: 'last'; what: string }
  | { kind: 'about'; what: string };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH = `(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const WHEN = new RegExp(String.raw`\s*\b(?:(?:since|in|during|for)\s+(?:the\s+start\s+of\s+)?${MONTH}(?:\s+\d{4})?|since\s+(?:the\s+)?(?:start|beginning)\s+of\s+the\s+(?:week|month|year)|(?:in\s+the\s+)?(?:last|past)\s+\d{1,3}\s+(?:days?|weeks?|months?)|(?:this|last)\s+(?:week|month|year)|today|yesterday|so\s+far|(?:over)?all\s*time|ever|in\s+total)\b`, 'i');

const monthIndex = (w: string) => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3).toLowerCase()));
const monthStart = (y: number, m: number) => ymd(new Date(y, m, 1, 12));

/** The stretch of days a question names; all time when it names none. */
export function rangeIn(text: string, today: string): { range: Range; rest: string } {
  const hit = text.match(WHEN);
  const all: Range = { from: null, to: today, label: 'in all' };
  if (!hit) return { range: all, rest: text };
  const w = hit[0].trim().toLowerCase();
  const rest = `${text.slice(0, hit.index)} ${text.slice(hit.index! + hit[0].length)}`.replace(/\s+/g, ' ').trim();
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const at = (from: string | null, to: string, label: string) => ({ range: { from, to, label }, rest });
  if (w === 'today') return at(today, today, 'today');
  if (w === 'yesterday') return at(addDays(today, -1), addDays(today, -1), 'yesterday');
  const unit = w.match(/(this|last)\s+(week|month|year)$/);
  const start = w.match(/since\s+(?:the\s+)?(?:start|beginning)\s+of\s+the\s+(week|month|year)/);
  if (start || (unit && unit[1] === 'this')) {
    const u = start ? start[1] : unit![2];
    return at(u === 'week' ? weekStart(today) : u === 'month' ? monthStart(y, m) : `${y}-01-01`, today, `this ${u}`);
  }
  if (unit) {
    if (unit[2] === 'week') { const from = addDays(weekStart(today), -7); return at(from, addDays(from, 6), 'last week'); }
    if (unit[2] === 'month') return at(monthStart(y, m - 1), addDays(monthStart(y, m), -1), 'last month');
    return at(`${y - 1}-01-01`, `${y - 1}-12-31`, 'last year');
  }
  const span = w.match(/(\d{1,3})\s+(day|week|month)/);
  if (span) {
    const n = Number(span[1]);
    const days = span[2] === 'day' ? n : span[2] === 'week' ? n * 7 : n * 30;
    return at(addDays(today, -(days - 1)), today, `in the last ${n} ${span[2]}${n === 1 ? '' : 's'}`);
  }
  const month = w.match(new RegExp(`(since|in|during|for)\\b.*?\\b(${MONTH})(?:\\s+(\\d{4}))?$`, 'i'));
  if (month) {
    const i = monthIndex(month[2]);
    // With no year, the latest one that has begun.
    const year = month[3] ? Number(month[3]) : i <= m ? y : y - 1;
    const name = `${MONTHS[i][0].toUpperCase()}${MONTHS[i].slice(1)}${year === y ? '' : ` ${year}`}`;
    const from = monthStart(year, i);
    return month[1].toLowerCase() === 'since' ? at(from, today, `since 1 ${name}`) : at(from, addDays(monthStart(year, i + 1), -1), `in ${name}`);
  }
  return { range: all, rest };
}

const tidy = (s: string) => s.replace(/[?!.]+$/, '').replace(/\s+/g, ' ').trim()
  .replace(/^(?:(?:a|an|the|my|some|any)\s+)+/i, '').replace(/\s+(?:again|yet|altogether|then|now)$/i, '').trim();

/** A question about their own past, or null. */
export function historyAsk(text: string, today: string): HistoryAsk | null {
  const t = text.trim().replace(/^(?:(?:hey|ok|okay|so|and)[,!]?\s+)?(?:buddy[,:!]?\s*)?/i, '').replace(/\s+/g, ' ');
  if (!t || t.length > 160 || /\b(remind|add|log|save|should|could|will|would|going to|tomorrow|next)\b/i.test(t)) return null;

  let m = t.match(/^how much (?:money )?(?:did|have|do) i (?:spend|spent|pay|paid)\b\s*(.*)$/i)
    ?? t.match(/^how much (?:have i|did i) (?:blow|blown)\b\s*(.*)$/i)
    ?? t.match(/^what (?:did|have) i (?:spend|spent)\b\s*(.*)$/i);
  if (m) {
    const { range, rest } = rangeIn(m[1].replace(/[?!.]+$/, ''), today);
    return { kind: 'spent', what: tidy(rest.replace(/^(?:on|at|for)\s+/i, '')), range };
  }
  m = t.match(/^how (?:many times|often) (?:did|have|do) i\s+(.+)$/i);
  if (m) {
    const { range, rest } = rangeIn(m[1].replace(/[?!.]+$/, ''), today);
    const what = tidy(rest);
    return what ? { kind: 'count', what, range } : null;
  }
  m = t.match(/^(?:when|what day|how long (?:ago|since)) (?:was|is) (?:it )?(?:the )?last time (?:that )?i\s+(.+)$/i)
    ?? t.match(/^(?:when|what day) did i last\s+(.+)$/i)
    ?? t.match(/^(?:when|what day) did i\s+(.+?)\s+last\??$/i)
    ?? t.match(/^how long (?:has it been )?since i (?:last )?(.+)$/i);
  if (m) {
    const what = tidy(m[1]);
    return what ? { kind: 'last', what } : null;
  }
  m = t.match(/^what (?:did|have) i (?:write|written|wrote|say|said|note|noted|journal|journaled|journalled)(?: down)? (?:about|on)\s+(.+)$/i)
    ?? t.match(/^(?:search|find|look (?:in|through)) (?:in )?(?:my )?(?:history|records|notes and journal|past) (?:for|about)\s+(.+)$/i)
    ?? t.match(/^find (?:everything|anything) (?:i (?:wrote|said|noted) )?(?:about|on|mentioning)\s+(.+)$/i);
  if (m) {
    const what = tidy(m[1]);
    return what ? { kind: 'about', what } : null;
  }
  return null;
}

// ---------- matching ----------
const SMALL = new Set(['the', 'and', 'for', 'with', 'about', 'did', 'was', 'got', 'had', 'went', 'some', 'any', 'out', 'her', 'his', 'their', 'did', 'have', 'been', 'talk', 'talked', 'speak', 'spoke', 'see', 'saw', 'seen', 'meet', 'met', 'call', 'called', 'message', 'messaged', 'text', 'texted', 'buy', 'bought', 'pay', 'paid', 'spend', 'spent', 'get', 'take', 'took', 'make', 'made', 'have', 'eat', 'ate', 'drink', 'drank', 'visit', 'visited']);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** "gym", "coffees" → "coffee", "exercised" stays. */
const stem = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export function keyWords(what: string): string[] {
  const all = fold(what).match(/[\p{L}\p{N}]+/gu) ?? [];
  const keep = all.filter((w) => w.length > 2 && !SMALL.has(w));
  return (keep.length ? keep : all.filter((w) => w.length > 2)).map(stem);
}
/** Every word starts some word of the line. */
export function mentions(line: string, words: string[]): boolean {
  if (!words.length) return false;
  const have = fold(line).match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.every((w) => have.some((h) => h.startsWith(w)));
}

/** A person named in the question, and the words left once their name is taken out. */
function personIn(what: string, people: Person[]): { person: Person; rest: string[] } | null {
  const words: string[] = fold(what).match(/[\p{L}\p{N}]+/gu) ?? [];
  const named = people.filter((p) => !p.deleted && fold(p.name).split(/\s+/).some((n) => n.length > 1 && words.includes(n)));
  const full = named.filter((p) => fold(p.name).split(/\s+/).every((n) => words.includes(n)));
  const person = full.length === 1 ? full[0] : named.length === 1 ? named[0] : null;
  if (!person) return null;
  const own = new Set(fold(person.name).split(/\s+/));
  return { person, rest: keyWords(words.filter((w) => !own.has(w)).join(' ')).filter((w) => !SMALL.has(w)) };
}

export interface Line { date: string; text: string }

const catchUpLines = (p: Person): Line[] => [
  ...(p.log ?? []).map((c) => ({ date: c.date, text: c.note ? `${c.kind === 'other' ? 'Caught up' : KIND_WORD[c.kind]}: ${c.note}` : KIND_WORD[c.kind] })),
  ...(p.jots ?? []).filter((j) => !j.about && j.date).map((j) => ({ date: j.date, text: j.text })),
];
const KIND_WORD = { call: 'Called', message: 'Messaged', meet: 'Met', other: 'Caught up' } as const;

/** Every dated thing with words in it. */
function allLines(d: HistoryData): (Line & { where: string })[] {
  const day = (ms: number) => ymd(new Date(ms));
  const out: (Line & { where: string })[] = [];
  const add = (date: string | null | undefined, where: string, text: string | null | undefined) => { if (date && text?.trim()) out.push({ date, where, text: text.replace(/\s+/g, ' ').trim() }); };
  for (const x of d.entries) if (!x.deleted) add(x.date, x.title ?? KIND_LABEL[x.kind], entryText(x));
  for (const x of d.journal) if (!x.deleted) add(x.date, 'Check-in', [x.win, x.grateful, x.notes].filter(Boolean).join(' · '));
  for (const x of d.notes) if (!x.deleted) add(day(x.createdAt), 'Note', x.text);
  for (const x of d.tasks) if (!x.deleted && x.done) add(x.doneAt, 'Done', [x.title, x.notes, ...(x.items ?? []).map((i) => i.title)].filter(Boolean).join(' · '));
  for (const x of d.spends) if (!x.deleted && !d.moneyOff) add(x.date, 'Spent', x.note ? `${x.note} (${fmtMoney(x.amount, d.currency)})` : '');
  for (const p of d.people) if (!p.deleted) for (const l of catchUpLines(p)) add(l.date, p.name, l.text);
  for (const x of d.friction) if (!x.deleted) add(x.date, 'Bugged me', x.text);
  for (const x of d.decisions) if (!x.deleted) add(x.date, 'Decision', [x.title, x.why, x.expect, x.review?.note].filter(Boolean).join(' · '));
  for (const x of d.reads) if (!x.deleted) for (const h of x.highlights ?? []) if (!h.hidden) add(day(h.at), x.title, [h.text, h.note].filter(Boolean).join(' · '));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- answers ----------
function ago(date: string, today: string): string {
  const n = Math.round((toDate(today).getTime() - toDate(date).getTime()) / 86400000);
  const day = `${fmtDay(date)}${date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`}`;
  return n === 0 ? 'today' : n === 1 ? `yesterday (${day})` : `${day}, ${n} days ago`;
}
const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A snippet of `text` around the first of the words. */
function around(text: string, words: string[]): string {
  const at = words.map((w) => fold(text).indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  if (text.length <= 100) return text;
  const from = Math.max(0, at - 30);
  return `${from ? '…' : ''}${short(text.slice(from), 100)}`;
}

/** The answer in Buddy's words, or null to let the AI have it. */
export function historyAnswer(a: HistoryAsk, d: HistoryData, today: string): string | null {
  const inRange = (date: string, r: Range) => (!r.from || date >= r.from) && date <= r.to;
  const spends = d.spends.filter((s) => !s.deleted);
  const catName = (id: string) => d.categories.find((c) => c.id === id)?.name ?? 'Other';

  if (a.kind === 'spent') {
    if (d.moneyOff) return 'I’m switched off from your money, so I can’t add that up. Money → History has it all.';
    const words = keyWords(a.what);
    // A category by its name, else the words in what they wrote for each spend.
    const named = d.categories.find((c) => fold(c.name) === fold(a.what) || (words.length === 1 && keyWords(c.name).includes(words[0])));
    let hits = spends.filter((s) => inRange(s.date, a.range) && (!a.what || (named ? s.categoryId === named.id : mentions(s.note ?? '', words))));
    let how = named ? `on ${named.name}` : a.what ? `on ${a.what}` : '';
    if (!hits.length && a.what && !named) {
      const cat = guessCategory(a.what, d.categories);
      // "food" finds Food & drink.
      const byName = d.categories.find((c) => words.length && words.every((w) => keyWords(c.name).includes(w)));
      const id = byName?.id ?? (/^(food|drinks?|transport|shopping|bills|fun|health|groceries)$/i.test(a.what) ? cat : null);
      if (id) { hits = spends.filter((s) => inRange(s.date, a.range) && s.categoryId === id); how = `on ${catName(id)}`; }
    }
    if (!hits.length) return `Nothing logged ${how ? `${how} ` : ''}${a.range.label}. Either a very good streak, or it never got written down.`;
    const total = hits.reduce((n, s) => n + s.amount, 0);
    const list = [...hits].sort((x, y) => y.date.localeCompare(x.date) || y.createdAt - x.createdAt).slice(0, 5)
      .map((s) => `• ${fmtDay(s.date)}: ${fmtMoney(s.amount, d.currency)} ${s.note || catName(s.categoryId)}`);
    return [`${fmtMoney(total, d.currency)} ${how ? `${how} ` : ''}${a.range.label}, across ${hits.length} ${hits.length === 1 ? 'spend' : 'spends'}.`,
      ...list, ...(hits.length > 5 ? [`…and ${hits.length - 5} more in Money → History.`] : [])].join('\n');
  }

  const words = keyWords(a.what);
  if (!words.length) return null;

  if (a.kind === 'count' || a.kind === 'last') {
    const found: { dates: string[]; what: string; note?: string }[] = [];
    const who = personIn(a.what, d.people);
    if (who) {
      let lines = catchUpLines(who.person);
      if (who.rest.length) lines = lines.filter((l) => mentions(l.text, who.rest));
      lines.sort((x, y) => y.date.localeCompare(x.date));
      if (lines.length) found.push({ dates: lines.map((l) => l.date), what: `${who.person.name} in People`, note: lines[0].text });
    } else {
      // Their own trackers first: the clearest record of doing a thing.
      for (const h of d.habits) if (!h.deleted && mentions(h.name, words)) found.push({ dates: Object.keys(h.log), what: `your habit “${h.name}”` });
      for (const x of d.drift) if (!x.deleted && mentions(x.name, words)) found.push({ dates: x.log ?? [], what: `“${x.name}” in Drift` });
      const tasks = d.tasks.filter((x) => !x.deleted && x.done && x.doneAt && mentions(x.title, words));
      if (tasks.length) found.push({ dates: tasks.map((x) => x.doneAt!), what: 'finished tasks', note: tasks.sort((x, y) => y.doneAt!.localeCompare(x.doneAt!))[0].title });
      const paid = d.moneyOff ? [] : spends.filter((s) => mentions(s.note ?? '', words));
      if (paid.length) found.push({ dates: paid.map((s) => s.date), what: 'your spending' });
    }
    if (a.kind === 'count') {
      const counted = found.map((f) => ({ ...f, dates: f.dates.filter((x) => inRange(x, a.range)) }));
      const best = counted.sort((x, y) => y.dates.length - x.dates.length)[0];
      if (!best) return null;
      const n = best.dates.length;
      return `${n === 0 ? 'No times' : n === 1 ? 'Once' : `${n} times`} ${a.range.label}, going by ${best.what}.`;
    }
    const best = found.map((f) => ({ ...f, last: [...f.dates].filter((x) => x <= today).sort().pop() }))
      .filter((f) => f.last).sort((x, y) => y.last!.localeCompare(x.last!))[0];
    if (best) return `${ago(best.last!, today)[0].toUpperCase()}${ago(best.last!, today).slice(1)}, going by ${best.what}.${best.note ? `\n“${short(best.note)}”` : ''}`;
    // Nothing tracked it: the newest thing they wrote with those words.
    const line = allLines(d).find((l) => l.date <= today && mentions(l.text, words));
    return line ? `The last thing I can find is from ${ago(line.date, today)} (${line.where}):\n“${short(around(line.text, words), 120)}”` : null;
  }

  const who = personIn(a.what, d.people);
  const hits = allLines(d).filter((l) => mentions(`${l.where} ${l.text}`, words) || (who && l.where === who.person.name && (!who.rest.length || mentions(l.text, who.rest))));
  if (!hits.length) return `I looked through your journal, notes, tasks, spends and people, and found nothing about ${a.what}.`;
  return [`${hits.length} ${hits.length === 1 ? 'mention' : 'mentions'} of ${a.what}${hits.length > 6 ? ', newest first' : ''}:`,
    ...hits.slice(0, 6).map((l) => `• ${fmtDay(l.date)} · ${l.where}: ${around(l.text, words)}`),
    ...(hits.length > 6 ? [`…and ${hits.length - 6} more. Search (the magnifier) finds them all.`] : [])].join('\n');
}
