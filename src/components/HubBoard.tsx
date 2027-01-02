import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Animated as RNAnimated, Easing, Platform, Pressable, Text, useWindowDimensions, View, type GestureResponderEvent, type ScrollViewInstance, type ViewInstance } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { tap, tick } from '@/lib/haptics';
import { hubLayout, nudge, place, sameOrder, spotAt, type HubArrangement, type HubId, type Rect } from '@/lib/hub';
import type { ShortcutAction } from '@/lib/shortcuts';
import { isStill } from '@/lib/still';
import { radius, type, useTheme } from '@/theme';
import { Press } from './Press';
import { Badge, badgeKey } from './Shortcuts';
import { ROOM } from './LittleBuddy';
import { useScrollLock, type IconName } from './ui';

export interface Tile {
  id: HubId;
  title: string;
  icon: IconName;
  /** Accent for the icon disc */
  color: string;
  /** The live line: what's going on there right now */
  glance: string;
  /** A second, quieter line (pinned tiles show it) */
  more?: string;
  /** Something worth a look (ember dot) */
  alert?: boolean;
  open: () => void;
  action?: { label: string; icon: IconName; run: () => void };
}

const native = Platform.OS !== 'web';

/** On while the Hub's tiles are being arranged, like an iPhone's home screen (v1.78.0). */
export const useArranging = create<{ on: boolean }>(() => ({ on: false }));
export const stopArranging = () => useArranging.setState({ on: false });

/** Hold this long to lift a tile; shorter once arranging, but long enough that a swipe still scrolls the page. */
const HOLD = 380;
const HOLD_ARRANGING = 140;
/** The page scrolls by itself while a tile is held this close to the top or bottom of the screen */
const EDGE_TOP = 70;
const EDGE_BOTTOM = 130;
const SPRING = { damping: 26, stiffness: 280, mass: 0.9 };

interface Drag {
  id: HubId;
  /** The arrangement when it was lifted: every spot is worked out from this, so passing by changes nothing for good */
  base: HubArrangement;
  /** Where in the tile the finger is, 0 to 1 (the tile changes size between the pins and the grid) */
  rx: number; ry: number;
  /** The finger, on screen */
  px: number; py: number;
  /** The board's corner, on screen; null until measured */
  ox: number; oy: number | null;
  /** How far the page is scrolled and can be; null until measured */
  at: number | null; max: number;
  /** The board has the finger (before the first move, the tile itself still does) */
  held: boolean;
}

/**
 * The Hub's tiles (v1.78.0): tap one to open it; hold one and it lifts, the others wiggle, and it goes wherever it's
 * dragged while they make room, like an iPhone's home screen. Up in the top rows it's pinned. Every place comes from
 * `hubLayout` (src/lib/hub.ts) and the tiles glide to it, so they never jump.
 */
