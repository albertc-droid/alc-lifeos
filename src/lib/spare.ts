// "I've got 20 minutes" (v1.53.0): one thing that fits the time, picked from tasks, people, habits, reading and notes.
// The app chooses by itself: no AI, instant, the same offline. Pure, so Node can test it.
import { resolveBig3 } from './bigThree.ts';
import { daysBetween } from './dates.ts';
import { reachOut } from './people.ts';
import type { BigThree, Habit, ID, Note, Person, Read, Task } from './types.ts';

export type SpareKind = 'task' | 'person' | 'habit' | 'read' | 'notes' | 'journal';

export interface SpareIdea {
  key: string;
  kind: SpareKind;
  title: string;
  /** Why this one, in a few words */
  why: string;
  /** Minutes it should take, never more than what's free */
  mins: number;
  /** The task, person or reading it is about */
  id?: ID;
  score: number;
}

export interface SpareData {
  tasks: Task[]; habits: Habit[]; people: Person[]; reads: Read[]; notes: Note[];
  big3: BigThree[];
  /** Already wrote in the journal today */
  journaled: boolean;
}

export const SPARE_CHOICES = [5, 10, 20, 45];

const QUICK = /\b(call|ring|text|message|whats ?app|reply|answer|email|send|pay|book|order|buy|cancel|renew|check|confirm|ask|print|sign|submit|water|telepon|telpon|balas|bayar|pesan|kirim|cek)\b/i;
const LONG = /\b(write|draft|build|study|prepare|clean|tidy|plan|design|research|report|essay|deck|presentation|review|fix|learn|practi[cs]e|taxes|deep)\b/i;

/** A rough length from the words: "30 min" says so, a call is short, a report isn't. */
export function minutesFor(title: string): number {
  const said = title.match(/\b(\d{1,3})\s*(?:min|mins|minutes?|menit)\b/i);
  if (said) return Number(said[1]);
  const hours = title.match(/\b(\d(?:\.\d)?)\s*(?:h|hr|hrs|hours?|jam)\b/i);
  if (hours) return Math.round(Number(hours[1]) * 60);
  if (LONG.test(title)) return 45;
  return QUICK.test(title) ? 10 : 20;
}

function taskWhy(t: Task, today: string, inBig3: boolean): { why: string; score: number } {
  const late = t.due ? daysBetween(t.due, today) : null;
  if (inBig3) return { why: 'One of today’s big three', score: 100 };
  if (late !== null && late > 0) return { why: late === 1 ? 'Due yesterday' : `${late} days overdue`, score: 90 + Math.min(late, 9) };
  if (late === 0) return { why: 'Due today', score: 85 };
  if (t.priority === 1) return { why: 'High priority', score: 70 };
  if (late === -1) return { why: 'Due tomorrow', score: 60 };
  if (late === null) return { why: 'On your list', score: 35 };
  return { why: 'Coming up', score: 30 };
}

