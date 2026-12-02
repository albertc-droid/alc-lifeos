import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, Text, View, type ViewInstance } from 'react-native';
import { font, type, useEvening, useTheme, useWide } from '@/theme';
import { useKeyboardOpen } from '@/lib/keyboard';
import { nearestTab, TAB_STEP, TAB_W, tabUnits } from '@/lib/tabPill';
import { APP_VERSION } from '@/lib/version';
import { BuddyButton, BuddyFace } from './Buddy';
import { Glass } from './Glass';
import type { IconName } from './ui';

export const TABS: { name: string; title: string; icon: IconName; active: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'sunny-outline', active: 'sunny' },
  { name: 'tasks', title: 'Tasks', icon: 'checkbox-outline', active: 'checkbox' },
  { name: 'goals', title: 'Goals', icon: 'flag-outline', active: 'flag' },
  { name: 'habits', title: 'Habits', icon: 'repeat-outline', active: 'repeat' },
  { name: 'journal', title: 'Journal', icon: 'book-outline', active: 'book' },
];

export const openCapture = () => router.push('/capture');
export const openBuddy = () => router.push('/buddy');

/** Custom nav: floating glass bar + capture button on phones, glass sidebar on wide screens. Same on iOS, Android, web. */
export function NavBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const t = useTheme();
  const wide = useWide();
  const evening = useEvening();
  const keyboardOpen = useKeyboardOpen();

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
    return (
      <View style={{ paddingTop: insets.top + 20, paddingLeft: insets.left + 20, paddingBottom: 20, backgroundColor: t.ground }}>
        <Glass radius={22} style={{ width: 232, paddingVertical: 14, paddingHorizontal: 10, gap: 2 }}>
          <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 14 }}>
            {/* Tapping Buddy opens the chat. */}
            <Pressable onPress={openBuddy} accessibilityRole="button" accessibilityLabel="Talk to Buddy" hitSlop={6}>
              <BuddyFace size={32} />
            </Pressable>
            <Text style={[type.bodyMedium, { fontFamily: font.sansSemi, fontSize: 15, color: t.ink }]}>Buddy: a LifeOS</Text>
          </View>
          <View accessibilityRole="tablist" style={{ gap: 2 }}>
            {state.routes.map((r, i) => {
              const focused = i === state.index;
              const tab = TABS.find((x) => x.name === r.name);
              if (!tab) return null;
              return (
                <Pressable key={r.key} onPress={() => press(r.key, focused)} accessibilityRole="tab" aria-selected={focused}
                  accessibilityLabel={tab.title}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
                    (focused || pressed || hovered) && { backgroundColor: t.selected },
                  ]}>
                  <Ionicons name={iconFor(r.name, focused)} size={18} color={focused ? t.ink : t.ink2} />
                  <Text style={[focused ? type.smallSemi : type.small, { color: focused ? t.ink : t.ink2 }]}>{tab.title}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ height: 1, backgroundColor: t.selected, marginVertical: 10, marginHorizontal: 8 }} />
          <Pressable onPress={openBuddy} accessibilityRole="button" accessibilityLabel="Ask Buddy"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <View style={{ width: 18, alignItems: 'center' }}><BuddyFace size={22} /></View>
            <Text style={[type.small, { color: t.ink2 }]}>Ask Buddy</Text>
          </Pressable>
          <Pressable onPress={openCapture} accessibilityRole="button" accessibilityLabel="Quick capture"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="add" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Quick capture</Text>
            {Platform.OS === 'web' ? <Text style={[type.meta, { color: t.faint, marginLeft: 'auto' }]}>{isMac() ? '⌘K' : 'Ctrl K'}</Text> : null}
          </Pressable>
          <Pressable onPress={() => router.push('/time')} accessibilityRole="button" accessibilityLabel="Time"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="time-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Time</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/people')} accessibilityRole="button" accessibilityLabel="People"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="people-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>People</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/money')} accessibilityRole="button" accessibilityLabel="Money"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="wallet-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Money</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/notes')} accessibilityRole="button" accessibilityLabel="Notes"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="bulb-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Notes</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="settings-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Settings</Text>
          </Pressable>
          <Text style={[type.meta, { color: t.faint, paddingHorizontal: 10, paddingTop: 8 }]}>Buddy: a LifeOS v{APP_VERSION}</Text>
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
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
        <TabPill routes={state.routes} index={state.index} onPick={(i) => press(state.routes[i].key, i === state.index)} iconFor={iconFor} />
        {/* Buddy floats above the + (a column, so both stay inside the bar's touch area on Android). */}
        <View pointerEvents="box-none" style={{ alignItems: 'center', gap: 12 }}>
          <BuddyButton onPress={openBuddy} />
          <Pressable onPress={openCapture} accessibilityRole="button" accessibilityLabel="Quick capture">
            <Glass radius={31} interactive style={{ width: 62, height: 62, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={26} color={t.ink} />
            </Glass>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const native = Platform.OS !== 'web';

/**
 * The phone tab bar (v1.18.0, after WhatsApp's): the selection pill slides between tabs on a soft spring. Press and it
 * lifts into a clear glass lens that follows the finger, magnifies the icon under it and ticks on each tab; let go and
 * it springs into the nearest tab and opens it. A quick tap does the same in one smooth move. Reduce Motion: no lens.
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
    if (i !== lastTab.current) { lastTab.current = i; setHover(i); Haptics.selectionAsync().catch(() => {}); }
  };

  const pan = useMemo(() => {
    const at = (pageX: number) => tabUnits(pageX - winX.current, n);
    return {
      onStartShouldSetResponderCapture: () => true,
      onMoveShouldSetResponderCapture: () => true,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (e: { nativeEvent: { pageX: number } }) => {
        dragging.current = true;
        measure();
        const u = at(e.nativeEvent.pageX);
        lastTab.current = index;
        setHover(nearestTab(u, n));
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
        if (i !== index) Haptics.selectionAsync().catch(() => {});
        onPick(i);
      },
      onResponderTerminate: () => {
        dragging.current = false;
        setHover(null);
        spring(x, index).start();
        spring(lift, 0).start();
      },
    };
  }, [index, n, still]); // eslint-disable-line react-hooks/exhaustive-deps

  // Built once: animated nodes rebuilt on every render lose their running springs.
  const anim = useMemo(() => ({
    slide: Animated.multiply(x, TAB_STEP),
    restOpacity: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    lensScaleX: lift.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.32] }),
    lensScaleY: lift.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.24] }),
    // How much each icon grows: 20 % right under the lens, fading out one tab away (lensProximity in lib/tabPill).
    grow: Array.from({ length: n }, (_, i) => Animated.add(1, Animated.multiply(Animated.multiply(
      x.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' }), lift), 0.2))),
  }), [n]); // eslint-disable-line react-hooks/exhaustive-deps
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
    <View style={{ flexShrink: 1 }}>
      <Glass radius={31} style={{ height: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 2, flexShrink: 1 }}>
        <View ref={rowRef} accessibilityRole="tablist" {...pan}
          onLayout={(e) => { setRow({ x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y }); measure(); }}
          style={[{ flexDirection: 'row', gap: 2 }, Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as object) : null]}>
          {/* The resting pill: slides under the tabs, fades as it lifts into the lens. */}
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: TAB_W, height: 50, borderRadius: 25,
            backgroundColor: t.selected, opacity: restOpacity, transform: [{ translateX: slide }] }} />
          {routes.map((r, i) => {
            const focused = i === index;
            const lit = hover !== null ? i === hover : focused;
            const tab = TABS.find((x2) => x2.name === r.name);
            if (!tab) return null;
            const grow = anim.grow[i];
            return (
              <Pressable key={r.key} onPress={() => onPick(i)} accessibilityRole="tab" aria-selected={focused} accessibilityLabel={tab.title}
                style={{ width: TAB_W, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' }}>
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
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: row.x, top: row.y, width: TAB_W, height: 50, borderRadius: 25,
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

function isMac() {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
}
