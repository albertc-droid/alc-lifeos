export type ID = string;

/** Every synced record carries these. `deleted` is a soft delete so removals sync too. */
export interface Base {
  id: ID;
  updatedAt: number;
  deleted?: boolean;
}

export interface Area extends Base {
  name: string;
  color: string;
  /** Wheel-of-life score, 1–10 */
  score: number;
  /** Where you want this area to be, 1–10. Missing means DEFAULT_TARGET (8). */
  target?: number;
  order: number;
}

export type Priority = 1 | 2 | 3;
export type Energy = 'low' | 'med' | 'high';

/** How often a task comes round (v1.48.0). */
export interface Repeat {
  unit: 'day' | 'week' | 'month' | 'year';
  /** Every n units */
  n: number;
  /** Weekly: which days, 0 = Sunday */
  days?: number[];
  /** Monthly and yearly: the day of the month, so the 31st stays the 31st after February */
  day?: number;
}

/** One line of a task's checklist (v1.61.0). */
export interface TaskItem { id: ID; title: string; done: boolean }

export interface Task extends Base {
  title: string;
  notes?: string;
  areaId?: ID | null;
  goalId?: ID | null;
  /** YYYY-MM-DD, local */
  due?: string | null;
  /** "HH:MM" on `due`, on whatever clock the phone is on (v1.44.0): phones with Buddy buzz then. Only with a due day. */
  time?: string | null;
  /** Comes round again (v1.48.0, repeat.ts): ticking it off brings the next one */
  repeat?: Repeat | null;
  /** The usual day and time while just this round was moved or snoozed; the next one goes back to them */
  usual?: { due: string; time: string | null } | null;
  /** The first task of its series, and the done one it came after (both set by repeat.ts) */
  series?: ID;
  after?: ID;
  /** Taken back because the one before was un-ticked (not deleted by the user, which ends the series) */
  unticked?: boolean;
  priority: Priority;
  energy?: Energy | null;
  /** Who it's waiting on (v1.61.0, waiting.ts): `due` is then the day to chase them */
  waitingOn?: string | null;
  /** Who they told they'd do it (v1.67.0, waiting.ts) */
  promisedTo?: string | null;
  /** A checklist inside the task (v1.61.0) */
  items?: TaskItem[];
  /** How often it was pushed back (v1.72.0, stuck.ts): `from` and `on` are the last time, so an Undo can be told apart */
  moved?: { n: number; from: string; on: string; /** "Ask me later": no question before this day */ quiet?: string } | null;
  /** Given a tiny funeral (v1.72.0): also `deleted`, so only the graveyard shows it */
  buried?: { on: string; n: number } | null;
  done: boolean;
  doneAt?: string | null;
  createdAt: number;
}

export interface Milestone {
  id: ID;
  title: string;
  done: boolean;
  doneAt?: string | null;
}

export interface Goal extends Base {
  title: string;
  why?: string;
  areaId?: ID | null;
  target?: string | null;
  milestones: Milestone[];
  status: 'active' | 'achieved';
  /** "2027": one of the (up to three) goals picked in the last reset (v1.52.0) */
  pickedFor?: string | null;
  createdAt: number;
}

export interface Habit extends Base {
  name: string;
  areaId?: ID | null;
  /** date (YYYY-MM-DD) -> 1 when done */
  log: Record<string, 1>;
  order: number;
  createdAt: number;
}

export interface BigThree {
  /** The linked item's title when it was picked (kept so history survives a deleted task), or old free text */
  title: string;
  /** Free-text slots only; linked slots take their tick from the task or habit */
  done: boolean;
  /** Since v1.8.0 a slot points at a real task or habit */
  ref?: { kind: 'task' | 'habit'; id: ID } | null;
}

