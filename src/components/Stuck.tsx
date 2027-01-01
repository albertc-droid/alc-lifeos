// Do it or bury it (v1.72.0): the question about a task that keeps being pushed back, and the headstone it may end up under.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { scoreCard } from '@/components/ScoreCards';
import { Btn, Field, Row, T } from '@/components/ui';
import { fmtDate } from '@/lib/renewals';
import { success, tap, tick } from '@/lib/haptics';
import { settle } from '@/lib/settle';
import { selectTasks, today, useStore } from '@/lib/store';
import { epitaph, hush, shrink, stuckTasks } from '@/lib/stuck';
import { getRunning, startFocus } from '@/lib/timeActions';
import type { Task } from '@/lib/types';
import { useTheme } from '@/theme';

/** Today: one at a time, the most pushed first. */
export function StuckCard({ d }: { d: string }) {
  const t = useTheme();
  const task = stuckTasks(useStore(useShallow(selectTasks)), d)[0];
  const [smaller, setSmaller] = useState<string | null>(null); // the id of the task being cut down
  const [step, setStep] = useState('');
  if (!task) return null;
  const patch = (changes: Partial<Task>) => { settle(); useStore.getState().patch('tasks', task.id, changes); };
  const start = () => {
    patch(hush(task, d));
    if (!getRunning()) startFocus({ mins: 10, title: task.title, taskId: task.id, areaId: task.areaId ?? null });
    router.push('/focus');
  };
  const save = () => {
    if (!step.trim()) return;
    success();
    patch(shrink(task, step, d));
    setSmaller(null); setStep('');
  };
  return (
    <View style={[scoreCard(t), { gap: 12 }]}>
      <View style={{ gap: 4 }}>
        <T v="label" c="mute">{`Pushed back ${task.moved!.n} times`}</T>
        <T v="title" accessibilityRole="header">{task.title}</T>
        <T v="small" c="ink2">Do it, shrink it, or give it a decent burial. All three count as progress.</T>
      </View>
      {smaller === task.id ? (
        <View style={{ gap: 8 }}>
          <Field value={step} onChangeText={setStep} onSubmitEditing={save} returnKeyType="done" autoFocus placeholder="The first tiny step: find the drill" accessibilityLabel="The first tiny step" />
          <Row>
            <Btn small label="Swap it in" icon="checkmark" onPress={save} disabled={!step.trim()} />
            <Btn small kind="quiet" label="Cancel" onPress={() => { settle(); setSmaller(null); }} />
          </Row>
        </View>
      ) : (
        <Row wrap>
          <Btn small label="10 minutes now" icon="play" onPress={start} />
          <Btn small kind="ghost" label="Make it smaller" icon="cut-outline" onPress={() => { settle(); tick(); setStep(''); setSmaller(task.id); }} />
          <Btn small kind="ghost" label="Bury it" icon="flower-outline" onPress={() => { tap(); router.push({ pathname: '/funeral', params: { id: task.id } }); }} />
          <Btn small kind="quiet" label="Ask me later" onPress={() => patch(hush(task, d))} />
        </Row>
      )}
    </View>
  );
}

/** A little headstone with the task's name on it. */
export function Headstone({ task, big }: { task: Task; big?: boolean }) {
  const t = useTheme();
  const w = big ? 220 : 148;
  return (
    <View style={{ alignItems: 'center', width: w + 24 }}>
      <View style={{ width: w, minHeight: big ? 210 : 158, backgroundColor: t.dark ? '#3A3937' : '#D9D6CF', borderTopLeftRadius: w / 2, borderTopRightRadius: w / 2, paddingTop: big ? 46 : 32, paddingBottom: 18, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
        <T v="label" c="mute">R.I.P.</T>
        <T v={big ? 'quote' : 'bodyMedium'} style={{ textAlign: 'center' }} numberOfLines={big ? 4 : 3}>{task.title}</T>
        <T v="meta" c="mute" style={{ textAlign: 'center' }}>{fmtDate(task.buried?.on ?? today(), today())}</T>
      </View>
      {/* The grass it stands in */}
      <View style={{ width: w + 24, height: 10, borderRadius: 5, backgroundColor: t.dark ? '#3F5A3A' : '#A9C39B' }} />
      <Ionicons name="flower" size={big ? 22 : 16} color={t.ember} style={{ position: 'absolute', bottom: 4, right: 16 }} />
    </View>
  );
}

export const lastWords = (task: Task) => `“${epitaph(task)}”`;
