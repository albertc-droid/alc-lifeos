// The Buddy interview (Why layer part 3, v1.13.0): ten questions as cards, an optional short follow-up from Buddy on
// a few of them, then Buddy drafts the Why, area scores, a few goals, habits and sparks for the user to tick through.
// Pure (no app imports), so Node can test it.
import { areaIdFor, type ToolDef } from './buddy.ts';
import { unescapeText } from './telos.ts';
import type { Area, TelosKey } from './types.ts';

export interface Question { id: string; q: string; hint: string; telos?: TelosKey }

export const QUESTIONS: Question[] = [
  { id: 'mission', q: 'If your next few years had a headline, what would it be?', hint: 'What is your life about, right now? Rough is fine.', telos: 'mission' },
  { id: 'going_well', q: 'What’s going well in your life right now?', hint: 'Big or small. What do you want more of?' },
  { id: 'problems', q: 'What problems do you most want to solve, in your life or in the world?', hint: 'The things that bother you enough to act on.', telos: 'problems' },
  { id: 'future', q: 'Picture yourself 3 to 5 years from now, on a good day. What does it look like?', hint: 'Where you are, what you do, who’s around.', telos: 'goals' },
  { id: 'strategies', q: 'When you’ve made real progress before, what made it work?', hint: 'Routines, people, approaches you trust.', telos: 'strategies' },
  { id: 'challenges', q: 'What tends to get in your way?', hint: 'Habits, fears, situations. Honest beats impressive.', telos: 'challenges' },
  { id: 'beliefs', q: 'What do you believe in and stand for?', hint: 'Values, principles, the kind of person you want to be.', telos: 'beliefs' },
  { id: 'areas', q: 'Which areas of your life feel most off right now, and which feel strong?', hint: 'Health, work, growth, relationships, money, fun.' },
  { id: 'season', q: 'What would make the next 12 weeks a win? And which daily habit would help most?', hint: 'One to three things, and one small daily action.' },
  { id: 'sparks', q: 'What small things light you up?', hint: 'Live music, a long walk, cooking for friends…', telos: 'wisdom' },
];

/** Buddy asks at most this many follow-ups in one interview, so it stays around 15 minutes. */
export const MAX_FOLLOWUPS = 3;

export interface Answer { a: string; followQ?: string; followA?: string }
export type Answers = Record<string, Answer>;

/** Whether an answer is worth a follow-up question (long enough to dig into, not asked yet). `followQ: ''` = Buddy had none. */
export const wantsFollowUp = (ans: Answer | undefined, used: number) =>
  !!ans && ans.a.trim().length >= 25 && ans.followQ === undefined && used < MAX_FOLLOWUPS;

export const FOLLOWUP_SYSTEM =
  'You are Buddy, a warm, curious companion inside the user\'s life app. They are answering an interview that helps them write down what their life is about. ' +
  'Read the question and their answer. If ONE short follow-up question (under 20 words, plain and friendly, no preamble) would clearly help them say what they mean, ' +
  'for example because the answer is vague or lists several things, reply with only that question. Otherwise reply with exactly: NONE';

/** The follow-up question from the model's reply, or null for NONE / anything unusable. */
export function parseFollowUp(text: string): string | null {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^["“]|["”]$/g, '').trim();
  if (!t || /^none\b/i.test(t) || t.length > 160) return null;
  return t.split('\n')[0].trim();
}

export interface DraftArea { areaId: string; name: string; now: number; target: number }
export interface Draft {
  telos: Partial<Record<TelosKey, string>>;
  areas: DraftArea[];
  goals: { title: string; why?: string; areaId: string | null }[];
  habits: { name: string; areaId: string | null }[];
  sparks: string[];
}

const s = (description: string) => ({ type: 'string', description });
const named = (props: Record<string, unknown>, required: string[]) => ({ type: 'object', properties: props, required, additionalProperties: false });

export const DRAFT_TOOL: ToolDef = {
  name: 'draft_why',
  description: 'Save the draft of the user\'s Why and starting plan, built from their interview answers. Call exactly once.',
  input_schema: named({
    mission: s('One or two sentences: what their life is about now. In their words where possible.'),
    long_term_goals: s('Where they want to be in 3 to 5 years, a few short lines.'),
    problems: s('Problems they want to solve, one per line.'),
    strategies: s('Approaches that work for them, one per line.'),
    challenges: s('What gets in their way, one per line.'),
    beliefs: s('Beliefs and values, one per line.'),
    lessons: s('Optional: lines to live by they expressed, one per line.'),
    areas: { type: 'array', description: 'Now and target scores (1-10) for life areas they talked about. Use the exact area names given.',
      items: named({ name: s('One of the life area names given.'), now: { type: 'integer' }, target: { type: 'integer' } }, ['name', 'now', 'target']) },
    goals: { type: 'array', description: '1 to 3 goals for the next 12 weeks, concrete.',
      items: named({ title: s('Short, concrete goal.'), why: s('Why it matters, in their words.'), area: s('Optional life area name.') }, ['title']) },
    habits: { type: 'array', description: '1 to 3 small daily habits.',
      items: named({ name: s('Short habit, e.g. "10 min walk".'), area: s('Optional life area name.') }, ['name']) },
    sparks: { type: 'array', items: { type: 'string' }, description: 'Small things that light them up, short phrases.' },
  }, ['mission']),
};

