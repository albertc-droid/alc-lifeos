import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { useNowMs } from '@/components/Time';
import { Btn, Chip, Field, Row } from '@/components/ui';
import { resolveBig3 } from '@/lib/bigThree';
import { selectAreas, selectFocus, selectTasks, filterTasks, today, useStore } from '@/lib/store';
import { FOCUS_LENGTHS, fmtMins, focusState, focusTotals, runningFocus } from '@/lib/time';
import { endFocus, extendFocus, settleFocus, startFocus } from '@/lib/timeActions';
import { weekStart } from '@/lib/dates';
import { type, useTheme } from '@/theme';

type What = { title: string; areaId?: string | null; taskId?: string | null; blockId?: string | null };

/**
 * Focus timer (v1.19.0): pick what and how long, then a calm full screen with a ring counting down. The session is a
 * synced record, so it shows on every device; leaving the screen keeps it running, and phones get a notification at the
 * end. Finishing logs the minutes to the area (Time page → Focus, Insights, Buddy).
 */
export default function Focus() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mins?: string; blockId?: string; taskId?: string }>();
  const focus = useStore(useShallow(selectFocus));
  const run = runningFocus(focus);
  const [doneId, setDoneId] = useState<string | null>(null);
  // The session this screen last showed running: if it ends anywhere (Today, another device), show its finish card.
  const last = useRef<string | null>(null);
  if (run) last.current = run.id;
  const lastRec = useStore((s) => (last.current ? s.focus[last.current] : undefined));
  const finished = doneId ?? (!run && lastRec && !lastRec.deleted && lastRec.endedAt ? lastRec.id : null);
  const again = () => { last.current = null; setDoneId(null); };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: t.ground, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' }}>
        <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
          <Text style={[type.eyebrow, { color: t.mute }]}>Focus</Text>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={run ? 'Close (the timer keeps going)' : 'Close'} hitSlop={8}
            style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : t.block })}>
            <Ionicons name={run ? 'chevron-down' : 'close'} size={18} color={t.mute} />
          </Pressable>
        </Row>
        {run ? <Running id={run.id} onDone={setDoneId} />
          : finished ? <Finished id={finished} onAgain={again} onClose={close} />
          : <Setup mins={Number(params.mins) || undefined} blockId={params.blockId} taskId={params.taskId} />}
      </View>
    </View>
  );
}

function Setup({ mins: initialMins, blockId, taskId }: { mins?: number; blockId?: string; taskId?: string }) {
  const t = useTheme();
  const d = today();
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const journal = useStore((s) => s.journal[d]);
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const block = useStore((s) => (blockId ? s.blocks[blockId] : undefined));
  const lastMins = useStore((s) => s.settings.focusMins ?? 25);
  const big3 = resolveBig3(journal?.big3 ?? [], tasksMap, habitsMap, d).filter((v) => v.kind !== 'empty' && !v.done);
  const due = filterTasks(tasks, 'today', d).slice(0, 6);

  const fromTask = (id: string): What => ({ title: tasksMap[id]?.title ?? '', taskId: id, areaId: tasksMap[id]?.areaId });
  const initial: What | null = block ? { title: block.title, areaId: block.areaId, blockId: block.id, taskId: block.ref?.kind === 'task' ? block.ref.id : null }
    : taskId && tasksMap[taskId] ? fromTask(taskId) : null;
  const [what, setWhat] = useState<What | null>(initial);
  const [text, setText] = useState('');
  const [mins, setMins] = useState(initialMins ?? lastMins);
  const [custom, setCustom] = useState('');

  const choices: What[] = [];
  const seen = new Set<string>();
  const add = (w: What) => { const k = w.title.toLowerCase(); if (w.title && !seen.has(k)) { seen.add(k); choices.push(w); } };
  if (initial) add(initial);
  big3.forEach((v) => add(v.kind === 'task' ? fromTask(v.id!) : { title: v.title, areaId: v.kind === 'habit' ? habitsMap[v.id!]?.areaId : null }));
  due.forEach((x) => add(fromTask(x.id)));

  const title = what?.title || text.trim();
  const areaId = what?.areaId ?? null;
  const go = () => startFocus({ mins, title: title || null, areaId, taskId: what?.taskId, blockId: what?.blockId });

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 22, paddingTop: 18, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={[type.title, { color: t.ink, textAlign: 'center' }]} accessibilityRole="header">What will you focus on?</Text>
      {choices.length ? (
        <Row wrap style={{ gap: 8, justifyContent: 'center' }}>
          {choices.map((c) => <Chip key={c.title} label={c.title} active={what?.title === c.title} onPress={() => { setWhat(what?.title === c.title ? null : c); setText(''); }} />)}
        </Row>
      ) : null}
      <Field big value={what ? '' : text} onChangeText={(v) => { setText(v); setWhat(null); }} placeholder={choices.length ? 'Or type something else' : 'e.g. Write the report'}
        accessibilityLabel="What to focus on" returnKeyType="done" />
      <View style={{ gap: 8 }}>
        <Text style={[type.smallMedium, { color: t.mute, textAlign: 'center' }]}>Life area</Text>
        <Row wrap style={{ gap: 6, justifyContent: 'center' }}>
          {areas.map((a) => (
            <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id}
              onPress={() => setWhat({ ...(what ?? { title: text.trim() }), areaId: areaId === a.id ? null : a.id })} />
          ))}
        </Row>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={[type.smallMedium, { color: t.mute, textAlign: 'center' }]}>How long</Text>
        <Row wrap style={{ gap: 6, justifyContent: 'center' }}>
          {FOCUS_LENGTHS.map((m) => <Chip key={m} label={`${m} min`} active={mins === m} onPress={() => { setMins(m); setCustom(''); }} />)}
          <View style={{ width: 92 }}>
            <Field value={custom} onChangeText={(v) => { const n = v.replace(/\D/g, '').slice(0, 3); setCustom(n); if (Number(n) >= 1) setMins(Math.min(240, Number(n))); }}
              placeholder="Other" keyboardType="number-pad" accessibilityLabel="Minutes, your own length" style={{ minHeight: 38, textAlign: 'center' }} />
          </View>
        </Row>
      </View>
      <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
        <Btn label={`Start ${fmtMins(mins)}${title ? '' : ' of focus'}`} icon="play" onPress={go} />
      </View>
      <Text style={[type.small, { color: t.mute, textAlign: 'center' }]}>Phone face down, one thing only. You can close this screen: the timer keeps going.</Text>
    </ScrollView>
  );
}

