import { addDays, fmtDay } from './dates.ts';
import { goalProgress, rate, weekStats } from './stats.ts';
import { selectAreas, selectFriction, selectGoals, selectHabits, selectTasks, selectTelos, today, type LifeState } from './store.ts';
import { telosSummary } from './telos.ts';
import { biggestGaps, fmtGap, frictionInWeek, targetOf } from './why.ts';
import { askAI } from './ai';

/** Plain-text snapshot of the week — sent to the coach, or shared to the Claude app by hand. */
export function weekSummary(s: LifeState, week: string): string {
  const d = today();
  const areas = selectAreas(s);
  const tasks = selectTasks(s);
  const habits = selectHabits(s);
  const goals = selectGoals(s).filter((g) => g.status === 'active');
  const journal = Object.values(s.journal).filter((j) => !j.deleted);
  const st = weekStats({ tasks, habits, journal, goals }, week, d);
  const end = addDays(week, 6);
  const areaName = (id?: string | null) => areas.find((a) => a.id === id)?.name ?? 'No area';
  const review = s.reviews[week];

  const lines: string[] = [];
  lines.push(`WEEK ${fmtDay(week)} – ${fmtDay(end)}`);
  // The Why: what this week is in service of.
  telosSummary(selectTelos(s), ['mission', 'problems', 'strategies'], 300).forEach((l) => lines.push(l));
  lines.push(`Life areas (now/target, 1-10): ${areas.map((a) => `${a.name} ${a.score}/${targetOf(a)}`).join(', ')}`);
  const gaps = biggestGaps(areas);
  if (gaps.length) lines.push(`Biggest gaps: ${gaps.map(fmtGap).join('; ')}`);
  lines.push(`Tasks done this week: ${st.tasksDone}`);
  tasks.filter((t) => t.done && t.doneAt && t.doneAt >= week && t.doneAt <= end).slice(0, 25)
    .forEach((t) => lines.push(`  ✓ ${t.title} [${areaName(t.areaId)}]`));
  const overdue = tasks.filter((t) => !t.done && t.due && t.due < d);
  lines.push(`Open overdue tasks: ${overdue.length}${overdue.length ? ` (e.g. ${overdue.slice(0, 5).map((t) => t.title).join('; ')})` : ''}`);
  lines.push(`Habits (30-day rate): ${habits.map((h) => `${h.name} ${Math.round(rate(h.log, d) * 100)}%`).join(', ') || 'none'}`);
  lines.push(`Avg mood this week: ${st.avgMood ? st.avgMood.toFixed(1) + '/5' : 'not logged'}`);
  journal.filter((j) => j.date >= week && j.date <= end && j.win).forEach((j) => lines.push(`  Win ${fmtDay(j.date)}: ${j.win}`));
  lines.push(`Active goals: ${goals.map((g) => `${g.title} (${Math.round(goalProgress(g) * 100)}%${g.target ? `, due ${g.target}` : ''})`).join('; ') || 'none'}`);
  if (review?.wins) lines.push(`My wins: ${review.wins}`);
  const friction = frictionInWeek(selectFriction(s), week);
  if (friction.length) {
    lines.push(`Friction log (${friction.length} this week):`);
    friction.slice(0, 20).forEach((f) => lines.push(`  ✗ ${fmtDay(f.date)}: ${f.text}${f.areaId ? ` [${areaName(f.areaId)}]` : ''}`));
  }
  if (review?.friction) lines.push(`What got in the way: ${review.friction}`);
  if (review?.focus) lines.push(`Next week's focus: ${review.focus}`);
  return lines.join('\n');
}

export const COACH_PROMPT =
  'You are my direct, encouraging personal coach. Read my week below and reply in plain text (no markdown headers), under 180 words: ' +
  '1) what is working (2 short bullets), 2) the blind spot I am not seeing (look at the gaps between now and target scores, and repeats in the friction log), ' +
  '3) three concrete focuses for next week, ' +
  '4) one small experiment to try. Be specific to my data, honest, and practical.';

/** The weekly coach: Claude through the "buddy" Edge Function, or the local model, whichever Buddy uses (Settings → Buddy). */
export async function askCoach(summary: string): Promise<string> {
  const { text } = await askAI({ system: COACH_PROMPT, messages: [{ role: 'user', content: summary }], effort: 'medium', brain: 'deep' });
  if (!text.trim()) throw new Error('The coach returned nothing. Try again.');
  return text.trim();
}
