import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, type, useEvening, useTheme, useWide } from '@/theme';
import { tap, thud, tick } from '@/lib/haptics';
import { useKeyboardOpen } from '@/lib/keyboard';
import { keyLabel, type ShortcutAction } from '@/lib/shortcuts';
import { BAR_H, BAR_MARGIN, BAR_MAX, barBottom, nearestTab, TAB_GAP, tabUnits, tabWidth } from '@/lib/tabPill';
import { APP_VERSION } from '@/lib/version';
import { BuddyButton, BuddyFace } from './Buddy';
import { Glass } from './Glass';
import { Badge, badgeKey, isMac, useShortcutsOn } from './Shortcuts';
import { useKeyHints } from '@/lib/keyHints';
import { openSearch, type IconName } from './ui';

export const TABS: { name: string; title: string; icon: IconName; active: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'sunny-outline', active: 'sunny' },
  { name: 'tasks', title: 'Tasks', icon: 'checkbox-outline', active: 'checkbox' },
  { name: 'hub', title: 'Hub', icon: 'grid-outline', active: 'grid' },
  { name: 'goals', title: 'Goals', icon: 'flag-outline', active: 'flag' },
  { name: 'journal', title: 'Journal', icon: 'book-outline', active: 'book' },
];

export const openCapture = () => router.push('/capture');
export const openBuddy = () => router.push('/buddy');
/** Hold the Buddy button (v1.34.0): opens the chat already listening, for talking on the go. */
export const talkToBuddy = () => { tick(); router.push({ pathname: '/buddy', params: { voice: '1' } }); };
/** The phone + (v1.29.0): opens the + menu (src/app/add.tsx); quick capture is its wide bottom button. */
export const openAdd = () => { tap(); router.push('/add'); };

