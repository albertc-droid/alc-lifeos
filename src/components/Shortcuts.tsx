import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { HINT_DELAY_MS, hintOnKeyDown, useKeyHints } from '@/lib/keyHints';
import { HREF, isMacLike, isTypingTarget, keyLabel, matchPageKey, matchShortcut, type ShortcutAction } from '@/lib/shortcuts';
import { today, useStore } from '@/lib/store';
import { radius, type, useTheme } from '@/theme';

/** Routes shown as a sheet over the page: a new sheet replaces them instead of stacking on top. */
const SHEETS = ['/add', '/capture', '/task', '/buddy', '/block', '/shortcuts', '/search', '/note-options'];

export const isMac = () => typeof navigator !== 'undefined' && isMacLike(navigator.platform);

/** Shortcuts on/off (Settings → Keyboard shortcuts). ⌘K / Ctrl K (search) always works. Missing = on. */
export const useShortcutsOn = () => useStore((s) => s.settings.shortcutsOn !== false);

const PAGE_KEY_EVENT = 'buddy-page-key';

/** Run `fn(id)` when one of this page's own keys (PAGE_KEYS in src/lib/shortcuts.ts) is pressed on the website. */
export function usePageKey(path: string, fn: (id: string) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ path: string; id: string }>).detail;
      if (d?.path === path) ref.current(d.id);
    };
    window.addEventListener(PAGE_KEY_EVENT, on);
    return () => window.removeEventListener(PAGE_KEY_EVENT, on);
  }, [path]);
}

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
    const mac = isMac();
    // Key hints: Ctrl (⌘ on a Mac) held alone for a moment shows every key as a badge; anything else hides them.
    let wait: ReturnType<typeof setTimeout> | undefined;
    const hide = () => {
      if (wait) { clearTimeout(wait); wait = undefined; }
      if (useKeyHints.getState().on) useKeyHints.getState().set(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target as HTMLElement | null) || isTypingTarget(document.activeElement as HTMLElement | null);
      const hint = hintOnKeyDown(e, mac);
      if (hint === 'start') {
        hide();
        // Not while typing (the single keys don't work there) or with shortcuts switched off.
        if (!typing && useStore.getState().settings.shortcutsOn !== false) {
          wait = setTimeout(() => { wait = undefined; useKeyHints.getState().set(true); }, HINT_DELAY_MS);
        }
      } else if (hint === 'stop') hide();
      // A key of the page in front (Tasks' filter tabs): the page itself listens through usePageKey.
      const page = matchPageKey(e, typing, pathRef.current);
      if (page) {
        if (useStore.getState().settings.shortcutsOn === false) return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(PAGE_KEY_EVENT, { detail: { path: pathRef.current, id: page } }));
        return;
      }
      const action = matchShortcut(e, typing);
      if (!action) return;
      if (action !== 'spotlight' && action !== 'blur' && useStore.getState().settings.shortcutsOn === false) return;
      if (action !== 'blur') e.preventDefault();
      run(action, pathRef.current);
    };
    const onUp = (e: KeyboardEvent) => { if (e.key === 'Control' || e.key === 'Meta') hide(); };
    const onHidden = () => { if (document.visibilityState !== 'visible') hide(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', hide);
    window.addEventListener('pointerdown', hide, true);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      hide();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', hide);
      window.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  return null;
}

function run(action: ShortcutAction, path: string) {
  const href = HREF[action];
  if (href) { go(href, path); return; }
  switch (action) {
    case 'spotlight': if (path === '/search') closeSearch(); else open('/search', path); break;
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

/** ⌘K again closes search, like Spotlight. */
function closeSearch() { if (router.canGoBack()) router.back(); else router.replace('/'); }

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

/** The single key that runs an action ("1", "C", "/"), for the hold-Ctrl badges. Search shows K: with Ctrl (⌘) held, K opens it. */
export function badgeKey(action: ShortcutAction): string {
  return action === 'spotlight' ? 'K' : keyLabel(action, false);
}

/**
 * A shortcut key drawn as a small badge over a part of the screen while Ctrl (⌘) is held (v1.30.0).
 * Wraps what it labels; `at`: 'corner' sits on the top-right corner (buttons, rows), 'inside' at the right end
 * inside (a search box). Off the website, or with shortcuts switched off, it renders just its children.
 */
export function KeyBadge({ k, at = 'corner', children, style }: { k: string; at?: 'corner' | 'inside'; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View style={[{ position: 'relative' }, style]}>
      {children}
      <Badge k={k} at={at} />
    </View>
  );
}

/** The badge alone, absolutely placed in its parent (for a parent that already lays itself out). */
export function Badge({ k, at = 'corner' }: { k: string; at?: 'corner' | 'inside' | 'end' }) {
  const t = useTheme();
  const on = useKeyHints((s) => s.on);
  const keys = useShortcutsOn();
  const show = on && keys;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: show ? 1 : 0, useNativeDriver: false, speed: 28, bounciness: show ? 6 : 0 }).start();
  }, [show, v]);
  if (Platform.OS !== 'web') return null;
  const place: ViewStyle = at === 'corner' ? { top: -9, right: -9 }
    : at === 'end' ? { top: 0, bottom: 0, right: 8, justifyContent: 'center' }
    : { top: 0, bottom: 0, right: 10, justifyContent: 'center' };
  return (
    <Animated.View pointerEvents="none" aria-hidden
      style={[{ position: 'absolute', zIndex: 10, opacity: v }, place, { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
      <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 7, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center',
        shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
        <Text style={[type.smallSemi, { color: t.ground, fontSize: 12, lineHeight: 16 }]}>{k}</Text>
      </View>
    </Animated.View>
  );
}

export { keyLabel };