/** One per day; id is the date. */
export interface Journal extends Base {
  date: string;
  mood?: number;
  energy?: number;
  big3: BigThree[];
  win?: string;
  grateful?: string;
  notes?: string;
  /** Feelings words from the daily pop-up check-in (FEELINGS) */
  feelings?: string[];
  /** Buddy's morning briefing (v1.14.0): three short lines, written once a day and shared by every device */
  briefing?: { lines: string[]; at: number };
  /** Daily pop-up check-in: which parts of the day were answered or skipped (synced, so it pops up once across devices) */
  popups?: Partial<Record<'morning' | 'evening', 'done' | 'skipped'>>;
  /** Marked as a no-spend day (Money, v1.17.0); only counts while the day has no spends */
  noSpend?: boolean;
  /** The day's resurfaced highlight (Second brain, v1.21.0): picked once, shared by every device */
  resurface?: { kind: 'highlight' | 'note'; id: ID; readId?: ID | null; skipped?: string[] } | null;
  /** Rough day mode (v1.72.0, rough.ts): which must-do and kind thing were picked, or switched off for the day */
  rough?: { off?: boolean; must?: ID | null; kind?: number; kindDone?: boolean } | null;
}

/** One per week; id is the Monday date. */
export interface Review extends Base {
  week: string;
  wins?: string;
  friction?: string;
  focus?: string;
  coach?: string;
}

/** Something that lights you up. Today shows one a day. */
export interface Spark extends Base {
  text: string;
  category?: string | null;
  createdAt: number;
}

/** Friction log (errata): one line about something that bugged you. */
export interface Friction extends Base {
  text: string;
  /** YYYY-MM-DD, local */
  date: string;
  areaId?: ID | null;
  createdAt: number;
}

export type EntryKind = 'free' | 'morning' | 'evening' | 'quote';

/** A journal entry (Journal tab). Several a day; the daily check-in stays in `journal`. */
export interface Entry extends Base {
  /** YYYY-MM-DD, local: the day it belongs to */
  date: string;
  createdAt: number;
  kind: EntryKind;
  /** Card title when it isn't the kind's own, e.g. "on time. · Day 3" for a weekly-theme entry */
  title?: string | null;
  /** Free writing: the prompt shown when it was written (if any) */
  prompt?: string | null;
  /** Free writing and quote reflections */
  body?: string;
  /** Morning / evening guides: question + answer, stored together so old entries survive prompt changes */
  answers?: { q: string; a: string }[];
  /** Quote reflections: the quote reflected on */
  quote?: { text: string; by: string } | null;
  /** Morning tap-tags: sleep 1–4 (SLEEP labels) and the life areas today is about */
  sleep?: number | null;
  focus?: ID[];
  /** Evening tap-tags: feelings (FEELINGS words). The day's mood lives on the check-in (journal.mood). */
  feelings?: string[];
  /** Photos and voice notes (v1.21.0) */
  media?: Media[];
}

/** One day of health numbers from Apple Health (via a Shortcut and the "health" Edge Function). id = date. */
export interface Health extends Base {
  date: string;
  /** Asleep minutes for the night that ended on this day */
  sleepMinutes?: number;
  steps?: number;
  restingHr?: number;
  activeKcal?: number;
  source?: string;
}

/** One catch-up with a person (People, v1.16.0). */
export interface CatchUp { id: ID; date: string; kind: 'call' | 'message' | 'meet' | 'other'; note?: string }

/** A little note about someone, dated (v1.59.0). */
/** `about` (v1.60.0): the box on their page it belongs to; none = a little note. date "" = written before boxes kept dates. */
export interface Jot { id: ID; date: string; text: string; about?: BoxKey }
export type BoxKey = 'job' | 'contact' | 'met' | 'lives' | 'family' | 'likes' | 'dislikes' | 'gifts' | 'notes';