/** Custom nav: floating glass bar + capture button on phones, glass sidebar on wide screens. Same on iOS, Android, web. */
export function NavBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const t = useTheme();
  const wide = useWide();
  const evening = useEvening();
  const keyboardOpen = useKeyboardOpen();
  const shortcutsOn = useShortcutsOn();

  const press = (key: string, focused: boolean) => {
    const e = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (!focused && !e.defaultPrevented) navigateToTab(key);
  };
  const iconFor = (name: string, focused: boolean) => {
    const tab = TABS.find((x) => x.name === name)!;
    if (name === 'index' && evening) return focused ? 'moon' : 'moon-outline';
    return focused ? tab.active : tab.icon;
  };

  if (wide) {
    const web = Platform.OS === 'web';
    const keys = web && shortcutsOn;
    const mac = isMac();
    return (
      <View style={{ paddingTop: insets.top + 20, paddingLeft: insets.left + 20, paddingBottom: 20, backgroundColor: t.ground }}>
        {/* Never taller than the window (v1.82.1): the name and Search stay put, the rows under them scroll. */}
        <Glass radius={SIDE_RADIUS} style={{ width: 232, flexShrink: 1, paddingTop: 14, paddingHorizontal: SIDE_PAD, gap: 2 }}>
          <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 14 }}>
            {/* Tapping Buddy opens the chat. */}
            <Pressable onPress={openBuddy} accessibilityRole="button" accessibilityLabel="Talk to Buddy" hitSlop={6}>
              <BuddyFace size={32} />
            </Pressable>
            <Text style={[type.bodyMedium, { fontFamily: font.sansSemi, fontSize: 15, color: t.ink }]}>Buddy: a LifeOS</Text>
          </View>
          {/* Search (v1.32.0), like Spotlight: ⌘K / Ctrl K works on the website even with the other keys switched off. */}
          <SideRow label="Search" onPress={openSearch} icon={<Ionicons name="search" size={18} color={t.ink2} />}
            hint={web ? keyLabel('spotlight', mac) : undefined} always badge={keys ? badgeKey('spotlight') : undefined} />
          <SideScroll>
            <View accessibilityRole="tablist" style={{ gap: 2 }}>
              {state.routes.map((r, i) => {
                const focused = i === state.index;
                const tab = TABS.find((x) => x.name === r.name);
                if (!tab) return null;
                return (
                  <SideRow key={r.key} role="tab" selected={focused} label={tab.title} onPress={() => press(r.key, focused)}
                    icon={<Ionicons name={iconFor(r.name, focused)} size={18} color={focused ? t.ink : t.ink2} />}
                    hint={keys ? keyLabel(r.name === 'index' ? 'today' : (r.name as ShortcutAction), mac) : undefined}
                    badge={keys ? badgeKey(r.name === 'index' ? 'today' : (r.name as ShortcutAction)) : undefined} />
                );
              })}
            </View>
            <View style={{ height: 1, backgroundColor: t.selected, marginVertical: 10, marginHorizontal: 8 }} />
            <SideRow label="Ask Buddy" onPress={openBuddy} icon={<View style={{ width: 18, alignItems: 'center' }}><BuddyFace size={22} /></View>}
              hint={keys ? keyLabel('buddy', mac) : undefined} badge={keys ? badgeKey('buddy') : undefined} />
            <SideRow label="Quick capture" onPress={openCapture} icon={<Ionicons name="add" size={18} color={t.ink2} />}
              hint={keys ? keyLabel('capture', mac) : undefined} badge={keys ? badgeKey('capture') : undefined} />
            {PAGES.map((p) => (
              <SideRow key={p.action} label={p.label} onPress={() => router.push(p.href)} icon={<Ionicons name={p.icon} size={18} color={t.ink2} />}
                hint={keys ? keyLabel(p.action, mac) : undefined} badge={keys ? badgeKey(p.action) : undefined} />
            ))}
            {web ? (
              <SideRow label="Keyboard shortcuts" onPress={() => router.push('/shortcuts')} icon={<Ionicons name="keypad-outline" size={18} color={t.ink2} />}
                hint="?" always={keys} badge={keys ? '?' : undefined} />
            ) : null}
            <Text style={[type.meta, { color: t.faint, paddingHorizontal: 10, paddingTop: 8 }]}>Buddy: a LifeOS v{APP_VERSION}</Text>
          </SideScroll>
        </Glass>
      </View>
    );
  }

  // Phones: step aside while typing (the bar would otherwise ride on top of the keyboard and cover the page).
  if (keyboardOpen) return null;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {/* Soft fade so content doesn't collide with the floating bar. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 130, ...fade(`linear-gradient(to bottom, ${t.ground}00, ${t.ground}${t.dark ? 'D9' : 'B3'})`) }} />
      {/* The bar spans the screen like Apple's; search, Buddy and the + float above it (all in one column, so they stay inside the bar's touch area on Android). */}
      <View pointerEvents="box-none" style={{ paddingHorizontal: BAR_MARGIN, paddingBottom: barBottom(insets.bottom, Platform.OS === 'ios'), gap: FLOAT_GAP }}>
        <View pointerEvents="box-none" style={{ alignSelf: 'flex-end', marginRight: 16 - BAR_MARGIN }}>
          <FloatingButtons />
        </View>
        <TabPill routes={state.routes} index={state.index} onPick={(i) => press(state.routes[i].key, i === state.index)} iconFor={iconFor} />
      </View>
    </View>
  );
}

/** Space between the tab bar and the + above it. */
const FLOAT_GAP = 28;

/** How far above the screen's bottom the floating buttons start, over Buddy's bar or Apple's. */
export function useFloatingBottom() {
  const insets = useSafeAreaInsets();
  return barBottom(insets.bottom, Platform.OS === 'ios') + BAR_H + FLOAT_GAP;
}

/** Search, then Buddy, above the +: the column floating over the right edge on phones, above either tab bar. */
export function FloatingButtons() {
  const t = useTheme();
  return (
    <View pointerEvents="box-none" style={{ alignItems: 'center', gap: 12 }}>
      <SearchButton size={48} />
      <BuddyButton onPress={openBuddy} onLongPress={talkToBuddy} size={48} />
      <Pressable onPress={openAdd} accessibilityRole="button" accessibilityLabel="Add something">
        <Glass radius={26} interactive style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={24} color={t.ink} />
        </Glass>
      </Pressable>
    </View>
  );
}

const native = Platform.OS !== 'web';

