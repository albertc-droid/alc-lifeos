import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View, type GestureResponderEvent, type ViewInstance } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { resolveBig3 } from '@/lib/bigThree';
import { tick } from '@/lib/haptics';
import { usePhoneEvents } from '@/lib/phoneEvents';
import { selectAreas, selectBlocks, selectFocus, today, useStore } from '@/lib/store';
import {
  clampDay, DAY_END, DAY_START, fmtMins, fmtRange, fmtTime, focusState, focusTotals, layoutDay, minuteOf, nowNext, planDue,
  runningFocus, snap, type DayItem, type Placed,
} from '@/lib/time';
import { endFocus, fillDay, moveBlock, settleFocus } from '@/lib/timeActions';
import { weekStart } from '@/lib/dates';
import type { Area, Block } from '@/lib/types';
import { type, useTheme } from '@/theme';
import { Btn, Chip, Muted, Progress, Row, Section, T, useScrollLock } from './ui';

export const HOUR = 56;
const PX = HOUR / 60;
const GUTTER = 52;

/** Minute of the day, kept fresh (every 20 s). */
export function useNowMinute(): number {
  const [m, setM] = useState(() => minuteOf(new Date()));
  useEffect(() => {
    const id = setInterval(() => setM(minuteOf(new Date())), 20_000);
    return () => clearInterval(id);
  }, []);
  return m;
}

/** A second-by-second clock, only while `on`. */
export function useNowMs(on: boolean): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setN(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return n;
}

const toItem = (b: Block): DayItem => ({ id: b.id, start: b.start, mins: b.mins, title: b.title, kind: 'block', areaId: b.areaId, focus: b.focus });

/** A day's blocks and phone events as timeline items. */
export function useDayItems(date: string) {
  const blocks = useStore(useShallow((s) => selectBlocks(s).filter((b) => b.date === date)));
  const { timed, allDay } = usePhoneEvents(date);
  const items = useMemo(() => [...blocks.map(toItem), ...timed].sort((a, b) => a.start - b.start), [blocks, timed]);
  return { blocks, items, allDay };
}

/**
 * The day as a timeline (v1.19.0): hours down the side, our blocks (area-tinted, with a coloured edge) and the phone
 * calendar's events (quiet, with the calendar's colour), side by side when they overlap, and an ember "now" line.
 * Tap empty time to add a block there. Hold a block a moment, then drag to move it (15-minute steps, a tick per step);
 * drag its bottom edge to make it longer or shorter. Tap a block to edit it.
 */
export function DayTimeline({ date, onOpen, onAddAt }: { date: string; onOpen: (b: Block) => void; onAddAt: (start: number) => void }) {
  const t = useTheme();
  const { blocks, items } = useDayItems(date);
  const areas = useStore(useShallow(selectAreas));
  const now = useNowMinute();
  const [w, setW] = useState(0);
  const laneRef = useRef<ViewInstance>(null);
  const laneTop = useRef(0);
  const first = Math.min(DAY_START, ...items.map((i) => Math.floor(i.start / 60) * 60));
  const hours = Math.ceil((DAY_END - first) / 60);
  const placed = layoutDay(items);
  const area = (id?: string | null) => areas.find((a) => a.id === id);
  const lane = Math.max(0, w - GUTTER - 2);

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: hours * HOUR + 8, position: 'relative' }}>
      {Array.from({ length: hours + 1 }, (_, h) => (
        <View key={h} pointerEvents="none" style={{ position: 'absolute', top: h * HOUR, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start' }}>
          <Text style={[type.meta, { color: t.faint, width: GUTTER, marginTop: -8 }]}>{h === hours ? '' : fmtTime(first + h * 60)}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: t.lineSoft }} />
        </View>
      ))}
      <Pressable ref={laneRef} accessibilityRole="button" accessibilityLabel="Add a block at a time"
        onPressIn={() => laneRef.current?.measureInWindow((_x, y) => { laneTop.current = y; })}
        onPress={(e) => {
          // Phones report where in the lane you tapped; browsers don't always, so fall back to the lane's measured top.
          const rect = (e.currentTarget as unknown as { getBoundingClientRect?: () => { top: number } }).getBoundingClientRect?.();
          const ly = Number.isFinite(e.nativeEvent.locationY) ? e.nativeEvent.locationY
            : e.nativeEvent.pageY - (rect ? rect.top + (typeof window !== 'undefined' ? window.scrollY : 0) : laneTop.current);
          if (!Number.isFinite(ly)) return;
          onAddAt(Math.max(0, Math.min(DAY_END - 30, Math.floor((first + ly / PX) / 30) * 30)));
        }}
        style={{ position: 'absolute', top: 0, bottom: 0, left: GUTTER, right: 0 }} />
      {w > 0 ? placed.map((p) => {
        const colW = lane / p.cols;
        const geo = { top: (p.start - first) * PX, height: Math.max(22, p.mins * PX - 2), left: GUTTER + p.col * colW, width: colW - 3 };
        if (p.kind === 'event') return <EventView key={p.id} p={p} {...geo} />;
        const b = blocks.find((x) => x.id === p.id);
        return b ? <BlockView key={p.id} b={b} area={area(b.areaId)} first={first} {...geo} onOpen={() => onOpen(b)} /> : null;
      }) : null}
      {date === today() && now >= first && now < DAY_END ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: (now - first) * PX - 1, left: GUTTER - 5, right: 0, flexDirection: 'row', alignItems: 'center' }}
          accessibilityLabel={`Now, ${fmtTime(now)}`}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: t.ember }} />
          <View style={{ flex: 1, height: 2, backgroundColor: t.ember }} />
        </View>
      ) : null}
    </View>
  );
}

