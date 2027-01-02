// Search, like Spotlight on a Mac or an iPhone (v1.32.0): one box that finds anything in Buddy.
// Pure (no React, no store), so Node can test it. The window itself is src/app/search.tsx.
//
// What it finds: Buddy's pages and quick actions, tasks, goals (and their milestones), habits, notes, the reading
// list and its highlights, people, drift items, renewals, decisions, files and folders, journal entries, sparks, spends, bills, savings pots, the wait list and time blocks.
// Every word typed has to appear somewhere in the thing (in any order, accents and capitals ignored); a word that
// starts a title counts most. An amount ("140k", "85.000") also finds spends, bills and pots of exactly that amount.
import { BOXES, latest } from './people.ts';
import { addDays, dueLabel, fmtDay } from './dates.ts';
import { repeatText } from './repeat.ts';
import { resetName } from './reset.ts';
import { withClock } from './timeWords.ts';
import { fmtMoney, maskMoney, parseAmount } from './money.ts';
import { agoText, driftState, dueText, gapLabel } from './drift.ts';
import { fmtDate, kindOf, nearest, renewalState, statusText } from './renewals.ts';
import { reviewStatus, statusLine } from './decisions.ts';
import { fileLine, KIND_INFO, kindOfFile, whereText } from './files.ts';
import type { Area, Asset, Bill, Decision, FileItem, Block, Drift, Entry, Fact, Goal, Habit, MoneyCategory, Note, Person, Pot, Read, Spark, Income, Spend, Task, Want } from './types.ts';

export type HitKind =
  | 'action' | 'page' | 'task' | 'goal' | 'habit' | 'note' | 'read' | 'highlight' | 'person'
  | 'drift' | 'asset' | 'fact' | 'decision' | 'file' | 'entry' | 'spark' | 'money' | 'block';

export type HitHref = string | { pathname: string; params: Record<string, string> };

/** A part of a line to draw in bold: [start, end) in the line's own characters. */
export type Range = [number, number];

export interface Hit {
  /** Unique across all hits: kind + id */
  key: string;
  kind: HitKind;
  title: string;
  /** A short grey line under the title (where it lives, when, how much) */
  sub?: string;
  /** Ionicons name */
  icon: string;
  /** An area colour, when it has one */
  color?: string;
  /** Where it opens (an Expo Router href) */
  href: HitHref;
  /** The href is one of the tabs, so the window closes and the tab is shown (no new page on top). */
  tab?: boolean;
  /** Higher is better */
  score: number;
  /** Words found in the title, to draw in bold */
  marks?: Range[];
  /** When the words were found further in (a note's body, a journal answer): a short piece around the first one */
  snippet?: { text: string; marks: Range[] };
  /** Recently changed (ms), for suggestions and ties */
  at?: number;
}

export interface HitGroup { kind: HitKind; label: string; hits: Hit[]; total: number }

export interface SearchResult {
  /** The best hit, shown big on top (like Spotlight's Top Hit) */
  top?: Hit;
  groups: HitGroup[];
  /** Rows that act on what was typed: new task, quick capture, ask Buddy */
  extra: Hit[];
}

export interface SearchData {
  today: string;
  areas: Area[];
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  notes: Note[];
  reads: Read[];
  people: Person[];
  /** Things done every so often (v1.36.0); missing = none */
  drift?: Drift[];
  /** Renewals (v1.38.0); missing = none */
  assets?: Asset[];
  decisions?: Decision[];
  /** What Buddy remembers about them (v1.45.0); missing = none */
  facts?: Fact[];
  /** Files and folders (v1.42.0); missing = none */
  files?: FileItem[];
  entries: Entry[];
  sparks: Spark[];
  spends: Spend[];
  incomes?: Income[];
  bills: Bill[];
  pots: Pot[];
  wants: Want[];
  blocks: Block[];
  categories: MoneyCategory[];
  currency?: string | null;
  /** Money amounts show as dots (the eye on Money) */
  hideMoney?: boolean;
  /** Show the keyboard shortcuts page (website only) */
  web?: boolean;
}

export const GROUP_LABEL: Record<HitKind, string> = {
  action: 'Actions', page: 'Pages', task: 'Tasks', goal: 'Goals', habit: 'Habits', note: 'Notes', read: 'Reading list',
  highlight: 'Highlights', person: 'People', drift: 'Drift', asset: 'Renewals', decision: 'Decisions', fact: 'What Buddy knows', file: 'Files', entry: 'Journal', spark: 'Sparks', money: 'Money', block: 'Time blocks',
};

/** How many hits a group shows before "Show n more". */
export const GROUP_LIMIT = 4;

const TAB_HREFS = ['/', '/tasks', '/hub', '/goals', '/journal'];

// ---------- text ----------

/**
 * Lower case without accents, keeping a map back to the original characters, so bold marks land on the right letters
 * ("Café" is found by "cafe", and the é is drawn bold).
 */
export function fold(s: string): { text: string; map: number[] } {
  let text = '';
  const map: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const f = s[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (const c of f) { text += c; map.push(i); }
  }
  map.push(s.length);
  return { text, map };
}

/** The words of a search, folded. Punctuation around a word is dropped ("rent," → "rent"). */
export function queryWords(q: string): string[] {
  return [...new Set(fold(q).text.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}#]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean))];
}

const isWordStart = (text: string, i: number) => i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1]);

