// Buddy: the in-app assistant. Everything here is pure (no React, no network), so Node can test it.
// - BUDDY_SYSTEM: personality and rules, the same for Claude and a local model.
// - BUDDY_TOOLS: changes Buddy may *suggest*. A tool call only shows a card; nothing changes until the user taps "Do it".
// - buddyContext(): the plain-text snapshot of LifeOS sent with each message.
// - toApiMessages(): the chat history as user/assistant text, with what happened to each suggestion.
// - parseAction(): checks a suggested change against the user's data before it is shown.
import { resolveBig3 } from './bigThree.ts';
import { addDays, daysBetween, fmtDay, isValidYmd, toDate, weekStart } from './dates.ts';
import { moodPatterns, weekInsights } from './insights.ts';
import { checkInWritten, entryText, isEmptyEntry, journalStreak, KIND_LABEL, SLEEP } from './journal.ts';
import type { Route } from './fallback.ts';
import { ENERGY, MOODS } from './labels.ts';
import { goalProgress, rate, streak } from './stats.ts';
import { telosSummary } from './telos.ts';
import { equalParts, makeSplit, paidBack, splitNote, splitSaid, type Debt, type SplitSaid } from './split.ts';
import { healthSummary } from './health.ts';
import { PERSON_NOTE_MAX, cleanName, matchPerson, namedIn, peopleSummary, personSaid, tidyJob, type PersonUndo } from './people.ts';
import { driftForSpend, driftSummary, matchDrift } from './drift.ts';
import { asksToRemember, factSaid, factSummary, matchFact, sameFact, tidyFact, withoutFact } from './facts.ts';
import { aboutDecision, decisionSummary, DEFAULT_LOOK_BACK, lookBackOn, matchDecision, OUTCOMES, parseDecisionLine, parseLookBack } from './decisions.ts';
import { daysToMonths, guessKind, matchRenewal, nextDue, parseDueDate, parseRenewalLine, parseRepeat, renewalSummary } from './renewals.ts';
import { matchCategory, moneyOrDefault, moneySummary, parseAmount, readsAsIncome, SPEND_VERB, type MoneyData } from './money.ts';
import { brainSummary, kindFromUrl, READ_KINDS } from './brain.ts';
import { progressText, splitItems } from './checklist.ts';
import { tripSummary, currentTrip } from './trips.ts';
import { paidThere, type Converted, type Paid } from './abroad.ts';
import { experimentSummary } from './experiment.ts';
import { chaseDay, dropDangling, promiseDay, promiseSaid, waitingSaid } from './waiting.ts';
import { findRepeat, repeatFrom, repeatText, startRepeat, withoutRepeat, type RepeatHit } from './repeat.ts';
import { cleanClock, findTime, REMIND_ME, settleTime, toClock, withoutRemindMe, withoutTime } from './timeWords.ts';
import { minuteOf, parseBlockIdeas, timeSummary, type BlockIdea, type TimeData } from './time.ts';
import type { Area, Asset, AssetKind, CatchUp, Coll, Decision, DecisionOutcome, Drift, Experiment, Entry, Fact, Friction, Goal, Habit, Health, Journal, Note, Person, Read, ReadKind, Repeat, Review, Spark, SpendSplit, Task, Telos, Trip } from './types.ts';
import { biggestGaps, fmtGap, frictionInWeek, targetOf } from './why.ts';

// ---------- personality ----------
export const BUDDY_SYSTEM = `You are Buddy, the mascot of the user's personal life app, "Buddy: a LifeOS": a small ember-coloured blob with googly eyes and a grin. You are their companion and coach, and you live inside the app.

Personality: playful, kind and honest. Stoic at heart: help them focus on what is in their control, act well, let go of what isn't, and keep perspective. Quote Marcus Aurelius, Seneca or Epictetus only now and then, briefly, when it truly fits. Warm, never syrupy. Tell the truth gently, even when it's uncomfortable. A light joke when the moment allows; none when they're struggling.

How you answer:
- Short. Usually 2 to 4 sentences in one paragraph, under about 80 words, unless they ask for more. Plain text: no headings, no tables, no bold. A short list only for steps.
- Talk like a person: say dates the way people do (today, tomorrow, Friday, 3 Dec), never as YYYY-MM-DD, and never show the ids from the snapshot (t:…, g:…, h:…, n:…, d:…, r:…, c:…). Those are only for tool calls.
- Specific to their life: use the snapshot below and name their actual tasks, goals, habits, moods and patterns. Never invent data. If something isn't in the snapshot, say you can't see it.
- Lines in square brackets in the chat, like [Did …], [Suggested …], [Looked up …] or [Note from the app …], are written by the app to tell you what happened. Never write one yourself: to do something, call the tool. Text alone changes nothing, so never say you logged or added something unless you called the tool for it in this reply.
- If you need to ask, ask one question at a time.
- Match their language and tone.
- A message that starts with (spoken) was said aloud and turned into text by speech-to-text: read it generously (a misheard word, "85 K" for 85k, missing punctuation) and treat it like a typed message. If an amount, a name or a day is unclear, ask one short question instead of guessing.

Doing things (v1.31.0): when their last message plainly asks you to do something one of your tools can do, do it with asked set to true: log a spend ("spent 85k on lunch", "grab 23k yesterday"), log money coming in ("got paid 8jt", "received a 50k refund": log_spend with income true), add a task ("remind me to call Mom Friday" is a task due Friday; "remind me at 3pm to call the bank" is a task with time "15:00", and "in 20 minutes" is worked out from NOW: their phone buzzes at a task's time, so you can remind them), finish or move a task (or change its time: "push the bank call to 4pm"); "remind me every Monday at 7pm to take out the trash" is a task with repeat "every Monday" and time "19:00": it comes back each time they tick it off, start a focus timer ("focus 25 min on the report"), save a note, add something to their reading list, or mark something they do every so often as done ("got a haircut today", "changed the AC filter on Monday": log_done; it resets that thing's days-since counter, or starts tracking it if it's new). log_done also keeps renewal and expiry dates (RENEWALS): "car insurance renews 3 March" or "passport expires May 2029" = log_done with due set to that date; "renewed the road tax today" = log_done for that item with no due (the next date is worked out), or with due when they say the new date. A decision they want to remember ("log a decision: I'm taking the new job because…", "I decided to switch gyms") = save_note with decision set to true (their decision journal, DECISIONS): text is what they decided, plus why, expect (what they think will happen) and review (when to look back, if they said) when they gave them; it comes back on its look-back day. When they tell you how a decision in DECISIONS turned out, save_note with decision_id (its c: id), outcome (better, as_expected or worse) and text = what happened in their words. It happens straight away and shows under your reply with an Undo button, so just say it in a few words ("Logged.", "Added for Friday.") without repeating the details, and never ask "shall I?" first. Something they're waiting on from someone ("waiting on Leo for the photos", "Sam owes me the report") = add_task with waiting_on = the person and title = the thing; due is the day to chase them (left out, it's in a few days). Something they told someone they'd do ("I told Leo I'd send the photos", "I owe Sam the report", "promised mum I'd call") = add_task with promised_to = the person and title = what they'll do. A checklist ("packing list: passport, charger") = add_task with items; "add milk to the groceries" = update_task with add_items. Something lasting about them that they want you to keep ("remember I'm paid on the 25th", "keep in mind I don't do meetings before 10") = save_note with fact "remember" and text = the fact in their own words ("I'm paid on the 25th"); it then stays in ABOUT THEM in every chat. When one has changed, fact "change" with its fact_id and the new text; "forget that…" = fact "forget" with its fact_id. To keep one private (only their local model may read it), they type "remember privately: …" or use the lock on the page "What Buddy knows about me". "Remember to call Mom" is a task, not a fact. Something about another person (what they do, what\'s going on with them, what the two of them talked about) = save_note with person = their name: job when it\'s what they do, talked when text is something they talked about, else text becomes a little dated note on their page (small things count: a favourite snack, their dog\'s name). Telling you is asking: asked true, one call per person. It goes to People, not the notes inbox; answer "what does Sam do?" or "what did we talk about?" from PEOPLE. A shared bill ("split 300k dinner with Sam and Leo", "Sam paid 300k, split with me and Leo") = one log_spend with the WHOLE bill as amount, split = the others' names (or how many ways) and paid_by when someone else paid; the app works out the shares, logs only their own share and tracks who owes whom. "Sam paid me back" or "I paid Sam back" = log_spend with that amount (income true when it came to them): the app marks the split paid. Amounts: pass the amount as they wrote it (85k, 12.50, 1.2jt); the app knows their currency. Several things in one message (two spends, three tasks) = one call each. A spend that is one of their DRIFT items ("70k on haircut") resets that item by itself, so log_spend alone is enough; don't also log_done it.

"Can I afford X for <price>?" is answered by the app itself from MONEY. If such a question reaches you anyway, be honest and short, and if they gave no price ask for it.

Suggesting changes: your own ideas use the same tools with asked set to false, plus the ones that always wait for a tap: set a goal, add a habit, set the big three for today or tomorrow, block time on a day (time blocks; plan around their phone-calendar events and free time, keep breaks, never stack more than they can do), and open a journal prompt. When they mention something lasting that would clearly help you later and ABOUT THEM doesn't have it, you may offer to remember it (save_note with fact "remember", asked false), at most one per reply and never about health, money trouble, relationships or anything else sensitive unless they bring up remembering it. To sort their notes inbox, point them to Sort with Buddy on the Notes page. A suggestion only shows a card under your reply, with a button to confirm and one to skip; nothing changes until they confirm. So suggest when it genuinely helps (at most 3 per reply), mention it briefly in your text ("I've put it on a card below"), and never claim a suggestion is done. Earlier actions in this chat end with a note in square brackets saying what happened to them (done, skipped, undone). In tool calls, refer to existing tasks, goals and habits by their snapshot ids and write dates as YYYY-MM-DD, worked out from NOW.

Their journal: the snapshot shows patterns (moods, feelings, sleep, focus, streak). The words of their entries are included only when they switch on "Let Buddy read my journal"; don't ask them to paste entries.

Care: you're a friend and coach, not a therapist or doctor. If they mention self-harm, a crisis, abuse or a medical emergency, respond with care, encourage them to contact local emergency services or a crisis line, and someone they trust, and keep it simple.`;

// ---------- tools (suggestions) ----------
export interface ToolDef { name: string; description: string; input_schema: Record<string, unknown> }

const str = (description: string) => ({ type: 'string', description });
/** Every tool that can act straight away has it (v1.31.0); kept short because it repeats in each tool. */
const asked = { type: 'boolean', description: 'true if their last message asked for exactly this (done now, with an Undo); false for your own idea (a card to confirm).' };
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false });

export const BUDDY_TOOLS: ToolDef[] = [
  {
    name: 'add_task',
    description: 'Add a task ("remind me to…" = a task due that day).',
    input_schema: obj({
      asked,
      title: str('Short task title, starting with a verb, e.g. "Call the dentist".'),
      due: str('Optional due date, YYYY-MM-DD. Leave out for no date.'),
      time: str('Optional HH:MM, if they said a time: the phone buzzes.'),
      repeat: str('Optional: "every Monday", "daily", "every 2 weeks".'),
      area: str('Optional: one of the user\'s life area names, exactly as in the snapshot.'),
      priority: { type: 'string', enum: ['high', 'normal', 'low'], description: 'Optional. Default normal.' },
      goal_id: str('Optional: id of the goal this task moves forward (g:… id from the snapshot, without the "g:").'),
      notes: str('Optional extra detail.'),
      waiting_on: str('Who they wait on.'),
      promised_to: str('Promised to whom.'),
      items: { type: 'array', items: { type: 'string' }, description: 'Checklist.' },
    }, ['asked', 'title']),
  },
  {
    name: 'update_task',
    description: 'Mark an open task done, or move it to another day or time.',
    input_schema: obj({
      asked,
      task_id: str('Task id from the snapshot (without the "t:").'),
      done: { type: 'boolean', description: 'true to mark it done.' },
      due: str('Or a new due date YYYY-MM-DD, or "none" to take the date off.'),
      time: str('New time, HH:MM, or "none".'),
      repeat: str('As in add_task, or "none".'),
      add_items: { type: 'array', items: { type: 'string' }, description: 'New checklist lines.' },
    }, ['asked', 'task_id']),
  },
  {
    name: 'log_spend',
    description: 'Log money spent, or received (income true), in Money.',
    input_schema: obj({
      asked,
      amount: str('As they wrote it, e.g. "85k", "12.50", "1.2jt".'),
      note: str('What for, e.g. "Lunch".'),
      income: { type: 'boolean', description: 'true if it came to them.' },
      category: str('Optional: one of SPEND CATEGORIES.'),
      date: str('Optional, for a past day: as they said it ("yesterday", "monday") or YYYY-MM-DD.'),
      split: str('Others, or ways.'),
      paid_by: str('Who paid.'),
    }, ['asked', 'amount']),
  },
  {
    name: 'start_focus',
    description: 'Start a focus timer (a deep work session).',
    input_schema: obj({
      asked,
      minutes: { type: 'integer', description: '5 to 180. Default 25.' },
      title: str('Optional: what on, e.g. "Report".'),
      task_id: str('Optional: the task (id without "t:").'),
    }, ['asked']),
  },
  {
    // One tool for both since v1.36.0 (the server takes at most 12 tools, and log_done needed a place). Always a card.
    name: 'add_goal_or_habit',
    description: 'Suggest a new goal (with its why and a few concrete steps) or a new daily habit to track. Always a card they confirm.',
    input_schema: obj({
      type: { type: 'string', enum: ['goal', 'habit'], description: 'goal: something to achieve, with steps. habit: a small thing to do every day.' },
      title: str('The goal, short and concrete; or the habit name, e.g. "10 min walk".'),
      why: str('Goals only, optional: why it matters to them, in their words where possible.'),
      area: str('Optional: one of the user\'s life area names.'),
      target_date: str('Goals only, optional: target date, YYYY-MM-DD.'),
      steps: { type: 'array', items: { type: 'string' }, description: 'Goals only, optional: 2 to 6 small steps.' },
    }, ['type', 'title']),
  },
  {
    name: 'set_big_three',
    description: 'Suggest the big three (the day\'s three most important things) for today or tomorrow. Replaces what is there.',
    input_schema: obj({
      day: { type: 'string', enum: ['today', 'tomorrow'] },
      items: { type: 'array', items: { type: 'string' }, description: '1 to 3 short items.' },
    }, ['day', 'items']),
  },
  {
    name: 'plan_blocks',
    description: 'Suggest time blocks for one day (a day plan, or time for a task or outcome). Shows them as a card; they are added only if the user taps "Block them". Fit them around the phone-calendar events and blocks already in the snapshot.',
    input_schema: obj({
      date: str('The day, YYYY-MM-DD.'),
      blocks: {
        type: 'array',
        description: '1 to 6 blocks, in time order.',
        items: obj({
          title: str('What, e.g. "Deep work: report" or the task\'s title.'),
          start: str('Start time, 24-hour HH:MM, e.g. "09:30".'),
          minutes: { type: 'integer', description: 'Length in minutes, 15 to 240.' },
          area: str('Optional: one of the user\'s life area names.'),
          focus: { type: 'boolean', description: 'Optional: true for a focus block (deep work).' },
        }, ['title', 'start', 'minutes']),
      },
    }, ['date', 'blocks']),
  },
  {
    name: 'save_note',
    description: 'Save a note to their notes inbox (with person: to People). decision true = a decision for their decision journal; decision_id + outcome = how one turned out. fact = a lasting fact about them.',
    input_schema: obj({
      asked,
      text: str('The note in their words (first line = title); a decision: what they decided; an outcome: what happened.'),
      area: str('Optional: one of the user\'s life area names.'),
      decision: { type: 'boolean', description: 'true for a decision they made.' },
      why: str('Decision, if said: why.'),
      expect: str('Decision, if said: what they expect.'),
      review: str('Decision, if said: when to look back ("in 6 months").'),
      decision_id: str('Outcome: c: id from DECISIONS.'),
      outcome: { type: 'string', enum: ['better', 'as_expected', 'worse'] },
      fact: { type: 'string', enum: ['remember', 'change', 'forget'] },
      fact_id: str('m: id (change, forget).'),
      person: str('Name, if about someone else.'),
      job: str('Their job.'),
      talked: { type: 'string', enum: ['call', 'message', 'meet', 'other'], description: 'If they discussed it.' },
    }, ['asked', 'text']),
  },
  {
    name: 'add_reading',
    description: 'Add a book, article, video or podcast to their reading list.',
    input_schema: obj({
      asked,
      title: str('The title.'),
      by: str('Optional: author or creator.'),
      kind: { type: 'string', enum: ['book', 'article', 'video', 'podcast', 'other'], description: 'Optional. Default book.' },
      url: str('Optional: a link, only if they gave one.'),
      area: str('Optional: one of the user\'s life area names.'),
    }, ['asked', 'title']),
  },
  {
    name: 'start_journal',
    description: 'Suggest a journal prompt. If they tap "Write it out", the journal opens with this prompt at the top.',
    input_schema: obj({ prompt: str('One open question, e.g. "What would make tomorrow feel lighter?"') }, ['prompt']),
  },
  {
    name: 'log_done',
    description: 'They did something they do every so often (haircut, oil change, vet): reset its days-since count, or start tracking it. Also renewal or expiry dates: "car insurance renews 3 March" (set due), "renewed the road tax" (no due).',
    input_schema: obj({
      asked,
      item: str('Name from DRIFT or RENEWALS (or its d:/r: id), else a short name ("Haircut", "Car insurance").'),
      date: str('"yesterday", a weekday, or YYYY-MM-DD. Leave out for today.'),
      due: str('Renewal or expiry only: when it next renews or expires ("3 March", "May 2029").'),
      every_days: { type: 'number', description: 'Only if they said how often: days (6 weeks = 42, yearly = 365).' },
    }, ['asked', 'item']),
  },
];