export function HubBoard({ tiles, order, cols, onOrder, onPin, scroller }: {
  tiles: Tile[]; order: HubArrangement; cols: number; onOrder: (o: HubArrangement) => void; onPin: (id: HubId) => void;
  scroller: RefObject<ScrollViewInstance | null>;
}) {
  const arranging = useArranging((s) => s.on);
  const insets = useSafeAreaInsets();
  const screenH = useWindowDimensions().height;
  const board = useRef<ViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState<HubArrangement | null>(null);
  const [lifted, setLifted] = useState<HubId | null>(null);
  // Stays above the others while it settles into its place, after being let go.
  const [top, setTop] = useState<HubId | null>(null);
  const shown = draft ?? order;
  const byId = new Map(tiles.map((x) => [x.id, x]));
  const heightOf = (id: HubId, big: boolean) => heights[`${id}${big ? '+' : ''}`] ?? guess(byId.get(id)!, big);
  const { rects, height } = hubLayout(shown, width, cols, heightOf);

  const drag = useRef<Drag | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const under = useRef<HubId | null>(null); // the tile the finger went down on
  const movers = useRef(new Map<HubId, (x: number, y: number) => void>()).current;
  // What the gesture needs from the latest render.
  const now = useRef({ shown, width, order, onOrder, heightOf, cols, screenH, top: insets.top });
  now.current = { shown, width, order, onOrder, heightOf, cols, screenH, top: insets.top };

  /** Put the lifted tile under the finger, and make room for it where the finger is. */
  const follow = useCallback(() => {
    const g = drag.current;
    if (!g || g.oy === null) return;
    const n = now.current;
    const x = g.px - g.ox, y = g.py - g.oy;
    let o = n.shown;
    let r = hubLayout(o, n.width, n.cols, n.heightOf).rects;
    const spot = spotAt(o, r, x, y);
    const next = spot ? place(g.base, g.id, spot) : o;
    if (!sameOrder(next, o)) {
      o = n.shown = { pinned: next.pinned, rest: next.rest };
      r = hubLayout(o, n.width, n.cols, n.heightOf).rects;
      setDraft(o);
      tick();
    }
    const me = r[g.id]!;
    movers.get(g.id)?.(x - g.rx * me.w, y - g.ry * me.h);
  }, [movers]);

  const begin = (id: HubId) => {
    if (drag.current) return;
    const { shown: o } = now.current;
    const g: Drag = { id, base: o, rx: 0.5, ry: 0.5, px: start.current.x, py: start.current.y, ox: 0, oy: null, at: null, max: 0, held: false };
    drag.current = g;
    if (native) useScrollLock.setState({ locked: true });
    useArranging.setState({ on: true });
    setDraft(o); setLifted(id); setTop(id);
    tap();
    board.current?.measureInWindow((x, y) => {
      const r = hubLayout(o, now.current.width, now.current.cols, now.current.heightOf).rects[id]!;
      const part = (v: number) => Math.max(0, Math.min(1, v));
      g.rx = part((start.current.x - x - r.x) / r.w); g.ry = part((start.current.y - y - r.y) / r.h);
      g.ox = x; g.oy = y;
    });
    const s = scroller.current;
    const inner = s?.getInnerViewRef() as ViewInstance | null | undefined;
    const outer = s?.getNativeScrollRef() as unknown as ViewInstance | null | undefined;
    outer?.measureInWindow((_x, y, _w, h) => inner?.measureInWindow((_x2, y2, _w2, h2) => { g.at = y - y2; g.max = Math.max(g.at, h2 - h); }));
  };

  const drop = useCallback(() => {
    const g = drag.current;
    if (!g) return;
    drag.current = null;
    useScrollLock.setState({ locked: false });
    setLifted(null);
    const o = now.current.shown;
    if (!sameOrder(o, now.current.order)) { now.current.onOrder(o); tap(); }
    setDraft(null);
  }, []);

  // Held near the top or bottom of the screen, the page moves along, faster the closer to the edge.
  useEffect(() => {
    if (!lifted) return;
    let id = requestAnimationFrame(function step() {
      id = requestAnimationFrame(step);
      const g = drag.current;
      if (!g || !g.held || g.at === null || g.oy === null) return;
      const n = now.current;
      const up = n.top + EDGE_TOP - g.py, down = g.py - (n.screenH - EDGE_BOTTOM);
      const want = up > 0 ? -Math.min(11, 2 + up / 8) : down > 0 ? Math.min(11, 2 + down / 8) : 0;
      const to = Math.max(Math.min(ROOM, g.at), Math.min(g.max, g.at + want));
      if (!want || to === g.at) return;
      g.oy -= to - g.at;
      g.at = to;
      scroller.current?.scrollTo({ y: to, animated: false });
      follow();
    });
    return () => cancelAnimationFrame(id);
  }, [lifted, follow, scroller]);

  // Done by any way out: the button, another page, Escape. Nothing may stay lifted or locked.
  useEffect(() => { if (!arranging) drop(); }, [arranging, drop]);
  useEffect(() => () => { if (drag.current) { drag.current = null; useScrollLock.setState({ locked: false }); } }, []);

  // A browser on a phone would start scrolling and take the finger away; only a listener like this may stop it.
  useEffect(() => {
    if (native || typeof document === 'undefined') return;
    const hold = (e: TouchEvent) => { if (drag.current && e.cancelable) e.preventDefault(); };
    document.addEventListener('touchmove', hold, { passive: false });
    return () => document.removeEventListener('touchmove', hold);
  }, []);

  const wiggle = useWiggle(arranging);
  const at = (e: GestureResponderEvent) => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  const onSize = useCallback((key: string, h: number) => setHeights((s) => (Math.abs((s[key] ?? 0) - h) < 0.5 ? s : { ...s, [key]: h })), []);

  return (
    <View ref={board} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponderCapture={(e) => { if (!drag.current) start.current = at(e); return false; }}
      // The tile has the finger until it's lifted; from the first move after that, the board does.
      onMoveShouldSetResponderCapture={(e) => {
        if (drag.current) return true;
        // With a mouse there's no scrolling to mix it up with: while arranging, just drag.
        const mouse = !native && String((e.nativeEvent as unknown as { type?: string }).type ?? '').startsWith('mouse');
        if (!mouse || !arranging || !under.current) return false;
        if (Math.hypot(at(e).x - start.current.x, at(e).y - start.current.y) < 4) return false;
        begin(under.current);
        return true;
      }}
      onResponderGrant={() => { if (drag.current) drag.current.held = true; }}
      onResponderTerminationRequest={() => false}
      onResponderMove={(e) => { const g = drag.current; if (g) { const p = at(e); g.px = p.x; g.py = p.y; follow(); } }}
      onResponderRelease={drop}
      onResponderTerminate={drop}
      style={[{ height: width ? height : undefined }, Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null]}>
      {/* Drawn in the saved order, so a screen reader goes through them as they're seen; while dragging only places change. */}
      {width ? [...order.pinned, ...order.rest].map((id, i) => {
        const big = shown.pinned.includes(id);
        return (
          <Slot key={id} id={id} rect={rects[id]!} held={lifted === id} above={top === id} glide={arranging} movers={movers}>
            <RNAnimated.View style={{ flex: 1, transform: [{ rotate: wiggle(i, big, lifted === id) }] }}>
              <TileView tile={byId.get(id)!} big={big} lifted={lifted === id} arranging={arranging}
                onSize={onSize}
                onDown={() => { under.current = id; }}
                onHold={() => begin(id)}
                // Let go without having moved it: the board never got the finger, so it can't tell.
                onUp={() => { under.current = null; setTimeout(() => { if (drag.current?.id === id && !drag.current.held) drop(); }, 60); }}
                onPin={() => onPin(id)}
                onNudge={(by) => onOrder(nudge(order, id, by))} />
            </RNAnimated.View>
          </Slot>
        );
      }) : null}
    </View>
  );
}

