// Little Buddy (v1.79.0, after the user's recording of the crab in Claude's app): pull a tab page a long way down on a
// phone and a tiny pixel Buddy hangs from under the clock. Let go and he drops into the gap, does something silly while everything
// syncs, and leaps back up. Poses and distances: src/lib/pixel.ts.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Animated, Dimensions, Easing, Keyboard, Platform, View,
  type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { create } from 'zustand';
import { tap, tick } from '@/lib/haptics';
import { ACTS, actMs, COLS, draw, dropReady, FALL, GAP, give, GIVE, HANG, HEADROOM, LAND, LEAP, onLetGo, pathOf, PEEK, pickAct, ROWS, SEARCH, SHOWN, STAND, starsAt, type Act, type Frame } from '@/lib/pixel';
import { DYE_IDS, DYES, drawWear, faceFor, HEAD, isTall, wears } from '@/lib/pixelHats';
import type { WearId } from '@/lib/eggs';
import { isStill } from '@/lib/still';
import { syncNow, useSyncStatus } from '@/lib/sync';
import { useMood } from '@/lib/useMood';
import { useOutfit } from '@/lib/useOutfit';
import { useTheme } from '@/theme';
import { T } from './ui';

const native = Platform.OS !== 'web';
/** Points per pixel. */
const PX = 3;
const TALL = ROWS * PX;
/** Where his feet land, under the clock: in the gap, just above the page's first line. */
const FLOOR = GAP + 8;
const INK = { B: '#E26A45', gold: '#E5AE3A', W: '#F6F5F2', K: '#1F1E1C', star: '#F6C445' };
/** He leaves after this long even if the connection is still trying. */
const PATIENCE = 6000;

/** Goes up when something other than a pull asks him in (the iPhone simulator check, which has no finger). */
export const useVisit = create<{ n: number }>(() => ({ n: 0 }));
export const visit = () => useVisit.setState((s) => ({ n: s.n + 1 }));

type Scroll = NativeSyntheticEvent<NativeScrollEvent>;
type Scene = 'away' | 'hang' | 'fall' | 'land' | 'act' | 'leap';
let lastAct: Act | null = null;

/** The room above a page that can be pulled down (Android; see HEADROOM). The page's own top is this far into its scroll view. */
export const ROOM = Platform.OS === 'android' ? HEADROOM : 0;
const START = { x: 0, y: ROOM };
/** Said out loud only in the test build that real swipes are tried on (scripts/android-pull.sh). */
const note = (text: string) => { if (process.env.EXPO_PUBLIC_SIM_CHECK === '1') console.log(`sim-pull: ${text}`); };

/**
 * Pulling a tab page on a phone down past the top: a short pull opens search, like the iPhone's Spotlight, a long one drops
 * Buddy in. Each gives a tick once letting go would do it. Nothing opens while the finger is down (v1.35.3: the keyboard then
 * popped up in one frame and the page went on moving under it), and only a pull that starts at the very top counts.
 *
 * The iPhone stretches a page past its top by itself. Android doesn't, so there a pull scrolls into ROOM above the page, and
 * the page's content is moved so that it gives less and less, like the iPhone's. All of it is ordinary scrolling, so there is no
 * fight over the finger.
 */
