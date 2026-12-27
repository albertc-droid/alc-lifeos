// Brain dump (v1.53.0): say or type everything at once, Buddy splits it into tasks, spends, notes and journal, and nothing
// is kept until they tick it. The AI is asked for a list, not tool calls, so every brain can do it (the free ones make one
// tool call at a time), and it is sent no snapshot of their life: only the words, today's date and their category names.
// Each item goes through the same checks as a chat message (parseAction), against the words it came from. Pure.
import { amountsIn, entriesIn, linkSpendsToDrift, parseAction, spendAmount, type ActionData, type BuddyAction } from './buddy.ts';
import { toDate } from './dates.ts';

/** Longest dump: about five minutes of talking, and still inside the free services' limits. */
export const DUMP_MAX = 5000;

export interface DumpDraft {
  key: string;
  /** null = a journal entry, which has no card of its own in the chat */
  action: BuddyAction | null;
  /** The words of a journal entry */
  body?: string;
  /** Ticked to begin with */
  keep: boolean;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function dumpSystem(o: { today: string; time: string; categories: string[]; drift: string[] }): string {
  return `You sort one person's "brain dump" (a ramble, typed or spoken) into separate items for their life app.
Reply with ONLY a JSON array, no other words and no code fence. One object per thing, in the order they said it:
{"type": "task" | "spend" | "income" | "done" | "journal" | "note", "words": "their exact words this came from", "title": "short title", "due": "YYYY-MM-DD", "time": "HH:MM", "amount": "as they said it", "date": "YYYY-MM-DD or their word for the day"}
- task: something they still have to do. title starts with a verb. due and time only if they said them.
- spend: money they already paid. title = what for. amount as they said it (85k, 1.2jt). date only if they named a day.
- income: money that came in to them.
- done: something they do every so often and just did. title = its name.${o.drift.length ? ` Theirs: ${o.drift.join(', ')}.` : ''}
- journal: how they feel or how the day went. Put all of it in ONE item, in their own words.
- note: ideas and anything else worth keeping.
"words" must be copied exactly from what they wrote. Never invent anything; leave out filler ("um", "what else"). Same language as them.
NOW: ${DAYS[toDate(o.today).getDay()]} ${o.today} ${o.time}.
Spend categories: ${o.categories.join(', ')}.`;
}

type Raw = Record<string, unknown>;

/** The array in a model's reply, whatever it wrapped round it. null = no list to be found. */
export function parseDumpReply(text: string): Raw[] | null {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const from = t.indexOf('[');
  const to = t.lastIndexOf(']');
  if (from < 0 || to <= from) return null;
  try {
    const list = JSON.parse(t.slice(from, to + 1));
    return Array.isArray(list) ? list.filter((x): x is Raw => !!x && typeof x === 'object' && !Array.isArray(x)) : null;
  } catch { return null; }
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export function toDrafts(items: Raw[], dump: string, data: ActionData): DumpDraft[] {
  const all = norm(dump);
  const amounts = amountsIn(dump);
  const out: DumpDraft[] = [];
  for (const [n, r] of items.slice(0, 30).entries()) {
    const type = str(r.type).toLowerCase();
    const words = str(r.words);
    // Words that aren't in the dump may be the model's own: the item is shown, but not ticked.
    const theirs = !!words && all.includes(norm(words));
    const said = theirs ? words : undefined;
    const title = str(r.title) || words;
    if (!title) continue;
    const at = { ...data, said };
    let action: BuddyAction | null = null;
    if (type === 'journal') {
      out.push({ key: `d${n}`, action: null, body: words || title, keep: theirs });
      continue;
    }
    if (type === 'task') action = parseAction('add_task', { asked: true, title, due: r.due, time: r.time }, at);
    else if (type === 'spend' || type === 'income') {
      // An amount they never said is a made-up one.
      const amount = spendAmount(r.amount);
      if (amount === null || !amounts.includes(amount)) continue;
      // Debts aren't passed: a ramble about who paid what shouldn't close a split.
      action = parseAction('log_spend', { asked: true, amount: r.amount, note: title, date: r.date, income: type === 'income' }, { ...at, debts: [] });
    } else if (type === 'done') action = parseAction('log_done', { asked: true, item: title, date: r.date }, at);
    else action = { kind: 'save_note', text: words && theirs ? words : title, areaId: null };
    if (action) out.push({ key: `d${n}`, action, keep: theirs });
  }
  // A spend that is a drift item resets it once, as in the chat.
  const linked = linkSpendsToDrift(out.flatMap((d) => (d.action ? [d.action] : [])));
  let i = 0;
  return out.map((d) => (d.action ? { ...d, action: linked[i++] } : d));
}

const TASK = /^(?:(?:and|also|oh|so|then|ya|terus)[,]?\s+)*(?:i\s+)?(?:(?:still\s+)?need to|have to|got to|gotta|must|should|remember to|remind me to|don[’']?t (?:let me )?forget to|perlu|harus|ingatkan(?: aku)?(?: buat| untuk)?|jangan lupa)\s+(.+)$/i;
const FEEL = /^(?:(?:and|also|oh|so|but|honestly)[,]?\s+)*(?:i(?:['’]m| am| feel| felt| was)\b|today (?:was|has been)\b|it was a\b|aku (?:capek|senang|sedih|merasa)\b)/i;

/** Without any AI: a sentence each. Money read as money, "need to…" as a task, feelings as journal, the rest as notes. */
export function localDump(dump: string, data: ActionData): DumpDraft[] {
  const items: Raw[] = [];
  const feelings: string[] = [];
  for (const part of dump.split(/(?<=[.!?])\s+|\n+|\s+(?:and then|and also)\s+|;\s*/i)) {
    const words = part.trim().replace(/[.]+$/, '');
    if (!norm(words)) continue;
    const money = entriesIn(words);
    const task = words.match(TASK);
    if (money.length) items.push(...money.map((m) => ({ type: m.income ? 'income' : 'spend', words, title: m.note, amount: m.amount })));
    else if (task) items.push({ type: 'task', words, title: task[1].charAt(0).toUpperCase() + task[1].slice(1) });
    else if (FEEL.test(words)) feelings.push(words);
    else items.push({ type: 'note', words, title: words });
  }
  const drafts = toDrafts(items, dump, data);
  if (feelings.length) drafts.push({ key: 'journal', action: null, body: `${feelings.join('. ')}.`, keep: true });
  return drafts;
}
