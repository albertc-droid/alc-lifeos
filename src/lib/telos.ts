// The Why (TELOS, after danielmiessler's LifeOS): what your life is about, in a few short sections.
// One synced record (collection `telos`, id `main`). Pure, so Node can test it.
import type { Telos, TelosKey } from './types.ts';
import { daysBetween } from './dates.ts';

export const TELOS_ID = 'main';

/** Literal "\n" / "\t" that some AI replies put inside text, turned into real line breaks (v1.14.1). */
export const unescapeText = (s: string) => s.replace(/\\r\\n|\\n|\\r/g, '\n').replace(/\\t/g, ' ');

/** Section order, labels and the gentle prompt shown when a section is empty. */
export const TELOS_SECTIONS: { key: TelosKey; label: string; prompt: string }[] = [
  { key: 'mission', label: 'Mission', prompt: 'What is your life about? One or two sentences.' },
  { key: 'goals', label: 'Long-term goals', prompt: 'Where do you want to be in 3 to 5 years?' },
  { key: 'problems', label: 'Problems to solve', prompt: 'What problems, in your life or the world, do you most want to solve?' },
  { key: 'strategies', label: 'Strategies', prompt: 'How will you get there? The few approaches you trust.' },
  { key: 'challenges', label: 'Challenges', prompt: 'What tends to get in your way?' },
  { key: 'beliefs', label: 'Beliefs and values', prompt: 'What do you believe, and what do you stand for?' },
  { key: 'wisdom', label: 'Lessons I live by', prompt: 'Lines you want to remember. One per line.' },
];

/** A section counts as stale (worth a fresh look) after this many days. */
export const STALE_DAYS = 90;

export const telosText = (t: Telos | undefined, key: TelosKey) => (t?.[key] ?? '').trim();

export function isStale(t: Telos | undefined, key: TelosKey, today: string): boolean {
  const at = t?.sectionUpdated?.[key];
  return !!telosText(t, key) && !!at && daysBetween(at, today) > STALE_DAYS;
}

export const filledCount = (t: Telos | undefined) => TELOS_SECTIONS.filter((s) => telosText(t, s.key)).length;

/** The changes for one section: its text plus "updated today", keeping the other sections' dates. */
export function telosPatch(t: Telos | undefined, key: TelosKey, text: string, today: string): Partial<Telos> {
  return { [key]: text, sectionUpdated: { ...(t?.sectionUpdated ?? {}), [key]: today } };
}

/** TELOS.md: one `##` section each, in the same shape as Miessler's TELOS, for Claude Code and other tools. */
export function telosMarkdown(t: Telos | undefined, sparks: string[] = []): string {
  const out = ['# TELOS', ''];
  for (const s of TELOS_SECTIONS) {
    const text = telosText(t, s.key);
    if (!text) continue;
    out.push(`## ${s.label}`, '', text, '');
  }
  if (sparks.length) out.push('## Sparks', '', ...sparks.map((x) => `- ${x}`), '');
  return out.join('\n').trimEnd() + '\n';
}

/** A short plain-text block for Buddy and the weekly coach (empty when nothing is written yet). */
export function telosSummary(t: Telos | undefined, keys: TelosKey[], max = 400): string[] {
  const one = (s: string) => { const x = s.replace(/\s+/g, ' ').trim(); return x.length > max ? `${x.slice(0, max - 1)}…` : x; };
  return TELOS_SECTIONS.filter((s) => keys.includes(s.key) && telosText(t, s.key)).map((s) => `${s.label}: ${one(telosText(t, s.key))}`);
}