function EventView({ p, top, height, left, width }: { p: Placed; top: number; height: number; left: number; width: number }) {
  const t = useTheme();
  return (
    <View accessibilityLabel={`${p.title}, ${fmtRange(p.start, p.mins)}, from your phone calendar`}
      style={{ position: 'absolute', top, height, left, width, borderRadius: 8, backgroundColor: t.lineSoft, borderLeftWidth: 3,
        borderLeftColor: p.color ?? t.box, paddingHorizontal: 8, paddingVertical: height > 34 ? 5 : 2, overflow: 'hidden' }}>
      <Row style={{ gap: 4 }}>
        <Ionicons name="calendar-outline" size={11} color={t.mute} />
        <Text style={[type.small, { color: t.ink2, flex: 1, fontSize: 13 }]} numberOfLines={height > 50 ? 2 : 1}>{p.title}</Text>
      </Row>
      {height > 38 ? <Text style={[type.meta, { color: t.mute }]} numberOfLines={1}>{fmtRange(p.start, p.mins)}</Text> : null}
    </View>
  );
}

const native = Platform.OS !== 'web';

/** One of our blocks: tap to edit, hold then drag to move, drag the bottom edge to resize. */
function BlockView({ b, area, first, top, height, left, width, onOpen }: {
  b: Block; area?: Area; first: number; top: number; height: number; left: number; width: number; onOpen: () => void;
}) {
  const t = useTheme();
  const dy = useRef(new Animated.Value(0)).current;
  const dh = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const [mode, setMode] = useState<null | 'move' | 'resize'>(null);
  const [preview, setPreview] = useState<{ start: number; mins: number } | null>(null);
  const g = useRef({ y0: 0, x0: 0, at: 0, moved: false, timer: null as ReturnType<typeof setTimeout> | null, mode: null as null | 'move' | 'resize', start: b.start, mins: b.mins, carry: 0, carryH: 0 }).current;
  const prev = useRef({ start: b.start, mins: b.mins });
  const color = area?.color ?? t.ink;

  // After a drop the block re-renders at its new place; carry the leftover finger offset over and let it glide home.
  useLayoutEffect(() => {
    if (prev.current.start !== b.start || prev.current.mins !== b.mins) {
      dy.setValue(g.carry); dh.setValue(g.carryH);
      Animated.spring(dy, { toValue: 0, speed: 18, bounciness: 4, useNativeDriver: false }).start();
      Animated.spring(dh, { toValue: 0, speed: 18, bounciness: 4, useNativeDriver: false }).start();
      g.carry = 0; g.carryH = 0;
      prev.current = { start: b.start, mins: b.mins };
    }
  }, [b.start, b.mins]);

  const begin = (m: 'move' | 'resize') => {
    g.mode = m; g.start = b.start; g.mins = b.mins;
    setMode(m); setPreview({ start: b.start, mins: b.mins });
    useScrollLock.setState({ locked: true });
    tick();
    Animated.spring(lift, { toValue: 1, speed: 20, bounciness: 4, useNativeDriver: false }).start();
  };
  const finish = (commit: boolean, dyPx: number) => {
    if (g.timer) clearTimeout(g.timer);
    const m = g.mode;
    g.mode = null;
    useScrollLock.setState({ locked: false });
    Animated.spring(lift, { toValue: 0, speed: 20, bounciness: 2, useNativeDriver: false }).start();
    setMode(null); setPreview(null);
    if (!m) return;
    const changed = commit && (g.start !== b.start || g.mins !== b.mins);
    if (changed) {
      if (m === 'move') g.carry = dyPx - (g.start - b.start) * PX; else g.carryH = dyPx - (g.mins - b.mins) * PX;
      moveBlock(b.id, g.start, g.mins);
    } else {
      Animated.spring(m === 'move' ? dy : dh, { toValue: 0, speed: 18, bounciness: 4, useNativeDriver: false }).start();
    }
  };
  const move = (e: GestureResponderEvent) => {
    const dyPx = e.nativeEvent.pageY - g.y0;
    if (!g.mode) {
      if (Math.abs(dyPx) > 6 || Math.abs(e.nativeEvent.pageX - g.x0) > 6) { g.moved = true; if (g.timer) clearTimeout(g.timer); }
      return;
    }
    if (g.mode === 'move') {
      dy.setValue(dyPx);
      const s = clampDay(Math.max(0, b.start + snap(dyPx / PX)), b.mins);
      if (s !== g.start) { g.start = s; tick(); setPreview({ start: s, mins: b.mins }); }
    } else {
      const minH = (15 - b.mins) * PX;
      dh.setValue(Math.max(minH, dyPx));
      const m = Math.max(15, Math.min(DAY_END - b.start, b.mins + snap(dyPx / PX)));
      if (m !== g.mins) { g.mins = m; tick(); setPreview({ start: b.start, mins: m }); }
    }
  };
  const lastDy = (e: GestureResponderEvent) => e.nativeEvent.pageY - g.y0;

  const show = preview ?? { start: b.start, mins: b.mins };
  const short = height < 40;
  return (
    <Animated.View
      accessibilityRole="button"
      accessibilityLabel={`${b.title}, ${fmtRange(b.start, b.mins)}${b.focus ? ', focus block' : ''}. Tap to edit, hold and drag to move.`}
      accessibilityActions={[{ name: 'activate' }, { name: 'increment', label: '15 minutes later' }, { name: 'decrement', label: '15 minutes earlier' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate') onOpen();
        else moveBlock(b.id, b.start + (e.nativeEvent.actionName === 'increment' ? 15 : -15));
      }}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => !g.mode}
      onResponderGrant={(e) => {
        g.y0 = e.nativeEvent.pageY; g.x0 = e.nativeEvent.pageX; g.at = Date.now(); g.moved = false;
        g.timer = setTimeout(() => { if (!g.moved) begin('move'); }, 280);
      }}
      onResponderMove={move}
      onResponderRelease={(e) => {
        if (g.mode) finish(true, lastDy(e));
        else { if (g.timer) clearTimeout(g.timer); if (!g.moved && Date.now() - g.at < 600) onOpen(); }
      }}
      onResponderTerminate={(e) => finish(false, lastDy(e))}
      style={[{
        position: 'absolute', top, left, width, borderRadius: 8, overflow: 'hidden', zIndex: mode ? 10 : 1,
        height: Animated.add(dh, height) as unknown as number,
        backgroundColor: t.ground,
        transform: [{ translateY: dy }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
        shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowRadius: 10,
        shadowOpacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0, t.dark ? 0.5 : 0.18] }) as unknown as number,
        elevation: mode ? 6 : 0,
      }, Platform.OS === 'web' ? ({ userSelect: 'none', cursor: mode ? 'grabbing' : 'pointer', touchAction: 'pan-y' } as object) : null]}>
      <View style={{ flex: 1, backgroundColor: `${/^#[0-9a-f]{6}$/i.test(color) ? color : '#888888'}${t.dark ? '38' : '1C'}`, borderLeftWidth: 3, borderLeftColor: color,
        paddingHorizontal: 8, paddingVertical: short ? 2 : 5 }}>
        <Row style={{ gap: 4 }}>
          {b.focus ? <Ionicons name="flash" size={11} color={t.ember} /> : null}
          <Text style={[type.smallMedium, { color: t.ink, flex: 1, fontSize: 13 }]} numberOfLines={short ? 1 : 2}>{b.title}</Text>
        </Row>
        {!short || preview ? <Text style={[type.meta, { color: preview ? t.ink : t.mute }]} numberOfLines={1}>{fmtRange(show.start, show.mins)}{!short && !preview ? ` · ${fmtMins(b.mins)}` : ''}</Text> : null}
      </View>
      {/* Bottom edge: drag to resize. Grabs at once (it's small, so scrolling isn't taken over by accident). */}
      <View
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => !g.mode}
        onResponderGrant={(e) => { g.y0 = e.nativeEvent.pageY; g.moved = true; begin('resize'); }}
        onResponderMove={move}
        onResponderRelease={(e) => finish(true, lastDy(e))}
        onResponderTerminate={(e) => finish(false, lastDy(e))}
        accessibilityLabel={`Change how long ${b.title} is`}
        style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: native ? 14 : 10, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 3 },
          Platform.OS === 'web' ? ({ cursor: 'ns-resize' } as object) : null]}>
        <View style={{ width: 22, height: 3, borderRadius: 2, backgroundColor: color, opacity: mode === 'resize' ? 0.9 : 0.35 }} />
      </View>
    </Animated.View>
  );
}