/** Someone who matters (People, v1.16.0). */
export interface Person extends Base {
  name: string;
  relation?: string | null;
  /** What they do (v1.59.0): "Designer at Acme" */
  job?: string | null;
  /** Phone, email, handles (v1.59.1). Kept out of every AI's snapshot. */
  contact?: string;
  /** More about them (v1.59.0): how you met, where they live, family, likes, dislikes, gift ideas */
  met?: string;
  lives?: string;
  family?: string;
  likes?: string;
  dislikes?: string;
  gifts?: string;
  /** Little notes, oldest first (v1.59.0); `notes` is the one free box */
  jots?: Jot[];
  /** Keep-in-touch interval in days (7, 14, 30, 90); null = no nudge */
  cadenceDays?: number | null;
  /** "MM-DD" or "YYYY-MM-DD" */
  birthday?: string | null;
  notes?: string;
  log: CatchUp[];
  createdAt: number;
}

/**
 * Something done every so often, not daily (Drift, v1.36.0): a haircut, an oil change, the AC filter, a vet visit. Shows how
 * many days since it was last done; with a usual gap it can be due soon or overdue, without a streak to break.
 */
export interface Drift extends Base {
  name: string;
  /** The usual gap in days (42 = every 6 weeks); null = just count the days */
  everyDays?: number | null;
  /** Days it was done, YYYY-MM-DD, newest first (at most DRIFT_LOG_MAX) */
  log: string[];
  areaId?: ID | null;
  createdAt: number;
}

/** What kind of thing an asset is (Renewals, v1.38.0). */
export type AssetKind = 'vehicle' | 'document' | 'home' | 'device' | 'other';

/** One date that comes round for a thing: insurance, road tax, a licence, a warranty. */
export interface RenewalDate {
  id: ID;
  /** "Insurance", "Road tax", "Expires" */
  label: string;
  /** When it next renews or expires, YYYY-MM-DD */
  due: string;
  /** How often it comes round, in months (12 = every year); null = once */
  everyMonths?: number | null;
  /** How many days before it shows on Today; null = the kind's default */
  warnDays?: number | null;
  /** Renewals, newest first: the day it was renewed and the date it was before (for Undo) */
  log?: { on: string; was: string }[];
}

/**
 * Something you own or hold with dates that come round (Renewals, v1.38.0): a car (insurance, road tax), a passport, a laptop
 * (warranty), the house (insurance). Where Drift counts the days since, Renewals counts the days until.
 */
export interface Asset extends Base {
  name: string;
  kind: AssetKind;
  /** Private: never sent to Buddy's AI */
  notes?: string;
  dates: RenewalDate[];
  createdAt: number;
}

/** A lasting fact about the user that Buddy remembers (Buddy's memory, v1.45.0), in their own words. */
export interface Fact extends Base {
  /** "I'm paid on the 25th" */
  text: string;
  /** Only the local model may read it: never Claude, the free services or a web search */
  private?: boolean;
  createdAt: number;
}

/** How a decision turned out, looking back (Decision journal, v1.40.0). */
export type DecisionOutcome = 'better' | 'as_expected' | 'worse';

/**
 * A decision worth remembering (Decision journal, v1.40.0): what was decided, why, what else was weighed and what they expect,
 * with a day to look back. On that day it comes back with one question: how did it turn out?
 */
export interface Decision extends Base {
  /** What they decided ("Switch to the gym near work") */
  title: string;
  /** Why they chose it */
  why?: string;
  /** What else they weighed */
  options?: string;
  /** What they expect to happen */
  expect?: string;
  /** The day it was decided, YYYY-MM-DD */
  date: string;
  /** The day to look back, YYYY-MM-DD; null = no look back */
  reviewOn?: string | null;
  areaId?: ID | null;
  /** Set once they looked back. `again`: knowing what they knew then, would they decide the same? */
  review?: { on: string; outcome: DecisionOutcome; note?: string; again?: boolean | null } | null;
  createdAt: number;
}

/**
 * A folder or a file in Files (v1.42.0): Buddy's private cloud storage. A file's bytes live in the private Storage
 * bucket `files` (`<user id>/<id>.<ext>`); this record keeps its name, folder, type and size. Folders hold files and
 * other folders through `parent`.
 */
