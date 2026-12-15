/**
 * What the + button offers (v1.29.0, after Slack's iPhone + menu, from the user's screenshot).
 * Pure, so a test can check it lines up with the keyboard shortcuts. The menu itself is src/app/add.tsx.
 *
 * Rows: the things you make on their own page. The wide button at the bottom: quick capture, the one-line card
 * (task, note, something that bugged you, a spark), which is what the + did on its own before.
 */
import type { ShortcutAction } from './shortcuts.ts';

export type PlusId = 'task' | 'note' | 'entry' | 'focus' | 'capture';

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
  { id: 'task', title: 'Task', sub: 'Something to do, with a day and details', icon: 'checkbox-outline', shortcut: 'task' },
  { id: 'note', title: 'Note', sub: 'A full page to write on', icon: 'create-outline', shortcut: 'note' },
  { id: 'entry', title: 'Journal', sub: 'Write about today', icon: 'book-outline', shortcut: 'entry' },
  { id: 'focus', title: 'Focus', sub: 'Start a focus timer', icon: 'timer-outline' },
];

export const PLUS_MAIN: PlusItem = { id: 'capture', title: 'Quick capture', sub: 'One line: a task, note, bug or spark', icon: 'flash-outline', shortcut: 'capture' };

/** Where each choice leads (an Expo Router href). `day` is today's date (YYYY-MM-DD) for the journal entry. */
export function plusHref(id: PlusId, day: string): string | { pathname: string; params: Record<string, string> } {
  switch (id) {
    case 'task': return '/task';
    case 'note': return { pathname: '/note', params: { new: '1' } };
    case 'entry': return { pathname: '/entry', params: { kind: 'free', date: day } };
    case 'focus': return '/focus';
    case 'capture': return '/capture';
  }
}