export function usePagePull(on: boolean, search: () => void, scroller: RefObject<ScrollViewInstance | null>) {
  const room = on ? ROOM : 0;
  const [v] = useState(() => {
    const raw = new Animated.Value(room);
    /** Android: 0 while the finger began further down the page, so a fling back to the top stops there instead of running into the room. */
    const live = new Animated.Value(1);
    /** 1 while the gap is kept open. */
    const hold = new Animated.Value(0);
    /** How far the page is pulled down, as a negative number, like the iPhone's own. */
    const y = (!room ? raw : Animated.multiply(live, raw.interpolate({
      inputRange: GIVE.map(([f]) => room - f).reverse(), outputRange: GIVE.map(([, d]) => -d).reverse(), extrapolate: 'clamp',
    }))) as Animated.Value; // only ever read from
    return { raw, live, hold, y };
  });
  const g = useRef({ dragging: false, fromTop: false, armed: false, ready: false, peeking: false, busy: false, live: true, at: 0, downAt: 0 });
  const tell = useRef<{ peek: (on: boolean) => void; go: () => void } | null>(null);
  const open = useRef(search);
  open.current = search;
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);

  const look = useMemo(() => {
    // Keeps the page exactly GAP down: as the page springs back, it is moved down by what's missing.
    const held = Animated.multiply(v.hold, v.y.interpolate({ inputRange: [-GAP, 0], outputRange: [0, GAP], extrapolate: 'clamp' }));
    // iPhone: the scroll view itself moves (it never changes size), not its content: see the search card in docs/programs/design.md.
    if (!room) return { page: { transform: [{ translateY: held }] }, content: undefined };
    // Android: the content moves. Its scroll view measures the finger against itself, so moving that would run away from the finger.
    const unscroll = v.raw.interpolate({ inputRange: [0, room], outputRange: [-room, 0], extrapolate: 'clamp' });
    return { page: undefined, content: { transform: [{ translateY: Animated.add(unscroll, Animated.add(Animated.multiply(v.y, -1), held)) }] } };
  }, [v, room]);

  /** Back to the page's own top (not into the room). */
  const toTop = useCallback((animated: boolean) => scroller.current?.scrollTo({ y: room, animated }), [scroller, room]);

  const props = useMemo(() => {
    const p = () => g.current;
    const setLive = (live: boolean) => { if (p().live !== live) { p().live = live; v.live.setValue(live ? 1 : 0); } };
    /** Android: nobody is holding the page and it's in the room above its top. */
    const goBack = (animated: boolean) => { clearTimeout(rest.current); toTop(animated); };
    const pulled = (e: Scroll) => (!room ? -e.nativeEvent.contentOffset.y : p().live ? give(room - e.nativeEvent.contentOffset.y) : 0);
    return {
      scrollEventThrottle: 16,
      onScroll: Animated.event([{ nativeEvent: { contentOffset: { y: v.raw } } }], {
        useNativeDriver: native,
        listener: (e: Scroll) => {
          const pull = pulled(e);
          if (room && !p().dragging) {
            const into = room - e.nativeEvent.contentOffset.y;
            clearTimeout(rest.current);
            if (into > 0.5 && !p().live) goBack(false);
            else if (into > 0.5) rest.current = setTimeout(() => goBack(true), 160); // stopped half way, whatever the reason
            else if (into > -1) setLive(true);
          }
          if (pull > p().at + 0.5) p().downAt = Date.now();
          p().at = pull;
          const mine = p().dragging && p().fromTop;
          if (mine && !p().armed && pull > SEARCH) { p().armed = true; tick(); }
          if (p().busy) return;
          const peeking = pull > PEEK - 10;
          if (peeking !== p().peeking) { p().peeking = peeking; tell.current?.peek(peeking); }
          if (!mine) return;
          const ready = dropReady(pull, p().ready);
          if (ready === p().ready) return;
          p().ready = ready;
          // Set while the finger is still down and the page is lower than the gap, so nothing moves and letting go needs no catching up.
          v.hold.setValue(ready ? 1 : 0);
          if (ready) tap();
        },
      }),
      onScrollBeginDrag: (e: Scroll) => {
        clearTimeout(rest.current);
        Object.assign(p(), { dragging: true, fromTop: e.nativeEvent.contentOffset.y <= room + 2, armed: false });
        if (room) setLive(p().fromTop);
      },
      onScrollEndDrag: (e: Scroll) => {
        // A pull still moving down when let go: the iPhone reports it as a negative velocity. Android often reports none for a quick
        // flick, so there it's whether the page was still on its way down a moment ago.
        const movingDown = room ? pulled(e) >= p().at - 0.5 && Date.now() - p().downAt < 120 : (e.nativeEvent.velocity?.y ?? 0) < 0;
        const does = onLetGo({ ...p(), pull: pulled(e), movingDown });
        note(`let go at ${Math.round(pulled(e))}: ${does ?? 'nothing'}`);
        Object.assign(p(), { dragging: false, ready: false });
        if (room && e.nativeEvent.contentOffset.y < room - 0.5) goBack(p().live);
        if (does === 'buddy') tell.current?.go();
        if (does === 'search') { if (!p().armed) tick(); open.current(); }
      },
    };
  }, [v, room, toTop]);

  // Android: a short page must still be tall enough to hide the room above it.
  const [tall, setTall] = useState(() => Dimensions.get('screen').height);
  const android = useMemo(() => ({
    contentOffset: START,
    // Its thumb would start a third of the way down.
    showsVerticalScrollIndicator: false,
    onLayout: (e: LayoutChangeEvent) => { const h = e.nativeEvent.layout.height; if (!Keyboard.isVisible()) setTall(h); },
  }), []);
  return {
    ...v, g, tell, toTop, page: on ? look.page : undefined, content: on ? look.content : undefined,
    room, minHeight: room ? tall + room : undefined,
    props: !on ? {} : room ? { ...props, ...android } : props,
  };
}

