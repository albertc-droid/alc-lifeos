/**
 * What the + button offers (v1.29.0, after Slack's iPhone + menu, from the user's screenshot).
 * Pure, so a test can check it lines up with the keyboard shortcuts. The menu itself is src/app/add.tsx.
 *
 * Rows: quick capture first (v1.38.1, the user's pick: the one-line card for a task, note, something that bugged
 * you or a spark, in the same style as the rest; it was a wide outline button at the bottom before), then the
 * things you make on their own page.
 */
import type { ShortcutAction } from './shortcuts.ts';

export type PlusId = 'task' | 'note' | 'entry' | 'focus' | 'capture' | 'dump' | 'snap';

export interface PlusItem {
  id: PlusId;
  title: string;
  sub: string;
  /** Ionicons name (outline). */
  icon: string;
  /** The website key that does the same, shown beside the row on a computer. */
  shortcut?: ShortcutAction;
}

export const PLUS_ROWS: PlusItem[] = [
  { id: 'capture', title: 'Quick capture', sub: 'One line, sort it later', icon: 'flash-outline', shortcut: 'capture' },
  { id: 'dump', title: 'Brain dump', sub: 'Say it all, then pick what to keep', icon: 'mic-outline' },
  { id: 'snap', title: 'Snap anything', sub: 'A photo or screenshot, sorted for you', icon: 'scan-outline' },
  { id: 'task', title: 'Task', sub: 'Something to do, with a day and details', icon: 'checkbox-outline', shortcut: 'task' },
  { id: 'note', title: 'Note', sub: 'A full page to write on', icon: 'create-outline', shortcut: 'note' },
  { id: 'entry', title: 'Journal', sub: 'Write about today', icon: 'book-outline', shortcut: 'entry' },
  { id: 'focus', title: 'Focus', sub: 'Start a focus timer', icon: 'timer-outline' },
];

/** Where each choice leads (an Expo Router href). `day` is today's date (YYYY-MM-DD) for the journal entry. */
export function plusHref(id: PlusId, day: string): string | { pathname: string; params: Record<string, string> } {
  switch (id) {
    case 'task': return '/task';
    case 'note': return { pathname: '/note', params: { new: '1' } };
    case 'entry': return { pathname: '/entry', params: { kind: 'free', date: day } };
    case 'focus': return '/focus';
    case 'capture': return '/capture';
    case 'dump': return '/dump';
    case 'snap': return '/snap';
  }
}
