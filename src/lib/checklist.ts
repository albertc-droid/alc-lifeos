// A checklist inside a task (v1.61.0). Pure, so Node can test it.
import type { TaskItem } from './types.ts';

export const MAX_ITEMS = 60;

/** "eggs, milk and bread" or one per line → separate items. One item with no commas stays as typed. */
export function splitItems(text: string): string[] {
  const parts = text.split(/\n|;|,(?!\d)/).map((s) => s.replace(/^\s*(?:[-*•☐]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (parts.length > 1) parts[parts.length - 1] = parts[parts.length - 1].replace(/^and\s+/i, '');
  return parts.map((s) => s.slice(0, 120));
}

/** New items on the end, skipping ones already there (any capitals). */
export function addItems(have: TaskItem[] | undefined, titles: string[], id: () => string): TaskItem[] {
  const out = [...(have ?? [])];
  const seen = new Set(out.map((x) => x.title.toLowerCase()));
  for (const title of titles) {
    const clean = title.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!clean || seen.has(clean.toLowerCase()) || out.length >= MAX_ITEMS) continue;
    seen.add(clean.toLowerCase());
    out.push({ id: id(), title: clean, done: false });
  }
  return out;
}

/** "2/5", or "" with no checklist. */
export const progressText = (items: TaskItem[] | undefined): string => (items?.length ? `${items.filter((x) => x.done).length}/${items.length}` : '');