// ---------- Today's card ----------

/**
 * Today's "Time" card (v1.19.0): a running focus session (live), what's on now and next (blocks and phone events),
 * "Fill my day" with the big three when nothing is blocked, focus starters, focus so far, and on weekends a nudge to plan
 * the week. `compact` (evening): only the week nudge and a running session.
 */
export function TimeCard({ d, compact }: { d: string; compact?: boolean }) {
  const t = useTheme();
  const { items, allDay } = useDayItems(d);
  const focus = useStore(useShallow(selectFocus));
  const plans = useStore((s) => s.plans);
  const journal = useStore((s) => s.journal[d]);
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const run = runningFocus(focus);
  const nowMs = useNowMs(!!run);
  const now = useNowMinute();
  useEffect(() => { settleFocus(); }, [nowMs]);
  const week = weekStart(d);
  const plan = plans?.[week];
  const due = planDue(plans ?? {}, d);
  const isToday = d === today();
  const { now: cur, next } = nowNext(items, isToday ? now : -1);
  const ft = focusTotals(focus, week);
  const todayMins = ft.byDay[ft.days.indexOf(d)] ?? 0;
  const big3 = resolveBig3(journal?.big3 ?? [], tasksMap, habitsMap, d).filter((v) => v.kind !== 'empty' && !v.done);
  const blockedTitles = new Set(items.filter((i) => i.kind === 'block').map((i) => i.title.toLowerCase()));
  const unplaced = big3.filter((v) => !blockedTitles.has(v.title.toLowerCase()));

  if (compact && !run && !due) return null;

  const fill = () => fillDay(d, unplaced.map((v) => ({
    title: v.title, ref: v.kind === 'task' || v.kind === 'habit' ? { kind: v.kind, id: v.id! } : null,
    areaId: v.kind === 'task' ? tasksMap[v.id!]?.areaId : v.kind === 'habit' ? habitsMap[v.id!]?.areaId : null,
    mins: v.kind === 'habit' ? 30 : 60,
  })), items, isToday ? now : 9 * 60);

  return (
    <Section label={compact ? 'Time' : 'Time & focus'} gap={10}
      right={<Btn small kind="quiet" icon="time-outline" label="Day plan" a11y="Open your day plan" onPress={() => router.push('/time')} />}>
      {run ? <FocusLive id={run.id} nowMs={nowMs} /> : null}

      {due ? (
        <Row style={{ gap: 10 }}>
          <Ionicons name="calendar-outline" size={15} color={t.ember} />
          <T v="body" style={{ flex: 1, fontSize: 15 }}>{plans?.[due]?.outcomes?.length ? 'Finish planning your week' : 'Plan your week: ten calm minutes'}</T>
          <Chip label="Plan it" onPress={() => router.push('/plan')} />
        </Row>
      ) : null}

      {!compact ? (
        <>
          {allDay.length ? <Row wrap style={{ gap: 6 }}>{allDay.map((e) => <Chip key={e.id} label={e.title} onPress={() => router.push('/time')} />)}</Row> : null}
          {cur ? <NowRow item={cur} now={now} /> : null}
          {next ? (
            <Row style={{ gap: 10 }}>
              <Ionicons name={next.kind === 'event' ? 'calendar-outline' : 'arrow-forward'} size={15} color={t.mute} />
              <T v="body" style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                <T v="small" c="mute">Next · {fmtTime(next.start)}  </T>{next.title}
              </T>
            </Row>
          ) : null}
          {!items.length ? (
            <View style={{ gap: 8 }}>
              <Muted>{unplaced.length ? 'Nothing blocked yet. Give your big three a time, so they happen.' : 'Nothing blocked yet today.'}</Muted>
              <Row wrap style={{ gap: 8 }}>
                {unplaced.length ? <Btn small icon="sparkles-outline" label="Fill my day" a11y="Fill my day with the big three" onPress={fill} /> : null}
                <Btn small kind="ghost" icon="time-outline" label="Plan my day" onPress={() => router.push('/time')} />
              </Row>
            </View>
          ) : unplaced.length && isToday ? (
            <View style={{ alignItems: 'flex-start' }}>
              <Btn small kind="quiet" icon="sparkles-outline" label={`Find time for ${unplaced.length === 1 ? `“${unplaced[0].title}”` : `${unplaced.length} of your big three`}`} onPress={fill} />
            </View>
          ) : null}
          {plan?.outcomes?.length ? (
            <T v="small" c="mute" numberOfLines={2}>This week: <T v="small" c="ink2">{plan.outcomes.map((o) => (o.done ? `✓ ${o.title}` : o.title)).join('  ·  ')}</T></T>
          ) : null}
          {!run ? (
            <Row wrap style={{ gap: 6, alignItems: 'center' }}>
              <Ionicons name="flash-outline" size={15} color={t.mute} style={{ marginRight: 2 }} />
              {[25, 50].map((m) => <Chip key={m} label={`Focus ${m}m`} onPress={() => router.push({ pathname: '/focus', params: { mins: String(m) } })} />)}
              {ft.total ? <T v="small" c="mute" style={{ marginLeft: 4 }}>{todayMins ? `${fmtMins(todayMins)} today · ` : ''}{fmtMins(ft.total)} this week</T> : null}
            </Row>
          ) : null}
        </>
      ) : null}
    </Section>
  );
}