/** Where a word is in a folded line: the first place it starts a word, else the first place at all (-1: nowhere). */
function findWord(text: string, w: string, startsOnly: boolean): { at: number; start: boolean } {
  let i = text.indexOf(w);
  let first = -1;
  while (i >= 0) {
    if (isWordStart(text, i)) return { at: i, start: true };
    if (first < 0) first = i;
    i = text.indexOf(w, i + 1);
  }
  return startsOnly ? { at: -1, start: false } : { at: first, start: false };
}

function toRanges(src: { map: number[] }, found: { at: number; len: number }[]): Range[] {
  const r = found.map(({ at, len }) => [src.map[at], src.map[at + len]] as Range).sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const x of r) {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1]) last[1] = Math.max(last[1], x[1]);
    else out.push([x[0], x[1]]);
  }
  return out;
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** A piece of a long text around `at` (an index in it), about `size` characters, cut at spaces, with … at cut ends. */
function excerpt(s: string, at: number, size = 90): { text: string; offset: number } {
  if (s.length <= size) return { text: s, offset: 0 };
  let start = Math.max(0, at - Math.floor(size / 3));
  let end = Math.min(s.length, start + size);
  start = Math.max(0, end - size);
  if (start > 0) { const sp = s.indexOf(' ', start); if (sp > 0 && sp < at) start = sp + 1; }
  if (end < s.length) { const sp = s.lastIndexOf(' ', end); if (sp > at) end = sp; }
  const pre = start > 0 ? '…' : '';
  return { text: pre + s.slice(start, end) + (end < s.length ? '…' : ''), offset: start - pre.length };
}

interface Field { text: string; /** 1 = the title; smaller counts less */ weight: number }

/**
 * Score one thing against the words: every word must be somewhere, or it's no match (null).
 * A word that starts the title counts most, then one inside it, then the other fields.
 */
export function scoreFields(words: string[], title: string, more: string[] = []): { score: number; marks: Range[]; snippet?: Hit['snippet'] } | null {
  if (!words.length) return null;
  const t = fold(title);
  const fields: (Field & { f: ReturnType<typeof fold>; raw: string })[] = more.filter(Boolean).map((raw) => {
    const line = oneLine(raw);
    return { text: line, raw: line, weight: 0.5, f: fold(line) };
  });
  let score = 0;
  const marks: { at: number; len: number }[] = [];
  let snipField: (typeof fields)[number] | undefined;
  const snipFound: { at: number; len: number }[] = [];
  for (const w of words) {
    // One letter only counts at the start of a word, so "a" doesn't find everything.
    const short = w.length < 2;
    const inTitle = findWord(t.text, w, short);
    if (inTitle.at >= 0) {
      score += inTitle.at === 0 ? 100 : inTitle.start ? 60 : 35;
      marks.push({ at: inTitle.at, len: w.length });
      continue;
    }
    let best: { field: (typeof fields)[number]; at: number; start: boolean } | undefined;
    for (const field of fields) {
      const hit = findWord(field.f.text, w, short);
      if (hit.at >= 0 && (!best || (hit.start && !best.start))) { best = { field, ...hit }; if (hit.start) break; }
    }
    if (!best) return null;
    score += best.start ? 22 : 12;
    if (!snipField) snipField = best.field;
    if (best.field === snipField) snipFound.push({ at: best.at, len: w.length });
  }
  // The whole search is how the title starts, or is the title.
  const whole = words.join(' ');
  if (t.text === whole) score += 80;
  else if (t.text.startsWith(whole)) score += 40;
  let snippet: Hit['snippet'];
  if (snipField && snipFound.length) {
    const first = snipFound.reduce((a, b) => (b.at < a.at ? b : a));
    const ex = excerpt(snipField.raw, snipField.f.map[first.at]);
    const shifted = toRanges(snipField.f, snipFound)
      .map(([a, b]) => [a - ex.offset, b - ex.offset] as Range)
      .filter(([a, b]) => a >= 0 && b <= ex.text.length);
    snippet = { text: ex.text, marks: shifted };
  }
  return { score, marks: toRanges(t, marks), snippet };
}

// ---------- what can be found ----------

interface Place { id: string; title: string; sub: string; icon: string; href: HitHref; words: string; web?: boolean }