/** The phone search button (v1.33.1): a glass circle above Buddy and the +, opening search. */
export function SearchButton({ size }: { size: number }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); openSearch(); }} accessibilityRole="button" accessibilityLabel="Search" hitSlop={4}>
      <Glass radius={size / 2} interactive style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="search" size={Math.round(size * 0.42)} color={t.ink} />
      </Glass>
    </Pressable>
  );
}

/**
 * The phone tab bar (v1.18.0, after WhatsApp's): the selection pill slides between tabs on a soft spring. Press and it
 * lifts into a clear glass lens that follows the finger, magnifies the icon under it and ticks on each tab; let go and
 * it springs into the nearest tab and opens it. A quick tap does the same in one smooth move. A firm tap is felt on
 * touch and on each new tab under the finger. Reduce Motion: no lens.
 */
function TabPill({ routes, index, onPick, iconFor }: {
  routes: BottomTabBarProps['state']['routes']; index: number; onPick: (i: number) => void; iconFor: (name: string, focused: boolean) => IconName;
}) {
  const t = useTheme();
  const n = routes.length;
  const x = useRef(new Animated.Value(index)).current; // pill position in tab units
  const lift = useRef(new Animated.Value(0)).current; // 0 = resting pill, 1 = glass lens
  const [hover, setHover] = useState<number | null>(null);
  const [row, setRow] = useState({ x: 0, y: 0 }); // tab row inside the glass bar
  const rowRef = useRef<ViewInstance>(null);
  const winX = useRef(0); // tab row's left edge on screen
  const dragging = useRef(false);
  const lastTab = useRef(index);
  const still = useReduceMotion();
  // The bar spans the screen, so a tab's width depends on it: guessed from the window first, then measured.
  const barW = Math.min(useWindowDimensions().width - 2 * BAR_MARGIN, BAR_MAX);
  const [rowW, setRowW] = useState(0);
  const tabW = tabWidth(rowW || barW - 12, n);

  const measure = () => rowRef.current?.measureInWindow((wx) => { winX.current = wx; });
  const spring = (v: Animated.Value, toValue: number, o: { speed?: number; bounciness?: number; delay?: number } = {}) =>
    Animated.spring(v, { toValue, useNativeDriver: native, speed: o.speed ?? 14, bounciness: o.bounciness ?? 6, delay: o.delay });

  // Follow tab changes made elsewhere (a link, the sidebar, a deep link).
  useEffect(() => {
    if (dragging.current) return;
    lastTab.current = index;
    if (still) x.setValue(index); else spring(x, index).start();
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  const over = (u: number) => {
    const i = nearestTab(u, n);
    if (i !== lastTab.current) { lastTab.current = i; setHover(i); thud(); }
  };

  const pan = useMemo(() => {
    const at = (pageX: number) => tabUnits(pageX - winX.current, n, tabW);
    return {
      onStartShouldSetResponderCapture: () => true,
      onMoveShouldSetResponderCapture: () => true,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (e: { nativeEvent: { pageX: number } }) => {
        dragging.current = true;
        measure();
        const u = at(e.nativeEvent.pageX);
        lastTab.current = nearestTab(u, n);
        setHover(lastTab.current);
        thud(); // felt as the finger lands (v1.77.0), so letting go is quiet
        if (!still) {
          spring(lift, 1, { speed: 22, bounciness: 4 }).start();
          spring(x, u, { speed: 24, bounciness: 2 }).start(); // glide to the finger instead of jumping
        }
      },
      onResponderMove: (e: { nativeEvent: { pageX: number } }) => {
        const u = at(e.nativeEvent.pageX);
        if (!still) x.setValue(u);
        over(u);
      },
      onResponderRelease: (e: { nativeEvent: { pageX: number } }) => {
        dragging.current = false;
        const i = nearestTab(at(e.nativeEvent.pageX), n);
        setHover(null);
        lastTab.current = i;
        if (still) x.setValue(i);
        else {
          spring(x, i, { speed: 14, bounciness: 8 }).start(); // settles with a little wobble, like a drop
          spring(lift, 0, { speed: 12, bounciness: 2, delay: 90 }).start();
        }
        onPick(i);
      },
      onResponderTerminate: () => {
        dragging.current = false;
        setHover(null);
        spring(x, index).start();
        spring(lift, 0).start();
      },
    };
  }, [index, n, still, tabW]); // eslint-disable-line react-hooks/exhaustive-deps

  // Built once: animated nodes rebuilt on every render lose their running springs.
  const anim = useMemo(() => ({
    slide: Animated.multiply(x, tabW + TAB_GAP),
    restOpacity: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    lensScaleX: lift.interpolate({ inputRange: [0, 1], outputRange: [0.9, (tabW + 18) / (tabW || 1)] }),
    lensScaleY: lift.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.24] }),
    // How much each icon grows: 20 % right under the lens, fading out one tab away (lensProximity in lib/tabPill).
    grow: Array.from({ length: n }, (_, i) => Animated.add(1, Animated.multiply(Animated.multiply(
      x.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' }), lift), 0.2))),
  }), [n, tabW]); // eslint-disable-line react-hooks/exhaustive-deps
  const { slide, restOpacity, lensScaleX, lensScaleY } = anim;
  const rim = t.dark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.95)';
  const lensLook = (native
    ? { backgroundColor: t.dark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.30)' }
    : {
      backgroundColor: t.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.28)',
      backdropFilter: 'saturate(1.8) brightness(1.08)', WebkitBackdropFilter: 'saturate(1.8) brightness(1.08)',
      boxShadow: `0 8px 24px ${t.glass.shadow}, inset 0 1px 0 ${rim}, inset 1.5px 0 0 rgba(255,110,140,0.22), inset -1.5px 0 0 rgba(90,170,255,0.24), inset 0 -1px 0 rgba(255,255,255,${t.dark ? 0.10 : 0.5})`,
    }) as object;

  return (
    <View style={{ width: barW, alignSelf: 'center' }}>
      <Glass radius={31} style={{ height: BAR_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 }}>
        <View ref={rowRef} accessibilityRole="tablist" {...pan}
          onLayout={(e) => { setRow({ x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y }); setRowW(e.nativeEvent.layout.width); measure(); }}
          style={[{ flex: 1, flexDirection: 'row', gap: TAB_GAP }, Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as object) : null]}>
          {/* The resting pill: slides under the tabs, fades as it lifts into the lens. */}
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: tabW, height: 50, borderRadius: 25,
            backgroundColor: t.selected, opacity: restOpacity, transform: [{ translateX: slide }] }} />
          {routes.map((r, i) => {
            const focused = i === index;
            const lit = hover !== null ? i === hover : focused;
            const tab = TABS.find((x2) => x2.name === r.name);
            if (!tab) return null;
            const grow = anim.grow[i];
            return (
              <Pressable key={r.key} onPress={() => onPick(i)} accessibilityRole="tab" aria-selected={focused} accessibilityLabel={tab.title}
                style={{ flex: 1, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }}>
                <Animated.View style={{ alignItems: 'center', gap: 2, transform: [{ scale: grow }] }}>
                  <Ionicons name={iconFor(r.name, lit)} size={20} color={lit ? t.ink : t.ink2} />
                  <Text style={[lit ? type.navActive : type.nav, { color: lit ? t.ink : t.ink2 }]}>{tab.title}</Text>
                </Animated.View>
              </Pressable>
            );
          })}
        </View>
      </Glass>
      {/* The glass lens: a clear, slightly bigger bubble with a bright rim, riding the same spring as the pill. */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: row.x, top: row.y, width: tabW, height: 50, borderRadius: 25,
        borderWidth: 1, borderColor: rim, opacity: lift, shadowColor: '#000', shadowOpacity: t.dark ? 0.5 : 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
        transform: [{ translateX: slide }, { scaleX: lensScaleX }, { scaleY: lensScaleY }] }, lensLook]}>
        <View style={{ position: 'absolute', top: 3, left: 10, right: 10, height: 1, borderRadius: 1, backgroundColor: rim, opacity: 0.8 }} />
      </Animated.View>
    </View>
  );
}

function useReduceMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => live && setOn(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => { live = false; sub.remove(); };
  }, []);
  return on;
}

/** Gradient fill: backgroundImage on web, experimental_backgroundImage on native (RN 0.76+). */
const fade = (g: string) => (Platform.OS === 'web' ? { backgroundImage: g } : { experimental_backgroundImage: g }) as object;

/** Pages under the divider in the sidebar, in the order of their number keys. */
const PAGES: { action: ShortcutAction; label: string; href: Href; icon: IconName }[] = [
  { action: 'time', label: 'Time', href: '/time', icon: 'time-outline' },
  { action: 'people', label: 'People', href: '/people', icon: 'people-outline' },
  { action: 'money', label: 'Money', href: '/money', icon: 'wallet-outline' },
  { action: 'notes', label: 'Notes', href: '/notes', icon: 'bulb-outline' },
  { action: 'settings', label: 'Settings', href: '/settings', icon: 'settings-outline' },
];

const SIDE_RADIUS = 22;
const SIDE_PAD = 10;
/** How far the rows fade out at an edge of the sidebar that has more behind it. */
const SIDE_FADE = 28;

/**
 * The sidebar's rows, scrolling when the window is too short for all of them (v1.82.1). On the website the rows fade out
 * at an edge with more behind it, because a Mac shows no scroll bar until you scroll; the fade shrinks to nothing as
 * that end is reached. It spans the card's full width, so a row's focus ring isn't clipped at the sides.
 */
