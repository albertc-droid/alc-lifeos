// Snap anything (v1.72.0): from what was read on a photo or screenshot to cards to keep. Everything goes through the same checks as
// a chat message, and nothing is saved until they tap Keep. Pure, so Node can test it.
import { parseAction, spendCategory, type ActionData, type BuddyAction } from './buddy.ts';
import { addDays, daysBetween, isValidYmd } from './dates.ts';
import { alreadyLogged, receiptAmount, shopName } from './receipt.ts';
import { cleanClock, clockMinutes } from './timeWords.ts';
import type { Spend } from './types.ts';

export type SnapType = 'task' | 'event' | 'trip' | 'renewal' | 'spend' | 'note';
/** One thing the server read. Every field is text and can be empty: what couldn't be read is never guessed. */
export interface SnapItem { type: SnapType; title: string; date: string; time: string; end: string; amount: string; currency: string; category: string; detail: string }

export interface SnapDraft {
  key: string;
  action: BuddyAction;
  /** Ticked to begin with */
  keep: boolean;
  /** Something to check before keeping it */
  warn?: string;
}

const day = (s: string) => (isValidYmd(s) && addDays(s, 0) === s ? s : null);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function toSnapDrafts(items: SnapItem[], data: ActionData & { today: string; spends?: Spend[] }): SnapDraft[] {
  const { today } = data;
  const out: SnapDraft[] = [];
  const note = (x: SnapItem) => [x.title, [x.date, x.time].filter(Boolean).join(' '), x.detail].map((s) => s.trim()).filter(Boolean).join('\n');
  for (const [n, x] of items.slice(0, 12).entries()) {
    const title = cap(x.title.replace(/\s+/g, ' ').trim());
    if (!title) continue;
    const key = `s${n}`;
    const on = day(x.date);
    const push = (action: BuddyAction | null, keep = true, warn?: string) => { if (action) out.push({ key, action, keep, ...(warn ? { warn } : {}) }); };
    const asNote = (warn: string) => push({ kind: 'save_note', text: note({ ...x, title }), areaId: null }, false, warn);

    if (x.type === 'task' || x.type === 'event') {
      // Something that has been and gone is at most a note.
      if (on && on < today) { asNote('That day has passed, so this would only be a note.'); continue; }
      // "Until 18.00" on a parking sign has no day: it means today, while that's still ahead.
      const clock = cleanClock(x.time);
      const due = on ?? (clock && (clockMinutes(clock) ?? 0) > (data.now ?? 1440) ? today : null);
      const time = due ? clock : null;
      const a = parseAction('add_task', { asked: true, title, due, notes: x.detail.trim() || null }, { ...data, said: undefined });
      push(a && a.kind === 'add_task' ? { ...a, due, ...(time ? { time } : {}) } : a, true, x.type === 'event' && !due ? 'No day was readable. Add one after keeping it.' : undefined);
    } else if (x.type === 'trip') {
      const to = day(x.end) ?? on;
      if (!on || !to || to < on || daysBetween(on, to) > 365) { asNote('The days weren’t readable, so this would only be a note.'); continue; }
      push({ kind: 'add_trip', name: title, from: on, to, notes: [x.time ? `Leaves ${x.time}` : '', x.detail.trim()].filter(Boolean).join('. ') || null }, to >= today, to < today ? 'This trip is over.' : undefined);
    } else if (x.type === 'renewal') {
      if (!on) { asNote('No date was readable, so this would only be a note.'); continue; }
      push(parseAction('log_done', { asked: true, item: title, due: on }, { ...data, said: undefined }), on >= today, on < today ? 'This date has passed.' : undefined);
    } else if (x.type === 'spend') {
      const cur = /^[A-Z]{3}$/.test(x.currency) ? x.currency : data.currency;
      // Another currency: a wrong amount in Money is worse than none, so it's offered as a note with the price as printed.
      if (data.currency && cur !== data.currency) { push({ kind: 'save_note', text: note({ ...x, title, detail: [`${cur} ${x.amount.replace(/[^\d.,]/g, '')}`, x.detail].filter(Boolean).join('\n') }), areaId: null }, false, `Paid in ${cur}, so I can’t log it as a spend. Log it in Money with what it came to in ${data.currency}.`); continue; }
      const amount = receiptAmount(x.amount, cur);
      if (amount === null) { asNote('The amount wasn’t readable, so this would only be a note.'); continue; }
      const cats = data.categories ?? [];
      const date = on && on <= today && daysBetween(on, today) <= 366 ? on : today;
      const picked = cats.find((c) => c.name.toLowerCase() === x.category.trim().toLowerCase())?.id ?? null;
      const twin = alreadyLogged(data.spends ?? [], amount, date);
      push({ kind: 'log_spend', amount, note: shopName(title), categoryId: spendCategory(picked, `${title} ${x.detail}`, cats), date }, !twin,
        twin ? 'You already logged this amount around that day.' : undefined);
    } else push({ kind: 'save_note', text: note({ ...x, title }), areaId: null });
  }
  return out;
}

/** Errors in words about photos in general; the rest are the receipt reader's own. */
export const SNAP_ERRORS: Record<string, string> = {
  setup: 'Reading photos needs sync set up first (Settings → Sync).',
  private: 'Your settings keep everything on your own computer, and your local model can’t see pictures. Switch on the free services in Settings → Buddy to read photos.',
  no_key: 'None of the services that can read pictures has a key on your server.',
  used_up: 'The free picture reading is used up for now. Try again later.',
  unavailable: 'Nothing could read the photo just now. Try again in a moment.',
  offline: 'No connection right now. Try again later.',
  not_deployed: 'Photo reading isn’t switched on on your server yet.',
  nothing: 'I looked, but there’s nothing in there to keep. Try a closer, sharper photo.',
};