/** Buddy's pages: the tabs, the Hub's spokes and the parts inside them. `words`: other names people search for. */
export const PAGES: Place[] = [
  { id: 'today', title: 'Today', sub: 'Your day at a glance', icon: 'sunny-outline', href: '/', words: 'home big three check-in' },
  { id: 'tasks', title: 'Tasks', sub: 'Everything to do', icon: 'checkbox-outline', href: '/tasks', words: 'todo to-do list inbox' },
  { id: 'hub', title: 'Hub', sub: 'Every part of Buddy', icon: 'grid-outline', href: '/hub', words: 'control center centre all' },
  { id: 'goals', title: 'Goals', sub: 'Goals, your Why and sparks', icon: 'flag-outline', href: '/goals', words: 'why mission telos season sparks' },
  { id: 'journal', title: 'Journal', sub: 'Write it down', icon: 'book-outline', href: '/journal', words: 'diary entries write quote theme' },
  { id: 'time', title: 'Time & focus', sub: 'Day plan, focus hours, the week', icon: 'time-outline', href: '/time', words: 'calendar schedule day plan blocks timer pomodoro' },
  { id: 'people', title: 'People', sub: 'Keep in touch', icon: 'people-outline', href: '/people', words: 'friends family contacts birthdays relationships' },
  { id: 'drift', title: 'Drift', sub: 'Days since the every-so-often things', icon: 'hourglass-outline', href: '/drift', words: 'days since last done haircut oil change filter vet dentist routine maintenance due again' },
  { id: 'renewals', title: 'Renewals', sub: 'Insurance, road tax, passport and warranty dates', icon: 'shield-checkmark-outline', href: '/renewals', words: 'renewal renew expiry expires insurance road tax stnk passport licence license visa warranty registration assets car documents' },
  { id: 'decisions', title: 'Decisions', sub: 'Your decision journal: look back on how they turned out', icon: 'git-branch-outline', href: '/decisions', words: 'decision journal decided choice choose why expect outcome look back review reflect' },
  { id: 'memory', title: 'What Buddy knows about me', sub: 'Facts Buddy remembers', icon: 'bookmark-outline', href: '/memory', words: 'memory remember facts about me knows private forget' },
  { id: 'wardrobe', title: 'Buddy’s wardrobe', sub: 'Hats and secrets you’ve found', icon: 'gift-outline', href: '/wardrobe', words: 'wardrobe hats costumes outfit easter eggs secrets golden' },
  { id: 'files', title: 'Files', sub: 'Your private storage for documents', icon: 'folder-open-outline', href: '/files', words: 'documents document vault cloud storage drive upload pdf scan scans receipts receipt papers folders attachments' },
  { id: 'money', title: 'Money', sub: 'Spending and budgets', icon: 'wallet-outline', href: '/money', words: 'finance budget spending expenses spend' },
  { id: 'history', title: 'Spending history', sub: 'Money · calendar and every spend', icon: 'calendar-outline', href: { pathname: '/money', params: { tab: 'history' } }, words: 'history calendar transactions past spends chart' },
  { id: 'bills', title: 'Bills & subscriptions', sub: 'Money', icon: 'receipt-outline', href: { pathname: '/money', params: { tab: 'bills' } }, words: 'subscription rent netflix due' },
  { id: 'pots', title: 'Pockets (savings pots)', sub: 'Money', icon: 'cash-outline', href: { pathname: '/money', params: { tab: 'pots' } }, words: 'save savings goal' },
  { id: 'worth', title: 'Net worth', sub: 'Money', icon: 'trending-up-outline', href: { pathname: '/money', params: { tab: 'worth' } }, words: 'accounts bank balance debt' },
  { id: 'splits', title: 'Split bills', sub: 'Money · who owes whom', icon: 'people-outline', href: { pathname: '/money', params: { tab: 'split' } }, words: 'split bill owe owed debt paid back patungan hutang friends share' },
  { id: 'afford', title: 'Can I afford it?', sub: 'Money · before you buy', icon: 'help-circle-outline', href: { pathname: '/money', params: { tab: 'afford' } }, words: 'afford buy purchase enough money check' },
  { id: 'weather', title: 'Money weather', sub: 'Money · will it last until payday?', icon: 'partly-sunny-outline', href: { pathname: '/money', params: { tab: 'weather' } }, words: 'weather forecast payday gajian cash flow run out balance' },
  { id: 'wait', title: 'Wait list', sub: 'Money · the 30-day rule', icon: 'hourglass-outline', href: { pathname: '/money', params: { tab: 'wait' } }, words: 'want buy later 30 day rule' },
  { id: 'notes', title: 'Notes', sub: 'Second brain', icon: 'bulb-outline', href: '/notes', words: 'ideas second brain' },
  { id: 'inbox', title: 'Notes inbox', sub: 'Notes to sort', icon: 'file-tray-outline', href: { pathname: '/notes', params: { tab: 'inbox' } }, words: 'sort unfiled' },
  { id: 'reading', title: 'Reading list', sub: 'Books, articles, videos, podcasts', icon: 'library-outline', href: { pathname: '/notes', params: { tab: 'reading' } }, words: 'books read articles podcasts videos' },
  { id: 'highlights', title: 'Highlights', sub: 'Quotes you kept', icon: 'bookmark-outline', href: { pathname: '/notes', params: { tab: 'highlights' } }, words: 'quotes kindle' },
  { id: 'habits', title: 'Habits', sub: 'Daily habits and streaks', icon: 'repeat-outline', href: '/habits', words: 'routine streak' },
  { id: 'review', title: 'Weekly review', sub: 'The week, the wheel and the coach', icon: 'stats-chart-outline', href: '/review', words: 'coach wheel of life scores rescore sunday' },
  { id: 'trips', title: 'Trips', sub: 'One budget for a holiday', icon: 'airplane-outline', href: '/trips', words: 'trip travel holiday vacation budget packing list liburan perjalanan' },
  { id: 'letters', title: 'Letters to future you', sub: 'Write now, open later', icon: 'mail-outline', href: '/letters', words: 'letter future self time capsule sealed surat' },
  { id: 'experiments', title: 'Experiments', sub: 'Change one thing for two weeks, then see what moved', icon: 'flask-outline', href: '/experiments', words: 'experiment test trial try two weeks change habit before after compare verdict' },
  { id: 'routines', title: 'Routines', sub: 'A few steps, one at a time', icon: 'list-outline', href: '/routines', words: 'routine morning evening bedtime ritual steps timer rutinitas pagi malam' },
  { id: 'missions', title: 'Field missions', sub: 'Sealed envelopes and your agent rank', icon: 'finger-print-outline', href: '/missions', words: 'mission quest challenge envelope secret agent adventure side quest' },
  { id: 'bets', title: 'Bet against Buddy', sub: 'He predicts your week, you prove him wrong', icon: 'dice-outline', href: '/bets', words: 'bet wager predict prediction challenge game score week taruhan' },
  { id: 'museum', title: 'Buddy’s museum', sub: 'Your firsts, records and oddities', icon: 'color-palette-outline', href: '/museum', words: 'museum exhibits records firsts achievements badges trophies history' },
  { id: 'machine', title: 'Time machine', sub: 'Any past day on one page', icon: 'planet-outline', href: '/time-machine', words: 'time machine past day on this day memories random look back yesterday diary' },
  { id: 'gear', title: 'Cost per use', sub: 'Money · is it worth it?', icon: 'pricetags-outline', href: '/gear', words: 'cost per use worth gym membership subscription gadget used price value' },
  { id: 'graveyard', title: 'The graveyard', sub: 'Tasks you let go', icon: 'flower-outline', href: '/graveyard', words: 'graveyard buried tasks funeral dead let go postponed rip' },
  { id: 'money-why', title: 'What makes you spend', sub: 'Spending against mood, sleep and weekends', icon: 'bulb-outline', href: '/money-why', words: 'spend why pattern mood sleep impulse habit money insight' },
  { id: 'promises', title: 'Promises', sub: 'What you told people you’d do', icon: 'hand-left-outline', href: { pathname: '/tasks', params: { filter: 'promised' } }, words: 'promise promised told owe i owe commitment said i would follow through janji' },
  { id: 'send', title: 'Send to Buddy', sub: 'Share a link or message from another app (iPhone)', icon: 'share-outline', href: '/settings', words: 'share sheet shortcut send to buddy link message clip save from app' },
  { id: 'waiting', title: 'Waiting on', sub: 'What other people owe you', icon: 'hourglass-outline', href: { pathname: '/tasks', params: { filter: 'waiting' } }, words: 'waiting on owes me chase follow up pending from others' },
  { id: 'recap', title: 'Monthly recap', sub: 'The month on one page', icon: 'calendar-number-outline', href: '/recap', words: 'recap month monthly summary wrap up report bulan rekap ringkasan' },
  { id: 'insights', title: 'Insights', sub: 'Mood, sleep and patterns', icon: 'analytics-outline', href: '/insights', words: 'stats patterns mood sleep steps health' },
  { id: 'settings', title: 'Settings', sub: 'Appearance, sync, Buddy', icon: 'settings-outline', href: '/settings', words: 'preferences appearance dark mode sync account sign in reminder areas export widgets' },
  { id: 'buddy', title: 'Buddy', sub: 'Chat with Buddy', icon: 'chatbubble-ellipses-outline', href: '/buddy', words: 'assistant ai chat ask' },
  { id: 'shortcuts', title: 'Keyboard shortcuts', sub: 'Every key', icon: 'keypad-outline', href: '/shortcuts', words: 'keys hotkeys', web: true },
];

