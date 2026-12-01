// Health numbers (roadmap step 4, v1.15.0): sleep, steps and resting heart rate per day, sent by an Apple Shortcut
// to the "health" Edge Function and synced like everything else (collection `health`, id = the day). Pure.
import { addDays } from './dates.ts';
import type { Health } from './types.ts';

export const fmtSleep = (min?: number | null) => {
  if (min == null) return '';
  const h = Math.floor(min / 60); const m = Math.round(min % 60);
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
};
export const fmtSteps = (n?: number | null) => (n == null ? '' : n.toLocaleString('en-US'));

const live = (r: Record<string, Health> | Health[]) => (Array.isArray(r) ? r : Object.values(r)).filter((h) => !h.deleted);

/** Today's line: last night's sleep (saved on the wake-up day) and yesterday's steps. */
export function healthToday(records: Record<string, Health>, day: string): { sleep?: number; steps?: number; restingHr?: number; stepsDay?: string } | null {
  const t = records[day]; const y = records[addDays(day, -1)];
  const out = {
    sleep: t && !t.deleted ? t.sleepMinutes : undefined,
    restingHr: t && !t.deleted ? t.restingHr : undefined,
    steps: t && !t.deleted && t.steps != null ? t.steps : y && !y.deleted ? y.steps : undefined,
    stepsDay: t && !t.deleted && t.steps != null ? day : addDays(day, -1),
  };
  return out.sleep == null && out.steps == null && out.restingHr == null ? null : out;
}

export function healthLine(h: ReturnType<typeof healthToday>, day: string): string {
  if (!h) return '';
  return [
    h.sleep != null ? `Slept ${fmtSleep(h.sleep)}` : '',
    h.steps != null ? `${fmtSteps(h.steps)} steps${h.stepsDay !== day ? ' yesterday' : ' today'}` : '',
    h.restingHr != null ? `resting heart ${h.restingHr}` : '',
  ].filter(Boolean).join(' · ');
}

/** The week's sleep (minutes) and steps per day, Monday first. */
export function weekHealth(records: Record<string, Health>, monday: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const at = (d: string) => (records[d] && !records[d].deleted ? records[d] : undefined);
  return { days, sleep: days.map((d) => at(d)?.sleepMinutes ?? null), steps: days.map((d) => at(d)?.steps ?? null) };
}

/** Sleep tags for mood patterns: "7h+ sleep" and "under 6h sleep" on the wake-up day. */
export function sleepTag(min?: number | null): { key: string; label: string } | null {
  if (min == null) return null;
  if (min >= 420) return { key: 'hk7', label: '7h+ sleep' };
  if (min < 360) return { key: 'hk6', label: 'under 6h sleep' };
  return null;
}

/** For Buddy: the last 7 days, newest first, plus averages. */
export function healthSummary(records: Record<string, Health> | Health[], today: string): string[] {
  const rows = live(records).filter((h) => h.date <= today && h.date > addDays(today, -7)).sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return [];
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sl = avg(rows.map((r) => r.sleepMinutes).filter((x): x is number => x != null));
  const st = avg(rows.map((r) => r.steps).filter((x): x is number => x != null));
  const lines = rows.map((r) => `- ${r.date}: ${[r.sleepMinutes != null ? `slept ${fmtSleep(r.sleepMinutes)}` : '', r.steps != null ? `${fmtSteps(r.steps)} steps` : '', r.restingHr != null ? `resting HR ${r.restingHr}` : ''].filter(Boolean).join(', ')}`);
  return [`7-day average: ${[sl != null ? `sleep ${fmtSleep(Math.round(sl))}` : '', st != null ? `${fmtSteps(Math.round(st))} steps` : ''].filter(Boolean).join(', ')}`, ...lines];
}
