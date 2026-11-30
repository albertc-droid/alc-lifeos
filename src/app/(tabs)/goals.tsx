import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Card, Check, Chip, ConfirmBtn, Empty, Field, Muted, Progress, Row, Screen } from '@/components/ui';
import { daysBetween, fmtDay, isValidYmd } from '@/lib/dates';
import { goalProgress } from '@/lib/stats';
import { selectAreas, selectGoals, selectTasks, today, uid, useStore } from '@/lib/store';
import type { Goal } from '@/lib/types';
import { useTheme } from '@/theme';

export default function Goals() {
  const t = useTheme();
  const goals = useStore(useShallow(selectGoals));
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const [showAchieved, setShowAchieved] = useState(false);
  const [adding, setAdding] = useState(false);

  const active = goals.filter((g) => g.status === 'active');
  const achieved = goals.filter((g) => g.status === 'achieved');
  const avg = active.length ? Math.round((active.reduce((n, g) => n + goalProgress(g), 0) / active.length) * 100) : 0;

  return (
    <Screen
      title="Goals"
      sub={active.length ? `${active.length} active · ${avg}% average progress` : 'Pick a 12-week season and aim at something.'}
      right={<Btn small label="New" icon="add" onPress={() => setAdding((v) => !v)} />}
    >
      {adding || !goals.length ? <NewGoal onDone={() => setAdding(false)} /> : null}

      {active.map((g) => (
        <GoalCard key={g.id} goal={g} areaColor={areas.find((a) => a.id === g.areaId)?.color ?? t.accent}
          areaName={areas.find((a) => a.id === g.areaId)?.name} openTasks={tasks.filter((x) => x.goalId === g.id && !x.done).length} />
      ))}

      {achieved.length ? (
        <Card>
          <Pressable onPress={() => setShowAchieved((v) => !v)} accessibilityRole="button">
            <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>{showAchieved ? '▾' : '▸'} Achieved ({achieved.length})</Text>
          </Pressable>
          {showAchieved ? achieved.map((g) => (
            <Row key={g.id} style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: t.mute, fontSize: 15, flex: 1 }}>✓ {g.title}</Text>
              <Btn small kind="ghost" label="Reopen" onPress={() => useStore.getState().patch('goals', g.id, { status: 'active' })} />
            </Row>
          )) : null}
        </Card>
      ) : null}
    </Screen>
  );
}

function NewGoal({ onDone }: { onDone: () => void }) {
  const areas = useStore(useShallow(selectAreas));
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [target, setTarget] = useState('');
  const [areaId, setAreaId] = useState<string | null>(null);
  const ok = title.trim() && (!target || isValidYmd(target));

  const save = () => {
    if (!ok) return;
    useStore.getState().upsert('goals', {
      id: uid(), title: title.trim(), why: why.trim() || undefined, areaId, target: target || null,
      milestones: [], status: 'active', createdAt: Date.now(), updatedAt: Date.now(),
    });
    setTitle(''); setWhy(''); setTarget(''); setAreaId(null);
    onDone();
  };

  return (
    <Card title="New goal" hint="Specific, finishable, and something you'd be proud of in 12 weeks.">
      <Field label="Goal" value={title} onChangeText={setTitle} placeholder="Run a 10K under 60 minutes" />
      <Field label="Why it matters" value={why} onChangeText={setWhy} placeholder="The reason you'll read on a bad day" />
      <Field label="Target date" value={target} onChangeText={setTarget} placeholder="YYYY-MM-DD (optional)" autoCapitalize="none" />
      <Row wrap>
        {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(areaId === a.id ? null : a.id)} />)}
      </Row>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Btn label="Create goal" icon="flag" onPress={save} disabled={!ok} />
      </Row>
    </Card>
  );
}

function GoalCard({ goal: g, areaColor, areaName, openTasks }: { goal: Goal; areaColor: string; areaName?: string; openTasks: number }) {
  const t = useTheme();
  const [step, setStep] = useState('');
  const { patch, toggleMilestone, remove } = useStore.getState();
  const p = goalProgress(g);
  const left = g.target ? daysBetween(today(), g.target) : null;

  const addStep = () => {
    if (!step.trim()) return;
    patch('goals', g.id, { milestones: [...g.milestones, { id: uid(), title: step.trim(), done: false }] });
    setStep('');
  };

  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: areaColor }}>
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <Muted>{areaName ?? 'No area'}</Muted>
        {g.target ? (
          <Muted style={left !== null && left < 0 ? { color: t.late } : undefined}>
            by {fmtDay(g.target)} · {left! < 0 ? `${-left!}d past` : `${left}d left`}
          </Muted>
        ) : null}
      </Row>
      <Text style={{ color: t.ink, fontSize: 20, fontWeight: '800' }}>{g.title}</Text>
      {g.why ? <Text style={{ color: t.mute, fontSize: 15, fontStyle: 'italic' }}>“{g.why}”</Text> : null}
      <Progress value={p} color={areaColor} />
      <Muted>
        {Math.round(p * 100)}% · {g.milestones.filter((m) => m.done).length} of {g.milestones.length} steps
        {openTasks ? ` · ${openTasks} open task${openTasks > 1 ? 's' : ''}` : ''}
      </Muted>

      <View>
        {g.milestones.map((m) => (
          <Row key={m.id} style={{ gap: 2 }}>
            <Check done={m.done} onPress={() => toggleMilestone(g.id, m.id)} label={m.title} color={areaColor} />
            <Text style={{ flex: 1, color: m.done ? t.mute : t.ink, fontSize: 15, textDecorationLine: m.done ? 'line-through' : 'none' }}>{m.title}</Text>
            <Pressable hitSlop={10} accessibilityLabel={`Remove step ${m.title}`}
              onPress={() => patch('goals', g.id, { milestones: g.milestones.filter((x) => x.id !== m.id) })}>
              <Text style={{ color: t.mute, fontSize: 18, paddingHorizontal: 8 }}>×</Text>
            </Pressable>
          </Row>
        ))}
        {!g.milestones.length ? <Empty text="Break it into 3–7 steps. Progress is measured by these." /> : null}
      </View>

      <Row>
        <View style={{ flex: 1 }}>
          <Field value={step} onChangeText={setStep} onSubmitEditing={addStep} placeholder="Add a step" accessibilityLabel="Add a step" />
        </View>
        <Btn kind="ghost" label="Add" onPress={addStep} disabled={!step.trim()} />
      </Row>

      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Row wrap>
          <Btn small kind="ghost" icon="add" label="Task" onPress={() => router.push({ pathname: '/task', params: { goalId: g.id, areaId: g.areaId ?? '' } })} />
          <Btn small label="Achieved" icon="trophy-outline" onPress={() => patch('goals', g.id, { status: 'achieved' })} />
        </Row>
        <ConfirmBtn label="Delete" onConfirm={() => remove('goals', g.id)} />
      </Row>
    </Card>
  );
}