export interface FileItem extends Base {
  kind: 'file' | 'folder';
  /** "Lease 2026.pdf", "Receipts" */
  name: string;
  /** The folder it sits in; null or missing = the top of Files */
  parent?: ID | null;
  /** Files only: the extension, lower case, no dot ("pdf"; "" when the name has none) */
  ext?: string;
  /** Files only: the type it's stored as ("application/pdf") */
  mime?: string;
  /** Files only: size in bytes */
  size?: number;
  /** Files only: false while it's still on its way up from the device that added it */
  uploaded?: boolean;
  /** Files only: its id in the user's Google Drive (v1.47.0); missing = kept in Supabase Storage */
  drive?: string;
  createdAt: number;
}

/** A spending category with an optional monthly budget (Money, v1.17.0). */
export interface MoneyCategory { id: ID; name: string; icon?: string; budget?: number | null }
/** A net-worth account (bank, savings, investments, a loan…). `debt` counts it as minus. */
export interface MoneyAccount {
  id: ID; name: string; debt?: boolean;
  /** v1.41.0. Missing = bank, or loan when it is a debt. */
  kind?: AccountKind;
  /** Investments: what was paid for it (the break-even line) */
  cost?: number | null;
  /** Credit cards */
  issuer?: string;
  limit?: number | null;
  statementDay?: number | null;
  dueDay?: number | null;
}
export type AccountKind = 'bank' | 'wallet' | 'cash' | 'invest' | 'card' | 'loan';

/** Money settings, one record id `main`: currency, categories with budgets, net-worth accounts, Buddy's access. */
export interface MoneySettings extends Base {
  /** ISO code, e.g. "USD"; missing = not chosen yet (amounts shown without a symbol) */
  currency?: string | null;
  categories: MoneyCategory[];
  accounts: MoneyAccount[];
  /** Buddy may read money totals (no notes). Missing = yes (user's pick). */
  buddy?: boolean;
  /** Price in hours (v1.72.0): a month's pay (missing = the last salary logged) and hours worked a week (missing = 40) */
  work?: { pay?: number | null; hours?: number | null } | null;
}

/** One spend (Money, v1.17.0). */
/** Money that came in (v1.43.0): salary, a refund, a sale. Its own list, so it can never be counted as spending. */
export interface Income extends Base {
  amount: number;
  note?: string;
  /** YYYY-MM-DD, local */
  date: string;
  createdAt: number;
}

export interface Spend extends Base {
  amount: number;
  categoryId: ID;
  note?: string;
  /** YYYY-MM-DD, local */
  date: string;
  createdAt: number;
  /** Set when it came from paying a bill or buying a wait-list item */
  billId?: ID | null;
  wantId?: ID | null;
  /** Logged by the double-tap Shortcut from a payment screen (v1.53.0, the "pay" function) */
  via?: 'screen';
  /** A split bill (v1.49.0): `amount` is then my share only */
  split?: SpendSplit | null;
  /** What was paid there, when it was in another currency (v1.80.0); `amount` is always money from home */
  abroad?: { amount: number; currency: string } | null;
  /** Left out of the trip whose days it falls on (Trip mode, v1.61.0) */
  noTrip?: boolean;
}

/** A trip (Trip mode, v1.61.0): spends dated inside it count toward it, unless a bill or left out. */
export interface Trip extends Base {
  name: string;
  /** YYYY-MM-DD, local */
  from: string;
  to: string;
  budget?: number | null;
  /** The money used there (v1.80.0): an ISO code, and what one of it is worth in money from home */
  currency?: string | null;
  rate?: number | null;
  /** Booking codes, flight times, the hotel's address (v1.72.0) */
  notes?: string;
  createdAt: number;
}

/** A letter to your future self (v1.61.0): sealed until `openOn`. Never sent to any AI. */
export interface Letter extends Base {
  text: string;
  /** YYYY-MM-DD, local */
  writtenOn: string;
  openOn: string;
  openedOn?: string | null;
  createdAt: number;
}