export function LittleBuddy({ pull, top }: { pull: ReturnType<typeof usePagePull>; top: number }) {
  const { y, hold, g, tell } = pull;
  const mood = useMood();
  const { outfit, golden } = useOutfit();
  const [scene, setScene] = useState<Scene>('away');
  const [frames, setFrames] = useState<Frame[]>(HANG);
  const [say, setSay] = useState<string | null>(null);
  // follow: 1 = he hangs where the pull puts him. at: how far he has dropped since. squash: 1 = flat from landing.
  const [m] = useState(() => ({ follow: new Animated.Value(1), at: new Animated.Value(0), squash: new Animated.Value(0) }));
  const alive = useRef(true);
  const sleepy = useRef(false);
  sleepy.current = mood === 'sleepy' || outfit === 'nightcap'; // like his big face
  const run = useRef<(pulled: boolean) => Promise<void>>(async () => {});

  useEffect(() => {
    alive.current = true;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const move = (v: Animated.Value, toValue: number, duration: number, easing: (x: number) => number) =>
      new Promise<void>((r) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: native }).start(() => r()));
    const show = (s: Scene, f: Frame[]) => { if (alive.current) { setFrames(f); setScene(s); } };

    run.current = async (pulled) => {
      if (g.current.busy) return;
      g.current.busy = true;
      note('buddy is in');
      const calm = isStill();
      if (!pulled) void move(hold, 1, 260, Easing.out(Easing.cubic));
      const began = Date.now();
      let synced = false;
      const sync = syncNow().then(() => { synced = true; }, () => {});

      m.follow.setValue(0);
      if (calm) { m.at.setValue(FLOOR - TALL); show('act', [STAND]); await wait(700); }
      else {
        if (!pulled) m.at.setValue(-TALL);
        show('fall', [FALL]);
        await move(m.at, FLOOR - TALL, pulled ? 190 : 300, Easing.in(Easing.quad));
        tap();
        show('land', [LAND]);
        m.squash.setValue(1);
        Animated.spring(m.squash, { toValue: 0, speed: 16, bounciness: 14, useNativeDriver: native }).start();
        await wait(240);
        const act = pickAct(sleepy.current, lastAct, Math.random());
        lastAct = act;
        show('act', ACTS[act]);
        await wait(actMs(act));
      }
      // Still sending? He carries on, but not for ever.
      await Promise.race([sync, wait(Math.max(0, PATIENCE - (Date.now() - began)))]);
      const s = useSyncStatus.getState().status;
      const word = !synced ? null : s === 'idle' ? 'All synced' : s === 'error' ? 'Couldn’t sync' : null;
      if (word && alive.current) { setSay(word); await wait(calm ? 1100 : 800); }

      if (!calm) {
        show('land', [LAND]);
        await move(m.squash, 0.8, 110, Easing.out(Easing.quad));
        show('leap', [LEAP]);
        void move(m.squash, 0, 90, Easing.out(Easing.quad));
      }
      if (alive.current) setSay(null);
      await Promise.all([
        calm ? undefined : move(m.at, -TALL, 260, Easing.out(Easing.quad)),
        move(hold, 0, 300, Easing.inOut(Easing.cubic)),
      ]);
      show('away', HANG);
      // In this order he's only ever further up, never back in view.
      m.follow.setValue(1);
      m.at.setValue(0);
      g.current.busy = false;
      g.current.peeking = false;
      note('buddy is out');
    };
    tell.current = {
      peek: (on) => { if (!g.current.busy) show(on ? 'hang' : 'away', HANG); },
      go: () => void run.current(true),
    };
    return () => { alive.current = false; tell.current = null; };
  }, [g, tell, hold, m]);

  const look = useMemo(() => {
    const hang = y.interpolate({ inputRange: [-SHOWN, -PEEK], outputRange: [0, -TALL], extrapolate: 'clamp' });
    // Pulled further, he stretches a little.
    const reach = y.interpolate({ inputRange: [-230, -SHOWN], outputRange: [0.3, 0], extrapolate: 'clamp' });
    const tallBy = Animated.add(1, Animated.add(Animated.multiply(m.follow, reach), m.squash.interpolate({ inputRange: [0, 1], outputRange: [0, -0.34] })));
    const wideBy = m.squash.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] });
    // Scaling happens around his middle: the first shift keeps his hands on the edge while hanging, the second his feet on the floor.
    const handsUp = Animated.multiply(Animated.multiply(m.follow, reach), TALL / 2);
    const feetDown = m.squash.interpolate({ inputRange: [0, 1], outputRange: [0, (0.34 * TALL) / 2] });
    return { transform: [
      { translateY: Animated.add(Animated.add(Animated.multiply(m.follow, hang), m.at), Animated.add(handsUp, feetDown)) },
      { scaleX: wideBy }, { scaleY: tallBy },
    ] };
  }, [y, m]);

  return (
    <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top, left: 0, right: 0, height: TALL, alignItems: 'center' }}>
      <Animated.View testID="little-buddy" style={[{ width: COLS * PX, height: TALL }, look]}>
        {scene === 'away' ? null : <Sprite frames={frames} body={golden ? INK.gold : INK.B} outfit={wears(outfit) ? outfit : null} falling={scene === 'fall'} />}
      </Animated.View>
      {say ? (
        <View style={{ position: 'absolute', top: FLOOR - 30, left: '50%', marginLeft: (COLS * PX) / 2 + 8 }}>
          <T v="meta" c="mute">{say}</T>
        </View>
      ) : null}
      {/* Listens for a visit asked for without a finger, only where the page is the one on screen. */}
      <Visits run={run} />
    </View>
  );
}

