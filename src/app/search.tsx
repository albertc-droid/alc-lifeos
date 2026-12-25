import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions,
  type StyleProp, type TextInputInstance, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming, interpolate, Extrapolation,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';
import { Glass } from '@/components/Glass';
import { closeSheet } from '@/components/Sheet';
import { MotionLayer, motionNote, nativeMotion } from '@/components/Motion';
import { Kbd } from '@/components/Shortcuts';
import type { IconName } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { holdKeyboardBar } from '@/lib/keyboard';
import { MONEY_ID, moneyOrDefault } from '@/lib/money';
import { flatRows, GROUP_LIMIT, markParts, searchAll, type Hit, type HitKind, type Range, type SearchData } from '@/lib/search';
import { today, useStore } from '@/lib/store';
import { font, radius, type, useTheme, useWide } from '@/theme';

const native = Platform.OS !== 'web';
const web = Platform.OS === 'web';
/** A computer with a mouse (not a phone browser), where the keyboard hints make sense. */
const hasMouse = () => web && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;
/** How much of the screen a keyboard covers (v1.34.1). Measured from where it starts (screenY), which some keyboards
 *  (SwiftKey, other third-party ones) report more reliably than their height, and never more than 60 % of the screen,
 *  so a strange report can't leave the card no room (user's screenshot: keyboard up, no search card). */
function keyboardRoom(end: { screenY: number; height: number }, screen: number): number {
  const fromTop = end.screenY > 0 && end.screenY < screen ? screen - end.screenY : end.height;
  const h = Number.isFinite(fromTop) ? fromTop : 0;
  return Math.round(Math.max(0, Math.min(h, screen * 0.6)));
}

/** The card's spring when search opens (v1.35.2): damping a little under critical, so it overshoots its place by
 *  about 6 % and settles in roughly 350 ms, like iOS Spotlight's small bounce. */
const OPEN_SPRING = { stiffness: 300, damping: 22, mass: 1, reduceMotion: ReduceMotion.Never } as const;
/** (v1.35.5) Search moves on Reanimated, which steps its animations on a display link asking for 120 frames a second
 *  (react-native-worklets' AnimationFrameQueue / READisplayLink: preferredFramesPerSecond = 120, a frame rate range of
 *  60 to 120 on ProMotion screens). React Native's own Animated (native driver) steps on a display link that asks for
 *  no frame rate, which iOS treats as 60, so on the user's 120 Hz iPhone the bounce moved half as often as the screen
 *  redraws and the keyboard beside it: "as if the frame rate dropped". Search already turns reduced motion off its
 *  own way (still below), so Reanimated's own reduced-motion jump is switched off here. */
const NO_REDUCE = ReduceMotion.Never;
/** Android: how long after the card starts the keyboard is asked for (v1.35.2), so the card leads and the keyboard follows. */
const KEYBOARD_DELAY = 90;
/** iPhone (v1.35.4): the box asks for the keyboard first and the card starts the moment the keyboard says it's coming,
 *  because starting the keyboard holds up the phone's main thread for a few frames, and the bounce runs on that thread
 *  too: asked for 90 ms into the bounce (v1.35.2), it froze the card mid-move and then jumped (the "dropped frames").
 *  If no keyboard comes (a hardware keyboard), the card starts after this long anyway. */
const KEYBOARD_WAIT = 300;
const ios = Platform.OS === 'ios';
/** iPhone builds from v1.37.0: the dimmed page and the card move on Core Animation (src/components/Motion.tsx), like
 *  iOS Spotlight. Until then every frame of the bounce was worked out on the phone's main thread and handed to the
 *  screen one by one (React Native's Animated, then Reanimated), so whenever the phone was busy (the keyboard starting
 *  up, the page laying out) a frame came late and the bounce looked rough, at 60 or 120 frames a second alike. Core
 *  Animation plays the whole move in iOS's render server, which the app can't hold up. Android and the website keep
 *  the Reanimated animation below. */
const coreAnim = nativeMotion;
/** The phone keyboard's height the last time search saw it, so the card opens at its final size (v1.34.1). */
let lastKeyboard = 0;
/** Whether the phone asks for less motion, read once and kept, so search can start moving the moment it opens instead
 *  of waiting for the answer (v1.35.1: waiting let the keyboard rise first and the card then snap in). */