function NowRow({ item, now }: { item: DayItem; now: number }) {
  const t = useTheme();
  const left = item.start + item.mins - now;
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ gap: 10 }}>
        <View style={{ width: 15, alignItems: 'center' }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.ember }} /></View>
        <T v="body" style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
          <T v="small" c="mute">Now  </T>{item.title}<T v="small" c="mute">  · {fmtMins(left)} left</T>
        </T>
        {item.kind === 'block' ? (
          <Chip label="Focus" onPress={() => router.push({ pathname: '/focus', params: { blockId: item.id, mins: String(Math.max(5, Math.min(90, left))) } })} />
        ) : null}
      </Row>
      <View style={{ marginLeft: 25 }}><Progress value={(now - item.start) / item.mins} /></View>
    </View>
  );
}

/** A running focus session: title, time left (live), progress, Open and Stop. */
export function FocusLive({ id, nowMs }: { id: string; nowMs: number }) {
  const t = useTheme();
  const f = useStore((s) => s.focus[id]);
  const areas = useStore(useShallow(selectAreas));
  if (!f) return null;
  const st = focusState(f, nowMs);
  const mm = Math.floor(st.remaining / 60000);
  const ss = Math.floor((st.remaining % 60000) / 1000);
  const area = areas.find((a) => a.id === f.areaId);
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ gap: 10 }}>
        <Ionicons name="flash" size={15} color={t.ember} />
        <T v="body" style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
          <T v="small" c="mute">Focusing  </T>{f.title || area?.name || 'Focus'}
        </T>
        <T v="smallSemi" accessibilityLabel={`${mm} minutes ${ss} seconds left`}>{`${mm}:${String(ss).padStart(2, '0')}`}</T>
      </Row>
      <View style={{ marginLeft: 25, gap: 8 }}>
        <Progress value={st.progress} />
        <Row style={{ gap: 6 }}>
          <Chip label="Open timer" onPress={() => router.push('/focus')} />
          <Chip label="Stop" onPress={() => endFocus(f.id)} />
        </Row>
      </View>
    </View>
  );
}