/** One tile's place on the board. It glides there while arranging and otherwise is simply there; held, it follows the finger. */
function Slot({ id, rect, held, above, glide, movers, children }: {
  id: HubId; rect: Rect; held: boolean; above: boolean; glide: boolean; movers: Map<HubId, (x: number, y: number) => void>; children: ReactNode;
}) {
  const x = useSharedValue(rect.x);
  const y = useSharedValue(rect.y);
  const lift = useSharedValue(1);
  useEffect(() => {
    movers.set(id, (nx, ny) => { x.value = nx; y.value = ny; });
    return () => { movers.delete(id); };
  }, [id, movers, x, y]);
  useEffect(() => {
    if (held) return;
    if (glide && !isStill()) { x.value = withSpring(rect.x, SPRING); y.value = withSpring(rect.y, SPRING); } else { x.value = rect.x; y.value = rect.y; }
  }, [rect.x, rect.y, held]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lift.value = isStill() ? 1 : withSpring(held ? 1.05 : 1, SPRING); }, [held, lift]);
  // Between a wide pinned row and a grid tile it swells into its new size instead of snapping.
  const wide = useRef(rect.w);
  useEffect(() => {
    if (wide.current === rect.w) return;
    wide.current = rect.w;
    if (glide && !isStill()) { lift.value = 0.9; lift.value = withSpring(held ? 1.05 : 1, SPRING); }
  }, [rect.w]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: lift.value }] }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: rect.w, height: rect.h, zIndex: above ? 10 : 1 }, style]}>{children}</Animated.View>;
}