const RING = 248;
const STROKE = 10;
const R = (RING - STROKE) / 2;
const C = 2 * Math.PI * R;

function Running({ id, onDone }: { id: string; onDone: (id: string) => void }) {
  const t = useTheme();
  const f = useStore((s) => s.focus[id]);
  const areas = useStore(useShallow(selectAreas));
  const nowMs = useNowMs(true);
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 4000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breathe]);
  useEffect(() => {
    if (f && !f.endedAt && focusState(f, nowMs).over) { endFocus(f.id); onDone(f.id); }
  }, [nowMs, f]);
  if (!f) return null;
  const st = focusState(f, nowMs);
  const mm = Math.floor(st.remaining / 60000);
  const ss = Math.floor((st.remaining % 60000) / 1000);
  const area = areas.find((a) => a.id === f.areaId);
  const stop = () => { const m = endFocus(f.id); if (m) onDone(f.id); };

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={[type.title, { color: t.ink, textAlign: 'center' }]} numberOfLines={2}>{f.title || area?.name || 'Focus'}</Text>
        {area && f.title ? <Text style={[type.small, { color: t.mute }]}>{area.name}</Text> : null}
      </View>
      <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, backgroundColor: t.ember,
          opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.04, 0.11] }),
          transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.04] }) }] }} />
        <Svg width={RING} height={RING} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={t.line} strokeWidth={STROKE} fill="none" />
          <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={t.ember} strokeWidth={STROKE} fill="none" strokeLinecap="round"
            strokeDasharray={`${C} ${C}`} strokeDashoffset={C * (1 - st.progress)} />
        </Svg>
        <Text style={{ fontFamily: type.display.fontFamily, fontSize: 56, lineHeight: 62, color: t.ink, fontVariant: ['tabular-nums'] }}
          accessibilityRole="timer" accessibilityLabel={`${mm} minutes ${ss} seconds left`}>
          {`${mm}:${String(ss).padStart(2, '0')}`}
        </Text>
        <Text style={[type.small, { color: t.mute }]}>of {fmtMins(f.planMins)}</Text>
      </View>
      <Row style={{ gap: 10 }}>
        <Btn kind="ghost" icon="add" label="5 min" a11y="Add 5 minutes" onPress={() => extendFocus(f.id, 5)} />
        <Btn kind="ghost" icon="stop" label="Stop" a11y="Stop and log the time so far" onPress={stop} />
      </Row>
    </View>
  );
}

function Finished({ id, onAgain, onClose }: { id: string; onAgain: () => void; onClose: () => void }) {
  const t = useTheme();
  const f = useStore((s) => s.focus[id]);
  const areas = useStore(useShallow(selectAreas));
  const focus = useStore(useShallow(selectFocus));
  useEffect(() => { settleFocus(); }, []);
  const ft = focusTotals(focus, weekStart(today()));
  const area = areas.find((a) => a.id === f?.areaId);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <BuddyFace size={96} />
      <Text style={[type.title, { color: t.ink, textAlign: 'center' }]} accessibilityRole="header">
        {f?.mins ? `${fmtMins(f.mins)} of focus.` : 'Done.'}
      </Text>
      <Text style={[type.body, { color: t.ink2, textAlign: 'center', maxWidth: 300 }]}>
        {area ? `Logged to ${area.name}. ` : ''}{ft.total ? `${fmtMins(ft.total)} this week. ` : ''}Stand up, breathe, drink some water: five minutes off.
      </Text>
      <View style={{ alignSelf: 'stretch', gap: 6, marginTop: 18 }}>
        <Btn label="Done" icon="checkmark" onPress={onClose} />
        <Btn kind="ghost" icon="refresh" label="Another round" onPress={onAgain} />
      </View>
    </View>
  );
}
