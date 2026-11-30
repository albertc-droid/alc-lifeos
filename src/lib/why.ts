// The "why" layer, part 1: wheel-of-life targets, sparks and the friction log.
// Pure functions only, so Node can test them.
import { addDays } from './dates.ts';
import { matchArea } from './quickAdd.ts';
import type { Area, Friction, Goal, Spark } from './types.ts';

export const DEFAULT_TARGET = 8;

export const targetOf = (a: Pick<Area, 'target'>) => a.target ?? DEFAULT_TARGET;
export const clampScore = (n: number) => Math.max(1, Math.min(10, Math.round(n)));

export interface Gap {
  area: Area;
  gap: number;
}

/** Areas furthest below their target, biggest first (ties keep wheel order). Areas at or above target are left out. */
export function biggestGaps(areas: Area[], n = 2): Gap[] {
  return areas
    .map((area) => ({ area, gap: targetOf(area) - area.score }))
    .filter((g) => g.gap > 0)
    .sort((a, b) => b.gap - a.gap || a.area.order - b.area.order)
    .slice(0, n);
}

/** The first gap whose area has no active goal: that's where a nudge to set one helps. */
export function gapNeedingGoal(gaps: Gap[], goals: Goal[]): Area | null {
  const hit = gaps.find((g) => !goals.some((x) => x.status === 'active' && x.areaId === g.area.id && !x.deleted));
  return hit ? hit.area : null;
}

export const fmtGap = (g: Gap) => `${g.area.name} ${g.area.score}→${targetOf(g.area)}`;

/** Small string hash (FNV-1a), stable across platforms. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Spark of the day: the same pick all day (seeded by date), `offset` steps through the rest ("Another"). */
export function pickSpark(sparks: Spark[], date: string, offset = 0): Spark | null {
  if (!sparks.length) return null;
  const sorted = [...sparks].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return sorted[(hash(date) + offset) % sorted.length];
}

/** "Live music on a weeknight #fun" → text + category. Only a trailing #tag counts. */
export function parseSpark(input: string): { text: string; category: string | null } {
  const m = input.trim().match(/^(.*?)\s*#([\w-]+)$/);
  if (m && m[1].trim()) return { text: m[1].trim(), category: m[2].toLowerCase() };
  return { text: input.trim(), category: null };
}

/** "Meetings ran over again #work" → text + area. The #tag is removed only when it matches an area. */
export function parseFriction(input: string, areas: Pick<Area, 'id' | 'name'>[]): { text: string; areaId: string | null } {
  let areaId: string | null = null;
  const text = ` ${input} `.replace(/\s#([\w-]+)(?=\s)/g, (m, tag: string) => {
    const id = matchArea(tag, areas);
    if (id && !areaId) { areaId = id; return ' '; }
    return m;
  });
  return { text: text.replace(/\s+/g, ' ').trim(), areaId };
}

/** Friction entries dated inside the week starting `week` (a Monday), oldest first. */
export function frictionInWeek(entries: Friction[], week: string): Friction[] {
  const end = addDays(week, 6);
  return entries
    .filter((f) => !f.deleted && f.date >= week && f.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
}