/** The little wiggle of things that can be moved. Neighbours lean opposite ways; wide rows barely turn. Off with Reduce Motion. */
function useWiggle(on: boolean) {
  const [v] = useState(() => new RNAnimated.Value(0));
  const angles = useMemo(() => {
    const turn = (deg: number) => v.interpolate({ inputRange: [-1, 1], outputRange: [`${-deg}deg`, `${deg}deg`] });
    return { small: [turn(0.9), turn(-0.9)], big: [turn(0.3), turn(-0.3)], none: turn(0) };
  }, [v]);
  useEffect(() => {
    if (!on || isStill()) return;
    const to = (toValue: number, duration: number) => RNAnimated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: native });
    const loop = RNAnimated.loop(RNAnimated.sequence([to(1, 130), to(-1, 260), to(0, 130)]));
    loop.start();
    return () => { loop.stop(); to(0, 120).start(); };
  }, [on, v]);
  return (i: number, big: boolean, still: boolean) => (still ? angles.none : (big ? angles.big : angles.small)[i % 2]);
}

const PAD = 12;
const PAD_BIG = 14;
const DISC = 34;
const DISC_BIG = 40;
const ACTION = 32;

/** A tile's height from what's in it: the words, and in the grid the icon above and the button below. */
const tileHeight = (words: number, big: boolean, action: boolean) =>
  big ? Math.max(72, PAD_BIG * 2 + Math.max(DISC_BIG, words)) : Math.max(128, PAD * 2 + DISC + 10 + words + (action ? 10 + ACTION : 0));
/** Before its words have been measured (the first moment the Hub is open). */
const guess = (tile: Tile, big: boolean) => Math.ceil(tileHeight(22 + (big ? 18 + (tile.more ? 18 : 0) : tile.glance.length > 21 ? 36 : 18), big, !!tile.action));

const glanceStyle = [type.small, { fontSize: 13, lineHeight: 18 }];