/** The magnifier that fades and grows in above the title as the page is pulled down, and makes way for Buddy. */
export function PullMagnifier({ pull: { y, hold }, top }: { pull: ReturnType<typeof usePagePull>; top: number }) {
  const t = useTheme();
  const look = useMemo(() => ({
    // Not while the gap is held open for Buddy: the page springs back through these distances behind him.
    opacity: Animated.multiply(Animated.subtract(1, hold), y.interpolate({ inputRange: [-SHOWN + 6, -PEEK, -SEARCH, -8], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' })),
    transform: [{ scale: y.interpolate({ inputRange: [-SEARCH, -8], outputRange: [1, 0.5], extrapolate: 'clamp' }) }],
  }), [y, hold]);
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: top + 4, alignSelf: 'center' }, look]}>
      <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: t.field }}>
        <Ionicons name="search" size={17} color={t.ink2} />
      </View>
    </Animated.View>
  );
}

function Visits({ run }: { run: { current: (pulled: boolean) => Promise<void> } }) {
  const n = useVisit((s) => s.n);
  const here = useIsFocused();
  const seen = useRef(n);
  useEffect(() => {
    if (seen.current === n) return;
    seen.current = n;
    if (here) void run.current(false);
  }, [n, here, run]);
  return null;
}

/** Plays the frames round and round. Only this small drawing re-renders, never the page. */
function Sprite({ frames, body, outfit, falling }: { frames: Frame[]; body: string; outfit: WearId | null; falling: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [frames]);
  const frame = frames[i] ?? frames[0];
  useEffect(() => {
    if (frames.length < 2) return;
    const id = setTimeout(() => setI((n) => (n + 1) % frames.length), frame.ms);
    return () => clearTimeout(id);
  }, [frames, frame, i]);
  const paths = useMemo(() => {
    const grid = draw(faceFor(frame.pose, outfit));
    const on = outfit ? drawWear(outfit, frame.pose, falling) : [];
    return {
      B: pathOf(grid, 'B'), W: pathOf(grid, 'W'), K: pathOf(grid, 'K'),
      wear: DYE_IDS.map((id) => ({ id, d: pathOf(on, id) })).filter((x) => x.d),
    };
  }, [frame, outfit, falling]);
  const over = isTall(outfit) ? -HEAD : 0;
  return (
    <>
      <Svg width={COLS * PX} height={TALL} viewBox={`0 0 ${COLS} ${ROWS}`}>
        <Path d={paths.B} fill={body} />
        <Path d={paths.W} fill={INK.W} />
        <Path d={paths.K} fill={INK.K} />
      </Svg>
      {paths.wear.length ? (
        <View testID={`little-buddy-${outfit}`} style={{ position: 'absolute', left: 0, top: -HEAD * PX }}>
          <Svg width={COLS * PX} height={TALL + HEAD * PX} viewBox={`0 0 ${COLS} ${ROWS + HEAD}`}>
            {paths.wear.map((x) => <Path key={x.id} d={x.d} fill={DYES[x.id]} />)}
          </Svg>
        </View>
      ) : null}
      {frame.stars === undefined ? null : starsAt(frame.stars).map(([x, sy], k) => (
        <View key={k} style={{ position: 'absolute', left: x * PX, top: (sy + over) * PX, width: 3 * PX, height: 3 * PX }}>
          <View style={{ position: 'absolute', left: PX, top: 0, width: PX, height: 3 * PX, backgroundColor: INK.star }} />
          <View style={{ position: 'absolute', left: 0, top: PX, width: 3 * PX, height: PX, backgroundColor: INK.star }} />
        </View>
      ))}
    </>
  );
}
