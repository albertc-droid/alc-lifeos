import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BuddyFace } from '@/components/Buddy';
import { Press, Rise } from '@/components/Press';
import { addMinute, beginRoutine, nextStep, pauseStep, prevStep, stopRoutine, useRun } from '@/components/Routines';
import { useNowMs } from '@/components/Time';
import { Btn, Progress, Row, T } from '@/components/ui';
import { stayAwake } from '@/lib/awake';
import { success } from '@/lib/haptics';
import { historyText } from '@/lib/routines';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** A routine being done: one step fills the screen. Closing keeps your place until Buddy himself is closed. */
export default function RoutineRun() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(() => { if (id) beginRoutine(id); }, [id]); // opened from Buddy's chat
  const run = useRun((s) => s.run);
  const r = useStore((s) => (run ? s.prefs?.[run.id]?.routine : undefined));
  const over = !!run && !!r && run.i >= r.steps.length;
  useEffect(() => { stayAwake(!over, 'buddy-routine'); return () => stayAwake(false, 'buddy-routine'); }, [over]);
  useNowMs(!!run?.endsAt); // redraws every second
  const now = Date.now();
  const left = run?.endsAt ? run.endsAt - now : run?.left ?? null;
  const up = left !== null && left <= 0;
  const buzzed = useRef(-1);
  useEffect(() => { if (up && run && buzzed.current !== run.i) { buzzed.current = run.i; success(); } if (!up) buzzed.current = -1; }, [up, run]);

  const step = run && r ? r.steps[run.i] : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: t.ground, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', gap: 16 }}>
        <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
          <T v="eyebrow" c="mute">{r?.name ?? 'Routine'}</T>
          <Pressable onPress={() => { if (!run || over) stopRoutine(); close(); }} accessibilityRole="button" accessibilityLabel={over || !run ? 'Close' : 'Close (your place is kept)'} hitSlop={8}
            style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : t.block })}>
            <Ionicons name={over || !run ? 'close' : 'chevron-down'} size={18} color={t.mute} />
          </Pressable>
        </Row>
        {!run || !r ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <T v="title">Nothing running.</T>
            <Btn label="See your routines" onPress={() => router.replace('/routines')} />
          </View>
        ) : over || !step ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <BuddyFace size={96} />
            <T v="display" accessibilityRole="header" style={{ textAlign: 'center' }}>{run.did.length ? 'That’s the lot.' : 'Skipped the lot.'}</T>
            <T v="body" c="ink2" style={{ textAlign: 'center' }}>{run.did.length ? `${run.did.length} of ${r.steps.length} steps. ${historyText(r)}.` : 'Bold strategy. Tomorrow, maybe one of them.'}</T>
            <Btn label="Done" icon="checkmark" onPress={() => { stopRoutine(); close(); }} />
          </View>
        ) : (
          <>
            <Progress value={run.i / r.steps.length} />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingVertical: 20 }}>
              <Rise key={run.i} style={{ alignItems: 'center', gap: 18 }}>
                <T v="small" c="mute">{`Step ${run.i + 1} of ${r.steps.length}`}</T>
                <T v="display" accessibilityRole="header" style={{ textAlign: 'center' }}>{step.title}</T>
                {left !== null ? (
                  <>
                    <T v="display" c={up ? 'ember' : 'ink'} style={{ fontSize: 64, lineHeight: 76, fontVariant: ['tabular-nums'] }} accessibilityLabel={up ? 'Time’s up' : `${clock(left)} left`}>{clock(left)}</T>
                    {up ? <T v="small" c="ember">Time’s up. Finish the thought, then move on.</T> : null}
                    <Row>
                      <Btn small kind="ghost" label={run.endsAt === null ? 'Resume' : 'Pause'} icon={run.endsAt === null ? 'play' : 'pause'} disabled={up} onPress={pauseStep} />
                      <Btn small kind="ghost" label="1 min" icon="add" a11y="One more minute" onPress={addMinute} />
                    </Row>
                  </>
                ) : null}
              </Rise>
            </ScrollView>
            {r.steps[run.i + 1] ? <T v="small" c="mute" style={{ textAlign: 'center' }}>{`Next: ${r.steps[run.i + 1].title}`}</T> : <T v="small" c="mute" style={{ textAlign: 'center' }}>Last one.</T>}
            <Press to={0.97} onPress={() => nextStep(true)} accessibilityRole="button" accessibilityLabel={`Done: ${step.title}`}
              style={{ minHeight: 64, borderRadius: 20, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }}>
              <Ionicons name="checkmark" size={22} color={t.onInk} />
              <T v="title" c="onInk">Done</T>
            </Press>
            <Row style={{ justifyContent: 'space-between' }}>
              <Btn small kind="quiet" label="Back" icon="arrow-back" a11y="Back one step" disabled={!run.i} onPress={prevStep} />
              <Btn small kind="quiet" label="Stop" a11y="Stop the routine" onPress={() => { stopRoutine(); close(); }} />
              <Btn small kind="quiet" label="Skip" icon="play-skip-forward-outline" a11y="Skip this step" onPress={() => nextStep(false)} />
            </Row>
          </>
        )}
      </View>
    </View>
  );
}