function SideScroll({ children }: { children: ReactNode }) {
  const web = Platform.OS === 'web';
  const at = useRef({ y: 0, view: 0, content: 0 });
  const [edge, setEdge] = useState({ top: 0, bottom: 0 });
  const update = (next: Partial<typeof at.current>) => {
    if (!web) return;
    const { y, view, content } = Object.assign(at.current, next);
    const px = (left: number) => Math.round(Math.min(Math.max(left, 0), SIDE_FADE));
    const top = px(y);
    const bottom = view ? px(content - view - y) : 0;
    setEdge((e) => (e.top === top && e.bottom === bottom ? e : { top, bottom }));
  };
  const mask = `linear-gradient(to bottom, transparent, #000 ${edge.top}px, #000 calc(100% - ${edge.bottom}px), transparent)`;
  return (
    <ScrollView
      style={[
        { flexGrow: 0, flexShrink: 1, marginHorizontal: -SIDE_PAD, borderBottomLeftRadius: SIDE_RADIUS - 1, borderBottomRightRadius: SIDE_RADIUS - 1 },
        web && (edge.top || edge.bottom) ? ({ maskImage: mask, WebkitMaskImage: mask } as object) : null,
      ]}
      contentContainerStyle={{ gap: 2, paddingHorizontal: SIDE_PAD, paddingTop: 8, paddingBottom: 14 }}
      showsVerticalScrollIndicator={false}
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => update({ y: e.nativeEvent.contentOffset.y })}
      onLayout={(e) => update({ view: e.nativeEvent.layout.height })}
      onContentSizeChange={(_, h) => update({ content: h })}
    >
      {children}
    </ScrollView>
  );
}

/**
 * One sidebar row. `hint` is its keyboard shortcut, shown faintly at the right end while the row is hovered or
 * keyboard-focused (`always`: shown all the time, like ⌘K on Search). `badge`: the key shown as a badge while
 * Ctrl (⌘) is held (v1.30.0); the faint hint steps aside meanwhile.
 */
function SideRow({ label, icon, onPress, hint, always, badge, role = 'button', selected }: {
  label: string; icon: ReactNode; onPress: () => void; hint?: string; always?: boolean; badge?: string; role?: 'button' | 'tab'; selected?: boolean;
}) {
  const t = useTheme();
  const hints = useKeyHints((s) => s.on) && !!badge;
  return (
    <Pressable onPress={onPress} accessibilityRole={role} aria-selected={role === 'tab' ? !!selected : undefined} accessibilityLabel={label}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
        (selected || pressed || hovered) && { backgroundColor: t.selected },
      ]}>
      {(state: { pressed: boolean; hovered?: boolean; focused?: boolean }) => (
        <>
          {icon}
          <Text style={[selected ? type.smallSemi : type.small, { color: selected ? t.ink : t.ink2 }]}>{label}</Text>
          {hint ? (
            <Text style={[type.meta, { color: t.faint, marginLeft: 'auto', opacity: !hints && (always || state.hovered || state.focused) ? 1 : 0 }]}>{hint}</Text>
          ) : null}
          {badge ? <Badge k={badge} at="end" /> : null}
        </>
      )}
    </Pressable>
  );
}