export function draftSystem(areas: Pick<Area, 'name' | 'score'>[], existing: { goals: string[]; habits: string[] }): string {
  return [
    'You are Buddy, inside the user\'s life app. They just answered an interview about what their life is about.',
    'Draft their Why and a small starting plan, then call draft_why exactly once.',
    'Rules: use their own words where you can; be concise and concrete; never invent facts they did not say; leave a field empty rather than guess.',
    'Write sections as short lines (one idea per line). Scores: now = how the area feels today, target = where they want it, both 1-10; only for areas they mentioned.',
    `Their life areas (name: current score): ${areas.map((a) => `${a.name}: ${a.score}`).join(', ') || 'none'}.`,
    existing.goals.length ? `Goals they already have (don't repeat): ${existing.goals.join('; ')}.` : '',
    existing.habits.length ? `Habits they already track (don't repeat): ${existing.habits.join('; ')}.` : '',
  ].filter(Boolean).join('\n');
}

/** The interview as one message for the drafting call. */
export function answersText(answers: Answers): string {
  return QUESTIONS.map((q) => {
    const a = answers[q.id];
    if (!a?.a.trim()) return `Q: ${q.q}\nA: (skipped)`;
    return `Q: ${q.q}\nA: ${a.a.trim()}${a.followQ && a.followA?.trim() ? `\nFollow-up: ${a.followQ}\nA: ${a.followA.trim()}` : ''}`;
  }).join('\n\n');
}

const clip = (v: unknown, n: number) => (typeof v === 'string' ? unescapeText(v).trim().slice(0, n) : '');
const score = (v: unknown) => { const n = Math.round(Number(v)); return n >= 1 && n <= 10 ? n : null; };

/** Check the model's draft against the user's data: known areas only, scores 1–10, short texts, a few items each. */
export function parseDraft(input: unknown, areas: Pick<Area, 'id' | 'name'>[]): Draft | null {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const telos: Draft['telos'] = {};
  const map: [string, TelosKey][] = [['mission', 'mission'], ['long_term_goals', 'goals'], ['problems', 'problems'], ['strategies', 'strategies'], ['challenges', 'challenges'], ['beliefs', 'beliefs'], ['lessons', 'wisdom']];
  for (const [from, to] of map) { const v = clip(i[from], 1200); if (v) telos[to] = v; }
  const arr = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const seen = new Set<string>();
  const draftAreas: DraftArea[] = [];
  for (const a of arr(i.areas)) {
    const id = areaIdFor(a?.name, areas); const now = score(a?.now); const target = score(a?.target);
    if (!id || !now || !target || seen.has(id)) continue;
    seen.add(id);
    draftAreas.push({ areaId: id, name: areas.find((x) => x.id === id)!.name, now, target });
  }
  const goals = arr(i.goals).map((g) => ({ title: clip(g?.title, 120), why: clip(g?.why, 400) || undefined, areaId: areaIdFor(g?.area, areas) })).filter((g) => g.title).slice(0, 3);
  const habits = arr(i.habits).map((h) => ({ name: clip(h?.name, 60), areaId: areaIdFor(h?.area, areas) })).filter((h) => h.name).slice(0, 3);
  const sparks = (Array.isArray(i.sparks) ? i.sparks : []).map((x) => clip(x, 80)).filter(Boolean).slice(0, 6);
  if (!telos.mission && !Object.keys(telos).length) return null;
  return { telos, areas: draftAreas, goals, habits, sparks };
}

/** Pull a JSON object out of plain text (local models that can't use tools). */
export function jsonFromText(text: string): unknown {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** No AI: use the answers as they are for the sections they map to. */
export function plainDraft(answers: Answers): Draft {
  const telos: Draft['telos'] = {};
  for (const q of QUESTIONS) {
    const a = answers[q.id];
    if (!q.telos || !a?.a.trim() || q.id === 'sparks') continue;
    telos[q.telos] = [a.a.trim(), a.followA?.trim()].filter(Boolean).join('\n');
  }
  const sparkText = answers.sparks?.a ?? '';
  const sparks = sparkText.split(/[,\n;]+/).map((x) => x.replace(/…$/, '').trim()).filter((x) => x.length > 1).slice(0, 6);
  return { telos, areas: [], goals: [], habits: [], sparks };
}
