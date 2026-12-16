import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Chip, ConfirmBtn, Field, Muted, Row, T } from '@/components/ui';
import { addDays, dueLabel, isValidYmd } from '@/lib/dates';
import { selectAreas, selectGoals, today, uid, useStore } from '@/lib/store';
import type { Energy, Priority, Task } from '@/lib/types';

/** Create or edit a task in a glass sheet. Params: id (edit), or goalId / areaId / title (prefill a new one). */
export default function TaskEditor() {
  const params = useLocalSearchParams<{ id?: string; goalId?: string; areaId?: string; title?: string }>();
  const existing = useStore((s) => (params.id ? s.tasks[params.id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals)).filter((g) => g.status === 'active');
  const { upsert, remove } = useStore.getState();
  const d = today();

  const [title, setTitle] = useState(existing?.title ?? params.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [areaId, setAreaId] = useState<string | null>(existing?.areaId ?? (params.areaId || null));
  const [goalId, setGoalId] = useState<string | null>(existing?.goalId ?? (params.goalId || null));
  const [due, setDue] = useState(existing?.due ?? '');
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? 2);
  const [energy, setEnergy] = useState<Energy | null>(existing?.energy ?? null);

  const dueOk = !due || isValidYmd(due);
  const close = () => closeSheet('/tasks');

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
    <Sheet
      title={existing ? 'Edit task' : 'New task'}
      onClose={close}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {existing ? <ConfirmBtn label="Delete" onConfirm={() => { remove('tasks', existing.id); close(); }} /> : <View />}
          <Row>
            <Btn kind="quiet" label="Cancel" onPress={close} />
            <Btn label="Save" icon="checkmark" onPress={save} disabled={!title.trim() || !dueOk} />
          </Row>
        </Row>
      }
    >
      <Field big label="Task" value={title} onChangeText={setTitle} placeholder="What needs doing?" autoFocus={!existing} onSubmitEditing={save} />

      <Prop label="Due">
        <Row wrap>
          <Chip label="None" active={!due} onPress={() => setDue('')} />
          <Chip label="Today" active={due === d} onPress={() => setDue(d)} />
          <Chip label="Tomorrow" active={due === addDays(d, 1)} onPress={() => setDue(addDays(d, 1))} />
          <Chip label="Next week" active={due === addDays(d, 7)} onPress={() => setDue(addDays(d, 7))} />
        </Row>
        <Field value={due} onChangeText={setDue} placeholder="or type a date: YYYY-MM-DD" autoCapitalize="none" accessibilityLabel="Due date" />
        {due && dueOk ? <Muted>{dueLabel(due, d).text}</Muted> : null}
        {!dueOk ? <T v="small" c="ember">Use the format 2026-12-24.</T> : null}
      </Prop>

      <Prop label="Life area">
        <Row wrap>
          <Chip label="None" active={!areaId} onPress={() => setAreaId(null)} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(a.id)} />)}
        </Row>
      </Prop>

      <Prop label="Priority">
        <Row wrap>
          {([1, 2, 3] as Priority[]).map((p) => (
            <Chip key={p} label={['High', 'Normal', 'Low'][p - 1]} active={priority === p} onPress={() => setPriority(p)} />
          ))}
        </Row>
      </Prop>

      <Prop label="Energy it needs">
        <Row wrap>
          <Chip label="Any" active={!energy} onPress={() => setEnergy(null)} />
          {(['low', 'med', 'high'] as Energy[]).map((e) => (
            <Chip key={e} label={{ low: 'Low — admin', med: 'Medium', high: 'High — deep work' }[e]} active={energy === e} onPress={() => setEnergy(e)} />
          ))}
        </Row>
      </Prop>

      {goals.length ? (
        <Prop label="Moves this goal forward">
          <Row wrap>
            <Chip label="None" active={!goalId} onPress={() => pickGoal(null)} />
            {goals.map((g) => <Chip key={g.id} label={g.title} active={goalId === g.id} onPress={() => pickGoal(g.id)} />)}
          </Row>
        </Prop>
      ) : null}

      <Field big label="Notes" value={notes} onChangeText={setNotes} placeholder="Links, details, next step…" multiline />
    </Sheet>
  );
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="label" c="mute">{label}</T>
      {children}
    </View>
  );
}
