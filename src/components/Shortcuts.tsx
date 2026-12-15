import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, Text, View } from 'react-native';
import { HREF, isMacLike, isTypingTarget, keyLabel, matchShortcut, type ShortcutAction } from '@/lib/shortcuts';
import { today, useStore } from '@/lib/store';
import { radius, type, useTheme } from '@/theme';

/** Routes shown as a sheet over the page: a new sheet replaces them instead of stacking on top. */
const SHEETS = ['/add', '/capture', '/task', '/buddy', '/block', '/shortcuts'];

export const isMac = () => typeof navigator !== 'undefined' && isMacLike(navigator.platform);

/** Shortcuts on/off (Settings → Keyboard shortcuts). ⌘K / Ctrl K always works. Missing = on. */
export const useShortcutsOn = () => useStore((s) => s.settings.shortcutsOn !== false);

/**
 * The website's keyboard shortcuts (v1.28.0): one listener for the whole app, mounted in the root layout.
 * What each key does is in src/lib/shortcuts.ts; the list the user sees is /shortcuts (press ?).
 */
export function Shortcuts() {
  const path = usePathname();
  const pathRef = useRef(path);
  pathRef.current = path;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target as HTMLElement | null) || isTypingTarget(document.activeElement as HTMLElement | null);
      const action = matchShortcut(e, typing);
      if (!action) return;
      if (action !== 'capture' && action !== 'blur' && useStore.getState().settings.shortcutsOn === false) return;
      if (action !== 'blur') e.preventDefault();
      run(action, pathRef.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return null;
}

function run(action: ShortcutAction, path: string) {
  const href = HREF[action];
  if (href) { go(href, path); return; }
  switch (action) {
    case 'capture': open('/capture', path); break;
    case 'task': open('/task', path); break;
    case 'buddy': open('/buddy', path); break;
    case 'help': open('/shortcuts', path); break;
    case 'note': open({ pathname: '/note', params: { new: '1' } }, path); break;
    case 'entry': open({ pathname: '/entry', params: { kind: 'free', date: today() } }, path); break;
    case 'search': search(path); break;
    case 'blur': (document.activeElement as HTMLElement | null)?.blur?.(); break;
  }
}

/** Jump to a tab or page: close whatever is open on top first, so Back leads home instead of through a trail. */
function go(href: string, path: string) {
  if (path === href) return;
  if (router.canDismiss()) router.dismissAll();
  router.navigate(href as Href);
}

/** Open a sheet or a new page over the current one (a sheet already open is swapped for it). */
function open(href: Href, path: string) {
  const target = typeof href === 'string' ? href : href.pathname;
  if (path === target) return;
  if (SHEETS.includes(path)) router.replace(href);
  else router.push(href);
}

/** The search box on the page in front, if it has one. */
function visibleSearch(): HTMLInputElement | undefined {
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[aria-label^="Search"]'))
    .find((el) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]') && !el.closest('[inert]'));
}

/** "/": the search box on this page, or Tasks' search when this page has none. */
function search(path: string) {
  const here = visibleSearch();
  if (here) { here.focus(); here.select(); return; }
  go('/tasks', path);
  let tries = 0;
  const wait = () => {
    const el = visibleSearch();
    if (el) { el.focus(); el.select(); return; }
    if (++tries < 40) requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

/** A key drawn like a keyboard key, for the shortcuts list and the sidebar. */
export function Kbd({ label, small }: { label: string; small?: boolean }) {
  const t = useTheme();
  const h = small ? 20 : 24;
  return (
    <View style={{ minWidth: h, height: h, paddingHorizontal: small ? 5 : 7, borderRadius: radius.s, backgroundColor: t.block,
      borderWidth: 1, borderColor: t.line, borderBottomWidth: 2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[small ? type.meta : type.smallSemi, { color: small ? t.mute : t.ink2, lineHeight: small ? 14 : 16 }]}>{label}</Text>
    </View>
  );
}

export { keyLabel };
