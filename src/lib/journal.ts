// Journal tab: prompts, Stoic guides, daily quotes, streak, timeline and search. Pure, so Node can test it.
import { addDays, daysBetween, toDate, ymd } from './dates.ts';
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

// ---------- weekly themes ----------
export interface Theme { name: string; questions: string[] }

/** One theme a week, one question a day (Monday = day 1). */
export const THEMES: Theme[] = [
  { name: 'on time.', questions: [
    'Where did your time go yesterday, honestly?',
    'What do you keep saying you’ll do “when you have time”?',
    'Which hour of your day feels most like yours?',
    'What could you stop doing to get an hour back each week?',
    'When did time last fly by? What were you doing?',
    'If this week were your last, what would you change about tomorrow?',
    'What is worth being patient about right now?',
  ] },
  { name: 'on fear.', questions: [
    'What are you afraid of at the moment?',
    'What is the worst that could realistically happen, and could you survive it?',
    'Which fear has already cost you something?',
    'What did you once fear that never came true?',
    'What would you try if you knew you couldn’t fail?',
    'Who do you know that is brave in a way you admire?',
    'What is one small step towards the thing you fear?',
  ] },
  { name: 'on gratitude.', questions: [
    'What is something ordinary you would miss if it were gone?',
    'Who made your life easier this week?',
    'What about your body are you grateful for today?',
    'What difficulty are you secretly grateful for?',
    'Which place makes you feel at home?',
    'What did someone teach you that you still use?',
    'Who should you thank, and haven’t yet?',
  ] },
  { name: 'on speaking.', questions: [
    'When did your words help someone recently?',
    'Where do you say yes when you mean no?',
    'Whose voice do you hear when you criticise yourself?',
    'What is something you wish you had said?',
    'When do you talk just to fill the silence?',
    'What would you say if you knew it would be heard kindly?',
    'What sentence would you like people to remember you by?',
  ] },
  { name: 'on work.', questions: [
    'What part of your work would you do even if no one paid you?',
    'What are you avoiding at work, and why?',
    'When did you last feel proud of something you made?',
    'What drains you that you could hand off or drop?',
    'What do you want to be known for in your work?',
    'What would a great Monday look like?',
    'What is one skill worth learning this year?',
  ] },
  { name: 'on people.', questions: [
    'Who do you feel most like yourself around?',
    'Which relationship needs more of your attention?',
    'Who have you been unfair to, even in your head?',
    'What do the people you admire have in common?',
    'Who could you reach out to today?',
    'What boundary would make a relationship better?',
    'How do you want people to feel after time with you?',
  ] },
  { name: 'on change.', questions: [
    'What has changed in you over the last year?',
    'What are you holding on to that has already changed?',
    'Which habit would change everything if you kept it?',
    'What change are you waiting for permission to make?',
    'What stayed the same that you’re glad about?',
    'What would the person you want to be do differently today?',
    'What is one thing you can let go of this week?',
  ] },
  { name: 'on rest.', questions: [
    'What does real rest look like for you?',
    'When did you last do nothing without guilt?',
    'What keeps you up at night?',
    'Which activity gives you energy instead of taking it?',
    'What signals tell you that you need a break?',
    'How could you make your evenings calmer?',
    'What would a perfect slow Sunday include?',
  ] },
];

export function themeForWeek(monday: string): Theme {
  return THEMES[hash(`t${monday}`) % THEMES.length];
}

/** Today's question from this week's theme: day 1 is Monday. */
export function themeToday(monday: string, today: string): { theme: Theme; day: number; question: string } {
  const theme = themeForWeek(monday);
  const day = Math.min(7, Math.max(1, daysBetween(monday, today) + 1));
  return { theme, day, question: theme.questions[day - 1] };
}

/** Two single-question cards for the day, never the same twice. */
export function promptCards(date: string, n = 2): string[] {
  const out: string[] = [];
  for (let k = 0; out.length < n && k < PROMPTS.length; k++) {
    const p = pickPrompt(`c${date}`, k * 7);
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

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
export const isEmptyEntry = (e: Pick<Entry, 'body' | 'answers'> & Partial<Pick<Entry, 'sleep' | 'focus' | 'feelings' | 'media'>>) =>
  !(e.body ?? '').trim() && !(e.answers ?? []).some((x) => x.a.trim()) && !e.sleep && !e.focus?.length && !e.feelings?.length && !e.media?.length;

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