/** Everything that fits `minutes`, best first. */
export function spareIdeas(minutes: number, d: SpareData, today: string): SpareIdea[] {
  const out: SpareIdea[] = [];
  const tasks = d.tasks.filter((t) => !t.deleted && !t.done);
  const tasksById = Object.fromEntries(d.tasks.map((t) => [t.id, t]));
  const habitsById = Object.fromEntries(d.habits.map((h) => [h.id, h]));
  const big = new Set(resolveBig3(d.big3 ?? [], tasksById, habitsById, today).filter((v) => !v.done && v.id).map((v) => v.id));

  for (const t of tasks) {
    // A task far off isn't a good use of a spare moment.
    if (t.due && daysBetween(today, t.due) > 7) continue;
    const need = minutesFor(t.title);
    const { why, score } = taskWhy(t, today, big.has(t.id));
    if (need <= minutes) out.push({ key: `task:${t.id}`, kind: 'task', id: t.id, title: t.title, why, mins: need, score });
    // Too big to finish, but a start counts.
    else if (minutes >= 15) out.push({ key: `task:${t.id}`, kind: 'task', id: t.id, title: `Make a start: ${t.title}`, why, mins: minutes, score: score - 15 });
  }

  for (const h of d.habits) {
    if (h.deleted || h.log[today]) continue;
    const need = minutesFor(h.name);
    if (need <= minutes) out.push({ key: `habit:${h.id}`, kind: 'habit', id: h.id, title: h.name, why: big.has(h.id) ? 'One of today’s big three' : 'Not done yet today', mins: need, score: big.has(h.id) ? 100 : 55 });
  }

  for (const r of reachOut(d.people, today, 3)) {
    const bday = r.why === 'birthday';
    out.push({ key: `person:${r.person.id}`, kind: 'person', id: r.person.id, title: bday ? `Wish ${r.person.name} well` : `Message ${r.person.name}`, why: r.text, mins: Math.min(5, minutes), score: bday ? 80 : 65 });
  }

  const reading = d.reads.filter((r) => !r.deleted && r.status === 'reading');
  for (const r of reading.slice(0, 2)) {
    out.push({ key: `read:${r.id}`, kind: 'read', id: r.id, title: `Read some of ${r.title}`, why: 'You’re in the middle of it', mins: Math.min(minutes, 20), score: minutes >= 15 ? 50 : 40 });
  }

  const inbox = d.notes.filter((n) => !n.deleted && !n.filed).length;
  if (inbox >= 3) out.push({ key: 'notes', kind: 'notes', title: 'Sort your notes inbox', why: `${inbox} notes waiting`, mins: Math.min(5, minutes), score: 40 });
  if (!d.journaled) out.push({ key: 'journal', kind: 'journal', title: 'Write three lines in your journal', why: 'Nothing written today', mins: Math.min(5, minutes), score: 25 });

  return out.sort((a, b) => b.score - a.score || b.mins - a.mins || a.title.localeCompare(b.title));
}

const ASK = /^\s*(?:(?:hey|ok|okay|so)[,!]?\s+)?(?:buddy[,:!]?\s*)?(?:(?:i(?:['’]?ve| have| am|['’]m)?\s+(?:got\s+)?|got\s+)?(?:free\s+for\s+)?(\d{1,3})\s*(min|mins|minutes?|hour|hours)(?:\s+(?:free|spare|to\s+kill|to\s+spare|left))?(?:[,.!]?\s*what\s+(?:should|can)\s+i\s+do)?|what\s+(?:should|can)\s+i\s+do\s+(?:in|with)\s+(?:my\s+)?(\d{1,3})\s*(min|mins|minutes?|hour|hours)|(?:aku|saya|gue|gw)?\s*(?:punya|ada)\s+(?:waktu\s+)?(\d{1,3})\s*(menit|jam))\s*[.!?]*\s*$/i;

/** "I've got 20 minutes" → 20. Only when that is the whole message; anything else goes to an AI as usual. */
export function spareAsk(text: string): number | null {
  const m = text.match(ASK);
  if (!m) return null;
  // "I have 20 minutes" alone is a question; "20 min" alone or "20 minutes left" could be anything.
  if (m[1] && !/\b(i|got|free|spare|kill|what)/i.test(text)) return null;
  const n = Number(m[1] ?? m[3] ?? m[5]);
  const unit = m[2] ?? m[4] ?? m[6];
  const mins = /^(hour|jam)/i.test(unit) ? n * 60 : n;
  return mins >= 1 && mins <= 240 ? mins : null;
}

/** Buddy's words when asked in the chat. */
export function spareReply(minutes: number, ideas: SpareIdea[]): string {
  if (!ideas.length) return `Nothing on your lists is asking for those ${minutes} minutes. Stretch, breathe, stare out a window. That counts.`;
  const [first, ...rest] = ideas;
  const more = rest.slice(0, 2).map((i) => i.title);
  return `With ${minutes} minutes: ${first.title} (${first.why.charAt(0).toLowerCase()}${first.why.slice(1)}).${more.length ? `\nAlso good: ${more.join('; ')}.` : ''}`;
}