let reduceMotion: boolean | null = null;
const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduceMotion = v; return v; }).catch(() => false);
if (native) {
  readReduceMotion();
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduceMotion = v; });
}

/** Everything search looks through, from the store (each table only changes when something in it does). */
function useSearchData(): SearchData {
  const s = useStore(useShallow((x) => ({
    areas: x.areas, tasks: x.tasks, goals: x.goals, habits: x.habits, notes: x.notes, reads: x.reads, people: x.people, drift: x.drift, assets: x.assets, decisions: x.decisions, facts: x.facts, files: x.files, entries: x.entries,
    sparks: x.sparks, spends: x.spends, incomes: x.incomes, bills: x.bills, pots: x.pots, wants: x.wants, blocks: x.blocks, money: x.money,
  })));
  const hideMoney = useStore((x) => !!x.settings.hideMoney);
  const d = today();
  return useMemo(() => {
    const v = <T extends { deleted?: boolean }>(o: Record<string, T> | undefined) => Object.values(o ?? {}).filter((x) => !x.deleted);
    const m = moneyOrDefault(s.money?.[MONEY_ID]);
    return {
      today: d, areas: v(s.areas), tasks: v(s.tasks), goals: v(s.goals), habits: v(s.habits), notes: v(s.notes), reads: v(s.reads),
      people: v(s.people), drift: v(s.drift), assets: v(s.assets), decisions: v(s.decisions), facts: v(s.facts), files: v(s.files), entries: v(s.entries), sparks: v(s.sparks), spends: v(s.spends), incomes: v(s.incomes), bills: v(s.bills), pots: v(s.pots),
      wants: v(s.wants), blocks: v(s.blocks), categories: m.categories, currency: m.currency, hideMoney, web,
    };
  }, [s, d, hideMoney]);
}

/**
 * Search, like Spotlight on a Mac or an iPhone (v1.32.0). One box that finds anything in Buddy: pages and quick
 * actions, tasks, goals, habits, notes, the reading list and highlights, people, journal entries, sparks, money and
 * time blocks (what it matches and how is in src/lib/search.ts). The best match shows on top, then the rest by kind.
 *
 * Opens with ⌘K / Ctrl K on the website (again to close), Search at the top of the desktop sidebar, the search
 * button on Today and the Hub on phones, or by pulling a tab page down on an iPhone. ↑ ↓ move, Enter opens,
 * Esc clears what's typed and then closes.
 */
