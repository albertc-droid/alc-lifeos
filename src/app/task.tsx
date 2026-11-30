import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Chip, ConfirmBtn, Field, Muted, Row } from '@/components/ui';
import { addDays, dueLabel, isValidYmd } from '@/lib/dates';
import { selectAreas, selectGoals, today, uid, useStore } from '@/lib/store';
import type { Energy, Priority, Task } from '@/lib/types';
import { useTheme } from '@/theme';

/** Create or edit a task. Params: id (edit) or goalId / areaId (prefill a new one). */
export default function TaskEditor() {
  const t = useTheme();
  const params = useLocalSearchParams<{ id?: string; goalId?: string; areaId?: string }>();
  const existing = useStore((s) => (params.id ? s.tasks[params.id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals)).filter((g) => g.status === 'active');
  const { upsert, remove } = useStore.getState();
  const d = today();

  const [title, setTitle] = useState(existing?.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [areaId, setAreaId] = useState<string | null>(existing?.areaId ?? params.areaId ?? null);
  const [goalId, setGoalId] = useState<string | null>(existing?.goalId ?? params.goalId ?? null);
  const [due, setDue] = useState(existing?.due ?? '');
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? 2);
  const [energy, setEnergy] = useState<Energy | null>(existing?.energy ?? null);

  const dueOk = !due || isValidYmd(due);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/tasks'));

  const save = () => {
    if (!title.trim() || !dueOk) return;
    const task: Task = {
      ...(existing ?? { id: uid(), done: false, createdAt: Date.now(), updatedAt: Date.now() }),
      title: title.trim(), notes: notes.trim() || undefined, areaId, goalId, due: due || null, priority, energy,
    };
    upsert('tasks', task);
    close();
  };

  const pickGoal = (id: string | null) => {
    setGoalId(id);
    const g = goals.find((x) => x.id === id);
    if (g?.areaId && !areaId) setAreaId(g.areaId);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: existing ? 'Edit task' : 'New task' }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <Field label="Task" value={title} onChangeText={setTitle} placeholder="What needs doing?" autoFocus={!existing} onSubmitEditing={save} />

        <View style={{ gap: 8 }}>
          <Muted>Due</Muted>
          <Row wrap>
            <Chip label="None" active={!due} onPress={() => setDue('')} />
            <Chip label="Today" active={due === d} onPress={() => setDue(d)} />
            <Chip label="Tomorrow" active={due === addDays(d, 1)} onPress={() => setDue(addDays(d, 1))} />
            <Chip label="Next week" active={due === addDays(d, 7)} onPress={() => setDue(addDays(d, 7))} />
          </Row>
          <Field value={due} onChangeText={setDue} placeholder="or type a date: YYYY-MM-DD" autoCapitalize="none" accessibilityLabel="Due date" />
          {due && dueOk ? <Muted>{dueLabel(due, d).text}</Muted> : null}
          {!dueOk ? <Text style={{ color: t.late }}>Use the format 2026-12-24.</Text> : null}
        </View>

        <View style={{ gap: 8 }}>
          <Muted>Life area</Muted>
          <Row wrap>
            <Chip label="None" active={!areaId} onPress={() => setAreaId(null)} />
            {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(a.id)} />)}
          </Row>
        </View>

        <View style={{ gap: 8 }}>
          <Muted>Priority</Muted>
          <Row wrap>
            {([1, 2, 3] as Priority[]).map((p) => (
              <Chip key={p} label={['High', 'Normal', 'Low'][p - 1]} active={priority === p} onPress={() => setPriority(p)} />
            ))}
          </Row>
        </View>

        <View style={{ gap: 8 }}>
          <Muted>Energy it needs</Muted>
          <Row wrap>
            <Chip label="Any" active={!energy} onPress={() => setEnergy(null)} />
            {(['low', 'med', 'high'] as Energy[]).map((e) => (
              <Chip key={e} label={{ low: 'Low — admin', med: 'Medium', high: 'High — deep work' }[e]} active={energy === e} onPress={() => setEnergy(e)} />
            ))}
          </Row>
        </View>

        {goals.length ? (
          <View style={{ gap: 8 }}>
            <Muted>Moves this goal forward</Muted>
            <Row wrap>
              <Chip label="None" active={!goalId} onPress={() => pickGoal(null)} />
              {goals.map((g) => <Chip key={g.id} label={g.title} active={goalId === g.id} onPress={() => pickGoal(g.id)} />)}
            </Row>
          </View>
        ) : null}

        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Links, details, next step…" multiline />

        <Row style={{ justifyContent: 'space-between' }}>
          {existing ? <ConfirmBtn label="Delete" onConfirm={() => { remove('tasks', existing.id); close(); }} /> : <View />}
          <Row>
            <Btn kind="ghost" label="Cancel" onPress={close} />
            <Btn label="Save" icon="checkmark" onPress={save} disabled={!title.trim() || !dueOk} />
          </Row>
        </Row>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