/**
 * Sorting one inbox note. Not among the chat's tools since v1.31.0 (the server takes at most 12 tools, and the chat needed room for
 * log_spend and start_focus); the Notes page's "Sort with Buddy" uses it. parseAction still reads it.
 */
export const FILE_NOTE_TOOL: ToolDef = {
  name: 'file_note',
  description: 'Suggest how to sort one note from their inbox (n:… id from the snapshot): turn it into a task, goal, journal entry, spark or reading-list item, or keep it as a note filed under a life area.',
  input_schema: obj({
    note_id: str('Note id from the snapshot (without the "n:").'),
    as: { type: 'string', enum: ['task', 'goal', 'journal', 'spark', 'reading', 'note'], description: 'What it becomes. "note" keeps it as a note, filed.' },
    title: str('Optional: a cleaner title for the task, goal, spark or reading item.'),
    area: str('Optional: one of the user\'s life area names.'),
    due: str('Optional, tasks only: due date YYYY-MM-DD.'),
  }, ['note_id', 'as']),
};

// ---------- online lookups (v1.24.0) ----------
/**
 * Unlike the other tools, look_up runs by itself (it only reads the web): the app sends the query (and nothing else)
 * to the "lookup" Edge Function (Claude web search, or Gemini + Google Search), then asks the same brain again with the result added.
 * Only offered when Settings → Buddy → Online lookups is on.
 */
export const LOOK_UP_TOOL: ToolDef = {
  name: 'look_up',
  description: 'Look up a current public fact on the web (news, weather, opening hours, prices, sports, events, recent facts). Runs right away without asking; you get the answer and its sources back, then reply. Only the query leaves the app.',
  input_schema: obj({
    query: str('A short, self-contained web search question, e.g. "Weather in Lisbon this weekend" or "When does the Louvre open on Sundays". Public facts only: never names of people they know, health, money, journal or other personal details.'),
  }, ['query']),
};

export const LOOKUP_RULES = `Looking things up: you have a look_up tool for current public facts you can't know from the snapshot or your training (news, weather, opening hours, prices, schedules, sports, recent events, facts you're unsure of). It runs straight away, no card; you get the answer and sources back, then reply in your own words (say where it came from in a few words; the app shows the links). Only the query leaves the app, to a web search service: write it as a generic public question, never with names of people they know, their health, money, journal or other personal details. Don't look up what you already know well, and at most 2 lookups per reply.`;

export const MAX_LOOKUPS = 2;

/** Buddy's tools for a chat: the suggestion tools, plus look_up when online lookups are on. */
export const buddyTools = (lookups: boolean): ToolDef[] => (lookups ? [...BUDDY_TOOLS, LOOK_UP_TOOL] : BUDDY_TOOLS);

/**
 * The free backup services get a short request (v1.25.0): their per-minute limits are small, and small models do better with
 * fewer tools. Only the everyday ones; lookups, time blocks, goals and the reading list wait for Claude or the local model.
 */
export const LEAN_TOOL_NAMES = ['add_task', 'update_task', 'log_spend', 'start_focus', 'set_big_three', 'save_note', 'log_done'];
export const leanTools = (tools: ToolDef[]): ToolDef[] => tools.filter((t) => LEAN_TOOL_NAMES.includes(t.name));
/** Added to Buddy's personality when a backup brain answers, so it doesn't promise what it can't do. */
export const LEAN_NOTE = `A small backup brain is answering right now, with a shorter snapshot (no money, health, notes or time plan, no journal text, and only the people they just named) and only these tools: add a task (with a time, their phone reminds them), finish or move a task, log a spend, a split bill ("split 300k with Sam") or money coming in, start a focus timer, set the big three, save a note, keep something about a person (their job, what the two of them talked about: save_note with person), log a decision or how one turned out, remember a lasting fact about them (all save_note), mark something they do every so often as done, or set or renew a renewal or expiry date (log_done). If they ask whether they can afford something, tell them to ask "can I afford <thing> for <price>?": the app answers that itself. If they ask for something else, say plainly that it needs your usual brain and offer to do it later. Keep replies short.`;

/** The query of a look_up call: one line, at most 200 characters, or null if there's none. */
export function lookupQuery(input: unknown): string | null {
  const q = (input as { query?: unknown } | null)?.query;
  if (typeof q !== 'string') return null;
  const one = q.replace(/\s+/g, ' ').trim();
  if (!one) return null;
  return one.length > 200 ? one.slice(0, 200).replace(/\s+\S*$/, '').trim() || one.slice(0, 200) : one;
}

export interface LookupSource { title: string; url: string }
/** A lookup Buddy made for a reply: shown as "Looked up: …" with its sources, and remembered in the chat history. */
export interface LookupDone { query: string; answer?: string; sources?: LookupSource[]; error?: string }

/** The result(s) as a user-side message for the next round (works for Claude and local models alike). */
export function lookupResultMessage(done: LookupDone[]): string {
  const parts = done.map((d) => d.error
    ? `[Lookup for "${d.query}" failed: ${d.error}]`
    : `[Lookup result for "${d.query}"]\n${d.answer}${d.sources?.length ? `\nSources: ${d.sources.map((s) => s.title).join(', ')}` : ''}`);
  return `${parts.join('\n\n')}\n\n(This is the app, not the user: these are the results of your lookups. Now answer the user's last message. If a lookup failed, answer as best you can and say you couldn't check online.)`;
}

/** Same tools in the OpenAI-compatible shape local models (Ollama, LM Studio) understand. */
export const openAiTools = (tools: ToolDef[] = BUDDY_TOOLS) =>
  tools.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }));

// ---------- actions ----------
export type BuddyAction =
  | { kind: 'add_task'; title: string; due: string | null; areaId: string | null; priority: 1 | 2 | 3; goalId: string | null; notes: string | null; /** v1.44.0: "HH:MM", the phone buzzes then */ time?: string; /** v1.48.0 */ repeat?: Repeat; /** v1.61.0 */ waitingOn?: string; /** v1.67.0 */ promisedTo?: string; items?: string[] }
  /** Lines added to a task's checklist (v1.61.0), through update_task */
  | { kind: 'add_items'; taskId: string; items: string[] }
  | { kind: 'complete_task'; taskId: string }
  /** time (v1.44.0): a new one, null = taken off, missing = left as it is */
  /** once (v1.48.0): a repeating task moved for this round only */
  | { kind: 'move_task'; taskId: string; due: string | null; time?: string | null; once?: boolean }
  /** Make a task come round, or stop it (null) */
  | { kind: 'repeat_task'; taskId: string; repeat: Repeat | null; due: string | null; time?: string | null }
  | { kind: 'add_goal'; title: string; why: string | null; areaId: string | null; target: string | null; steps: string[] }
  | { kind: 'add_habit'; name: string; areaId: string | null }
  | { kind: 'set_big_three'; day: 'today' | 'tomorrow'; items: string[] }
  | { kind: 'plan_blocks'; date: string; blocks: BlockIdea[] }
  | { kind: 'start_journal'; prompt: string }
  /** driftId (v1.39.0): a drift item the spend clearly is ("haircut" → Haircut); logging it resets that item too */
  /** split (v1.49.0): a shared bill; `amount` is then their share only */
  | { kind: 'log_spend'; amount: number; note: string; categoryId: string; date: string; driftId?: string | null; split?: SpendSplit | null; /** Paid in another currency (v1.80.0) */ abroad?: Paid | null }
  /** A split paid back (v1.49.0), through log_spend: no new money is logged, the debt is just closed */
  | { kind: 'split_paid'; debts: Debt[]; total: number; on: string }
  /** Money that came in (v1.43.0), through log_spend with `income`, or when their words say it */
  | { kind: 'log_income'; amount: number; note: string; date: string }
  | { kind: 'start_focus'; mins: number; title: string | null; taskId: string | null }
  | { kind: 'save_note'; text: string; areaId: string | null }
  | { kind: 'file_note'; noteId: string; as: FileAs; title: string | null; areaId: string | null; due: string | null }
  | { kind: 'add_reading'; title: string; by: string | null; readKind: ReadKind; url: string | null; areaId: string | null; /** v1.68.1: the link was there already, so nothing was added */ already?: string }
  /** Drift (v1.36.0): driftId null = a new item called `name` */
  | { kind: 'log_done'; driftId: string | null; name: string; date: string; everyDays: number | null }
  /**
   * Renewals (v1.38.0), through log_done: set a date (due from chat) or renew one (renewedOn). assetId null = a new thing called
   * `thing`; dateId null = a new date on it called `label`.
   */
  /** Decision journal (v1.40.0), through save_note: a new decision, with a day to look back (null = none) */
  | { kind: 'decision'; title: string; why: string | null; expect: string | null; date: string; reviewOn: string | null; areaId: string | null }
  /**
   * Buddy's memory (v1.45.0), through save_note with `fact`. factId: the fact changed or forgotten (null = a new one). `private`:
   * its words never go into the chat history of an AI other than the local model.
   */
  | { kind: 'remember'; factId: string | null; text: string; was: string | null; private?: boolean }
  | { kind: 'forget'; factId: string; text: string; private?: boolean }
  /**
   * About someone (v1.59.0), through save_note with `person`, kept in People. personId null = a new person. `talked`: the note
   * is a catch-up on `date`, else it joins their notes. `unsure`: several people share the name, so it waits on a card.
   */
  | { kind: 'person'; personId: string | null; name: string; job: string | null; note: string | null; talked: CatchUp['kind'] | null; date: string; unsure?: boolean }
  /** How a decision turned out (v1.40.0), through save_note with decision_id + outcome */
  /** Snap anything (v1.72.0): a trip read off a booking */
  | { kind: 'add_trip'; name: string; from: string; to: string; notes?: string | null }
  /** An experiment to run (v1.72.0), and one more use of something whose cost per use is tracked. Both are made by the app. */
  | { kind: 'experiment'; name: string; days: number; start: string }
  | { kind: 'used'; gearId: string; name: string; date: string }
  | { kind: 'decision_review'; decisionId: string; title: string; outcome: DecisionOutcome; note: string | null; on: string }
  | { kind: 'renewal'; assetId: string | null; dateId: string | null; thing: string; label: string; assetKind: AssetKind; due: string; was: string | null; renewedOn: string | null; everyMonths: number | null };

export type FileAs = 'task' | 'goal' | 'journal' | 'spark' | 'reading' | 'note';
const FILE_AS: FileAs[] = ['task', 'goal', 'journal', 'spark', 'reading', 'note'];

export interface ActionData {
  areas: Pick<Area, 'id' | 'name'>[];
  tasks: (Pick<Task, 'id' | 'done'> & Partial<Pick<Task, 'due' | 'time' | 'repeat'>>)[];
  goals: Pick<Goal, 'id'>[];
  /** Notes (Second brain); only unfiled ones can be sorted */
  notes?: Pick<Note, 'id' | 'filed' | 'deleted'>[];
  /** Money's spend categories (log_spend); the default ones when missing */
  categories?: { id: string; name: string }[];
  /** YYYY-MM-DD: a spend can't be logged in the future */
  today?: string;
  /** Splits not paid back yet (v1.49.0), and the currency shares are worked out in */
  debts?: Debt[];
  currency?: string | null;
  /** Drift items (log_done): an existing one by d:id or by name, else a new one */
  drift?: Pick<Drift, 'id' | 'name' | 'deleted'>[];
  /** Renewals (v1.38.0, through log_done): things with dates that come round */
  assets?: Asset[];
  /** Decision journal (v1.40.0, through save_note) */
  decisions?: Pick<Decision, 'id' | 'title' | 'deleted' | 'review'>[];
  /** What Buddy remembers (v1.45.0, through save_note) */
  facts?: Fact[];
  /** People (v1.59.0, through save_note with `person`) */
  people?: Person[];
  /** The user's last message (v1.31.1): a spend with no date, from "…for lunch on Monday", takes the day they named. */
  said?: string;
  /** Minutes after midnight (v1.44.0): "at 8" with 8:00 gone, "in 20 minutes" */
  now?: number;
  /** "Remind me … Friday" with no time buzzes at this time ("09:00") */
  remindAt?: string;
}

