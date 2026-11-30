import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Card, Check, Chip, ConfirmBtn, Empty, Field, Muted, Progress, Row, Screen } from '@/components/ui';
import { daysBetween, fmtDay, isValidYmd } from '@/lib/dates';
import { goalProgress } from '@/lib/stats';
import { selectAreas, selectGoals, selectSparks, selectTasks, today, uid, useStore } from '@/lib/store';
import { parseSpark } from '@/lib/why';
import type { Goal } from '@/lib/types';
import { useTheme } from '@/theme';

export default function Goals() {
  const t = useTheme();
  const goals = useStore(useShallow(selectGoals));
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const [showAchieved, setShowAchieved] = useState(false);
  const [adding, setAdding] = useState(false);
  const [prefillArea, setPrefillArea] = useState<string | null>(null);
  // "Set a goal for Money?" on Today/Review links here with ?area=<id>.
  const { area } = useLocalSearchParams<{ area?: string }>();
  useEffect(() => {
    if (!area) return;
    setPrefillArea(area);
    setAdding(true);
    router.setParams({ area: '' });
  }, [area]);

  const active = goals.filter((g) => g.status === 'active');
  const achieved = goals.filter((g) => g.status === 'achieved');
  const avg = active.length ? Math.round((active.reduce((n, g) => n + goalProgress(g), 0) / active.length) * 100) : 0;

  return (
    <Screen
      title="Goals"
      sub={active.length ? `${active.length} active · ${avg}% average progress` : 'Pick a 12-week season and aim at something.'}
      right={<Btn small label="New" icon="add" onPress={() => { setPrefillArea(null); setAdding((v) => !v); }} />}
    >
      <Sparks key={prefillArea ? 'nudged' : 'sparks'} />

      {adding || !goals.length ? <NewGoal key={prefillArea ?? 'new'} initialAreaId={prefillArea} onDone={() => { setAdding(false); setPrefillArea(null); }} /> : null}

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

function NewGoal({ onDone, initialAreaId }: { onDone: () => void; initialAreaId?: string | null }) {
  const areas = useStore(useShallow(selectAreas));
  const [title, setTitle] = useState('');
  const [why, setWhy] = useState('');
  const [target, setTarget] = useState('');
  const [areaId, setAreaId] = useState<string | null>(initialAreaId ?? null);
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

/** Sparks: things that light you up. Today shows one a day. Collapsed by default to keep goals first. */
function Sparks() {
  const t = useTheme();
  const sparks = useStore(useShallow(selectSparks));
  const { addSpark } = useStore.getState();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');

  const add = () => {
    if (addSpark(text)) setText('');
  };

  return (
    <Card>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>
          {open ? '▾' : '▸'} ✦ Sparks{sparks.length ? ` (${sparks.length})` : ''}
        </Text>
        {!open ? <Muted>{sparks.length ? 'What lights you up. One shows on Today each day.' : 'Add what lights you up. One shows on Today each day.'}</Muted> : null}
      </Pressable>
      {open ? (
        <>
          {sparks.map((sp) => <SparkRow key={sp.id} id={sp.id} text={sp.text} category={sp.category ?? null} />)}
          <Row>
            <View style={{ flex: 1 }}>
              <Field value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" submitBehavior="submit"
                placeholder="Live music on a weeknight #fun" accessibilityLabel="Add a spark" />
            </View>
            <Btn label="Add" icon="add" onPress={add} disabled={!text.trim()} />
          </Row>
          <Muted style={{ fontSize: 13 }}>A #word at the end sets a category.</Muted>
        </>
      ) : null}
    </Card>
  );
}

/** Edit in place; saved when you leave the field, so typing is never fought by the parser. */
function SparkRow({ id, text, category }: { id: string; text: string; category: string | null }) {
  const t = useTheme();
  const shown = category ? `${text} #${category}` : text;
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const { patch, remove } = useStore.getState();
  const save = () => {
    const p = parseSpark(draft);
    if (!p.text) { setDraft(shown); return; }
    if (p.text !== text || p.category !== category) patch('sparks', id, { text: p.text, category: p.category });
  };
  return (
    <Row>
      <View style={{ flex: 1 }}>
        <Field value={draft} onChangeText={setDraft} onBlur={save} onSubmitEditing={save} accessibilityLabel="Edit spark" />
      </View>
      <Pressable hitSlop={10} accessibilityLabel={`Remove spark ${text}`} onPress={() => remove('sparks', id)}>
        <Text style={{ color: t.mute, fontSize: 18, paddingHorizontal: 8 }}>×</Text>
      </Pressable>
    </Row>
  );
}