/** Quick actions: things to start. */
export function actions(today: string): Place[] {
  return [
    { id: 'new-task', title: 'New task', sub: 'With a day and details', icon: 'add-circle-outline', href: '/task', words: 'add todo create' },
    { id: 'new-note', title: 'New note', sub: 'A full page to write on', icon: 'create-outline', href: { pathname: '/note', params: { new: '1' } }, words: 'add write idea create' },
    { id: 'new-entry', title: 'Write in your journal', sub: 'A free entry for today', icon: 'pencil-outline', href: { pathname: '/entry', params: { kind: 'free', date: today } }, words: 'journal entry diary new' },
    { id: 'snap', title: 'Snap anything', sub: 'A photo becomes a task, trip, renewal or spend', icon: 'scan-outline', href: '/snap', words: 'photo picture screenshot scan camera poster ticket booking flight parking sign warranty read' },
    { id: 'receipt', title: 'Snap a receipt', sub: 'A photo becomes a spend', icon: 'camera-outline', href: { pathname: '/spend', params: { receipt: '1' } }, words: 'scan photo struk nota bill spend camera money log' },
    { id: 'split', title: 'Split a bill', sub: 'Share it and track who paid', icon: 'people-outline', href: '/split', words: 'split bill friends dinner patungan bagi share owe receipt photo scan struk' },
    { id: 'focus', title: 'Start focus', sub: 'A focus timer', icon: 'timer-outline', href: '/focus', words: 'focus timer pomodoro deep work' },
    { id: 'spare', title: 'Got a few minutes?', sub: 'One thing that fits the time', icon: 'hourglass-outline', href: '/spare', words: 'spare free time bored what should i do now minutes' },
    { id: 'dump', title: 'Brain dump', sub: 'Say it all, then pick what to keep', icon: 'mic-outline', href: '/dump', words: 'brain dump ramble voice talk everything sort offload' },
    { id: 'capture', title: 'Quick capture', sub: 'One line: a task, note, bug or spark', icon: 'flash-outline', href: '/capture', words: 'add jot friction bugged spark' },
    { id: 'morning', title: 'Morning guide', sub: 'Journal, one question at a time', icon: 'partly-sunny-outline', href: { pathname: '/entry', params: { kind: 'morning', date: today } }, words: 'stoic morning journal' },
    { id: 'evening', title: 'Evening review', sub: 'Journal, Seneca’s three questions', icon: 'moon-outline', href: { pathname: '/entry', params: { kind: 'evening', date: today } }, words: 'stoic evening journal reflect' },
    { id: 'reset', title: resetName(today), sub: 'Look back, clear out, pick up to three goals', icon: 'flag-outline', href: '/reset', words: 'new year reset resolutions goals season quarter check-in look back tahun baru resolusi' },
    { id: 'plan', title: 'Plan the week', sub: 'Sunday planning', icon: 'calendar-outline', href: '/plan', words: 'weekly plan outcomes sunday' },
    { id: 'rescore', title: 'Rescore your wheel', sub: 'One life area at a time', icon: 'pie-chart-outline', href: { pathname: '/review', params: { score: '1' } }, words: 'wheel of life score areas' },
  ];
}