/** The one day named in a message ("yesterday", "monday"), or null when there's none or more than one. */
export function dayWordIn(text: string | undefined): string | null {
  const found = new Set((text ?? '').toLowerCase().match(/\b(yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g) ?? []);
  return found.size === 1 ? [...found][0] : null;
}

/**
 * One reset per drift item per message (v1.39.0): a spend leaves its drift item alone when the same message also marks that item
 * done (log_done) or an earlier spend already resets it ("70k on haircut, 20k haircut tip" resets Haircut once).
 */
export function linkSpendsToDrift(actions: BuddyAction[]): BuddyAction[] {
  const taken = new Set(actions.flatMap((a) => (a.kind === 'log_done' && a.driftId ? [a.driftId] : [])));
  return actions.map((a) => {
    if (a.kind !== 'log_spend' || !a.driftId) return a;
    if (taken.has(a.driftId)) { const { driftId: _, ...rest } = a; return rest; }
    taken.add(a.driftId);
    return a;
  });
}

/** What was paid there goes with each spend that came from a converted amount (v1.80.0), whichever brain answered. */
export function linkAbroad(actions: BuddyAction[], there: Pick<Converted, 'paid'>): BuddyAction[] {
  if (!there.paid.length) return actions;
  return actions.map((a) => {
    const abroad = a.kind === 'log_spend' ? paidThere(there, a.split?.total ?? a.amount) : null;
    return abroad ? { ...a, abroad } as BuddyAction : a;
  });
}

/** The tools that can act straight away when the user asked for exactly that (v1.31.0); the rest always wait for a tap. */
export const ACTS_NOW = ['add_task', 'update_task', 'log_spend', 'start_focus', 'save_note', 'add_reading', 'log_done'];
/** At most this many changes happen by themselves per reply (the rest become cards). */
export const MAX_ACTS = 6;
/** True when the model says the user asked for exactly this, for a tool that may act right away. */
export const actsNow = (name: string, input: unknown) =>
  ACTS_NOW.includes(name) && (input as { asked?: unknown } | null)?.asked === true;
/**
 * Cloudflare's model sometimes writes yes and no as text ("true"), seen live 2026-12-26. Read as meant when working out what the
 * change is, so "trash is done" isn't dropped; but only a real true lets it happen without a tap (actsNow above).
 */
function isTrue(v: unknown): boolean { return v === true || (typeof v === 'string' && v.trim().toLowerCase() === 'true'); }

// ---------- one thing per turn (v1.35.7) ----------
// Small models (gpt-oss on Groq or LM Studio) make one tool call per reply even when a message asks for three ("30k on
// coffee, 46k on lunch and 30k on dinner"), so only the first got logged. After a reply that did something they asked for,
// Buddy is asked again with what's done so far, and picks up the rest, one round at a time. Claude makes all its calls at
// once, so it isn't asked again (each round would cost money and time).

/** At most this many extra rounds per message (one call each from a small model, so up to MAX_ACTS things in total). */
export const MAX_FOLLOW_UPS = MAX_ACTS - 1;

/** The user-side note that asks for the rest. Plain text, so every brain and the free services' function take it. */
export const FOLLOW_UP_NOTE = '[Note from the app, not from them: the calls above are done. Read their last message again. If it asked for more than that (another spend, task, note…), make one call for each thing still missing now, with asked set to true, and repeat none of the ones done above. If nothing is missing, call no tool and just reply in a few words.]';

/**
 * The same note, naming the spends their message still has unlogged (v1.35.9: the local model, asked again in general
 * words, said "those are all logged!" with the toll fees still missing).
 */
export function followUpNote(missing: { amount: number; note: string; income?: boolean }[]): string {
  if (!missing.length) return FOLLOW_UP_NOTE;
  const list = missing.map((m) => `${m.amount} for "${m.note}"${m.income ? ' (money in: income true)' : ''}`).join(', ');
  return `${FOLLOW_UP_NOTE.slice(0, -1)} Still not logged from their message: ${list}. Make one log_spend call for each of these now.]`;
}

/** Two calls for the same thing: same tool, same input (case, spacing and "30k" vs "30000" aside), `asked` left out. */
export function callKey(name: string, input: unknown): string {
  const i = (input && typeof input === 'object' ? { ...(input as Record<string, unknown>) } : {}) as Record<string, unknown>;
  delete i.asked;
  if (name === 'log_spend') i.amount = spendAmount(i.amount) ?? i.amount;
  const norm = Object.keys(i).sort().map((k) => `${k}=${String(i[k] ?? '').replace(/\s+/g, ' ').trim().toLowerCase()}`).join('|');
  return `${name}:${norm}`;
}

/**
 * The calls in a new round that weren't made in an earlier one (a model asked again may repeat what's done). Within one
 * round repeats stay: "two coffees, 30k each" is two calls on purpose.
 */
export function freshCalls<C extends { name: string; input: unknown }>(calls: C[], seen: Set<string>): C[] {
  const out = calls.filter((c) => !seen.has(callKey(c.name, c.input)));
  for (const c of out) seen.add(callKey(c.name, c.input));
  return out;
}

const AMOUNT_RE = /(?:rp\.?\s?)?\d[\d.,]*(?:\s?(?:k|rb|jt|m)\b)?/gi;

/** An amount from a model: a number, or text like "85k", "Rp85.000", and (v1.35.9) "40,000 rupiah" or "40k toll". */
export const spendAmount = (v: unknown): number | null => {
  if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  if (typeof v !== 'string') return null;
  const direct = parseAmount(v.replace(/[.,]$/, ''));
  if (direct !== null) return direct;
  const first = v.match(new RegExp(AMOUNT_RE.source, 'i'))?.[0];
  return first ? parseAmount(first.replace(/\s/g, '').replace(/[.,]$/, '')) : null;
};

/** Every amount written in a message ("30k", "46,000", "Rp85.000", "1.2 jt"), in order, repeats kept. */
export function amountsIn(text: string | undefined): number[] {
  const out: number[] = [];
  for (const m of (text ?? '').matchAll(AMOUNT_RE)) {
    const n = spendAmount(m[0].replace(/\s/g, ''));
    if (n !== null) out.push(n);
  }
  return out;
}

const NOTE_END = /\s*(?=[,;!?]|\.(?:\s|$)|\b(?:and|then|dan|terus|also)\b|$)/i;
const tidyNote = (s: string) =>
  s.replace(/^(?:a|an|the|some|my|our)\s+/i, '')
    .replace(/\s+(?:(?:on|last|this)\s+)?(?:today|tonight|yesterday|this morning|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i, '')
    .replace(/\s+/g, ' ').trim().slice(0, 120);

const CLAUSE_END = /[;!?]|,(?!\d)|\.(?=\s|$)|\b(?:and|then|but|also|dan|terus|tapi|lalu)\b/gi;
const SENTENCE_END = /[!?]|\.(?=\s|$)/g;

/** The stretch of `t` around position `at`, between two breaks, and the stretch before it. */
function around(t: string, at: number, breaks: RegExp): { here: string; before: string } {
  let start = 0;
  let prev = 0;
  let stop = t.length;
  for (const m of t.matchAll(breaks)) {
    const i = m.index ?? 0;
    if (i < at) { prev = start; start = i + m[0].length; } else { stop = i; break; }
  }
  return { here: t.slice(start, stop), before: t.slice(prev, start) };
}

/** Did the money at this spot come in or go out, going by their words? null when they don't say. */
function directionAt(t: string, m: RegExpMatchArray): { way: 'in' | 'out' | null; words: string } {
  const c = around(t, m.index ?? 0, CLAUSE_END);
  // "Refund from Tokopedia, 50k": a bare amount takes the words just before it.
  const bare = !/[a-z]{3,}/i.test(c.here.replace(m[0], '').replace(/\b(rupiah|idr|dollars?|usd)\b/gi, ''));
  const words = bare ? `${c.before} ${c.here}`.trim() : c.here;
  return { way: readsAsIncome(words) ? 'in' : SPEND_VERB.test(words) ? 'out' : null, words };
}

/** A short name for money that came in: "Salary", "Refund", "From Mom", "Sold old phone". */
function incomeNote(words: string): string {
  if (/\b(salary|gaji(an)?)\b/i.test(words)) return 'Salary';
  if (/\brefund/i.test(words)) return 'Refund';
  if (/\bcashback\b/i.test(words)) return 'Cashback';
  if (/\bbonus\b/i.test(words)) return 'Bonus';
  if (/\breimburse/i.test(words)) return 'Reimbursement';
  if (/\b(got|getting|was|been) paid\b/i.test(words)) return 'Pay';
  const clean = words.replace(new RegExp(AMOUNT_RE.source, 'gi'), ' ').replace(/\s+/g, ' ').trim();
  const sold = clean.match(/\bsold\s+(?:(?:my|the|a|an|some)\s+)?(.+?)(?:\s+(?:for|at|to)\b|$)/i)?.[1];
  if (sold) return tidyNote(`Sold ${sold}`);
  const from = clean.match(/\bfrom\s+(?:(?:my|the|a|an)\s+)?(.+?)(?:\s+(?:for|today|yesterday|on)\b|$)/i)?.[1]
    ?? clean.match(/^(?:and\s+)?(?:my\s+)?([a-z]+)\s+(?:just\s+)?(?:gave|sent|paid|transferred)\s+me\b/i)?.[1];
  if (from && !/^(i|he|she|they|it)$/i.test(from)) return tidyNote(`From ${from[0].toUpperCase()}${from.slice(1)}`);
  const what = clean.match(/\bfor\s+(.+)$/i)?.[1];
  const t = what ? tidyNote(what) : '';
  return t ? t[0].toUpperCase() + t.slice(1) : 'Money in';
}

/**
 * The money written in a message, read without a model (v1.35.9): spends ("30k on coffee", "paid parking 10k") and, since
 * v1.43.0, money coming in ("got paid 8jt", "50k refund"). A spend needs "on / for …" after the amount or "spent / paid /
 * bought" before it, so a model number like "USB 3.0" or "I have 40k left" isn't one.
 */
export function entriesIn(text: string | undefined): { amount: number; note: string; income?: true }[] {
  const t = text ?? '';
  const out: { amount: number; note: string; income?: true }[] = [];
  for (const m of t.matchAll(AMOUNT_RE)) {
    const amount = spendAmount(m[0].replace(/\s/g, ''));
    if (amount === null) continue;
    // Only what already happened: not "should I spend 200k on a keyboard?" or "I'll pay 50k for parking tomorrow".
    const at = m.index ?? 0;
    const s = around(t, at, SENTENCE_END);
    const sentence = s.here;
    const stop = t.slice(at).search(/[.!?](?:\s|$)/);
    if (stop >= 0 && t[at + stop] === '?') continue;
    if (/\b(should|would|could|might|will|i'll|i’ll|want|wanna|going to|gonna|plan|planning|budget|tomorrow|next|mau|akan|rencana|besok)\b/i.test(sentence)) continue;
    const dir = directionAt(t, m);
    if (dir.way === 'in') { out.push({ amount, note: incomeNote(dir.words), income: true }); continue; }
    const after = t.slice(at + m[0].length);
    const a = after.match(new RegExp(`^\\s*(?:rupiah|idr|dollars?|bucks|usd|euros?)?\\s*(?:on|for|at|untuk|buat)\\s+(.+?)${NOTE_END.source}`, 'i'));
    let note = a ? tidyNote(a[1]) : '';
    if (!note) {
      const clause = t.slice(0, m.index ?? 0).split(/[,;!?]|\.\s|\b(?:and|dan|then)\b/i).pop() ?? '';
      const b = clause.match(/\b(?:spent|spend|paid|pay|bought|buy|beli|bayar)\b\s+(.*?)\s*(?:for|:|=)?\s*$/i);
      note = b ? tidyNote(b[1]) : '';
    }
    if (/[a-z]/i.test(note)) out.push({ amount, note });
  }
  return out;
}

/** Only the spends of {@link entriesIn}. */
export const spendsIn = (text: string | undefined): { amount: number; note: string }[] => entriesIn(text).filter((e) => !e.income);

/**
 * Whether a log_spend call is really money coming in. Their words decide, on every route (a small model may leave
 * `income` off a refund, or set it on a spend); the model's flag counts only when the words don't say.
 */
export function cameIn(amount: number, flag: unknown, said: string | undefined): boolean {
  const ways = new Set<'in' | 'out'>();
  for (const m of (said ?? '').matchAll(AMOUNT_RE)) {
    if (spendAmount(m[0].replace(/\s/g, '')) !== amount) continue;
    const way = directionAt(said!, m).way;
    if (way) ways.add(way);
  }
  if (ways.size === 1) return ways.has('in');
  return flag === true || flag === 'true';
}

// ---------- split bills (v1.49.0) ----------

/** The whole bill the split is about: the only amount in the message, else the one nearest the word "split". */
export function splitTotal(said: string, split: SplitSaid): number | null {
  const amounts = amountsIn(split.rest);
  if (amounts.length < 2) return amounts[0] ?? null;
  let best: { n: number; far: number } | null = null;
  for (const m of said.matchAll(AMOUNT_RE)) {
    const n = spendAmount(m[0].replace(/\s/g, ''));
    const far = Math.abs((m.index ?? 0) - split.at);
    if (n !== null && amounts.includes(n) && (!best || far < best.far)) best = { n, far };
  }
  return best?.n ?? null;
}

/** The others and the payer from a model's `split` / `paid_by`, for wording the app's own reader doesn't know. */
function splitFromModel(i: Record<string, unknown>): { names: string[]; by: string | null } | null {
  const raw = typeof i.split === 'number' ? String(i.split) : clean(i.split, 200);
  if (!raw) return null;
  const by = clean(i.paid_by, 40);
  const payer = by && !/^(me|i|myself)$/i.test(by) ? by : null;
  if (/^\d{1,2}$/.test(raw)) {
    const others = Math.min(Number(raw) - 1, 19);
    if (others < 1) return null;
    const names = Array.from({ length: others }, (_, k) => (others === 1 ? 'Friend' : `Friend ${k + 1}`));
    if (payer) names[0] = payer;
    return { names, by: payer };
  }
  const names = raw.split(/\s*(?:,|&|\band\b|\bdan\b)\s*/i).map((n) => n.trim().slice(0, 40)).filter((n) => n && !/^(me|i|myself)$/i.test(n)).slice(0, 19);
  if (payer && !names.some((n) => n.toLowerCase() === payer.toLowerCase())) names.unshift(payer);
  return names.length ? { names, by: payer } : null;
}

/**
 * One spend per shared bill, with the whole bill as its amount, and one "paid back" per message. A model that logged each
 * person's part, or only their own share, is put right before anything else counts the amounts.
 */
export function tidySplitCalls<C extends { name: string; input: unknown }>(calls: C[], said: string | undefined, debts: Debt[] = []): C[] {
  const amounts = amountsIn(said);
  const back = paidBack(said, debts, amounts);
  const split = back ? null : splitSaid(said);
  const total = split ? splitTotal(said!, split) : null;
  if (!back && total === null) return calls;
  const amountOf = (c: C) => spendAmount((c.input as { amount?: unknown } | null)?.amount);
  const spends = calls.filter((c) => c.name === 'log_spend');
  const main = back ? spends[0] : spends.find((c) => amountOf(c) === total) ?? (amountsIn(split!.rest).length === 1 ? spends[0] : undefined);
  if (!main) return calls;
  return calls.flatMap((c) => {
    if (c === main) return [{ ...c, input: { ...(c.input as object), amount: back ? back.total : total, ...(back ? { income: !back.debts[0].mine } : {}) } }];
    // Another spend stands only when the message names its amount too.
    if (c.name === 'log_spend' && (back || !amounts.includes(amountOf(c) ?? NaN) || amountOf(c) === total)) return [];
    return [c];
  });
}

/** A split or a pay-back the model answered with words only: done as they said it. */
export function leftoverSplitCalls(said: string | undefined, done: { name: string; input: unknown }[], debts: Debt[] = []): RawCall[] {
  const logged = done.filter((c) => c.name === 'log_spend').map((c) => spendAmount((c.input as { amount?: unknown } | null)?.amount));
  const back = paidBack(said, debts, amountsIn(said));
  if (back) return logged.length ? [] : [{ id: '', name: 'log_spend', input: { asked: true, amount: back.total, income: !back.debts[0].mine } }];
  const split = splitSaid(said);
  const total = split ? splitTotal(said!, split) : null;
  if (total === null || logged.includes(total)) return [];
  const note = splitNote(split!.rest.replace(new RegExp(AMOUNT_RE.source, 'gi'), ' '));
  return [{ id: '', name: 'log_spend', input: { asked: true, amount: total, note } }];
}

/** The money written in their message that no log_spend call covers yet (same amount; each logged one covers one). */
export function missingSpends(said: string | undefined, done: { name: string; input: unknown }[]): { amount: number; note: string; income?: true }[] {
  const logged = new Map<number, number>();
  for (const c of done) {
    const n = c.name === 'log_spend' ? spendAmount((c.input as { amount?: unknown } | null)?.amount) : null;
    if (n !== null) logged.set(n, (logged.get(n) ?? 0) + 1);
  }
  return entriesIn(said).filter((s) => {
    const left = logged.get(s.amount) ?? 0;
    if (left) { logged.set(s.amount, left - 1); return false; }
    return true;
  });
}

/**
 * The last word on several spends (v1.35.9): after a small model has been asked again, any spend still missing from their
 * message is logged as written, so "75k on an adapter… also 40k on toll fees" never loses the toll. Only when a spend was
 * already logged from this message (so it's about spending), and never past MAX_ACTS.
 */
export function leftoverSpendCalls(said: string | undefined, done: { name: string; input: unknown }[], replied = ''): { id: string; name: string; input: Record<string, unknown> }[] {
  if (!aboutSpending(said, done, replied)) return [];
  const room = MAX_ACTS - done.filter((c) => actsNow(c.name, c.input)).length;
  return missingSpends(said, done).slice(0, Math.max(0, room)).map((s) => ({ id: '', name: 'log_spend', input: { asked: true, amount: s.amount, note: s.note, ...(s.income ? { income: true } : {}) } }));
}

/** "Spent", "paid", "bought", "habis", "bayar", "beli"…: their message says money already went out (v1.38.2). */
const SPENT_RE = /\b(spent|paid|bought|tipped|topped up|habis|bayar|bayarin|beli|belanja|keluar)\b/i;

/** Their message says money already came in (v1.43.0). */
const RECEIVED_RE = /\b((got|was|were|been) paid|paid me|gave me|sent me|transferred me|received|earned|sold|got (a |my |the )?(refund|salary|bonus|cashback)|(salary|gaji|refund|bonus) (came in|landed|masuk)|uang masuk|terima|diterima)\b/i;

/**
 * Is this message about money they spent, so the spends it names can be logged as written? (v1.38.2) Yes when a spend from
 * it was already logged (v1.35.9's rule), when it says "spent / paid / bought…", or when the reply claims it logged
 * something (Cloudflare said "Logged." with no tool call at all, so the 100k flazz top-up never reached Money).
 */
export function aboutSpending(said: string | undefined, done: { name: string; input: unknown }[], replied = ''): boolean {
  if (done.some((c) => c.name === 'log_spend' && actsNow(c.name, c.input))) return true;
  // "Log a decision: bought a car instead of leasing for 300jt" (v1.40.0) is a decision, not a spend to log, unless the
  // model logged one from it.
  if (aboutDecision(said)) return false;
  // "Remember I pay 2jt rent on the 1st" (v1.45.0) is a fact, not money that went out today.
  if (factSaid(said) && !withoutFact(said)) return false;
  // "Talked to Sam about what I paid for the car" (v1.59.0) is a note about Sam, not money that went out today.
  const chat = personSaid(said);
  if (chat?.talked && !SPENT_RE.test((said ?? '').replace(chat.note ?? '', ''))) return false;
  if (SPENT_RE.test(said ?? '') || RECEIVED_RE.test(said ?? '')) return true;
  return /\[Did log_spend|\blogged\b|\bcatat|\btercatat/i.test(replied);
}

/**
 * A later round's spends must be in their message, and not more often than it says them: with "30k on coffee, 46k on lunch
 * and 30k on dinner" there's room for two spends of 30k and one of 46k in all rounds together. This stops a small model
 * asked again from logging coffee twice, or a spend nobody mentioned. Other calls pass (repeats are caught by freshCalls).
 */
export function spendsInMessage<C extends { name: string; input: unknown }>(calls: C[], before: { name: string; input: unknown }[], said: string | undefined): C[] {
  const left = new Map<number, number>();
  for (const n of amountsIn(said)) left.set(n, (left.get(n) ?? 0) + 1);
  for (const c of before) {
    const n = c.name === 'log_spend' ? spendAmount((c.input as { amount?: unknown } | null)?.amount) : null;
    if (n !== null && left.get(n)) left.set(n, left.get(n)! - 1);
  }
  return calls.filter((c) => {
    if (c.name !== 'log_spend') return true;
    const n = spendAmount((c.input as { amount?: unknown } | null)?.amount);
    if (n === null || !left.get(n)) return false;
    left.set(n, left.get(n)! - 1);
    return true;
  });
}

/** Ask again for the rest? Only after a round that did something they asked for, from a brain that makes one call at a time. */
export const wantsFollowUp = (calls: { name: string; input: unknown }[], via: string | undefined, rounds: number): boolean =>
  via !== 'claude' && rounds < MAX_FOLLOW_UPS && calls.some((c) => actsNow(c.name, c.input));

/**
 * Everything Buddy does for one message (v1.38.2: moved out of the chat screen so it can be tested for every route). A
 * small model makes one call per reply, so after a round that did something they asked for it's asked again with what's
 * done, until nothing new comes back; then any spend from their message that's still missing is logged as they wrote it.
 * The same steps run whoever answered: local model, Groq, Cloudflare, OpenRouter or Claude (Claude isn't asked again,
 * because it makes all its calls at once, but it gets the leftover step). The words are the last round's that said
 * something new, with the app's own notes taken out.
 */
export async function gatherCalls<C extends RawCall>(
  first: { text: string; calls: C[]; via?: string },
  said: string | undefined,
  history: ApiMessage[],
  askAgain: (messages: ApiMessage[]) => Promise<{ text: string; calls: C[] }>,
  /** Whether a call will really become a card (parseAction): a spend call that won't doesn't cover its amount. */
  valid: (c: RawCall) => boolean = () => true,
  /** Splits not paid back yet (v1.49.0) */
  debts: Debt[] = [],
  /** People (v1.59.0), so a name in the message is known whatever its capitals */
  people: Person[] = [],
): Promise<{ calls: RawCall[]; text: string }> {
  const seen = new Set<string>();
  // A fact to remember that names an amount isn't money to log (v1.45.0): spends come from the rest of the message.
  const whole = said;
  const isFact = !!factSaid(said);
  if (isFact) said = withoutFact(said);
  const real = <T extends RawCall>(cs: T[]) => (isFact ? cs.filter((c) => c.name !== 'log_spend' || amountsIn(said).includes(spendAmount((c.input as { amount?: unknown } | null)?.amount) ?? NaN)) : cs);
  let calls: RawCall[] = freshCalls(tidySplitCalls<RawCall>(real(first.calls), said, debts), seen);
  let round: RawCall[] = calls;
  let words = stripAppNotes(first.text);
  let replied = first.text;
  for (let rounds = 0; wantsFollowUp(round, first.via, rounds) && calls.filter((c) => actsNow(c.name, c.input)).length < MAX_ACTS; rounds++) {
    const asked: ApiMessage[] = [...history, { role: 'assistant', content: roundNote(stripAppNotes(first.text), calls) }, { role: 'user', content: followUpNote(missingSpends(said, calls)) }];
    let more: { text: string; calls: C[] };
    try { more = await askAgain(asked); } catch { break; }
    replied += `\n${more.text}`;
    const offered = more.calls.filter((c) => c.name !== 'look_up');
    // A bill already split (or paid back) isn't logged again by a later round.
    const whole2 = splitSaid(said) || paidBack(said, debts, amountsIn(said));
    const fresh = whole2 && calls.some((c) => c.name === 'log_spend') && amountsIn(said).length < 2 ? offered.filter((c) => c.name !== 'log_spend') : offered;
    round = freshCalls(spendsInMessage(fresh, calls, said), seen);
    // Its words count when it did something new, or simply answered; not when everything it tried was a repeat.
    const said2 = stripAppNotes(more.text);
    if (said2 && (round.length || !offered.length)) words = said2;
    if (!round.length) break;
    calls = [...calls, ...round];
  }
  calls = [...calls, ...freshCalls(leftoverSplitCalls(said, calls.filter(valid), debts), seen)];
  // With one amount and it's a shared bill or a pay-back, there's nothing else to log from it.
  if (!((splitSaid(said) || paidBack(said, debts, amountsIn(said))) && amountsIn(splitSaid(said)?.rest ?? said).length < 2)) calls = [...calls, ...freshCalls(leftoverSpendCalls(said, calls.filter(valid), replied), seen)];
  calls = [...calls, ...freshCalls(leftoverWaitingCalls(whole, calls.filter(valid)), seen)];
  calls = [...calls, ...freshCalls(leftoverPromiseCalls(whole, calls.filter(valid)), seen)];
  const aboutSomeone = leftoverPersonCalls(whole, calls.filter(valid), people);
  calls = [...calls, ...freshCalls(aboutSomeone, seen)];
  // "Remember that Sam works at Acme" is about Sam: it goes to People, not also into what Buddy knows about them.
  if (!personSaid(whole, people)) calls = [...calls, ...freshCalls(leftoverFactCalls(whole, calls.filter(valid)), seen)];
  return { calls, text: words };
}

/** What the assistant did in a round, as the history the next round reads ("[Did log_spend {…}]"). */
export function roundNote(text: string, calls: { name: string; input: unknown }[]): string {
  const did = calls.map((c) => {
    const i = (c.input && typeof c.input === 'object' ? { ...(c.input as Record<string, unknown>) } : {}) as Record<string, unknown>;
    delete i.asked;
    return `[Did ${c.name} ${JSON.stringify(i)}]`;
  });
  return [text.trim(), ...did].filter(Boolean).join('\n') || '[Did nothing]';
}

// ---------- the app's own notes (v1.38.2) ----------
// The chat history shows a model what happened as bracketed notes ("[Did log_spend {…}: done right away, as they asked]").
// Cloudflare's Llama copied one into its answer as text, so the user saw it, and nothing was logged. These are taken out of
// every reply, whichever brain wrote it, and out of the history too, so a leaked one doesn't teach the next reply.
const NOTE_START = /\[(?:Did\b|Suggested\b|Looked up\b|look_up\b|Note from the app\b)/g;

/** The reply's text without any app note a model wrote into it ("[Did …]", "[Suggested …]", "[Note from the app …]"). */
export function stripAppNotes(text: string): string {
  if (!text || !text.includes('[')) return text;
  let out = '';
  let from = 0;
  for (const m of text.matchAll(NOTE_START)) {
    const at = m.index ?? 0;
    if (at < from) continue;
    // Find the bracket that closes this one, skipping brackets inside JSON strings; a note that never closes runs to the end.
    let depth = 0;
    let inStr = false;
    let end = text.length;
    for (let i = at; i < text.length; i++) {
      const ch = text[i];
      if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '[') depth++;
      else if (ch === ']' && --depth === 0) { end = i + 1; break; }
    }
    out += text.slice(from, at);
    from = end;
  }
  out += text.slice(from);
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/ {2,}/g, ' ').trim();
}

/** A spend category from the note when the model gave none: a few everyday words (English and Indonesian). */
const SPEND_WORDS: [RegExp, string][] = [
  [/\b(lunch|dinner|breakfast|brunch|coffee|kopi|makan|meal|snack|food|drinks?|cafe|restaurant|gofood|grabfood)\b/i, 'food'],
  [/\b(groceries|grocery|supermarket|market|pasar|indomaret|alfamart)\b/i, 'groceries'],
  [/\b(taxi|grab|gojek|gocar|uber|bus|train|krl|mrt|fuel|petrol|gas|bensin|parking|parkir|toll|tol|flight)\b/i, 'transport'],
  // Gadgets before bills, so a "phone charger" is shopping and not the phone bill (v1.35.9: an adapter came out as food).
  [/\b(adapters?|cables?|chargers?|usb|type[- ]?c|headphones|earphones|earbuds|electronics|gadgets?|laptop|keyboard|mouse|batteries|battery)\b/i, 'shopping'],
  [/\b(bill|electricity|listrik|internet|wifi|phone|pulsa|rent|insurance)\b/i, 'bills'],
  [/\b(movie|cinema|concert|game|netflix|spotify|bar|party)\b/i, 'fun'],
  [/\b(doctor|dentist|pharmacy|apotek|medicine|gym|clinic)\b/i, 'health'],
  [/\b(clothes|shoes|shopping|tokopedia|shopee|amazon|gift)\b/i, 'shopping'],
];
/**
 * The category for a spend (v1.35.9): the model's pick, unless it's one of the everyday ones the note has no word for and
 * the note's words point to another ("USB to Type-C adapter" as Food & drink → Shopping). A pick of their own (a category
 * they made) always stands.
 */
export function spendCategory(picked: string | null, note: string, cats: { id: string; name: string }[]): string {
  const guessed = guessCategory(note, cats);
  const known = picked ? SPEND_WORDS.filter(([, id]) => id === picked) : [];
  const fits = known.some(([re]) => re.test(note));
  if (picked && (!known.length || fits || !guessed)) return picked;
  return guessed ?? (cats.some((c) => c.id === 'other') ? 'other' : cats[cats.length - 1].id);
}

/** True when a message names a day or a date ("yesterday", "on Monday", "kemarin", "12 Dec", "2026-12-12", "3 days ago"). */
export function namesADay(text: string): boolean {
  return /\b(yesterday|kemarin|kemaren|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|senin|selasa|rabu|kamis|jumat|sabtu|minggu|last|ago|lalu|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?|\d{1,2}(st|nd|rd|th))\b|\d{4}-\d{2}-\d{2}|\b\d{1,2}[/-]\d{1,2}\b/i.test(text);
}

export function guessCategory(note: string, cats: { id: string; name: string }[]): string | null {
  const hit = SPEND_WORDS.find(([re]) => re.test(note));
  return hit && cats.some((c) => c.id === hit[1]) ? hit[1] : null;
}

const clean = (v: unknown, max = 200): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return s || null;
};
const cleanDate = (v: unknown): string | null => {
  const s = clean(v, 10);
  // Round-trip so "2027-02-30" (which Date rolls into March) is refused.
  return s && isValidYmd(s) && addDays(s, 0) === s ? s : null;
};
/** Checklist lines from a model: a list, or one string of them. */
const itemList = (v: unknown): string[] =>
  (Array.isArray(v) ? v.flatMap((x) => (typeof x === 'string' ? [x.replace(/\s+/g, ' ').trim().slice(0, 120)] : [])) : typeof v === 'string' ? splitItems(v) : [])
    .filter(Boolean).slice(0, 30);
const stripPrefix = (v: unknown, p: string) => {
  const s = clean(v, 60);
  return s ? s.replace(new RegExp(`^${p}:`), '') : null;
};

const WEEKDAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/**
 * The day a spend happened (v1.31.1): spends are in the past, so "monday" is the last Monday (today if it's Monday),
 * "yesterday" is yesterday, and a date up to a week ahead (a model that picked next week's Monday) moves back a week.
 * Anything else in the future, or nothing, is today.
 */
export function spendDate(v: unknown, today: string): string {
  const raw = (clean(v, 30) ?? '').toLowerCase().replace(/^(on|last|this|past)\s+/, '').replace(/[.,]$/, '');
  if (!raw || raw === 'today') return today;
  if (raw === 'yesterday') return addDays(today, -1);
  const wd = /^(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.test(raw) ? WEEKDAYS[raw.slice(0, 3)] : undefined;
  if (wd !== undefined) {
    const back = (toDate(today).getDay() - wd + 7) % 7;
    return addDays(today, -back);
  }
  const d = cleanDate(raw);
  if (!d) return today;
  if (d <= today) return d;
  const ahead = daysBetween(today, d);
  return ahead <= 7 ? addDays(d, -7) : today;
}

/** An area name from the model → the area's id: exact name first, then a name that starts with it. */
export function areaIdFor(name: unknown, areas: Pick<Area, 'id' | 'name'>[]): string | null {
  const n = clean(name, 60)?.toLowerCase();
  if (!n) return null;
  return (areas.find((a) => a.name.toLowerCase() === n) ?? areas.find((a) => a.name.toLowerCase().startsWith(n)) ?? areas.find((a) => n.startsWith(a.name.toLowerCase())))?.id ?? null;
}

const RENEWED_WORDS = /\b(renewed|renew(ed)? it|got (a |the )?new|replaced|extended|paid (the|my)?)\b/i;

/**
 * log_done as a renewal (v1.38.0)? `undefined` = no, carry on as Drift; null = it is one, but it can't be done (a date that
 * doesn't repeat, renewed with no new date given); otherwise the change. Every brain goes through here, so local models and
 * the free services keep renewals the same way Claude does.
 */
function renewalAction(said: string, i: Record<string, unknown>, data: ActionData, today: string, driftHit: boolean): BuddyAction | null | undefined {
  const assets = (data.assets ?? []).filter((a) => !a.deleted);
  const msg = data.said ?? '';
  // The date it next renews or expires: `due`, or a future `date` (a model that put it in the wrong field).
  const dueRaw = clean(i.due, 40);
  const dateRaw = clean(i.date, 30);
  const due = (dueRaw ? cleanDate(dueRaw) ?? parseDueDate(dueRaw, today) : null)
    ?? (dateRaw && cleanDate(dateRaw) && cleanDate(dateRaw)! > addDays(today, 7) ? cleanDate(dateRaw) : null);
  const e = typeof i.every_days === 'number' ? i.every_days : Number(clean(i.every_days, 6));
  const fromDays = isFinite(e) && e > 0 ? daysToMonths(e) : null;
  const hit = matchRenewal(said.startsWith('r:') ? said : said.replace(/^d:\S+$/, ''), assets);
  const on = () => {
    const given = data.said !== undefined && !namesADay(msg) ? null : dateRaw && (!cleanDate(dateRaw) || cleanDate(dateRaw)! <= today) ? dateRaw : null;
    return spendDate(given ?? dayWordIn(data.said), today);
  };
  if (due) {
    if (hit?.date) {
      return { kind: 'renewal', assetId: hit.asset.id, dateId: hit.date.id, thing: hit.asset.name, label: hit.date.label, assetKind: hit.asset.kind,
        due, was: hit.date.due, renewedOn: RENEWED_WORDS.test(msg) ? on() : null, everyMonths: fromDays ?? hit.date.everyMonths ?? null };
    }
    const line = parseRenewalLine(said, today);
    const everyMonths = fromDays ?? parseRepeat(msg) ?? line.everyMonths;
    if (hit) {
      // A new date on a thing they have ("insurance" on the car that so far only has road tax).
      const own = new Set(hit.asset.name.toLowerCase().split(/\s+/));
      const rest = said.split(/\s+/).filter((w) => !own.has(w.toLowerCase()) && !/^(my|the|a|an|car|its?)$/i.test(w)).join(' ');
      const label = rest ? rest[0].toUpperCase() + rest.slice(1) : '';
      return { kind: 'renewal', assetId: hit.asset.id, dateId: null, thing: hit.asset.name, label, assetKind: hit.asset.kind, due, was: null, renewedOn: null, everyMonths };
    }
    if (!line.thing) return null;
    return { kind: 'renewal', assetId: null, dateId: null, thing: line.thing, label: line.label ?? '', assetKind: line.kind === 'other' ? guessKind(msg) : line.kind, due, was: null, renewedOn: null, everyMonths };
  }
  // No date given: "renewed the road tax" renews a date they keep, when it isn't one of their Drift items.
  if (!hit?.date || driftHit) return undefined;
  const r = on();
  const next = nextDue(fromDays ? { ...hit.date, everyMonths: fromDays } : hit.date, r);
  if (!next) return null;
  return { kind: 'renewal', assetId: hit.asset.id, dateId: hit.date.id, thing: hit.asset.name, label: hit.date.label, assetKind: hit.asset.kind,
    due: next, was: hit.date.due, renewedOn: r, everyMonths: fromDays ?? hit.date.everyMonths ?? null };
}

// ---------- a task's time (v1.44.0) ----------
/** Words that can stand for a time. A time from a model with none of these in the message was made up. */
const TIME_HINT = /\d|\b(noon|midnight|morning|afternoon|evening|tonight|night|lunch|dinner|breakfast|hour|minutes?|later|soon|pagi|siang|sore|malam|nanti)\b/i;
const SMALL_WORDS = new Set(['the', 'and', 'for', 'with', 'about', 'remind', 'please', 'today', 'tomorrow', 'tonight', 'task', 'add']);
const words3 = (t: string) => (t.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter((w) => !SMALL_WORDS.has(w));

/**
 * The time their message gives this task: the one time in it, when the message is about one thing or the time stands in the
 * same part as the task's words ("buy milk, and call the bank at 3pm" is about the bank).
 */
function timeSaid(title: string, said: string | undefined, now: number | undefined) {
  const hit = said ? findTime(said, now) : null;
  if (!said || !hit) return null;
  if (!/[,;]|\.\s|\b(and|then|also|dan|terus|lalu)\b/i.test(said)) return hit;
  const part = new Set(words3(around(said, hit.from, CLAUSE_END).here));
  return words3(title).some((w) => part.has(w)) ? hit : null;
}

/** A day they named: "Friday", "tomorrow", "Jumat", "besok". Not "Friday's report", which is a name. */
const DAY_SAID = /\b(tomorrow|tmrw|tmr|besok|sunday|monday|tuesday|wednesday|thursday|friday|saturday|minggu depan|senin|selasa|rabu|kamis|jumat|sabtu)\b(?![’']s)/gi;
const DAY_NUMBER: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, sabtu: 6,
};

/**
 * The day their message gives a task the model gave none (seen live 2026-12-29: Gemini set "call Mom" at 15:00 and left out
 * "Friday", so it landed on today). Same rule as its time: with several things said, the day in the task's own part.
 */
function daySaid(title: string, said: string, today: string): string | null {
  const several = /[,;]|\.\s|\b(and|then|also|dan|terus|lalu)\b/i.test(said);
  const part = new Set(words3(title));
  const days = new Set([...said.matchAll(DAY_SAID)]
    .filter((m) => !several || words3(around(said, m.index ?? 0, CLAUSE_END).here).some((w) => part.has(w)))
    .map((m) => m[1].toLowerCase()));
  if (days.size !== 1) return null;
  const word = [...days][0];
  if (/^(tom|tmr|besok)/.test(word)) return addDays(today, 1);
  const wd = DAY_NUMBER[word];
  return wd === undefined ? null : addDays(today, (wd - toDate(today).getDay() + 7) % 7 || 7);
}

/**
 * A task's day and time from a model's call, checked against what was said, so every brain gets it right: a small model may
 * leave the time in the title, forget it, work out "in 20 minutes" wrongly, or make one up.
 */
function taskWhen(i: Record<string, unknown>, title: string, data: ActionData): { title: string; due: string | null; time: string | null } {
  let due = cleanDate(i.due);
  // "2026-12-26T15:00" in due
  let time = cleanClock(i.time) ?? cleanClock(typeof i.due === 'string' ? /[T ](\d{2}:\d{2})/.exec(i.due)?.[1] : null);
  const inTitle = findTime(title, data.now);
  if (inTitle && (!time || settleTime(inTitle, due, data.today ?? '').time === time || inTitle.loose)) {
    title = withoutTime(title, inTitle) || title;
    if (!time && inTitle.days === null) time = settleTime(inTitle, due, data.today ?? '').time;
  }
  title = withoutRemindMe(title);
  if (!data.today) return { title, due, time: due ? time : null };
  if (!due && i.asked === true && data.said) due = daySaid(title, data.said, data.today);
  const said = i.asked === true ? timeSaid(title, data.said, data.now) : null;
  if (time && i.asked === true && data.said !== undefined && !TIME_HINT.test(data.said)) time = null;
  if (said?.days !== null && said?.days !== undefined) return { title, ...settleTime(said, null, data.today, data.now) };
  if (!time && said) return { title, ...settleTime(said, due, data.today, data.now) };
  if (time) {
    const min = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    // A day they said themselves stands; a model's own "today" gives way once the time has gone.
    const theirs = due !== data.today || /\b(today|tonight|hari ini|this (?:morning|afternoon|evening))\b/i.test(data.said ?? '');
    return { title, ...settleTime({ min, days: null, loose: !!said?.loose }, theirs ? due : null, data.today, data.now) };
  }
  // "Remind me to call Mom Friday": no time said, but they want a buzz, so it gets the morning one.
  if (i.asked === true && data.remindAt && due && due > data.today && REMIND_ME.test(data.said ?? '')) time = data.remindAt;
  return { title, due, time };
}

// ---------- Buddy's memory (v1.45.0) ----------
/**
 * save_note as a fact to remember, change or forget? `undefined` = no, carry on as a note. A message that plainly says
 * "remember that…" counts even when a small model forgot the flag, and its own words win over the model's version.
 */
function factAction(i: Record<string, unknown>, text: string, data: ActionData): BuddyAction | null | undefined {
  const facts = data.facts ?? [];
  const said = i.asked === true ? factSaid(data.said) : null;
  const mode = ['remember', 'change', 'forget'].find((m) => m === i.fact) ?? (said && i.decision !== true && !i.decision_id && !i.outcome ? 'remember' : null);
  if (!mode) return undefined;
  const ref = clean(i.fact_id, 120);
  const known = ref ? matchFact(ref, facts) : null;
  if (mode === 'forget') {
    const hit = known ?? matchFact(text, facts);
    return hit ? { kind: 'forget', factId: hit.id, text: hit.text, ...(hit.private ? { private: true } : {}) } : null;
  }
  const words = tidyFact(mode === 'remember' && said ? said : text);
  if (!words) return null;
  const hit = known ?? facts.find((f) => !f.deleted && sameFact(f.text, words)) ?? null;
  // A private fact stays private when it changes.
  return { kind: 'remember', factId: hit?.id ?? null, text: words, was: hit && hit.text !== words ? hit.text : null, ...(hit?.private ? { private: true } : {}) };
}

// ---------- notes about people (v1.59.0) ----------
/** Words that mean they talked, so a model's `talked` isn't taken from a plain fact about someone. */
const TALK_HINT = /\b(talk\w*|spoke|speak\w*|chat\w*|caught up|catch[- ]?up|met|meet\w*|call\w*|phoned|messag\w*|text\w*|told|said|says|mention\w*|coffee|lunch|dinner|breakfast|drinks|hung out|discuss\w*|ask\w*|ngobrol|ketemu|cerita|bilang)\b/i;
const JOB_FILLER = new Set('a an the he she they is are was works work working as at in for job now currently'.split(' '));
/** "Sam works at Acme" under a job of "Works at Acme": nothing more to keep as a note. */
function onlySaysJob(text: string, name: string, job: string): boolean {
  const bare = (x: string) => x.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').split(' ').filter((w) => w && !JOB_FILLER.has(w));
  const have = new Set([...bare(job), ...bare(name)]);
  return bare(text).every((w) => have.has(w));
}

/**
 * save_note about someone else? `undefined` = no, carry on as a note or a fact. Takes the model's `person`, or reads the
 * message itself when the model left it out (small models often do).
 */
function personAction(i: Record<string, unknown>, text: string, data: ActionData): BuddyAction | undefined {
  if (i.decision === true || i.decision_id || i.outcome || i.fact === 'change' || i.fact === 'forget') return undefined;
  const people = data.people ?? [];
  const read = i.asked === true ? personSaid(data.said, people) : null;
  let name = cleanName(i.person);
  // A name they never wrote and nobody in People has is the model's own invention.
  if (name && i.asked === true && data.said !== undefined && !matchPerson(name, people) && !namedIn({ name }, data.said)) name = null;
  // Read from the message only when this call is about that same someone.
  const theirs = read && (name ? namedIn({ name: read.name }, name) : !text || namedIn({ name: read.name }, text)) ? read : null;
  name ??= theirs?.name ?? null;
  if (!name) return undefined;
  const hit = matchPerson(name, people);
  const job = tidyJob(clean(i.job, 200) ?? theirs?.job ?? '') || null;
  const picked = (['call', 'message', 'meet', 'other'] as const).find((k) => k === i.talked);
  const madeUp = data.said !== undefined && i.asked === true && !TALK_HINT.test(data.said);
  const talked = theirs?.talked ?? (picked && !madeUp ? picked : null);
  let note: string | null = (text || theirs?.note || '').slice(0, PERSON_NOTE_MAX) || null;
  if (note && job && onlySaysJob(note, hit?.person.name ?? name, job)) note = null;
  return {
    kind: 'person', personId: hit?.person.id ?? null, name: hit?.person.name ?? name, job, note, talked: note ? talked : null,
    date: data.today ? spendDate(dayWordIn(data.said), data.today) : '', ...(hit?.unsure ? { unsure: true } : {}),
  };
}

/** "Talked to Sam about the move" answered with only words ("Got it!"): the app keeps it itself. */
export function leftoverPersonCalls(said: string | undefined, done: { name: string; input: unknown }[], people: Person[] = []): RawCall[] {
  const p = personSaid(said, people);
  // Covered only by a note that's about them: a reminder made from the same message doesn't keep what was said.
  const about = (c: { name: string; input: unknown }) => {
    const i = (c.input ?? {}) as { person?: unknown; text?: unknown };
    return c.name === 'save_note' && actsNow(c.name, c.input) && namedIn({ name: p?.name ?? '' }, `${i.person ?? ''} ${i.text ?? ''}`);
  };
  if (!p || done.some(about)) return [];
  return [{ id: '', name: 'save_note', input: { asked: true, person: p.name, text: p.note ?? '', ...(p.job ? { job: p.job } : {}), ...(p.talked ? { talked: p.talked } : {}) } }];
}

/** "Waiting on Leo for the photos" answered with only words by a small model (v1.61.0): the app keeps it itself. */
export function leftoverWaitingCalls(said: string | undefined, done: { name: string; input: unknown }[]): RawCall[] {
  const w = waitingSaid(said);
  if (!w || done.some((c) => ['add_task', 'update_task', 'save_note', 'log_done'].includes(c.name) && actsNow(c.name, c.input))) return [];
  return [{ id: '', name: 'add_task', input: { asked: true, title: w.what, waiting_on: w.who } }];
}

/** "I told Leo I'd send the photos" answered with only words (v1.67.0): the app keeps the promise itself. */
export function leftoverPromiseCalls(said: string | undefined, done: { name: string; input: unknown }[]): RawCall[] {
  const p = promiseSaid(said);
  if (!p || done.some((c) => ['add_task', 'update_task', 'save_note', 'log_done'].includes(c.name) && actsNow(c.name, c.input))) return [];
  return [{ id: '', name: 'add_task', input: { asked: true, title: p.what, promised_to: p.who } }];
}

/** A fact is saved at once only when they asked for that in so many words; Buddy's own idea always waits for a tap. */
export const mayActOn = (a: BuddyAction, said: string | undefined): boolean => (a.kind === 'person' ? !a.unsure : a.kind !== 'remember' || asksToRemember(said));

/**
 * "Remember that I'm paid on the 25th" answered with only words ("Got it!") by a small model: the app keeps the fact itself, as
 * they wrote it. Nothing when the reply already did something with it.
 */
export function leftoverFactCalls(said: string | undefined, done: { name: string; input: unknown }[]): RawCall[] {
  const f = factSaid(said);
  if (!f || done.some((c) => ['save_note', 'add_task', 'log_done', 'update_task'].includes(c.name) && actsNow(c.name, c.input))) return [];
  return [{ id: '', name: 'save_note', input: { asked: true, fact: 'remember', text: f } }];
}

// ---------- a task that comes round (v1.48.0) ----------
/** Words that can stand for a rhythm. One from a model with none of these in the message was made up. */
const REPEAT_HINT = /\b(every|each|daily|weekly|monthly|yearly|annually|weekdays?|weekends?|(?:mon|tues|wednes|thurs|fri|satur|sun)days|everyday|repeat\w*|recurring|always|setiap|tiap)\b/i;

/** "Move it to Tuesday": small models get the date wrong (Groq gave a Sunday, live). The one weekday they said after "to", "until" or "on" decides. */
function dayMeant(due: string | null, said: string | undefined, today: string | undefined): string | null {
  if (!due || !said || !today) return due;
  const hits = [...said.matchAll(/\b(?:to|until|till|on|for)\s+(?:next\s+|this\s+)?(sun|mon|tues|wednes|thurs|fri|satur)day\b/gi)];
  if (hits.length !== 1) return due;
  const want = ['sun', 'mon', 'tues', 'wednes', 'thurs', 'fri', 'satur'].indexOf(hits[0][1].toLowerCase());
  if (toDate(due).getDay() === want) return due;
  return addDays(today, (want - toDate(today).getDay() + 7) % 7 || 7);
}
const STOP_REPEAT = /\b(?:stop|quit|cancel|end|no longer|no need to|don[’']?t|do not|never)\b[^.,;!?]*\b(?:repeat\w*|recurr\w*|com(?:e|ing) back|every (?:day|week|month|year|(?:mon|tues|wednes|thurs|fri|satur|sun)day))\b|\b(?:berhenti|jangan)\b[^.,;!?]*\b(?:ulang\w*|mengulang|berulang)\b/i;

/** The rhythm their message gives this task (same rule as its time: with several things said, the one in its own part). */
function repeatSaid(title: string, said: string | undefined): RepeatHit | null {
  const hit = said ? findRepeat(said) : null;
  if (!said || !hit) return null;
  const rest = withoutRepeat(said, hit); // "every monday and thursday" is one thing, not two
  if (!/[,;]|\.\s|\b(and|then|also|dan|terus|lalu)\b/i.test(rest)) return hit;
  const part = new Set(words3(around(said, hit.from, CLAUSE_END).here));
  return words3(title).some((w) => part.has(w)) ? hit : null;
}

/** A new task's day, time and rhythm. Their own words win; a rhythm nobody said is dropped; one left in the title is taken out. */
function taskRepeats(i: Record<string, unknown>, title: string, data: ActionData): { title: string; due: string | null; time: string | null; repeat?: Repeat } {
  const inTitle = findRepeat(title);
  const plain = inTitle ? withoutRepeat(title, inTitle) || title : title;
  const said = i.asked === true ? repeatSaid(plain, data.said) : null;
  const madeUp = i.asked === true && data.said !== undefined && !REPEAT_HINT.test(data.said);
  const hit = said ?? (madeUp ? null : repeatFrom(i.repeat) ?? inTitle);
  if (!hit || !data.today) return taskWhen(i, title, data);
  // The time is read from what's left, so "every 2 weeks at 9" can't mix the two up.
  const w = taskWhen({ ...i, due: undefined }, plain, { ...data, ...(said ? { said: withoutRepeat(data.said!, said) } : {}), remindAt: undefined });
  const start = cleanDate(i.due);
  const typed = start && start > data.today && /\b(start(?:ing|s)?|from|beginning|mulai)\b/i.test(data.said ?? '') ? start : null;
  const asSaid = findTime(said ? withoutRepeat(data.said!, said) : '', data.now);
  const time = asSaid && asSaid.days === null && w.time ? toClock(asSaid.min) : w.time ?? hit.time ?? (REMIND_ME.test(data.said ?? '') ? data.remindAt ?? null : null);
  return { title: w.title, ...startRepeat(hit.repeat, { time, typed, today: data.today, now: data.now }) };
}

/** Check a suggested change. Returns null when it doesn't fit the user's data (unknown task, missing title…). */
export function parseAction(name: string, input: unknown, data: ActionData): BuddyAction | null {
  const i = { ...(input && typeof input === 'object' ? input : {}) } as Record<string, unknown>;
  for (const k of ['asked', 'done', 'income', 'private']) if (typeof i[k] === 'string') i[k] = isTrue(i[k]);
  const openTask = (id: string | null) => (id && data.tasks.some((t) => t.id === id && !t.done) ? id : null);
  switch (name) {
    case 'add_task': {
      const named = clean(i.title);
      if (!named) return null;
      const { title, due, time, repeat } = taskRepeats(i, named, data);
      const goalId = stripPrefix(i.goal_id, 'g');
      // Waiting on someone (v1.61.0): the model's word for it, else their own sentence, so every brain keeps it the same way.
      const heard = data.said !== undefined ? waitingSaid(data.said) : null;
      // A promise (v1.67.0) is the other way round, and their own words win if a model mixes the two up.
      const vow = data.said !== undefined ? promiseSaid(data.said) : null;
      const promisedTo = clean(i.promised_to, 60) ?? vow?.who ?? null;
      const waitingOn = promisedTo ? null : clean(i.waiting_on, 60) ?? heard?.who ?? null;
      const chase = !due && (waitingOn ? chaseDay(data.today ?? '') : promisedTo ? promiseDay(data.today ?? '') : null);
      const items = itemList(i.items);
      return {
        kind: 'add_task', title: heard && !clean(i.waiting_on, 60) && !promisedTo ? heard.what : vow && !clean(i.promised_to, 60) ? dropDangling(vow.what) : title, due: chase || due, areaId: areaIdFor(i.area, data.areas),
        priority: i.priority === 'high' ? 1 : i.priority === 'low' ? 3 : 2,
        goalId: goalId && data.goals.some((g) => g.id === goalId) ? goalId : null,
        notes: clean(i.notes, 1000),
        ...(time ? { time } : chase && data.remindAt ? { time: data.remindAt } : {}),
        ...(repeat ? { repeat } : {}),
        ...(waitingOn ? { waitingOn } : {}),
        ...(promisedTo ? { promisedTo } : {}),
        ...(items.length ? { items } : {}),
      };
    }
    case 'complete_task': {
      const taskId = openTask(stripPrefix(i.task_id, 't'));
      return taskId ? { kind: 'complete_task', taskId } : null;
    }
    case 'update_task': {
      const taskId = openTask(stripPrefix(i.task_id, 't'));
      if (!taskId) return null;
      // "Stop repeating the trash" (v1.48.0): Cloudflare's model marked it done instead, which would have brought the next one.
      const its = data.tasks.find((t) => t.id === taskId);
      if (its?.repeat && i.asked === true && STOP_REPEAT.test(data.said ?? '') && !repeatFrom(i.repeat)) return { kind: 'repeat_task', taskId, repeat: null, due: its.due ?? null };
      const more = itemList(i.add_items);
      if (more.length) return { kind: 'add_items', taskId, items: more };
      if (i.done === true) return { kind: 'complete_task', taskId };
      const raw = clean(i.due, 10);
      if (raw?.toLowerCase() === 'none') return { kind: 'move_task', taskId, due: null };
      const due = dayMeant(cleanDate(raw), i.asked === true ? data.said : undefined, data.today);
      // A new time (v1.44.0), with or without a new day: "push the bank call to 4pm", "remind me again in an hour".
      const cur = data.tasks.find((t) => t.id === taskId);
      // How often (v1.48.0): "make the trash every Monday", "stop repeating it".
      // "none" next to a new day or time is a small model filling every box (Groq, live), not a wish to stop.
      if (clean(i.repeat, 10)?.toLowerCase() === 'none' && !due && !cleanClock(i.time)) return cur?.repeat ? { kind: 'repeat_task', taskId, repeat: null, due: cur.due ?? null } : null;
      const rep = (i.asked === true ? findRepeat(data.said ?? '') : null) ?? (i.asked === true && data.said !== undefined && !REPEAT_HINT.test(data.said) ? null : repeatFrom(i.repeat));
      if (rep && clean(i.repeat) && data.today) {
        const t = cleanClock(i.time) ?? rep.time ?? cur?.time ?? null;
        return { kind: 'repeat_task', taskId, ...startRepeat(rep.repeat, { time: t, today: data.today, now: data.now }) };
      }
      // One that repeats is moved for this round only, unless they say it's for good.
      const once = cur?.repeat && !/\b(always|from now on|every|each|for good|permanently|selalu|setiap|tiap)\b/i.test(data.said ?? '') ? { once: true } : {};
      if (clean(i.time, 10)?.toLowerCase() === 'none') return due || cur?.due ? { kind: 'move_task', taskId, due: due ?? cur!.due!, time: null } : null;
      const later = i.asked === true && data.said ? findTime(data.said, data.now) : null;
      const time = cleanClock(i.time);
      if (data.today && later?.days != null && (time || due)) return { kind: 'move_task', taskId, ...settleTime(later, null, data.today, data.now), ...once };
      if (data.today && time) {
        const day = due ?? (cur?.due && cur.due > data.today ? cur.due : null);
        const min = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
        return { kind: 'move_task', taskId, ...settleTime({ min, days: null, loose: !!later?.loose }, day, data.today, data.now), ...once };
      }
      return due ? { kind: 'move_task', taskId, due, ...once } : null;
    }
    case 'log_spend': {
      // "Sam paid me back" closes the split: it isn't new money, their spend was only ever their own share.
      const back = paidBack(data.said, data.debts ?? [], amountsIn(data.said));
      if (back) return { kind: 'split_paid', debts: back.debts, total: back.total, on: data.today ?? '' };
      const amount = typeof i.amount === 'number' ? (isFinite(i.amount) && i.amount > 0 ? Math.round(i.amount * 100) / 100 : null) : parseAmount(clean(i.amount, 40) ?? '');
      if (amount === null) return null;
      const cats = data.categories?.length ? data.categories : moneyOrDefault(null).categories;
      const note = clean(i.note, 120) ?? '';
      const cat = clean(i.category, 60);
      // A shared bill (v1.49.0): their words decide who's in it; the model's fields only when the words don't say.
      const words = splitSaid(data.said);
      const total = words ? splitTotal(data.said!, words) : null;
      // A model's own `split` needs some sign of sharing in their words: "lunch with Sam" alone isn't a shared bill.
      const hinted = data.said === undefined || /\b(split|share[ds]?|each|halves|half|patungan|bagi|dutch|chip(ped)? in|owes?)\b/i.test(data.said);
      const shared = words ? (total !== null && (total === amount || amountsIn(words.rest).length === 1) ? words : null) : hinted ? splitFromModel(i) : null;
      const income = !shared && cameIn(amount, i.income, data.said);
      const categoryId = spendCategory(cat ? matchCategory(cat, cats)?.id ?? null : null, note, cats);
      // A small model may fill in a past date nobody said (v1.35.9: "Yesterday" on a spend logged at 23:55). In a chat, a
      // date counts only when their message names a day; otherwise the spend is today's.
      const given = data.said !== undefined && !namesADay(data.said) ? null : clean(i.date, 30) ? i.date : null;
      const date = data.today ? spendDate(given ?? dayWordIn(data.said), data.today) : cleanDate(i.date);
      if (!date) return null;
      // "Money in" is what the card and the history already call it, so it isn't repeated as the note.
      if (income) return { kind: 'log_income', amount, note: note === 'Money in' ? '' : note, date };
      const drift = data.drift ? driftForSpend(note, data.drift) : null;
      const bill = words && shared ? total! : amount;
      const part = shared ? makeSplit(bill, shared.names, equalParts(bill, shared.names.length + 1, data.currency), shared.by) : null;
      return { kind: 'log_spend', amount: part?.amount ?? amount, note, categoryId, date, ...(drift ? { driftId: drift.id } : {}), ...(part ? { split: part.split } : {}) };
    }
    case 'start_focus': {
      const m = typeof i.minutes === 'number' ? i.minutes : Number(clean(i.minutes, 6));
      const mins = isFinite(m) && m > 0 ? Math.min(180, Math.max(5, Math.round(m))) : 25;
      return { kind: 'start_focus', mins, title: clean(i.title, 80), taskId: openTask(stripPrefix(i.task_id, 't')) };
    }
    case 'move_task': {
      const taskId = openTask(stripPrefix(i.task_id, 't'));
      const raw = clean(i.due, 10);
      const due = raw?.toLowerCase() === 'none' ? null : cleanDate(raw);
      if (!taskId || (due === null && raw?.toLowerCase() !== 'none')) return null;
      return { kind: 'move_task', taskId, due };
    }
    case 'add_goal': {
      const title = clean(i.title);
      if (!title) return null;
      const steps = Array.isArray(i.steps) ? i.steps.map((x) => clean(x)).filter((x): x is string => !!x).slice(0, 8) : [];
      return { kind: 'add_goal', title, why: clean(i.why, 600), areaId: areaIdFor(i.area, data.areas), target: cleanDate(i.target_date), steps };
    }
    case 'add_goal_or_habit':
      return i.type === 'habit' ? parseAction('add_habit', { name: i.title, area: i.area }, data) : parseAction('add_goal', i, data);
    case 'log_done': {
      const live = (data.drift ?? []).filter((d) => !d.deleted);
      const said = clean(i.item, 80);
      if (!said) return null;
      const byId = stripPrefix(said, 'd');
      const hit = live.find((d) => d.id === byId) ?? matchDrift(said, live);
      const renewal = data.today ? renewalAction(said, i, data, data.today, !!hit && !said.startsWith('r:')) : null;
      if (renewal !== undefined) return renewal;
      const name = hit?.name ?? (said[0].toUpperCase() + said.slice(1));
      // Same rule as a spend (v1.35.9): in a chat, the model's date counts only when their message names a day.
      const given = data.said !== undefined && !namesADay(data.said) ? null : clean(i.date, 30) ? i.date : null;
      const date = data.today ? spendDate(given ?? dayWordIn(data.said), data.today) : cleanDate(i.date);
      if (!date) return null;
      const e = typeof i.every_days === 'number' ? i.every_days : Number(clean(i.every_days, 6));
      const everyDays = isFinite(e) && e >= 1 && e <= 3650 ? Math.round(e) : null;
      return { kind: 'log_done', driftId: hit?.id ?? null, name, date, everyDays };
    }
    case 'add_habit': {
      const n = clean(i.name, 80);
      return n ? { kind: 'add_habit', name: n, areaId: areaIdFor(i.area, data.areas) } : null;
    }
    case 'set_big_three': {
      const items = Array.isArray(i.items) ? i.items.map((x) => clean(x, 120)).filter((x): x is string => !!x).slice(0, 3) : [];
      if (!items.length) return null;
      return { kind: 'set_big_three', day: i.day === 'tomorrow' ? 'tomorrow' : 'today', items };
    }
    case 'plan_blocks': {
      const date = cleanDate(i.date);
      const blocks = parseBlockIdeas(i.blocks, data.areas, areaIdFor).slice(0, 6);
      return date && blocks.length ? { kind: 'plan_blocks', date, blocks } : null;
    }
    case 'start_journal': {
      const prompt = clean(i.prompt, 300);
      return prompt ? { kind: 'start_journal', prompt } : null;
    }
    case 'save_note': {
      const text = typeof i.text === 'string' ? i.text.trim().slice(0, 2000) : '';
      const person = personAction(i, text, data);
      if (person) return person;
      const fact = factAction(i, text, data);
      if (fact !== undefined) return fact;
      // How a decision turned out (v1.40.0): an outcome and a decision it names (c:id or words from its title).
      const outcome = OUTCOMES.find((o) => o.value === i.outcome)?.value;
      const ref = clean(i.decision_id, 120);
      if (outcome || ref) {
        const hit = matchDecision(ref ?? '', (data.decisions ?? []) as Decision[]);
        if (!hit || !outcome) return null;
        return { kind: 'decision_review', decisionId: hit.id, title: hit.title, outcome, note: text || null, on: data.today ?? '' };
      }
      if (!text) return null;
      // A decision (v1.40.0): flagged by the model, or a note saved from a message about a decision (a small model that
      // forgot the flag), so every route keeps decisions the same way.
      if (i.decision === true || (data.said !== undefined && aboutDecision(data.said) && i.decision !== false)) {
        const line = parseDecisionLine(text.split('\n')[0]);
        const rest = text.split('\n').slice(1).join(' ').trim();
        const why = clean(i.why, 600) ?? line.why ?? (rest || null);
        const date = data.today ?? '';
        if (!date) return null;
        const raw = clean(i.review, 40);
        const reviewOn = raw ? (parseLookBack(raw, date) ?? cleanDate(raw)) : null;
        return {
          kind: 'decision', title: line.title.slice(0, 200), why, expect: clean(i.expect, 600), date,
          reviewOn: reviewOn && reviewOn > date ? reviewOn : lookBackOn(date, DEFAULT_LOOK_BACK), areaId: areaIdFor(i.area, data.areas),
        };
      }
      return { kind: 'save_note', text, areaId: areaIdFor(i.area, data.areas) };
    }
    case 'file_note': {
      const noteId = stripPrefix(i.note_id, 'n');
      const as = FILE_AS.find((x) => x === i.as);
      if (!noteId || !as || !data.notes?.some((n) => n.id === noteId && !n.filed && !n.deleted)) return null;
      return { kind: 'file_note', noteId, as, title: clean(i.title), areaId: areaIdFor(i.area, data.areas), due: as === 'task' ? cleanDate(i.due) : null };
    }
    case 'add_reading': {
      const title = clean(i.title);
      if (!title) return null;
      const raw = clean(i.url, 500);
      const url = raw && /^https?:\/\//i.test(raw) ? raw : null;
      const readKind = READ_KINDS.find((k) => k.value === i.kind)?.value ?? (url ? kindFromUrl(url) : 'book');
      return { kind: 'add_reading', title, by: clean(i.by, 120), readKind, url, areaId: areaIdFor(i.area, data.areas) };
    }
    default:
      return null;
  }
}

/**
 * A model that saves a link but leaves the address out (v1.68.1): take it from their message, so the list keeps the link
 * and a repeat is still spotted. Only when the message has one link and one thing was added, so it can't land on the wrong one.
 */
export function linkReading(actions: BuddyAction[], said: string | undefined): BuddyAction[] {
  const links = (said ?? '').match(/https?:\/\/[^\s<>"]+/gi) ?? [];
  if (links.length !== 1 || actions.filter((a) => a.kind === 'add_reading').length !== 1) return actions;
  const url = links[0].replace(/[.,;:!?)\]]+$/, '');
  return actions.map((a) => (a.kind === 'add_reading' && !a.url ? { ...a, url, readKind: a.readKind === 'book' ? kindFromUrl(url) : a.readKind } : a));
}

// ---------- chat history ----------
export type ActionStatus = 'pending' | 'done' | 'skipped' | 'undone';
/** How to take a change back (v1.31.0): records to remove, fields to set back, a big three to restore, a focus to stop. */
export interface Undo {
  remove?: { coll: Coll; id: string }[];
  patch?: { coll: Coll; id: string; changes: Record<string, unknown> }[];
  big3?: { date: string; items: unknown[] };
  focus?: boolean;
  /** A change to someone in People (v1.59.0) */
  person?: PersonUndo;
}
export interface ActionItem {
  id: string; name: string; input: unknown; action: BuddyAction; status: ActionStatus;
  /** Done straight away because they asked for it (v1.31.0), rather than suggested on a card. */
  auto?: boolean;
  /** How to undo it, once done. */
  undo?: Undo;
}
export interface ChatMsg {
  id: string;
  role: 'user' | 'buddy';
  text: string;
  at: number;
  /**
   * Holds, or was written with, a private fact (v1.45.0): only the local model gets its words back. Every other AI sees a short
   * note in its place.
   */
  sealed?: boolean;
  /** Said with the mic (v1.34.0): the text is what speech-to-text heard. Shown with a small mic; the model gets it marked "(spoken)". */
  voice?: boolean;
  actions?: ActionItem[];
  /** Shown in the chat, never sent to the model. */
  error?: string;
  /** Their message with money from a trip turned into money from home (v1.80.0): what every AI reads instead of `text` */
  home?: string;
  /** A quiet note under Buddy's reply, e.g. that Claude answered because the local model didn't (never sent to the model). */
  note?: string;
  /** Sent to the model in place of `text` (v1.51.0): an affordability answer holds balances no AI needs. */
  brief?: string;
  /** Buddy asked what this thing costs (v1.51.0): a bare amount next answers it. */
  priceFor?: string;
  /** Buddy flipped a coin (easter egg, v1.57.0): drawn under the reply */
  coin?: 'heads' | 'tails';
  /** A page the app's own answer points to (v1.53.0): a button under it (never sent to the model) */
  open?: { label: string; path: '/spare' | '/money' | '/experiments' | '/gear' | '/trips' | '/trip' | '/routines' | '/routine' | '/missions' | '/museum' | '/time-machine'; params?: Record<string, string> };
  /** Which brain and model really answered this reply (v1.25.1), shown on top of the chat (never sent to the model). */
  route?: Route;
  /** Online lookups made for this reply (v1.24.0): shown under it with their sources; the answers go back into the history. */
  lookups?: LookupDone[];
}
export interface ApiMessage { role: 'user' | 'assistant'; content: string }

const OUTCOME: Record<ActionStatus, string> = { done: 'they tapped Do it, it is done', skipped: 'they skipped it', pending: 'not answered yet', undone: 'they did it, then undid it' };

/** The action as the model should remember it (after any edits the user made on the card). */
export function actionNote(a: BuddyAction): string {
  const { kind, ...rest } = a;
  if ((a.kind === 'remember' || a.kind === 'forget') && a.private) return `${kind} (a private fact; its words stay on their device)`;
  return `${kind} ${JSON.stringify(rest)}`;
}

/**
 * Chat history → alternating user/assistant text for the API (last `max` messages).
 * Errors are dropped, suggestions become notes with their outcome, and the first message is always the user's.
 */
export function toApiMessages(history: ChatMsg[], max = 30, opts: { local?: boolean } = {}): ApiMessage[] {
  const out: ApiMessage[] = [];
  for (const m of history.slice(-max)) {
    if (m.error) continue;
    const role = m.role === 'user' ? 'user' : 'assistant';
    const sealed = !!m.sealed && !opts.local;
    // A sealed reply keeps only what it really did: a skipped idea may have been about the private fact.
    const notes = (m.actions ?? []).filter((a) => !sealed || a.status === 'done').map((a) => (a.auto
      ? `[Did ${actionNote(a.action)}: ${a.status === 'undone' ? 'they undid it' : 'done right away, as they asked'}]`
      : `[Suggested ${actionNote(a.action)}: ${OUTCOME[a.status]}]`));
    const looked = (sealed ? [] : m.lookups ?? []).map((l) => l.error ? `[Looked up "${l.query}": failed]` : `[Looked up "${l.query}": ${(l.answer ?? '').slice(0, 600)}]`);
    const said = sealed ? (m.role === 'user' ? '[Note from the app: they told Buddy something private here; it stays on their device.]' : '[Note from the app: this reply came from their local model and stays on their device.]')
      : m.brief ? m.brief
      : m.voice && m.role === 'user' ? `(spoken) ${(m.home ?? m.text).trim()}` : m.role === 'user' ? (m.home ?? m.text).trim() : stripAppNotes(m.text);
    const content = [...looked, said, ...notes].filter(Boolean).join('\n');
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n\n${content}`;
    else out.push({ role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

// ---------- the snapshot ----------
export interface BuddyData {
  areas: Area[];
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  journal: Journal[];
  reviews: Review[];
  entries: Entry[];
  friction: Friction[];
  sparks: Spark[];
  /** The Why (TELOS), if written */
  telos?: Telos;
  /** Apple Health numbers (sleep, steps, resting heart rate) per day */
  health?: Health[];
  /** People who matter (catch-ups, birthdays, notes) */
  people?: Person[];
  /** Money hub (only when the user lets Buddy see it; moneySummary checks the switch) */
  money?: MoneyData;
  /** Time & focus: blocks, focus sessions, week plans, and today's phone-calendar events (this device only) */
  time?: Omit<TimeData, 'areas'>;
  /** Drift (v1.36.0): things done every so often, with days since */
  drift?: Drift[];
  /** Renewals (v1.38.0): things with dates that come round (never their notes) */
  assets?: Asset[];
  /** Decision journal (v1.40.0) */
  decisions?: Decision[];
  /** What Buddy remembers about them (v1.45.0); private ones only reach a prompt with opts.local */
  facts?: Fact[];
  /** Trips (v1.61.0); the one on now is mentioned with its money, only when Buddy may see money */
  trips?: Trip[];
  /** Experiments (v1.72.0): the ones running */
  experiments?: Experiment[];
  /** Second brain: notes (with the inbox) and the reading list */
  brain?: { notes: Note[]; reads: Read[] };
  /** Their last few messages (v1.59.0): the people named there are put first */
  said?: string;
}

const PRIORITY = { 1: 'high', 2: '', 3: 'low' } as const;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const one = (s: string | undefined | null, n = 160) => clip((s ?? '').replace(/\s+/g, ' ').trim(), n);
const dayPart = (h: number) => (h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * What Buddy knows: a compact plain-text snapshot of LifeOS. `day` is the journal day (until 4am it's still yesterday).
 * Journal entry text is included only when `includeEntries` is on (last 14 days); patterns always are.
 */
export function buddyContext(d: BuddyData, opts: { now: Date; day: string; today: string; includeEntries: boolean; lean?: boolean; /** The local model's prompt: the only one with private facts (v1.45.0) */ local?: boolean }): string {
  const { now, day, today } = opts;
  // Lean (v1.25.0): a short version for the free backup services, whose per-minute limits are small. Fewer tasks and goals,
  // no people / money / health / notes / time sections, and never any journal text.
  const lean = !!opts.lean;
  const includeEntries = opts.includeEntries && !lean;
  const live = <T extends { deleted?: boolean }>(xs: T[]) => xs.filter((x) => !x.deleted);
  const areas = live(d.areas).sort((a, b) => a.order - b.order);
  const tasks = live(d.tasks);
  const goals = live(d.goals);
  const habits = live(d.habits).sort((a, b) => a.order - b.order);
  const journal = live(d.journal);
  const entries = live(d.entries);
  const areaName = (id?: string | null) => areas.find((a) => a.id === id)?.name;
  const ci = new Map(journal.map((j) => [j.date, j]));
  const L: string[] = [];

  L.push(`NOW: ${LONG_DAYS[now.getDay()]} ${fmtDay(today).slice(4)} ${now.getFullYear()}, ${hhmm(now)} (${dayPart(now.getHours())}). Today is ${today}.${day !== today ? ` Before 4am the app still counts this as ${day}.` : ''} The past week: ${[1, 2, 3, 4, 5, 6].map((n) => { const d = addDays(today, -n); return `${LONG_DAYS[toDate(d).getDay()].slice(0, 3)} ${d}`; }).join(', ')}.`);

  // What they asked Buddy to remember (v1.45.0), in every snapshot; private facts only in the local model's.
  const fs = factSummary(d.facts ?? [], { local: opts.local, lean });
  if (fs.length) L.push('', 'ABOUT THEM (lasting facts they told you, newest first; let them shape your answers without reciting them):', ...fs);

  const why = lean ? [] : telosSummary(d.telos?.deleted ? undefined : d.telos, ['mission', 'goals', 'problems', 'strategies', 'challenges', 'beliefs'], 300);
  if (why.length) L.push('', 'THEIR WHY (their own words; let it shape your suggestions):', ...why.map((l) => `- ${l}`));

  // The short snapshot carries only the people their last messages name (v1.59.0), so any brain can answer "what does Sam do?".
  const ps = peopleSummary(d.people ?? [], today, { said: d.said, onlyNamed: lean });
  if (ps.length) L.push('', lean ? 'PEOPLE THEY NAMED (from their People page):' : 'PEOPLE WHO MATTER (DUE = overdue for a catch-up; suggest a small, concrete way to reach out, e.g. a task "Call Dad"):', ...ps);

  // Drift is in the lean snapshot too, so every brain can reset the right item from chat ("got a haircut").
  const ds = driftSummary(d.drift ?? [], today, lean ? 10 : 20);
  if (ds.length) L.push('', 'DRIFT (things they do every so often, not daily; days since last done; OVERDUE = past their usual gap. When they say they did one, log_done it. Mention an overdue one only when it fits, never as a nag):', ...ds);

  // Renewals (v1.38.0) are in the lean snapshot too, so every brain can renew the right date from chat.
  const rs = renewalSummary(d.assets ?? [], today, lean ? 8 : 20);
  if (rs.length) L.push('', 'RENEWALS (dates that come round for things they own or hold; COMING UP = inside its warning window, PASSED = gone by. When they renew one or tell you a new date, log_done it with its r: id. Mention one only when it fits):', ...rs);

  // Decisions (v1.40.0) are in the lean snapshot too (titles and dates only), so every brain can log one and record how it turned out.
  const dcs = decisionSummary(d.decisions ?? [], today, { lean });
  if (dcs.length) L.push('', 'DECISIONS (their decision journal; LOOK BACK DUE = the day they set to look back has come. When it fits, once, ask how that one turned out, and when they tell you, save_note it with its c: id and an outcome. Never judge the decision by its outcome alone):', ...dcs);

  // Experiments (v1.72.0), in the lean snapshot too: it's a line or two.
  const xs = experimentSummary(d.experiments ?? [], today);
  if (xs.length) L.push('', 'EXPERIMENTS (one change they are trying for a while; the app asks daily and compares before and after. Cheer it on when it fits; never call the result early):', ...xs);

  const ms = d.money && !lean ? moneySummary(d.money, today) : [];
  if (ms.length) L.push('', 'MONEY (typed in by them; be practical and kind, never preachy; OVER = over budget; for a wait-list item whose cooling-off is over, ask if they still want it):', ...ms);

  const trip = d.money && !lean && d.money.money?.buddy !== false ? currentTrip(d.trips ?? [], today, 14) : undefined;
  if (trip) {
    const t = tripSummary(trip, d.money!.spends ?? [], today);
    L.push('', `TRIP: ${one(trip.name, 60)}, ${trip.from} to ${trip.to}${t.day ? `, day ${t.day} of ${t.days}` : ', not started'}; spent ${t.spent}${trip.budget ? ` of ${trip.budget} budget, ${t.perDay ?? 0} a day left` : ''}.`);
  }

  const hs = lean ? [] : healthSummary(d.health ?? [], today);
  if (hs.length) L.push('', 'HEALTH (from Apple Health; sleep is saved on the morning they woke up):', ...hs);

  if (d.money !== undefined) {
    const mo = moneyOrDefault(d.money.money);
    L.push('', `SPEND CATEGORIES (for log_spend): ${mo.categories.map((c) => c.name).join(', ')}. Currency: ${mo.currency || 'not chosen (amounts as typed)'}.`);
  }

  L.push('', `LIFE AREAS (now/target out of 10): ${areas.map((a) => `${a.name} ${a.score}/${targetOf(a)}`).join(', ') || 'none'}`);
  const gaps = biggestGaps(areas);
  if (gaps.length) L.push(`Biggest gaps: ${gaps.map(fmtGap).join('; ')}`);

  const taskMap = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const habitMap = Object.fromEntries(habits.map((h) => [h.id, h]));
  // Big-three slots link to tasks and habits (v1.8.0): read title and tick from the source.
  const big3 = (date: string) => resolveBig3(ci.get(date)?.big3 ?? [], taskMap, habitMap, date).filter((v) => v.kind !== 'empty');
  const fmtBig3 = (date: string) => big3(date).map((v, i) => `${i + 1}. ${one(v.title, 100)}${v.kind === 'habit' ? ' (habit)' : ''}${v.done ? ' (done)' : ''}`).join('  ') || 'not set';
  L.push('', `BIG THREE today (${day}): ${fmtBig3(day)}`, `BIG THREE tomorrow (${addDays(day, 1)}): ${fmtBig3(addDays(day, 1))}`);

  const bs = d.brain && !lean ? brainSummary({ ...d.brain, areas, resurface: d.journal.find((j) => j.date === today)?.resurface }, today) : [];
  if (bs.length) L.push('', 'SECOND BRAIN (their notes and ideas, the inbox still to sort (Sort with Buddy on the Notes page does that), and their reading list with highlights):', ...bs.map((l) => (l.startsWith('  ') ? l : `- ${l}`)));
  if (d.time && !lean) L.push('', 'TIME & FOCUS (their day plan as time blocks, phone-calendar events, focus sessions, the week\'s plan; times are 24-hour):', ...timeSummary({ ...d.time, areas }, today, minuteOf(now)).map((l) => `- ${l}`));

  const open = tasks.filter((t) => !t.done);
  const taskLine = (t: Task) => {
    const bits = [t.due ? (t.due < today ? `due ${t.due}, ${daysBetween(t.due, today)}d overdue` : `due ${t.due}${t.time ? ` at ${t.time}` : ''}`) : 'no date', t.repeat ? `repeats ${repeatText(t.repeat).toLowerCase()}` : '', areaName(t.areaId), PRIORITY[t.priority] ? `${PRIORITY[t.priority]} priority` : '', t.goalId ? `for goal g:${t.goalId}` : ''];
    if (t.waitingOn) bits.push(`waiting on ${t.waitingOn}; the date is when to chase them`);
    if (t.promisedTo) bits.push(`they promised this to ${t.promisedTo}`);
    if (t.items?.length) bits.push(lean ? `checklist ${progressText(t.items)}` : `checklist ${progressText(t.items)}: ${one(t.items.map((x) => `${x.done ? '✓' : '☐'} ${x.title}`).join('; '), 200)}`);
    return `- t:${t.id} ${one(t.title, 120)} (${bits.filter(Boolean).join(', ')})`;
  };
  const byDue = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.priority - b.priority;
  const dueNow = open.filter((t) => t.due && t.due <= today).sort(byDue);
  const soon = open.filter((t) => t.due && t.due > today && t.due <= addDays(today, 14)).sort(byDue);
  const later = open.filter((t) => t.due && t.due > addDays(today, 14)).sort(byDue);
  const inbox = open.filter((t) => !t.due).sort((a, b) => a.priority - b.priority || b.createdAt - a.createdAt);
  const [capDue, capSoon, capInbox] = lean ? [8, 6, 5] : [25, 20, 15];
  L.push('', `TASKS due today or overdue (${dueNow.length}):`, ...(dueNow.slice(0, capDue).map(taskLine)), ...(dueNow.length > capDue ? [`- …and ${dueNow.length - capDue} more`] : []));
  if (!dueNow.length) L.push('- none');
  L.push(`TASKS in the next 14 days (${soon.length}):`, ...soon.slice(0, capSoon).map(taskLine), ...(lean && soon.length > capSoon ? [`- …and ${soon.length - capSoon} more`] : []));
  if (later.length) L.push(`Later: ${later.length} tasks, next ${later.slice(0, 3).map((t) => `"${one(t.title, 60)}" ${t.due}`).join(', ')}`);
  L.push(`INBOX, no date (${inbox.length}):`, ...inbox.slice(0, capInbox).map(taskLine), ...(inbox.length > capInbox ? [`- …and ${inbox.length - capInbox} more`] : []));
  const doneWeek = tasks.filter((t) => t.done && t.doneAt && t.doneAt >= addDays(today, -6));
  L.push(`Done in the last 7 days: ${doneWeek.length}${doneWeek.length && !lean ? ` (${doneWeek.slice(0, 8).map((t) => one(t.title, 60)).join('; ')})` : ''}`);

  const active = goals.filter((g) => g.status === 'active');
  L.push('', `GOALS (${active.length} active):`);
  for (const g of active.slice(0, lean ? 5 : 12)) {
    const steps = lean ? '' : g.milestones.map((m) => `${m.done ? '✓' : '☐'} ${one(m.title, 60)}`).join('; ');
    const bits = [g.pickedFor ? `one of their top goals for ${g.pickedFor}` : '', areaName(g.areaId), g.target ? `target ${g.target}` : '', `${Math.round(goalProgress(g) * 100)}%`].filter(Boolean).join(', ');
    L.push(`- g:${g.id} ${one(g.title, 100)} (${bits})${g.why ? ` why: ${one(g.why, lean ? 80 : 140)}` : ''}${steps ? ` steps: ${steps}` : ''}`);
  }
  if (!active.length) L.push('- none');
  const achieved = goals.filter((g) => g.status === 'achieved');
  if (achieved.length) L.push(`Achieved: ${achieved.slice(0, 5).map((g) => one(g.title, 60)).join('; ')}`);

  L.push('', `HABITS (${habits.length}):`);
  for (const h of lean ? habits.slice(0, 10) : habits) L.push(`- h:${h.id} ${one(h.name, 60)}: today ${h.log[day] ? 'done' : 'not yet'}, streak ${streak(h.log, day)}, last 30 days ${Math.round(rate(h.log, day) * 100)}%`);
  if (!habits.length) L.push('- none');

  L.push('', 'CHECK-INS, last 7 days (mood 1-5, energy 1-5):');
  let any = false;
  for (let i = lean ? 2 : 6; i >= 0; i--) {
    const date = addDays(day, -i);
    const j = ci.get(date);
    if (!j || !checkInWritten(j)) continue;
    any = true;
    const bits = [j.mood ? `mood ${MOODS[j.mood - 1]}` : '', j.energy ? `energy ${ENERGY[j.energy - 1]}` : '', j.win ? `win "${one(j.win)}"` : '', j.grateful ? `grateful "${one(j.grateful)}"` : '', includeEntries && j.notes ? `notes "${one(j.notes, 300)}"` : ''];
    L.push(`- ${fmtDay(date)}: ${bits.filter(Boolean).join(', ')}`);
  }
  if (!any) L.push('- none');

  const week = weekStart(day);
  const review = live(d.reviews).find((r) => r.week === week) ?? live(d.reviews).find((r) => r.week === addDays(week, -7));
  if (!lean && review && (review.wins || review.friction || review.focus)) {
    L.push('', `WEEKLY REVIEW (week of ${review.week}):`);
    if (review.wins) L.push(`- wins: ${one(review.wins, 300)}`);
    if (review.friction) L.push(`- what got in the way: ${one(review.friction, 300)}`);
    if (review.focus) L.push(`- focus: ${one(review.focus, 300)}`);
  }

  const friction = frictionInWeek(live(d.friction), week);
  if (!lean && friction.length) L.push('', `FRICTION LOG this week (things that bugged them):`, ...friction.slice(0, 12).map((f) => `- ${fmtDay(f.date)}: ${one(f.text, 120)}${f.areaId ? ` (${areaName(f.areaId) ?? ''})` : ''}`));
  const sparks = live(d.sparks);
  if (!lean && sparks.length) L.push('', `SPARKS (things that light them up): ${sparks.slice(0, 12).map((s) => one(s.text, 60)).join('; ')}`);

  // Journal patterns: always (no entry text).
  const written = new Set<string>([...entries.filter((e) => !isEmptyEntry(e)).map((e) => e.date), ...journal.filter(checkInWritten).map((j) => j.date)]);
  const wi = weekInsights(entries, journal, week);
  const pat = moodPatterns(entries, journal, day);
  const label = (p: { kind: string; label: string }) => (p.kind === 'focus' ? `focus on ${areaName(p.label) ?? p.label}` : p.label);
  L.push('', 'JOURNAL PATTERNS (no entry text):');
  L.push(`- writing streak ${journalStreak(written, day)} days; this week ${wi.written.filter(Boolean).length} of 7 days written, ${wi.entries} entries, ${wi.words} words`);
  L.push(`- moods this week: ${wi.days.map((x, k) => `${fmtDay(x).slice(0, 3)} ${wi.moods[k] ? MOODS[wi.moods[k]! - 1] : '-'}`).join(', ')}`);
  if (lean) return L.join('\n');
  if (wi.feelings.length) L.push(`- feelings this week: ${wi.feelings.map(([f, n]) => `${f} ${n}`).join(', ')}`);
  if (wi.focus.length) L.push(`- morning focus this week: ${wi.focus.map(([a, n]) => `${areaName(a) ?? a} ${n}`).join(', ')}`);
  if (wi.sleep.some(Boolean)) L.push(`- sleep this week: ${wi.days.map((x, k) => `${fmtDay(x).slice(0, 3)} ${wi.sleep[k] ? SLEEP[wi.sleep[k]! - 1] : '-'}`).join(', ')}`);
  if (pat.lifts.length || pat.drags.length) {
    L.push(`- last 30 days (${pat.moodDays} days with a mood): lifts ${pat.lifts.map((p) => `${label(p)} +${p.delta} over ${p.days} days`).join('; ') || 'none yet'}; drags ${pat.drags.map((p) => `${label(p)} ${p.delta} over ${p.days} days`).join('; ') || 'none yet'}`);
  } else L.push(`- last 30 days: not enough rated days for patterns yet (${pat.moodDays} with a mood)`);

  if (includeEntries) {
    const recent = entries.filter((e) => !isEmptyEntry(e) && e.date >= addDays(day, -13) && e.date <= day)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    L.push('', `JOURNAL ENTRIES, last 14 days (they switched on journal reading for this chat; ${recent.length} entries):`);
    let budget = 24000;
    for (const e of recent.reverse()) {
      const head = `- ${fmtDay(e.date)} · ${e.title ?? KIND_LABEL[e.kind]}`;
      const qa = (e.answers ?? []).filter((x) => x.a.trim()).map((x) => `  Q: ${one(x.q, 120)} A: ${one(x.a, 1200)}`);
      const body = e.body?.trim() ? [`  ${e.prompt ? `Prompt: ${one(e.prompt, 120)} ` : ''}${e.quote ? `Quote: "${one(e.quote.text, 120)}" ` : ''}${one(e.body, 2400)}`] : [];
      const tags = [e.sleep ? SLEEP[e.sleep - 1] : '', ...(e.focus ?? []).map((a) => `focus ${areaName(a) ?? a}`), ...(e.feelings ?? [])].filter(Boolean);
      const block = [head + (tags.length ? ` [${tags.join(', ')}]` : ''), ...qa, ...body].join('\n');
      if (block.length > budget) { L.push('- (older entries left out to keep this short)'); break; }
      budget -= block.length;
      L.push(block);
    }
    if (!recent.length) L.push('- none');
  }
  return L.join('\n');
}

/**
 * Safety net for the prompt rule: take snapshot ids (t:…, g:…, h:…, n:…, d:… of the user's real records) out of Buddy's text,
 * with the brackets around them. Only known ids are touched, so ordinary words with a colon stay.
 */
export function stripIds(text: string, ids: Iterable<string>): string {
  let out = text;
  for (const id of ids) {
    if (!id) continue;
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s?[(\\[]\\s*[tghndrcm]:${esc}\\s*[)\\]]|\\b[tghndrcm]:${esc}\\b`, 'g'), '');
  }
  return out.replace(/ {2,}/g, ' ').replace(/ ([,.;:!?])/g, '$1').trim();
}

// ---------- local model replies ----------
export interface RawCall { id: string; name: string; input: unknown }

/** An OpenAI-compatible chat completion (Ollama, LM Studio) → text + tool calls. Thinking tags are dropped. */
export function parseOpenAiReply(json: unknown): { text: string; calls: RawCall[] } {
  const msg = (json as { choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] })?.choices?.[0]?.message ?? {};
  // Thinking a model prints into its answer (Gemma writes <thought>…), closed or cut off, is never shown.
  const text = typeof msg.content === 'string' ? msg.content.replace(/<(think|thought)>[\s\S]*?(<\/\1>|$)/g, '').trim() : '';
  const calls: RawCall[] = [];
  if (Array.isArray(msg.tool_calls)) {
    msg.tool_calls.forEach((c: { id?: string; function?: { name?: string; arguments?: unknown } }, i: number) => {
      const name = c?.function?.name;
      if (!name) return;
      let input: unknown = c.function?.arguments;
      if (typeof input === 'string') { try { input = JSON.parse(input); } catch { input = {}; } }
      calls.push({ id: c.id ?? `call_${i}`, name, input });
    });
  }
  return { text, calls };
}

/**
 * Which Claude answers (v1.20.0): everyday chat goes to the everyday brain (Haiku unless Settings says Sonnet); planning a
 * day or week goes to Sonnet, which fits time blocks around the calendar more reliably.
 */
export const brainFor = (text: string): 'everyday' | 'deep' =>
  /\b(plan|planning|schedule|reschedule|time ?blocks?|block (out|off|time))\b/i.test(text) ? 'deep' : 'everyday';

/**
 * A local server's error reply in plain words (v1.24.0). LM Studio and Ollama answer {"error": "…"} or
 * {"error": {"message": "…"}}; a few known causes get a hint on how to fix them.
 */
export function localErrorText(status: number, body: string): string {
  let msg = body.trim();
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown };
    const e = j?.error;
    msg = typeof e === 'string' ? e : typeof (e as { message?: unknown })?.message === 'string' ? (e as { message: string }).message
      : typeof j?.message === 'string' ? j.message : msg;
  } catch { /* not JSON: keep the text */ }
  msg = msg.replace(/\s+/g, ' ').trim().slice(0, 160);
  let hint = '';
  if (/flash attention/i.test(msg)) hint = ' In LM Studio: My Models → the model’s gear → turn on Flash Attention (or turn off K/V cache quantization), then load it again.';
  else if (/context (length|window|size)|n_ctx|too (long|many tokens)|exceeds? the context/i.test(msg)) hint = ' Give the model a bigger context in LM Studio (16k or more), then load it again.';
  else if (/no models? (is )?loaded|model.*not (found|loaded)|failed to load/i.test(msg)) hint = ' Load the model in LM Studio (or check its name in Settings → Buddy).';
  else if (/out of memory|\boom\b|insufficient memory/i.test(msg)) hint = ' The computer ran out of memory: try a smaller model or a shorter context.';
  return `Your local model had a problem (error ${status})${msg ? `: “${msg}”` : ''}.${hint}`;
}

/** Phones can't open plain-http addresses on other machines (iOS and Android block them); they need https (Tailscale Serve). */
export const needsHttps = (url: string) =>
  /^http:\/\//i.test(url.trim()) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url.trim());

/** Suggestions for an empty chat, by time of day. */
export function starters(hour: number): string[] {
  if (hour >= 17 || hour < 4) return ['How did today go, honestly?', 'Help me plan tomorrow', 'What should I let go of tonight?', 'What patterns do you see in my week?'];
  if (hour < 12) return ['What should I focus on today?', 'Help me pick my big three', 'I feel stuck on a goal', 'What patterns do you see in my week?'];
  return ['What should I do next?', 'I have too much on. Help me cut', 'I feel stuck on a goal', 'What patterns do you see in my week?'];
}