/** An experiment (v1.72.0): one change for a set number of days, with a yes or no each day and a verdict at the end. */
export interface Experiment extends Base {
  /** "No coffee after 2pm" */
  name: string;
  /** YYYY-MM-DD, local */
  start: string;
  days: number;
  /** Did they stick to it, by day */
  checks: Record<string, 'yes' | 'no'>;
  /** The last day, when they stopped early */
  stoppedOn?: string | null;
  verdict?: { pick: 'keep' | 'drop' | 'unsure'; on: string; note?: string } | null;
  createdAt: number;
}

/** Something whose cost per use is tracked (v1.72.0): a membership, a gadget, a pair of boots. */
export interface Gear extends Base {
  name: string;
  /** Paid once, or each time `every` comes round */
  price: number;
  every?: BillEvery | null;
  /** Bought or started, YYYY-MM-DD */
  since: string;
  /** Uses tapped or told to Buddy, by day */
  log: Record<string, number>;
  /** A habit whose ticks count as uses */
  habitId?: ID | null;
  /** What one go costs elsewhere (a day pass), for "it has paid for itself" */
  fair?: number | null;
  /** Cancelled or sold: nothing is added after this day */
  stoppedOn?: string | null;
  createdAt: number;
}

/** One person's part of a split bill. */
export interface SplitShare { name: string; amount: number; /** YYYY-MM-DD when they paid me back */ paidOn?: string | null }
/** A tax, service charge or discount on a split bill (v1.54.0): a discount is negative. */
export interface BillLine { name: string; amount: number; /** Already inside the item prices */ included?: boolean }
export interface SpendSplit {
  /** The whole bill */
  total: number;
  /** What sits between the items and the total, when there's anything */
  lines?: BillLine[];
  /** Everyone but me */
  shares: SplitShare[];
  /** Who paid it, when that wasn't me: I owe them `amount` until `settledOn` */
  by?: string | null;
  settledOn?: string | null;
}

export type BillEvery = 'week' | 'month' | 'quarter' | 'year';

/** A bill or subscription (Money, v1.17.0). */
export interface Bill extends Base {
  name: string;
  amount: number;
  every: BillEvery;
  /** Next due date, YYYY-MM-DD */
  due: string;
  /** Day of the month it falls on (keeps 31st bills on month ends) */
  day?: number | null;
  categoryId?: ID | null;
  /** Pays itself (direct debit): logged as a spend by itself on the due date */
  auto?: boolean;
  createdAt: number;
}

/** A savings pot (Money, v1.17.0). Saved = sum of the log. */
export interface Pot extends Base {
  name: string;
  target?: number | null;
  /** Reach the target by this month, YYYY-MM */
  by?: string | null;
  log: { id: ID; date: string; amount: number }[];
  createdAt: number;
}

/** Wait list (30-day rule, Money v1.17.0): something you want to buy, parked until `until`. */
export interface Want extends Base {
  name: string;
  price?: number | null;
  addedOn: string;
  /** Ask again on this day, YYYY-MM-DD */
  until: string;
  decision?: 'bought' | 'skipped' | null;
  decidedOn?: string | null;
  createdAt: number;
}

/** Net-worth check-in for one month; id = month (YYYY-MM). Values per account id. */
export interface Worth extends Base {
  month: string;
  values: Record<ID, number>;
}

/** A time block on a day (Time & focus, v1.19.0): "Deep work 9:00–11:00". Linked to a task or habit when it is one. */
export interface Block extends Base {
  /** YYYY-MM-DD, local */
  date: string;
  /** Minutes after midnight */
  start: number;
  /** Length in minutes */
  mins: number;
  title: string;
  ref?: { kind: 'task' | 'habit'; id: ID } | null;
  areaId?: ID | null;
  /** A focus block: "Start focus" is offered on it */
  focus?: boolean;
  createdAt: number;
}

