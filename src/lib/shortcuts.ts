/**
 * Keyboard shortcuts for the website (v1.28.0). Pure: what each key does and when it counts.
 * The listener that runs them is `useShortcuts` in src/components/Shortcuts.tsx; the list the user sees is /shortcuts.
 *
 * Single keys (no Ctrl / ⌘ / Alt), so they never clash with the browser or the computer, and never while you're
 * typing in a box. The one exception is ⌘K / Ctrl K, which works everywhere: since v1.32.0 it opens search (like
 * Spotlight); before that it opened quick capture, which is now C (and a row in search).
 */

export type ShortcutAction =
  | 'today' | 'tasks' | 'hub' | 'goals' | 'journal'
  | 'time' | 'people' | 'money' | 'notes' | 'settings'
  | 'capture' | 'task' | 'note' | 'entry' | 'buddy'
  | 'spotlight' | 'search' | 'help' | 'blur';

export type ShortcutGroup = 'Go to' | 'Make something' | 'Anywhere';

export interface Shortcut {
  action: ShortcutAction;
  /** Keys as typed (e.key). Letters in lower case. */
  keys: string[];
  label: string;
  group: ShortcutGroup;
}

export const SHORTCUTS: Shortcut[] = [
  { action: 'today', keys: ['1'], label: 'Today', group: 'Go to' },
  { action: 'tasks', keys: ['2'], label: 'Tasks', group: 'Go to' },
  { action: 'hub', keys: ['3'], label: 'Hub', group: 'Go to' },
  { action: 'goals', keys: ['4'], label: 'Goals', group: 'Go to' },
  { action: 'journal', keys: ['5'], label: 'Journal', group: 'Go to' },
  { action: 'time', keys: ['6'], label: 'Time', group: 'Go to' },
  { action: 'people', keys: ['7'], label: 'People', group: 'Go to' },
  { action: 'money', keys: ['8'], label: 'Money', group: 'Go to' },
  { action: 'notes', keys: ['9'], label: 'Notes', group: 'Go to' },
  { action: 'settings', keys: [','], label: 'Settings', group: 'Go to' },
  { action: 'capture', keys: ['c'], label: 'Quick capture', group: 'Make something' },
  { action: 'task', keys: ['t'], label: 'New task, with all the details', group: 'Make something' },
  { action: 'note', keys: ['n'], label: 'New note on a full page', group: 'Make something' },
  { action: 'entry', keys: ['j'], label: 'Write in your journal', group: 'Make something' },
  { action: 'buddy', keys: ['b'], label: 'Ask Buddy', group: 'Make something' },
  { action: 'spotlight', keys: [], label: 'Search everything in Buddy', group: 'Anywhere' },
  { action: 'search', keys: ['/'], label: 'Search this page (or your tasks)', group: 'Anywhere' },
  { action: 'help', keys: ['?'], label: 'Show these shortcuts', group: 'Anywhere' },
  { action: 'blur', keys: ['Escape'], label: 'Close a window, or leave the box you’re typing in', group: 'Anywhere' },
];

export const GROUPS: ShortcutGroup[] = ['Go to', 'Make something', 'Anywhere'];

/** Where the "Go to" keys lead. */
export const HREF: Partial<Record<ShortcutAction, string>> = {
  today: '/', tasks: '/tasks', hub: '/hub', goals: '/goals', journal: '/journal',
  time: '/time', people: '/people', money: '/money', notes: '/notes', settings: '/settings',
};

/** The key a shortcut shows in the sidebar or the list ("1", "C", "⌘K"). */
export function keyLabel(action: ShortcutAction, mac: boolean): string {
  if (action === 'spotlight') return mac ? '⌘K' : 'Ctrl K';
  const k = SHORTCUTS.find((x) => x.action === action)?.keys[0] ?? '';
  return k === 'Escape' ? 'Esc' : k.length === 1 ? k.toUpperCase() : k;
}

/** A key that only counts on one page (v1.32.0), like Tasks' filter tabs. Never one of the keys in SHORTCUTS. */
export interface PageKey { id: string; key: string; label: string }

/** Page keys by route. Tasks: the filter tabs along the top (`id` is the filter). */
export const PAGE_KEYS: Record<string, PageKey[]> = {
  '/tasks': [
    { id: 'today', key: 'd', label: 'Today' },
    { id: 'upcoming', key: 'u', label: 'Next 14 days' },
    { id: 'inbox', key: 'i', label: 'Inbox' },
    { id: 'waiting', key: 'w', label: 'Waiting' },
    { id: 'promised', key: 'p', label: 'Promises' },
    { id: 'all', key: 'a', label: 'All open' },
    { id: 'done', key: 'x', label: 'Done' },
  ],
};

/** The pages with their own keys, and their names for the shortcuts list. */
export const PAGE_NAMES: Record<string, string> = { '/tasks': 'On the Tasks page' };

/** The key for one of a page's own keys, as shown ("D"), or '' if it has none. */
export function pageKeyLabel(path: string, id: string): string {
  return (PAGE_KEYS[path]?.find((x) => x.id === id)?.key ?? '').toUpperCase();
}

export interface KeyPress {
  key: string;
  ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean;
  repeat?: boolean; isComposing?: boolean;
}

/**
 * Which shortcut a key press is, or null.
 * `typing`: the focus is in a text box (then only ⌘K / Ctrl K and Escape count). ⌘K / Ctrl K is search.
 */
export function matchShortcut(e: KeyPress, typing: boolean): ShortcutAction | null {
  if (e.isComposing || e.key === 'Process' || e.key === 'Dead') return null; // writing with an input method
  const mod = !!(e.ctrlKey || e.metaKey);
  if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') return e.repeat ? null : 'spotlight';
  if (e.key === 'Escape') return typing ? 'blur' : null; // outside a box, open windows close themselves on Escape
  if (typing || mod || e.altKey || e.repeat) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const hit = SHORTCUTS.find((x) => x.action !== 'blur' && x.keys.includes(k));
  return hit ? hit.action : null;
}

/** Which of the page's own keys a press is (its `id`), or null. Same rules as the single keys above. */
export function matchPageKey(e: KeyPress, typing: boolean, path: string): string | null {
  const list = PAGE_KEYS[path];
  if (!list || typing || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return list.find((x) => x.key === k)?.id ?? null;
}

/** Is this element somewhere you type? (an input, a text area, a select or editable text) */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; type?: string } | null | undefined): boolean {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true;
  if (tag !== 'INPUT') return false;
  const type = (el.type ?? 'text').toLowerCase();
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type);
}

export function isMacLike(platform: string | undefined): boolean {
  return /Mac|iPhone|iPad|iPod/.test(platform ?? '');
}
