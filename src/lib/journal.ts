// Journal tab: prompts, Stoic guides, daily quotes, streak, timeline and search. Pure, so Node can test it.
import { addDays, toDate, ymd } from './dates.ts';
import type { Entry, EntryKind, Journal } from './types.ts';

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------- free writing prompts ----------
export const PROMPTS = [
  'What’s on your mind right now?',
  'What are you looking forward to?',
  'What drained you today, and what gave you energy?',
  'Describe a small moment from today you want to remember.',
  'What’s a worry you can put down on paper and leave here?',
  'Who made a difference to you lately? What did they do?',
  'What did you learn this week?',
  'What are you avoiding, and why?',
  'If today had a title, what would it be?',
  'What would you tell yourself from a year ago?',
  'What does a good week look like for you right now?',
  'What’s something you’re proud of that nobody saw?',
  'Where did you feel most like yourself today?',
  'What’s one thing you want to stop doing?',
  'What’s one thing you want more of?',
  'What decision are you weighing? Write both sides.',
  'What made you laugh recently?',
  'What would make tomorrow 1% better?',
  'What are you grateful for that you usually take for granted?',
  'What’s the story you keep telling yourself? Is it true?',
  'Describe where you are right now, using all five senses.',
  'What does your body need this week?',
  'What conversation do you need to have?',
  'What would you do if you weren’t afraid?',
];

export const pickPrompt = (seed: string, offset = 0) => PROMPTS[(hash(seed) + offset) % PROMPTS.length];

// ---------- guided sessions ----------
export interface Guide { kind: 'morning' | 'evening'; title: string; intro: string; questions: { q: string; hint: string }[] }

export const GUIDES: Record<'morning' | 'evening', Guide> = {
  morning: {
    kind: 'morning',
    title: 'Morning',
    intro: 'Set your intention before the day sets it for you.',
    questions: [
      { q: 'What would make today a good day?', hint: 'One or two things that are up to you.' },
      { q: 'What is in my control today, and what isn’t?', hint: 'Put your effort on the first list.' },
      { q: 'What might go wrong, and how will I respond?', hint: 'The Stoics rehearsed setbacks so they wouldn’t be thrown by them.' },
      { q: 'Who do I want to be today?', hint: 'A word or a line.' },
    ],
  },
  evening: {
    kind: 'evening',
    title: 'Evening review',
    intro: 'Seneca ended each day with three questions. Answer honestly, then let the day go.',
    questions: [
      { q: 'What did I do well today?', hint: 'Give yourself credit.' },
      { q: 'Where did I fall short?', hint: 'Facts, not judgement.' },
      { q: 'What would I do differently tomorrow?', hint: 'One concrete change.' },
      { q: 'What am I letting go of tonight?', hint: 'Write it down and leave it here.' },
    ],
  },
};

// ---------- tap-tags ----------
export const SLEEP = ['Poor sleep', 'Light sleep', 'Restful sleep', 'Great sleep'];
export const FEELINGS_GOOD = ['Calm', 'Grateful', 'Proud', 'Loved', 'Energised', 'Focused', 'Hopeful', 'Content'];
export const FEELINGS_HARD = ['Anxious', 'Stressed', 'Tired', 'Frustrated', 'Sad', 'Lonely', 'Overwhelmed', 'Bored'];
export const FEELINGS = [...FEELINGS_GOOD, ...FEELINGS_HARD];
export const isHardFeeling = (f: string) => FEELINGS_HARD.includes(f);

export const toggleIn = <T,>(list: T[] | undefined, x: T): T[] => {
  const l = list ?? [];
  return l.includes(x) ? l.filter((y) => y !== x) : [...l, x];
};

// ---------- daily quote ----------
export interface Quote { text: string; by: string }