export default function Search() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const data = useSearchData();
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState<Set<HitKind>>(new Set());
  // iPhone with Core Animation (v1.37.0): false while search is open, true once it's closing.
  const [closing, setClosing] = useState(false);
  const settled = useRef<(() => void) | null>(null);
  const keys = hasMouse();
  const input = useRef<TextInputInstance>(null);
  // Two layers move on their own clocks (v1.35.1): the dimmed page (veil) and the search card (show).
  const veil = useSharedValue(0);
  const show = useSharedValue(0);
  const leaving = useRef(false);
  const keyboardUp = useRef(false);
  const keyboardGone = useRef<(() => void) | null>(null);
  // iPhone (v1.35.4): whether the opening bounce has started, and how to start it (set by the opening effect below).
  const started = useRef(false);
  const startOpen = useRef<() => void>(() => {});
  // Phones: room left for the keyboard (v1.34.1). Search knows the keyboard's height before it shows (from the last
  // time, or a guess), so the card doesn't open tall and then shrink when the keyboard arrives, or grow while closing.
  // (v1.35.6) Kept in a Reanimated value, not React state: a React update while the card bounces holds back each of
  // the bounce's frames until React is done (Reanimated waits for React's changes to reach the screen), so search
  // changes nothing through React between opening and settling.
  const kb = useSharedValue(native ? lastKeyboard || Math.round(height * 0.45) : 0);
  const screenRef = useRef(height);
  screenRef.current = height;
  // The floating buttons under search keep still while its keyboard comes and goes (v1.35.6, src/lib/keyboard.ts).
  useEffect(() => (native ? holdKeyboardBar() : undefined), []);
  useEffect(() => motionNote('search screen shown'), []);
  useEffect(() => {
    if (!native) return;
    const move = (h: number, duration?: number) => {
      if (leaving.current) return; // closing: keep the card as it is while the keyboard slides away
      if (Math.abs(kb.value - h) <= 1) return;
      kb.value = withTiming(h, { duration: duration || 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77), reduceMotion: NO_REDUCE });
    };
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      keyboardUp.current = true;
      const h = keyboardRoom(e.endCoordinates, screenRef.current);
      lastKeyboard = h;
      if (ios && !started.current) {
        // The keyboard is on its way and the card hasn't moved yet (v1.35.4): size the card for it now, while it can't
        // be seen, and start the bounce, so nothing re-lays the card out mid-bounce.
        kb.value = h;
        startOpen.current();
        return;
      }
      move(h, e.duration);
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => move(0, e?.duration));
    // Closing waits until the keyboard has really gone, so Today never shows with a keyboard still sliding over it.
    const gone = Keyboard.addListener('keyboardDidHide', () => { keyboardUp.current = false; keyboardGone.current?.(); });
    return () => { shown.remove(); hidden.remove(); gone.remove(); };
  }, []);

  const result = useMemo(() => searchAll(query, data), [query, data]);
  const rows = useMemo(() => flatRows(result, open), [result, open]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const selRef = useRef(sel);
  selRef.current = sel;
  const qRef = useRef(q);
  qRef.current = q;

  // A new search starts at the top again, with every group folded.
  // (v1.35.3) Only when something is folded open, so opening search doesn't re-render it once more mid-animation.
  useEffect(() => { setSel(0); setOpen((o) => (o.size ? new Set() : o)); }, [query]);

  // Opening (v1.35.2), like iOS Spotlight: the dimmed page comes in fast (140 ms) so the page behind settling back
  // from a pull-down doesn't show, and the card drops in on a soft spring that overshoots a touch and settles (about
  // 350 ms), the same every time. The keyboard is asked for a moment later (KEYBOARD_DELAY), so the card always leads
  // and the keyboard follows, instead of the two racing each other differently on each open.
  //
  // iPhone (v1.35.4): the order is turned round. The box asks for the keyboard as search appears, and the dimming and
  // the card start the moment the keyboard says it's coming (usually a frame or two later, a little longer the first
  // time after Buddy starts), so the phone's busiest moment is over before anything moves. The keyboard and the card
  // then rise together, and the card is already sized for the keyboard.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      if (wait) clearTimeout(wait);
      if (started.current || leaving.current) return;
      started.current = true;
      // Eases in and out (v1.35.3), so the dimming starts softly instead of jumping a third of the way in one frame.
      veil.value = withTiming(1, { duration: 180, easing: Easing.bezier(0.3, 0, 0.2, 1), reduceMotion: NO_REDUCE });
      show.value = withSpring(1, OPEN_SPRING);
    };
    startOpen.current = run;
    if (coreAnim) {
      // (v1.37.0) The native layers wait for the keyboard themselves and play the whole move on Core Animation; here
      // the box only asks for the keyboard, and search notes that the bounce has started (so a later keyboard change
      // slides the card's room instead of jumping it).
      startOpen.current = () => { started.current = true; };
      input.current?.focus();
      wait = setTimeout(() => { started.current = true; }, KEYBOARD_WAIT);
      return () => { if (wait) clearTimeout(wait); };
    }
    const go = (still: boolean) => {
      if (still) {
        started.current = true;
        veil.value = 1; show.value = 1;
        if (native) timer = setTimeout(() => { if (!leaving.current) input.current?.focus(); }, 0);
        return;
      }
      if (ios) {
        input.current?.focus();
        wait = setTimeout(run, KEYBOARD_WAIT);
        return;
      }
      if (native) timer = setTimeout(() => { if (!leaving.current) input.current?.focus(); }, KEYBOARD_DELAY);
      run();
    };
    if (!native || reduceMotion !== null) go(!!reduceMotion);
    else readReduceMotion().then(go);
    return () => { if (timer) clearTimeout(timer); if (wait) clearTimeout(wait); };
  }, [veil, show]);

  // Closing (v1.35.2), like iOS Spotlight: the card lifts and shrinks back up as it fades (170 ms) while the dimmed
  // page lifts with the keyboard (240 ms). Search only goes once both are done and the keyboard is down (at most 450 ms).
  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    Keyboard.dismiss();
    if (reduceMotion) { closeSheet(); return; }
    let parts = keyboardUp.current && native ? 2 : 1;
    let done = false;
    const finish = () => { if (done || --parts > 0) return; done = true; keyboardGone.current = null; closeSheet(); };
    if (parts === 2) {
      keyboardGone.current = finish;
      setTimeout(() => { if (!done) { parts = 1; finish(); } }, 450);
    }
    if (coreAnim) {
      // (v1.37.0) The native layers close on Core Animation; the dimmed page says when it's done (240 ms). If it never
      // says (it should), search goes anyway a little later.
      settled.current = finish;
      setTimeout(() => { settled.current = null; finish(); }, 600);
      setClosing(true);
      return;
    }
    cancelAnimation(show);
    cancelAnimation(veil);
    // The veil takes longer (240 ms), so search goes when it's done; the card's 170 ms finish inside it.
    show.value = withTiming(0, { duration: 170, easing: Easing.out(Easing.cubic), reduceMotion: NO_REDUCE });
    veil.value = withTiming(0, { duration: 240, easing: Easing.inOut(Easing.quad), reduceMotion: NO_REDUCE }, () => {
      scheduleOnRN(finish);
    });
  };

  const openHit = (h: Hit | undefined) => {
    if (!h || leaving.current) return;
    leaving.current = true;
    tick();
    Keyboard.dismiss();
    if (h.tab) {
      // A tab: close search (and anything under it) and show the tab, so Back doesn't lead through a trail.
      if (router.canDismiss()) router.dismissAll();
      router.navigate(h.href as Href);
    } else {
      // Swap search for what was picked, so Back from it leads to the page underneath.
      router.replace(h.href as Href);
    }
  };

  // Website keys: ↑ ↓ move, Enter opens, Esc clears and then closes. (⌘K again closes it too: src/components/Shortcuts.tsx.)
  useEffect(() => {
    if (!web || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const n = rowsRef.current.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        if (!n) return;
        const next = (selRef.current + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        setSel(next);
        document.getElementById(`search-row-${next}`)?.scrollIntoView?.({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation();
        openHit(rowsRef.current[selRef.current]);
      } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (qRef.current) { setQ(''); setTimeout(() => input.current?.focus(), 0); }
        else close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The card turns solid in the first part of the spring (v1.35.2), dropping 24 points and growing from 92 %. The
  // spring carries it a hair past its place and back, which is the small bounce iOS Spotlight has; closing runs the
  // same path backwards, so it lifts away.
  //
  // These sit on a layer that fills the screen and never changes size (v1.35.3). On iPhones (React Native's new
  // architecture) a view whose size changes while the phone is animating it gets its transform and opacity put back
  // to where they started for a frame (RCTViewComponentView re-applies the props React last sent, and React only
  // knows the starting values). The card's height changes as the keyboard arrives, mid-bounce, so the card flicked
  // back to its start and then on again: the judder, and different each time with the keyboard's timing.
  const card = useAnimatedStyle(() => ({
    opacity: interpolate(show.value, [0, 0.6], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(show.value, [0, 1], [-24, 0]) },
      { scale: interpolate(show.value, [0, 1], [0.92, 1]) },
    ],
  }));
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const pad = wide ? 24 : 10;
  const room = useAnimatedStyle(() => ({ paddingBottom: pad + kb.value }));

  const empty = !query.trim();
  let i = 0; // the row's place in the arrow-key order
  const row = (h: Hit, big = false) => {
    const n = i++;
    return <ResultRow key={h.key} hit={h} big={big} index={n} on={n === sel} enterHint={keys && n === sel}
      onPress={() => openHit(h)} onHover={() => setSel(n)} />;
  };

  return (
    <View style={{ flex: 1 }}>
      <VeilLayer closing={closing} onSettled={() => { const f = settled.current; settled.current = null; f?.(); }} style={veilStyle}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close search" onPress={close}
          style={{ flex: 1, backgroundColor: native ? `${t.ground}F2` : t.backdrop }} />
      </VeilLayer>
      <CardLayer closing={closing} style={card}>
        <Animated.View pointerEvents="box-none" style={[{
          flex: 1, alignItems: 'center',
          paddingTop: wide ? Math.max(insets.top + 24, Math.round(height * 0.13)) : insets.top + 8,
          paddingHorizontal: pad,
        }, room]}>
          <View style={{ width: '100%', maxWidth: 680, maxHeight: wide ? Math.round(height * 0.72) : '100%', minHeight: wide ? 63 : 57, flexShrink: 1 }}>
            {/* Phones get a solid card (v1.33.1): iOS glass came out clear here (it fades in), so the page behind showed through. */}
            {/* minHeight: Yoga lets a shrinking card go down to nothing, so the search line always keeps its room (v1.34.1). */}
            <Panel radius={wide ? 24 : 22} style={{ flexShrink: 1, minHeight: wide ? 63 : 57, overflow: 'hidden' }}>
              <View accessibilityViewIsModal style={{ flexShrink: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 8, minHeight: wide ? 62 : 56 }}>
                  <Ionicons name="search" size={wide ? 22 : 20} color={t.mute} />
                  <TextInput
                    ref={input}
                    autoFocus={!native}
                    keyboardAppearance={t.dark ? 'dark' : 'light'}
                    value={q}
                    onChangeText={setQ}
                    placeholder="Search Buddy"
                    placeholderTextColor={t.faint}
                    accessibilityLabel="Search everything in Buddy"
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="go"
                    submitBehavior="submit"
                    onSubmitEditing={native ? () => openHit(rows[0]) : undefined}
                    style={[{ flex: 1, fontFamily: font.sans, fontSize: wide ? 21 : 18, color: t.ink, paddingVertical: 12 },
                      web ? ({ outlineStyle: 'none' } as object) : null]}
                  />
                  {q ? (
                    <Pressable onPress={() => { setQ(''); input.current?.focus(); }} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8}
                      style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="close-circle" size={20} color={t.faint} />
                    </Pressable>
                  ) : null}
                  {!wide ? (
                    <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={8} style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
                      <Text style={[type.bodyMedium, { color: t.ink }]}>Cancel</Text>
                    </Pressable>
                  ) : keys ? <View style={{ paddingRight: 8 }}><Kbd small label="esc" /></View> : null}
                </View>
                <View style={{ height: 1, backgroundColor: t.line }} />
                <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 8, paddingBottom: 12 }}
                  keyboardShouldPersistTaps="always" keyboardDismissMode="on-drag">
                  {!empty && !result.top ? (
                    <Text style={[type.small, { color: t.mute, paddingHorizontal: 12, paddingVertical: 14 }]} accessibilityLiveRegion="polite">
                      No results for “{query.trim()}”.
                    </Text>
                  ) : null}
                  {result.top ? (
                    <View>
                      <GroupLabel label="Top hit" />
                      {row(result.top, true)}
                    </View>
                  ) : null}
                  {result.groups.map((g) => {
                    const expanded = open.has(g.kind);
                    const shown = expanded ? g.hits : g.hits.slice(0, GROUP_LIMIT);
                    const more = g.total - shown.length;
                    return (
                      <View key={g.label} accessibilityRole="list" aria-label={g.label}>
                        <GroupLabel label={g.label} count={empty ? undefined : g.total} />
                        {shown.map((h) => row(h))}
                        {more > 0 ? (
                          <Pressable onPress={() => { tick(); setOpen((o) => new Set(o).add(g.kind)); }} accessibilityRole="button"
                            accessibilityLabel={`Show ${more} more ${g.label.toLowerCase()}`}
                            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                              marginLeft: 52, paddingHorizontal: 8, paddingVertical: 6, alignSelf: 'flex-start', borderRadius: radius.m,
                              backgroundColor: pressed || hovered ? t.selected : 'transparent',
                            })}>
                            <Text style={[type.smallMedium, { color: t.mute }]}>Show {more} more</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                  {result.extra.length ? (
                    <View>
                      <GroupLabel label="Do something with it" />
                      {result.extra.map((h) => row(h))}
                    </View>
                  ) : null}
                </ScrollView>
                {keys && wide ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 9, borderTopWidth: 1, borderTopColor: t.line }}>
                    <Hint k="↑ ↓" label="move" /><Hint k="↵" label="open" /><Hint k="esc" label={q ? 'clear' : 'close'} />
                  </View>
                ) : null}
              </View>
            </Panel>
          </View>
        </Animated.View>
      </CardLayer>
    </View>
  );
}

