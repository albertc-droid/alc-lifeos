import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { saveRoutine, startRoutine } from '@/components/Routines';
import { Btn, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { habitFor, historyText, parseSteps, sizeText } from '@/lib/routines';
import { settle } from '@/lib/settle';
import { selectHabits, uid, useStore } from '@/lib/store';
import type { RoutineStep } from '@/lib/types';
import { useTheme } from '@/theme';

/** One routine: its steps, their minutes and when Today offers it. */
export default function RoutinePage() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore((s) => s.prefs?.[id ?? '']);
  const habits = useStore(useShallow(selectHabits));
  const [line, setLine] = useState('');
  const r = p && !p.deleted ? p.routine : undefined;
  if (!r || !id) return <Screen title="Routine" back><Empty text="That routine is gone." /></Screen>;
  const steps = (next: RoutineStep[]) => saveRoutine(id, { steps: next });
  const add = () => {
    const more = parseSteps(line).slice(0, 20);
    if (!more.length) return;
    tick(); settle();
    steps([...r.steps, ...more.map((x) => ({ id: uid(), ...x }))]);
    setLine('');
  };
  const move = (i: number, by: 1 | -1) => {
    const next = [...r.steps];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    tick(); settle();
    steps(next);
  };
  const edit = (i: number, x: Partial<RoutineStep>) => steps(r.steps.map((s, k) => (k === i ? { ...s, ...x } : s)));
  return (
    <Screen eyebrow="Routine" title={r.name} back sub={r.steps.length ? `${sizeText(r.steps)} · ${historyText(r)}` : 'Add the first step below.'}>
      {r.steps.length ? <Row><Btn label="Start" icon="play" onPress={() => startRoutine(id)} /></Row> : null}
      <Section label="Steps" gap={0}>
        {r.steps.map((s, i) => {
          const h = habitFor(s, habits);
          return (
            <View key={s.id} style={{ borderBottomWidth: 1, borderBottomColor: t.lineSoft, paddingVertical: 4 }}>
              <Row style={{ gap: 4 }}>
                <View style={{ flex: 1 }}><Field look="bare" value={s.title} onChangeText={(v) => edit(i, { title: v })} accessibilityLabel={`Step ${i + 1}`} /></View>
                <RemoveX label={`Remove ${s.title}`} onPress={() => { tick(); settle(); steps(r.steps.filter((x) => x.id !== s.id)); }} />
              </Row>
              <Row style={{ gap: 6, marginTop: -6 }}>
                <View style={{ width: 46 }}><Field value={s.mins ? String(s.mins) : ''} onChangeText={(v) => { const n = Number(v.replace(/\D/g, '').slice(0, 3)); edit(i, { mins: n ? Math.min(180, n) : null }); }}
                  placeholder="–" keyboardType="number-pad" accessibilityLabel={`Minutes for ${s.title}`} style={{ textAlign: 'center', minHeight: 34, paddingHorizontal: 4, paddingVertical: 4 }} /></View>
                <T v="small" c="mute" style={{ flex: 1 }}>{s.mins ? 'min timer' : 'no timer'}</T>
                <Btn small kind="quiet" label="" icon="chevron-up" a11y={`Move ${s.title} up`} disabled={!i} onPress={() => move(i, -1)} />
                <Btn small kind="quiet" label="" icon="chevron-down" a11y={`Move ${s.title} down`} disabled={i === r.steps.length - 1} onPress={() => move(i, 1)} />
              </Row>
              {h ? <T v="meta" c="mute" style={{ marginBottom: 6 }}>↻ Ticks your habit too</T> : null}
            </View>
          );
        })}
        <Row style={{ marginTop: 12 }}>
          <View style={{ flex: 1 }}><Field value={line} onChangeText={setLine} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done" placeholder="Stretch 5 min, shower, read 10 min" accessibilityLabel="Add steps" /></View>
          <Btn label="Add" icon="add" onPress={add} disabled={!line.trim()} />
        </Row>
        <Muted style={{ marginTop: 6 }}>Minutes start a timer. A step with a habit’s exact name ticks that habit.</Muted>
      </Section>
      <Section label="Offer it on Today" gap={8}>
        <Segmented label="When Today offers it" value={r.part} onChange={(part) => saveRoutine(id, { part })}
          options={[{ value: 'morning', label: 'Daytime' }, { value: 'evening', label: 'Evening' }, { value: 'any', label: 'Never' }]} />
      </Section>
      <Section label="Name" gap={8}><Field value={r.name} onChangeText={(v) => v.trim() && saveRoutine(id, { name: v.slice(0, 40) })} accessibilityLabel="Name" /></Section>
      <Row><ConfirmBtn label="Delete routine" onConfirm={() => { useStore.getState().remove('prefs', id); router.canGoBack() ? router.back() : router.replace('/routines'); }} /></Row>
    </Screen>
  );
}