function TileView({ tile, big, lifted, arranging, onSize, onDown, onHold, onUp, onPin, onNudge }: {
  tile: Tile; big: boolean; lifted: boolean; arranging: boolean;
  onSize: (key: string, h: number) => void; onDown: () => void; onHold: () => void; onUp: () => void; onPin: () => void; onNudge: (by: 1 | -1) => void;
}) {
  const t = useTheme();
  const [words, setWords] = useState<{ h: number; big: boolean } | null>(null);
  const hasAction = !!tile.action;
  useEffect(() => {
    if (words && words.big === big) onSize(`${tile.id}${big ? '+' : ''}`, tileHeight(words.h, big, hasAction));
  }, [words, big, hasAction, tile.id, onSize]);
  const hold = { onPressIn: onDown, onPressOut: onUp, onLongPress: onHold, delayLongPress: arranging ? HOLD_ARRANGING : HOLD };

  const disc = (
    <View pointerEvents="none" style={{ width: big ? DISC_BIG : DISC, height: big ? DISC_BIG : DISC, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: `${tile.color}${t.dark ? '33' : '1F'}` }}>
      <Ionicons name={tile.icon} size={big ? 20 : 17} color={tile.color} />
      {tile.alert ? <View style={{ position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: 5, backgroundColor: t.ember, borderWidth: 2, borderColor: t.block }} /> : null}
    </View>
  );
  // While arranging, the button is part of the tile: a finger on it lifts the tile.
  const action = tile.action ? (
    <View pointerEvents={arranging ? 'none' : 'auto'}
      style={!big ? { marginTop: 'auto' } : arranging ? { position: 'absolute', right: 0, opacity: 0 } : { marginLeft: 10 }}>
      <Pressable {...hold} onPress={() => { tick(); tile.action!.run(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${tile.title}: ${tile.action.label}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: big ? 'center' : 'flex-start', maxWidth: big ? 180 : '100%', paddingHorizontal: 11, height: ACTION, borderRadius: 16,
          backgroundColor: pressed ? t.selected : t.ground, borderWidth: 1, borderColor: t.field })}>
        <Ionicons name={tile.action.icon} size={14} color={t.ink} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.smallMedium, { color: t.ink, fontSize: 13, flexShrink: 1 }]}>{tile.action.label}</Text>
      </Pressable>
    </View>
  ) : null;
  const text = (
    <View pointerEvents="none" onLayout={(e) => { const h = e.nativeEvent.layout.height; setWords((w) => (w && w.h === h && w.big === big ? w : { h, big })); }}
      style={{ flex: big ? 1 : undefined, gap: 2, marginLeft: big ? 12 : 0 }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.smallSemi, { color: t.ink }]}>{tile.title}</Text>
      <Text numberOfLines={big ? 1 : 2} maxFontSizeMultiplier={1.3} style={[glanceStyle, { color: tile.alert ? t.ink : t.ink2 }]}>{tile.glance}</Text>
      {big && tile.more ? <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.meta, { color: t.mute }]}>{tile.more}</Text> : null}
    </View>
  );
  const pin = (
    <Press to={0.86} onPress={onPin} hitSlop={10} accessibilityRole="button" accessibilityLabel={big ? `Unpin ${tile.title}` : `Pin ${tile.title} to the top`}
      style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: big ? `${t.ember}${t.dark ? '33' : '1F'}` : t.ground, borderWidth: 1, borderColor: big ? t.ember : t.field }}>
      <Ionicons name={big ? 'pin' : 'pin-outline'} size={14} color={big ? t.ember : t.ink2} />
    </Press>
  );
  return (
    <Press to={0.98} {...hold} onPress={() => { if (!arranging) tile.open(); }}
      accessibilityRole="button" accessibilityLabel={`${tile.title}. ${tile.glance}${big ? '. Pinned' : ''}`}
      accessibilityHint="Hold to move or pin"
      accessibilityActions={[{ name: 'activate' }, { name: 'earlier', label: 'Move earlier' }, { name: 'later', label: 'Move later' }, { name: 'pin', label: big ? 'Unpin' : 'Pin to the top' }]}
      onAccessibilityAction={(e) => {
        const a = e.nativeEvent.actionName;
        if (a === 'pin') onPin(); else if (a === 'earlier') onNudge(-1); else if (a === 'later') onNudge(1); else tile.open();
      }}
      style={({ pressed }) => [{
        flex: 1, backgroundColor: t.block, borderRadius: radius.xl - 4, padding: big ? PAD_BIG : PAD, gap: big ? 0 : 10,
        flexDirection: big ? 'row' : 'column', alignItems: big ? 'center' : 'stretch', opacity: pressed && !arranging ? 0.92 : 1,
        // Lifted off the page; a hairline keeps its edge in the dark.
        shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowRadius: 18, shadowOpacity: lifted ? (t.dark ? 0.6 : 0.2) : 0, elevation: lifted ? 8 : 0,
      }, Platform.OS === 'web' && arranging ? ({ cursor: lifted ? 'grabbing' : 'grab' } as object) : null]}>
      {/* One structure for both sizes, only styled differently: a tile changes size under the finger, and if the piece that
          was touched went away, the phone would lose the drag. */}
      {disc}
      {text}
      {action}
      <View pointerEvents={arranging ? 'auto' : 'none'} style={big ? { marginLeft: arranging || !action ? 10 : 0 } : { position: 'absolute', top: arranging ? 10 : PAD + 2, right: arranging ? 10 : PAD }}>
        {arranging ? pin : big && action ? null : <Ionicons name="chevron-forward" size={big ? 16 : 14} color={t.faint} />}
      </View>
      {big || lifted ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: radius.xl - 4, borderWidth: 1, borderColor: t.field }} /> : null}
      {TILE_KEY[tile.id] && !arranging ? <Badge k={badgeKey(TILE_KEY[tile.id]!)} /> : null}
    </Press>
  );
}

/** Tiles whose page has a keyboard shortcut: its key shows as a badge while Ctrl (⌘) is held (website, v1.30.0). */
const TILE_KEY: Partial<Record<HubId, ShortcutAction>> = { time: 'time', notes: 'notes', money: 'money', people: 'people', buddy: 'buddy', settings: 'settings' };