/** One focus session (Time & focus, v1.19.0). Running while `endedAt` is empty, so every device sees the timer. */
export interface FocusSession extends Base {
  /** YYYY-MM-DD the session started on */
  date: string;
  /** ms */
  startedAt: number;
  /** Planned length in minutes */
  planMins: number;
  /** ms; empty while running */
  endedAt?: number | null;
  /** Minutes actually focused (set when it ends) */
  mins?: number | null;
  title?: string | null;
  areaId?: ID | null;
  taskId?: ID | null;
  blockId?: ID | null;
  createdAt: number;
}

/** One outcome for the week (Sunday plan). */
export interface Outcome { id: ID; title: string; areaId?: ID | null; done?: boolean }

/** The weekly plan (Sunday planning, v1.19.0); id = the Monday of the week planned. */
export interface WeekPlan extends Base {
  week: string;
  outcomes: Outcome[];
  /** "What worked, what will you change?" from the look back */
  lookback?: string;
  /** Focus hours aimed for this week */
  focusTarget?: number | null;
  /** ms, set when the plan was finished */
  plannedAt?: number | null;
}

/**
 * A photo or voice note (Second brain, v1.21.0). The file lives in Supabase Storage, bucket `media`,
 * at `<user id>/<id>.<ext>`; the record only carries what's needed to find and show it.
 */
export interface Media {
  id: ID;
  kind: 'photo' | 'voice';
  /** File extension: jpg, m4a, webm */
  ext: string;
  /** Photo size in pixels */
  w?: number;
  h?: number;
  /** Voice length in seconds */
  secs?: number;
  at: number;
}

/** A note or idea (Second brain, v1.21.0). Unfiled notes are the Inbox. The first line is its title. */
export interface Note extends Base {
  text: string;
  areaId?: ID | null;
  /** #words that aren't a life area */
  tags?: string[];
  /** Sorted out of the Inbox */
  filed?: boolean;
  /** Pinned to the top, and may come back as Today's resurfaced idea */
  pinned?: boolean;
  media?: Media[];
  /** What it was turned into, when it was */
  became?: { kind: 'task' | 'goal' | 'entry' | 'spark' | 'read'; id: ID } | null;
  createdAt: number;
}

/** A highlight or quote kept from something read. */
export interface Highlight {
  id: ID;
  text: string;
  /** Your own thought on it */
  note?: string;
  /** Page, chapter or timestamp, free text */
  where?: string;
  at: number;
  /** Comes back more often */
  fav?: boolean;
  /** "Not again": never resurfaced */
  hidden?: boolean;
}

export type ReadKind = 'book' | 'article' | 'video' | 'podcast' | 'other';
export type ReadStatus = 'want' | 'reading' | 'done';

/** Something on the reading list (Second brain, v1.21.0): a book, article, video or podcast, with its highlights. */
export interface Read extends Base {
  title: string;
  by?: string | null;
  url?: string | null;
  kind: ReadKind;
  status: ReadStatus;
  areaId?: ID | null;
  startedOn?: string | null;
  finishedOn?: string | null;
  /** 1–5 */
  rating?: number | null;
  /** The one idea worth keeping */
  takeaway?: string;
  highlights: Highlight[];
  createdAt: number;
}

/** One step of a routine (v1.81.0); with minutes it runs a timer. */
export interface RoutineStep { id: ID; title: string; mins?: number | null }
/** A routine (v1.81.0): steps done one after the other. Kept in `prefs`, one record each (`routine-…`). */
export interface Routine {
  name: string;
  steps: RoutineStep[];
  /** When Today offers it */
  part: 'morning' | 'evening' | 'any';
  /** Days it was finished → minutes it took */
  log: Record<string, number>;
  createdAt: number;
}