function Hint({ k, label }: { k: string; label: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Kbd small label={k} />
      <Text style={[type.meta, { color: t.mute }]}>{label}</Text>
    </View>
  );
}

function GroupLabel({ label, count }: { label: string; count?: number }) {
  const t = useTheme();
  return (
    <Text accessibilityRole="header" style={[type.label, { color: t.mute, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6 }]}>
      {label}{count !== undefined && count > GROUP_LIMIT ? ` · ${count}` : ''}
    </Text>
  );
}

/** A line with the found words in bold. */
function Marked({ text, marks, base, boldColor, lines = 1 }: { text: string; marks?: Range[]; base: object; boldColor: string; lines?: number }) {
  const parts = markParts(text, marks);
  return (
    <Text numberOfLines={lines} maxFontSizeMultiplier={1.3} style={base}>
      {parts.map((p, k) => (p.bold ? <Text key={k} style={{ fontFamily: font.sansSemi, color: boldColor }}>{p.text}</Text> : p.text))}
    </Text>
  );
}

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/** The dimmed page's layer: on Core Animation on iPhone builds that have it (v1.37.0), else Reanimated. */
function VeilLayer({ closing, onSettled, style, children }: {
  closing: boolean; onSettled: () => void; style: ReturnType<typeof useAnimatedStyle>; children: ReactNode;
}) {
  if (coreAnim) return <MotionLayer kind="veil" open={!closing} waitForKeyboard onSettled={onSettled} style={fill}>{children}</MotionLayer>;
  return <Animated.View style={[fill, style]}>{children}</Animated.View>;
}