export const QUOTES: Quote[] = [
  { text: 'Confine yourself to the present.', by: 'Marcus Aurelius, Meditations 7.29' },
  { text: 'No longer talk at all about the kind of man that a good man ought to be, but be such.', by: 'Marcus Aurelius, Meditations 10.16' },
  { text: 'The impediment to action advances action. What stands in the way becomes the way.', by: 'Marcus Aurelius, Meditations 5.20' },
  { text: 'Such as are your habitual thoughts, such also will be the character of your mind; for the soul is dyed by the thoughts.', by: 'Marcus Aurelius, Meditations 5.16' },
  { text: 'Look within. Within is the fountain of good, and it will ever bubble up, if you will ever dig.', by: 'Marcus Aurelius, Meditations 7.59' },
  { text: 'If it is not right, do not do it; if it is not true, do not say it.', by: 'Marcus Aurelius, Meditations 12.17' },
  { text: 'The best way of avenging yourself is not to become like the wrongdoer.', by: 'Marcus Aurelius, Meditations 6.6' },
  { text: 'Very little is needed to make a happy life.', by: 'Marcus Aurelius, Meditations 7.67' },
  { text: 'Loss is nothing else but change.', by: 'Marcus Aurelius, Meditations 9.35' },
  { text: 'Dwell on the beauty of life. Watch the stars, and see yourself running with them.', by: 'Marcus Aurelius, Meditations 7.47' },
  { text: 'Do every act of your life as though it were the last.', by: 'Marcus Aurelius, Meditations 2.5' },
  { text: 'We suffer more often in imagination than in reality.', by: 'Seneca, Letters 13' },
  { text: 'While we are postponing, life speeds by.', by: 'Seneca, Letters 1' },
  { text: 'Hold every hour in your grasp.', by: 'Seneca, Letters 1' },
  { text: 'It is not that we have a short time to live, but that we waste a lot of it.', by: 'Seneca, On the Shortness of Life' },
  { text: 'Begin at once to live, and count each separate day as a separate life.', by: 'Seneca, Letters 101' },
  { text: 'No man was ever wise by chance.', by: 'Seneca, Letters 76' },
  { text: 'As long as you live, keep learning how to live.', by: 'Seneca, Letters 76' },
  { text: 'Associate with people who are likely to improve you.', by: 'Seneca, Letters 7' },
  { text: 'Wherever there is a human being, there is an opportunity for a kindness.', by: 'Seneca, On the Happy Life' },
  { text: 'Men are disturbed not by things, but by the views which they take of things.', by: 'Epictetus, Enchiridion 5' },
  { text: 'Some things are within our power, while others are not.', by: 'Epictetus, Enchiridion 1' },
  { text: 'First say to yourself what you would be; and then do what you have to do.', by: 'Epictetus, Discourses 3.23' },
  { text: 'If you want to improve, be content to be thought foolish and stupid.', by: 'Epictetus, Enchiridion 13' },
  { text: 'Only the educated are free.', by: 'Epictetus, Discourses 2.1' },
  { text: 'No man is free who is not master of himself.', by: 'Epictetus, Fragments' },
  { text: 'We have two ears and one mouth, so we should listen more than we say.', by: 'Zeno of Citium' },
];

export const pickQuote = (date: string, offset = 0): Quote => QUOTES[(hash(`q${date}`) + offset) % QUOTES.length];

// ---------- entries ----------
export const KIND_LABEL: Record<EntryKind, string> = { free: 'Entry', morning: 'Morning', evening: 'Evening review', quote: 'Reflection' };

/** All the words in an entry, for previews and search. */
export function entryText(e: Entry): string {
  const parts = [e.body ?? '', ...(e.answers ?? []).filter((x) => x.a.trim()).map((x) => x.a)];
  return parts.filter((p) => p.trim()).join('\n');
}

/** Nothing written and nothing tapped. */
export const isEmptyEntry = (e: Pick<Entry, 'body' | 'answers'> & Partial<Pick<Entry, 'sleep' | 'focus' | 'feelings'>>) =>
  !(e.body ?? '').trim() && !(e.answers ?? []).some((x) => x.a.trim()) && !e.sleep && !e.focus?.length && !e.feelings?.length;

/** A check-in counts as journaling once it has a mood or any words. */
export const checkInWritten = (j: Journal) => !!(j.mood || j.win?.trim() || j.grateful?.trim() || j.notes?.trim());

/** Days in a row with an entry or a check-in, ending today (or yesterday, so the streak survives until tonight). */
export function journalStreak(days: Set<string>, today: string): number {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function matchesQuery(e: Entry, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [entryText(e), e.prompt ?? '', e.quote?.text ?? '', ...(e.answers ?? []).map((x) => x.q), ...(e.feelings ?? [])].join('\n').toLowerCase();
  return hay.includes(needle);
}

export interface Day { date: string; entries: Entry[]; checkIn?: Journal }

/** Timeline: one group per day (newest first), entries newest first, plus that day's check-in if written. */
export function groupDays(entries: Entry[], checkIns: Journal[], q = ''): Day[] {
  const days = new Map<string, Day>();
  const get = (date: string) => days.get(date) ?? (days.set(date, { date, entries: [] }), days.get(date)!);
  const needle = q.trim().toLowerCase();
  for (const e of entries) if (!e.deleted && !isEmptyEntry(e) && matchesQuery(e, q)) get(e.date).entries.push(e);
  for (const j of checkIns) {
    if (j.deleted || !checkInWritten(j)) continue;
    if (needle && ![j.win, j.grateful, j.notes].some((x) => x?.toLowerCase().includes(needle))) continue;
    get(j.date).checkIn = j;
  }
  for (const d of days.values()) d.entries.sort((a, b) => b.createdAt - a.createdAt);
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- week strip + on this day ----------
/** The seven days (Mon–Sun) of the week containing `date`. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Same day of the month, n months back (clamped to the month's last day). */
export function monthsAgo(date: string, n: number): string {
  const d = toDate(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return ymd(d);
}

/** "On this day": the first of a year / six months / a month / a week ago that has writing. */
export function memoryDay(days: Set<string>, today: string): { date: string; label: string } | null {
  const tries: [string, string][] = [
    [monthsAgo(today, 12), 'A year ago today'],
    [monthsAgo(today, 6), 'Six months ago today'],
    [monthsAgo(today, 1), 'A month ago today'],
    [addDays(today, -7), 'A week ago today'],
  ];
  for (const [date, label] of tries) if (days.has(date)) return { date, label };
  return null;
}