/** A field mission (v1.81.0). Kept in `prefs`, one record each (`mission-<the day it was opened>`). */
export interface Mission {
  /** Which one, so it doesn't come back soon; 'none' = the envelope was left shut */
  key: string;
  name: string;
  brief: string;
  /** Where its button goes */
  go?: { label: string; path: string } | null;
  state: 'open' | 'done' | 'passed';
  doneOn?: string | null;
  /** Swapped once already */
  swapped?: boolean;
  /** The person or task it's about, to notice by itself that it's done */
  ref?: { kind: 'person' | 'task' | 'letter' | 'experiment' | 'decision' | 'fact' | 'gear'; id?: ID } | null;
  /** ms, when it was opened */
  at: number;
}

/** One of Buddy's predictions for a week (v1.81.0). Spending: he wins by reaching the line; the rest: you win by passing it. */
export interface Wager { kind: 'spend' | 'habit' | 'tasks' | 'checkins' | 'focus' | 'steps'; id?: ID; name: string; line: number }
/** A week's bet with Buddy. Kept in `prefs` (`bet-<Monday>`). */
export interface Bet { week: string; wagers: Wager[]; at: number; /** The result has been looked at */ seen?: boolean; /** "Not this week" */ no?: boolean }

/** Synced preferences: record `main` (v1.23.0) has the hub's pinned tiles and their order. */
export interface Prefs extends Base {
  /** Hub tile ids pinned to the top, in order */
  hubPinned?: string[];
  /** The Hub's other tiles in the user's own order (v1.78.0). Missing = the usual order. */
  hubRest?: string[];
  routine?: Routine;
  mission?: Mission;
  bet?: Bet;
  /** Record `museum` (v1.81.0): exhibits already seen */
  museumSeen?: string[];
  /** Records `egg-…` (v1.57.0): the day that easter egg was found */
  foundOn?: string;
  /** Record `clock` (v1.84.0): the time zone of the device Buddy was last opened on, so the server knows what "today" is for Claude */
  tz?: string;
  /** Record `recap` (v1.56.0): the latest month (YYYY-MM) whose recap was opened or put away */
  recapSeen?: string;
  /** Record `reset` (v1.52.0): the last New Year reset or goals check-in (reset.ts) */
  reset?: {
    /** YYYY-MM-DD */
    last?: string | null;
    /** When Buddy brings the goals back */
    next?: string | null;
    /** What they wrote looking back, shown at the next one */
    note?: string | null;
    /** "Later" on Today's card: hidden until this day */
    hiddenUntil?: string | null;
  };
}

export type TelosKey = 'mission' | 'goals' | 'problems' | 'strategies' | 'challenges' | 'beliefs' | 'wisdom';

/** The Why (TELOS): one record, id `main`. Each section is free text; `sectionUpdated` dates each section (YYYY-MM-DD). */
export interface Telos extends Base, Partial<Record<TelosKey, string>> {
  sectionUpdated?: Partial<Record<TelosKey, string>>;
}

export interface Entities {
  areas: Area;
  tasks: Task;
  goals: Goal;
  habits: Habit;
  journal: Journal;
  reviews: Review;
  sparks: Spark;
  friction: Friction;
  entries: Entry;
  telos: Telos;
  health: Health;
  people: Person;
  money: MoneySettings;
  spends: Spend;
  incomes: Income;
  facts: Fact;
  bills: Bill;
  pots: Pot;
  wants: Want;
  worth: Worth;
  blocks: Block;
  focus: FocusSession;
  plans: WeekPlan;
  notes: Note;
  reads: Read;
  prefs: Prefs;
  drift: Drift;
  assets: Asset;
  decisions: Decision;
  files: FileItem;
  trips: Trip;
  letters: Letter;
  experiments: Experiment;
  gear: Gear;
}

export type Coll = keyof Entities;
export const COLLECTIONS: Coll[] = ['areas', 'tasks', 'goals', 'habits', 'journal', 'reviews', 'sparks', 'friction', 'entries', 'telos', 'health', 'people', 'money', 'spends', 'bills', 'pots', 'wants', 'worth', 'blocks', 'focus', 'plans', 'notes', 'reads', 'prefs', 'drift', 'assets', 'decisions', 'files', 'incomes', 'facts', 'trips', 'letters', 'experiments', 'gear'];