/** The search card's full-screen layer (it never changes size while it moves: v1.35.3). Core Animation on iPhone
 *  builds that have it (v1.37.0), else Reanimated with the card growing from its top edge. */
function CardLayer({ closing, style, children }: { closing: boolean; style: ReturnType<typeof useAnimatedStyle>; children: ReactNode }) {
  if (coreAnim) return <MotionLayer kind="card" open={!closing} waitForKeyboard pointerEvents="box-none" style={fill}>{children}</MotionLayer>;
  return <Animated.View pointerEvents="box-none" style={[fill, { transformOrigin: 'top' }, style]}>{children}</Animated.View>;
}

function ResultRow({ hit, big, on, index, enterHint, onPress, onHover }: {
  hit: Hit; big?: boolean; on: boolean; index: number; enterHint: boolean; onPress: () => void; onHover: () => void;
}) {
  const t = useTheme();
  const disc = big ? 44 : 34;
  return (
    <Pressable nativeID={`search-row-${index}`} onPress={onPress} onHoverIn={web ? onHover : undefined}
      accessibilityRole="button" accessibilityLabel={[hit.title, hit.sub].filter(Boolean).join(', ')} aria-selected={on}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: big ? 10 : 7, borderRadius: 14,
        minHeight: big ? 64 : 50, backgroundColor: on || pressed ? t.selected : 'transparent',
      })}>
      <View style={{ width: disc, height: disc, borderRadius: big ? 13 : 10, alignItems: 'center', justifyContent: 'center',
        backgroundColor: hit.color ? hit.color + (t.dark ? '33' : '1F') : t.block }}>
        <Ionicons name={hit.icon as IconName} size={big ? 22 : 17} color={hit.color ?? t.ink2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Marked text={hit.title} marks={hit.marks} boldColor={t.ink}
          base={{ fontFamily: big ? font.sansMedium : font.sans, fontSize: big ? 17 : 15, lineHeight: big ? 22 : 20, color: t.ink }} />
        {hit.snippet ? (
          <Marked text={hit.snippet.text} marks={hit.snippet.marks} boldColor={t.ink2} base={[type.meta, { color: t.mute }]} lines={big ? 2 : 1} />
        ) : null}
        {hit.sub ? <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.meta, { color: t.faint }]}>{hit.sub}</Text> : null}
      </View>
      {enterHint ? <Kbd small label="↵" /> : null}
    </Pressable>
  );
}

/** The search card: glass on the website, a solid surface on phones so nothing behind it shows through. */
function Panel({ radius, style, children }: { radius: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const t = useTheme();
  if (Platform.OS === 'web') return <Glass strong radius={radius} style={style}>{children}</Glass>;
  return (
    <View style={[{ borderRadius: radius, backgroundColor: t.glass.solid, borderWidth: 1, borderColor: t.glass.edge,
      shadowColor: t.glass.shadow, shadowOpacity: 1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 6 }, style]}>
      {children}
    </View>
  );
}