/** The things you can't search for but can start with what you typed. */
function extras(q: string): Hit[] {
  const text = oneLine(q);
  if (!text) return [];
  const quoted = text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text;
  return [
    { key: 'x:task', kind: 'action', title: `New task “${quoted}”`, sub: 'Open it in the task editor', icon: 'add-circle-outline', href: { pathname: '/task', params: { title: text } }, score: 0 },
    { key: 'x:capture', kind: 'action', title: `Capture “${quoted}”`, sub: 'As a task, note, bug or spark', icon: 'flash-outline', href: { pathname: '/capture', params: { text } }, score: 0 },
    { key: 'x:buddy', kind: 'action', title: `Ask Buddy “${quoted}”`, sub: 'Opens the chat with this typed in', icon: 'chatbubble-ellipses-outline', href: { pathname: '/buddy', params: { q: text } }, score: 0 },
  ];
}

const idHref = (pathname: string, id: string): HitHref => ({ pathname, params: { id } });

/** Everything searchable, as candidates with their fields. Built once per search (fast enough for thousands). */
interface Cand { hit: Omit<Hit, 'score' | 'marks' | 'snippet'>; title: string; more: string[]; boost?: number; amounts?: number[] }

function candidates(d: SearchData): Cand[] {
  const area = (id?: string | null) => d.areas.find((a) => a.id === id);
  const cat = (id?: string | null) => d.categories.find((c) => c.id === id);
  const money = (n: number) => (d.hideMoney ? maskMoney(d.currency) : fmtMoney(n, d.currency));
  const out: Cand[] = [];
  const place = (p: Place, kind: 'page' | 'action'): Cand => ({
    hit: { key: `${kind}:${p.id}`, kind, title: p.title, sub: p.sub, icon: p.icon, href: p.href, tab: TAB_HREFS.includes(typeof p.href === 'string' ? p.href : p.href.pathname) },
    title: p.title, more: [p.words], boost: kind === 'page' ? 8 : 4,
  });
  for (const p of PAGES) if (!p.web || d.web) out.push(place(p, 'page'));
  for (const p of actions(d.today)) out.push(place(p, 'action'));

  for (const x of d.tasks) {
    if (x.deleted) continue;
    const a = area(x.areaId);
    const dl = x.due ? dueLabel(x.due, d.today) : null;
    const due = dl ? withClock(dl.text, x.time, dl.late) : '';
    const sub = x.done ? `Done${a ? ` · ${a.name}` : ''}` : [x.waitingOn ? `Waiting on ${x.waitingOn}` : '', x.promisedTo ? `Promised ${x.promisedTo}` : '', due, repeatText(x.repeat), a?.name].filter(Boolean).join(' · ') || 'Inbox';
    out.push({ hit: { key: `task:${x.id}`, kind: 'task', title: x.title, sub, icon: x.done ? 'checkmark-circle-outline' : 'ellipse-outline', color: a?.color, href: idHref('/task', x.id), at: x.updatedAt },
      title: x.title, more: [x.notes ?? '', a?.name ?? '', x.waitingOn ?? '', x.promisedTo ?? '', (x.items ?? []).map((i) => i.title).join(', ')], boost: x.done ? -20 : 2 });
  }
  for (const g of d.goals) {
    if (g.deleted) continue;
    const a = area(g.areaId);
    const done = g.milestones.filter((m) => m.done).length;
    const sub = [g.status === 'achieved' ? 'Achieved' : g.milestones.length ? `${done} of ${g.milestones.length} milestones` : 'Goal', a?.name].filter(Boolean).join(' · ');
    out.push({ hit: { key: `goal:${g.id}`, kind: 'goal', title: g.title, sub, icon: 'flag-outline', color: a?.color, href: '/goals', tab: true, at: g.updatedAt },
      title: g.title, more: [g.why ?? '', g.milestones.map((m) => m.title).join(' · '), a?.name ?? ''], boost: g.status === 'achieved' ? -10 : 4 });
  }
  for (const h of d.habits) {
    if (h.deleted) continue;
    const a = area(h.areaId);
    const doneToday = !!h.log?.[d.today];
    out.push({ hit: { key: `habit:${h.id}`, kind: 'habit', title: h.name, sub: [doneToday ? 'Done today' : 'Not done today', a?.name].filter(Boolean).join(' · '), icon: 'repeat-outline', color: a?.color, href: '/habits', at: h.updatedAt },
      title: h.name, more: [a?.name ?? ''], boost: 3 });
  }
  for (const n of d.notes) {
    if (n.deleted) continue;
    const lines = n.text.split('\n');
    const i = lines.findIndex((l) => l.trim());
    const title = i >= 0 ? oneLine(lines[i]) : (n.media?.length ? (n.media[0].kind === 'photo' ? 'Photo note' : 'Voice note') : 'Empty note');
    const body = i >= 0 ? lines.slice(i + 1).join(' ') : '';
    const a = area(n.areaId);
    const sub = [n.pinned ? 'Pinned' : '', n.filed ? (a?.name ?? 'Note') : 'Inbox', fmtDay(new Date(n.createdAt).toISOString().slice(0, 10))].filter(Boolean).join(' · ');
    out.push({ hit: { key: `note:${n.id}`, kind: 'note', title, sub, icon: n.pinned ? 'pin-outline' : 'document-text-outline', color: a?.color, href: idHref('/note', n.id), at: n.updatedAt },
      title, more: [body, (n.tags ?? []).map((t) => `#${t}`).join(' '), a?.name ?? ''], boost: n.pinned ? 3 : 1 });
  }
  const KIND_ICON: Record<string, string> = { book: 'book-outline', article: 'newspaper-outline', video: 'play-circle-outline', podcast: 'mic-outline', other: 'library-outline' };
  for (const r of d.reads) {
    if (r.deleted) continue;
    const status = r.status === 'reading' ? 'Reading now' : r.status === 'done' ? 'Done' : 'Want to';
    out.push({ hit: { key: `read:${r.id}`, kind: 'read', title: r.title, sub: [r.by, status].filter(Boolean).join(' · '), icon: KIND_ICON[r.kind] ?? 'library-outline', color: area(r.areaId)?.color, href: idHref('/read', r.id), at: r.updatedAt },
      title: r.title, more: [r.by ?? '', r.takeaway ?? ''], boost: r.status === 'reading' ? 3 : 1 });
    for (const h of r.highlights ?? []) {
      const text = oneLine(h.text);
      out.push({ hit: { key: `highlight:${r.id}:${h.id}`, kind: 'highlight', title: `“${text}”`, sub: [r.title, h.where].filter(Boolean).join(' · '), icon: h.fav ? 'heart-outline' : 'bookmark-outline', href: idHref('/read', r.id), at: h.at },
        title: `“${text}”`, more: [h.note ?? '', r.title, r.by ?? ''], boost: h.fav ? 2 : 0 });
    }
  }
  for (const p of d.people) {
    if (p.deleted) continue;
    const last = [...(p.log ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
    const sub = [latest(p, 'job'), p.relation, last ? `Last catch-up ${fmtDay(last.date)}` : ''].filter(Boolean).join(' · ') || 'Person';
    out.push({ hit: { key: `person:${p.id}`, kind: 'person', title: p.name, sub, icon: 'person-outline', href: idHref('/person', p.id), at: p.updatedAt },
      title: p.name, more: [p.relation ?? '', ...BOXES.map((b) => p[b.key] ?? ''), (p.jots ?? []).map((j) => j.text).join(' '), (p.log ?? []).map((c) => c.note ?? '').join(' ')], boost: 5 });
  }
  for (const x of d.drift ?? []) {
    if (x.deleted) continue;
    const st = driftState(x, d.today);
    const sub = [st.since === null ? 'Not done yet' : `Last done ${agoText(st.since)}`, dueText(st) || (x.everyDays ? gapLabel(x.everyDays) : '')].filter(Boolean).join(' · ');
    out.push({ hit: { key: `drift:${x.id}`, kind: 'drift', title: x.name, sub, icon: 'hourglass-outline', href: idHref('/drift-item', x.id), at: x.updatedAt },
      title: x.name, more: [], boost: st.status === 'overdue' || st.status === 'soon' ? 4 : 2 });
  }
  for (const a of d.assets ?? []) {
    if (a.deleted) continue;
    const first = nearest(a);
    const st = first ? renewalState(first, a.kind, d.today) : null;
    const sub = first ? `${(a.dates.length > 1 || first.label !== kindOf(a.kind).date) ? `${first.label}: ` : ''}${statusText(first, a.kind, d.today).toLowerCase()} · ${fmtDate(first.due, d.today)}` : 'No date yet';
    out.push({ hit: { key: `asset:${a.id}`, kind: 'asset', title: a.name, sub, icon: kindOf(a.kind).icon, href: idHref('/asset', a.id), at: a.updatedAt },
      title: a.name, more: [(a.dates ?? []).map((x) => x.label).join(' ')], boost: st && st.status !== 'ok' ? 4 : 2 });
  }
  for (const x of d.decisions ?? []) {
    if (x.deleted) continue;
    out.push({ hit: { key: `decision:${x.id}`, kind: 'decision', title: x.title, sub: statusLine(x, d.today), icon: 'git-branch-outline', href: idHref('/decision', x.id), at: x.updatedAt },
      title: x.title, more: [x.why ?? '', x.expect ?? '', x.options ?? '', x.review?.note ?? ''], boost: reviewStatus(x, d.today) === 'due' ? 4 : 2 });
  }
  for (const x of d.facts ?? []) {
    if (x.deleted) continue;
    out.push({ hit: { key: `fact:${x.id}`, kind: 'fact', title: x.text, sub: x.private ? 'Buddy remembers · private' : 'Buddy remembers', icon: x.private ? 'lock-closed-outline' : 'bookmark-outline', href: '/memory', at: x.updatedAt },
      title: x.text, more: [], boost: 1 });
  }
  const files = d.files ?? [];
  for (const f of files) {
    if (f.deleted) continue;
    const where = whereText(files, f.parent ?? null);
    if (f.kind === 'folder') {
      out.push({ hit: { key: `file:${f.id}`, kind: 'file', title: f.name, sub: f.parent ? `Folder in ${where}` : 'Folder in Files', icon: 'folder-outline', href: { pathname: '/files', params: { folder: f.id } }, at: f.updatedAt },
        title: f.name, more: [where], boost: 2 });
      continue;
    }
    out.push({ hit: { key: `file:${f.id}`, kind: 'file', title: f.name, sub: `${where} · ${fileLine(f)}`, icon: KIND_INFO[kindOfFile(f)].icon, href: idHref('/file', f.id), at: f.updatedAt },
      title: f.name, more: [where, KIND_INFO[kindOfFile(f)].word, f.ext ?? ''], boost: 1 });
  }
  for (const e of d.entries) {
    if (e.deleted) continue;
    const kindName = e.kind === 'morning' ? 'Morning' : e.kind === 'evening' ? 'Evening' : e.kind === 'quote' ? 'Quote' : 'Entry';
    const answers = (e.answers ?? []).map((x) => x.a).filter(Boolean).join(' · ');
    const bodyText = oneLine([e.body ?? '', answers].filter(Boolean).join(' · '));
    const title = e.title || (e.kind === 'free' ? (bodyText ? (bodyText.length > 70 ? `${bodyText.slice(0, 69).trimEnd()}…` : bodyText) : 'Journal entry') : kindName === 'Quote' ? `On ${e.quote?.by ?? 'a quote'}` : `${kindName} ${e.kind === 'evening' ? 'review' : 'guide'}`);
    out.push({ hit: { key: `entry:${e.id}`, kind: 'entry', title, sub: `${fmtDay(e.date)} · ${kindName}`, icon: 'book-outline', href: idHref('/entry', e.id), at: e.updatedAt },
      title, more: [bodyText, e.prompt ?? '', e.quote ? `${e.quote.text} ${e.quote.by}` : '', (e.feelings ?? []).join(' ')] });
  }
  for (const s of d.sparks) {
    if (s.deleted) continue;
    out.push({ hit: { key: `spark:${s.id}`, kind: 'spark', title: s.text, sub: s.category ? `Spark · #${s.category}` : 'Spark', icon: 'sparkles-outline', href: '/goals', tab: true, at: s.updatedAt },
      title: s.text, more: [s.category ?? ''] });
  }
  for (const s of d.spends) {
    if (s.deleted) continue;
    const c = cat(s.categoryId);
    const title = s.note?.trim() || c?.name || 'Spend';
    out.push({ hit: { key: `spend:${s.id}`, kind: 'money', title, sub: `${money(s.amount)} · ${[s.note?.trim() ? c?.name : '', fmtDay(s.date)].filter(Boolean).join(' · ')}`, icon: 'card-outline', href: { pathname: '/money', params: { tab: 'history' } }, at: s.updatedAt },
      title, more: [c?.name ?? '', money(s.amount), ...(s.split ? ['split', ...s.split.shares.map((x) => x.name)] : [])], amounts: [s.amount, ...(s.split ? [s.split.total] : [])] });
  }
  for (const x of d.incomes ?? []) {
    if (x.deleted) continue;
    const title = x.note?.trim() || 'Money in';
    out.push({ hit: { key: `income:${x.id}`, kind: 'money', title, sub: `+${money(x.amount)} · Money in · ${fmtDay(x.date)}`, icon: 'arrow-down-circle-outline', href: { pathname: '/money', params: { tab: 'history' } }, at: x.updatedAt },
      title, more: ['money in', money(x.amount)], amounts: [x.amount] });
  }
  for (const b of d.bills) {
    if (b.deleted) continue;
    out.push({ hit: { key: `bill:${b.id}`, kind: 'money', title: b.name, sub: `Bill · ${money(b.amount)} · next ${fmtDay(b.due)}`, icon: 'receipt-outline', href: { pathname: '/money', params: { tab: 'bills' } }, at: b.updatedAt },
      title: b.name, more: [cat(b.categoryId)?.name ?? '', 'bill subscription'], amounts: [b.amount], boost: 3 });
  }
  for (const p of d.pots) {
    if (p.deleted) continue;
    const saved = (p.log ?? []).reduce((a, e) => a + e.amount, 0);
    out.push({ hit: { key: `pot:${p.id}`, kind: 'money', title: p.name, sub: `Savings pot · ${money(saved)}${p.target ? ` of ${money(p.target)}` : ''}`, icon: 'cash-outline', href: { pathname: '/money', params: { tab: 'pots' } }, at: p.updatedAt },
      title: p.name, more: ['savings pot'], amounts: p.target ? [p.target] : [], boost: 3 });
  }
  for (const w of d.wants) {
    if (w.deleted) continue;
    const state = w.decision === 'bought' ? 'Bought' : w.decision === 'skipped' ? 'Didn’t buy' : `Waiting until ${fmtDay(w.until)}`;
    out.push({ hit: { key: `want:${w.id}`, kind: 'money', title: w.name, sub: `Wait list · ${[w.price ? money(w.price) : '', state].filter(Boolean).join(' · ')}`, icon: 'hourglass-outline', href: { pathname: '/money', params: { tab: 'wait' } }, at: w.updatedAt },
      title: w.name, more: ['wait list'], amounts: w.price ? [w.price] : [] });
  }
  // Time blocks from a month back to a month ahead (older ones are history, not something to find).
  const from = addDays(d.today, -30), to = addDays(d.today, 30);
  for (const b of d.blocks) {
    if (b.deleted || b.date < from || b.date > to) continue;
    const hhmm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    out.push({ hit: { key: `block:${b.id}`, kind: 'block', title: b.title, sub: `${fmtDay(b.date)} · ${hhmm(b.start)}–${hhmm(b.start + b.mins)}`, icon: 'time-outline', color: area(b.areaId)?.color, href: { pathname: '/time', params: { tab: 'day', date: b.date } }, at: b.updatedAt },
      title: b.title, more: [area(b.areaId)?.name ?? ''], boost: b.date >= d.today ? 1 : -5 });
  }
  return out;
}

/** A small nudge for things changed lately (up to +6 for today, nothing after two months). */
function recency(at: number | undefined, now: number): number {
  if (!at) return 0;
  const days = (now - at) / 86_400_000;
  return days < 0 ? 6 : Math.max(0, 6 - days / 10);
}

/**
 * Search everything. Empty search: suggestions (quick actions and what you changed lately).
 * `now` (ms) is only for the recency nudge.
 */
export function searchAll(q: string, d: SearchData, now = Date.now()): SearchResult {
  const words = queryWords(q);
  const cands = candidates(d);
  if (!words.length) {
    const recent = cands.filter((c) => ['task', 'note', 'entry', 'read', 'person'].includes(c.hit.kind) && c.hit.at && !(c.hit.kind === 'task' && (c.boost ?? 0) < 0))
      .sort((a, b) => (b.hit.at ?? 0) - (a.hit.at ?? 0)).slice(0, 5).map((c) => ({ ...c.hit, score: 0 }));
    const quick = cands.filter((c) => c.hit.kind === 'action').slice(0, 5).map((c) => ({ ...c.hit, score: 0 }));
    const groups: HitGroup[] = [{ kind: 'action', label: 'Quick actions', hits: quick, total: quick.length }];
    if (recent.length) groups.push({ kind: 'note', label: 'Recently changed', hits: recent, total: recent.length });
    return { groups, extra: [] };
  }
  const amount = words.length === 1 && /\d/.test(words[0]) ? parseAmount(q) : null;
  const hits: Hit[] = [];
  for (const c of cands) {
    const m = scoreFields(words, c.title, c.more);
    const byAmount = amount !== null && (c.amounts ?? []).some((x) => Math.abs(x - amount) < 0.005);
    if (!m && !byAmount) continue;
    const base = m ? m.score : 70;
    const place = c.hit.kind === 'page' || c.hit.kind === 'action';
    hits.push({ ...c.hit, score: base + (c.boost ?? 0) + recency(c.hit.at, now) + (byAmount && m ? 20 : 0), marks: m?.marks, snippet: place ? undefined : m?.snippet });
  }
  hits.sort((a, b) => b.score - a.score || (b.at ?? 0) - (a.at ?? 0) || a.title.localeCompare(b.title));
  const top = hits[0];
  const byKind = new Map<HitKind, Hit[]>();
  for (const h of hits.slice(1)) {
    const list = byKind.get(h.kind) ?? [];
    list.push(h);
    byKind.set(h.kind, list);
  }
  // Groups in the order of their best hit, like Spotlight.
  const groups = [...byKind.entries()]
    .map(([kind, list]) => ({ kind, label: GROUP_LABEL[kind], hits: list, total: list.length }))
    .sort((a, b) => b.hits[0].score - a.hits[0].score);
  return { top, groups, extra: extras(q) };
}

/** The rows in the order the arrow keys walk them: top hit, each group's shown rows, then the extras. */
export function flatRows(r: SearchResult, open: ReadonlySet<HitKind> = new Set()): Hit[] {
  const out: Hit[] = [];
  if (r.top) out.push(r.top);
  for (const g of r.groups) out.push(...(open.has(g.kind) ? g.hits : g.hits.slice(0, GROUP_LIMIT)));
  out.push(...r.extra);
  return out;
}

/** Split a line into plain and bold parts for drawing. */
export function markParts(text: string, marks: Range[] = []): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  let i = 0;
  for (const [a, b] of marks) {
    if (a < i || a >= text.length) continue;
    if (a > i) out.push({ text: text.slice(i, a), bold: false });
    out.push({ text: text.slice(a, Math.min(b, text.length)), bold: true });
    i = Math.min(b, text.length);
  }
  if (i < text.length) out.push({ text: text.slice(i), bold: false });
  return out;
}
