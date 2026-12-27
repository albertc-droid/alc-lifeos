import Ionicons from '@expo/vector-icons/Ionicons';
import { success } from '@/lib/haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { ResetCard } from '@/components/ResetCard';
import { WhyCard } from '@/components/WhyCard';
import {
  Btn, Check, Chip, ConfirmBtn, Divider, Empty, Field, Muted, Progress, RemoveX, Row, Screen, Section, T, Tag, Toggle,
} from '@/components/ui';
import { daysBetween, fmtDay, isValidYmd } from '@/lib/dates';
import { goalProgress } from '@/lib/stats';
import { selectAreas, selectGoals, selectSparks, selectTasks, today, uid, useStore } from '@/lib/store';
import type { Area, Goal } from '@/lib/types';
import { parseSpark } from '@/lib/why';
import { font, radius, useTheme } from '@/theme';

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
      eyebrow="12-week season"
      title="Goals"
      sub={active.length ? `${active.length} active · ${avg}% average progress` : 'Pick a season and aim at something.'}
      right={<Btn small label="New" icon="add" onPress={() => { setPrefillArea(null); setAdding((v) => !v); }} />}
    >
      <ResetCard always />

      <WhyCard><Sparks /></WhyCard>

      {adding || !goals.length ? <NewGoal key={prefillArea ?? 'new'} initialAreaId={prefillArea} onDone={() => { setAdding(false); setPrefillArea(null); }} /> : null}

      {active.map((g, i) => (
        <View key={g.id} style={{ gap: 28 }}>
          {i > 0 ? <Divider /> : null}
          <GoalPage goal={g} area={areas.find((a) => a.id === g.areaId)} openTasks={tasks.filter((x) => x.goalId === g.id && !x.done).length} />
        </View>
      ))}

      {achieved.length ? (
        <Toggle label="Achieved" meta={String(achieved.length)} open={showAchieved} onToggle={() => setShowAchieved((v) => !v)}>
          {achieved.map((g) => (
            <Row key={g.id} style={{ justifyContent: 'space-between', minHeight: 44 }}>
              <Ionicons name="checkmark" size={16} color={t.mute} />
              <T v="body" c="mute" style={{ flex: 1 }}>{g.title}</T>
              <Btn small kind="ghost" label="Reopen" onPress={() => useStore.getState().patch('goals', g.id, { status: 'active' })} />
            </Row>
          ))}
        </Toggle>
      ) : null}
    </Screen>
  );
}

function NewGoal({ onDone, initialAreaId }: { onDone: () => void; initialAreaId?: string | null }) {
  const t = useTheme();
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
    <View style={{ backgroundColor: t.block, borderRadius: radius.l, padding: 18, gap: 14 }}>
      <View style={{ gap: 2 }}>
        <T v="label" c="mute" accessibilityRole="header">New goal</T>
        <Muted>Specific, finishable, and something you’d be proud of in 12 weeks.</Muted>
      </View>
      <Field label="Goal" value={title} onChangeText={setTitle} placeholder="Run a 10K under 60 minutes" />
      <Field label="Why it matters" value={why} onChangeText={setWhy} placeholder="The reason you’ll read on a bad day" />
      <Field label="Target date" value={target} onChangeText={setTarget} placeholder="YYYY-MM-DD (optional)" autoCapitalize="none" />
      <Row wrap>
        {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(areaId === a.id ? null : a.id)} />)}
      </Row>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Btn kind="quiet" label="Cancel" onPress={onDone} />
        <Btn label="Create goal" icon="flag" onPress={save} disabled={!ok} />
      </Row>
    </View>
  );
}

/** A goal as a page: properties, serif title, the why in italics, progress, steps as a checklist. */
function GoalPage({ goal: g, area, openTasks }: { goal: Goal; area?: Area; openTasks: number }) {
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
    <View style={{ gap: 12 }}>
      <Row wrap style={{ gap: 6 }}>
        {g.pickedFor ? <Tag label={g.pickedFor} color={t.ember} /> : null}
        {area ? <Tag label={area.name} color={area.color} /> : <Tag label="No area" />}
        {g.target ? <Tag label={`by ${fmtDay(g.target)}`} /> : null}
        {left !== null ? <T v="metaMedium" c={left < 0 ? 'ember' : 'mute'}>{left < 0 ? `${-left}d past` : `${left}d left`}</T> : null}
      </Row>
      <T v="title" accessibilityRole="header">{g.title}</T>
      {g.why ? <T v="quote" c="mute" style={{ fontFamily: font.serifItalic, fontSize: 17, lineHeight: 24 }}>“{g.why}”</T> : null}
      <View style={{ gap: 6 }}>
        <Progress value={p} />
        <T v="meta" c="mute">
          {Math.round(p * 100)}% · {g.milestones.filter((m) => m.done).length} of {g.milestones.length} steps
          {openTasks ? ` · ${openTasks} open task${openTasks > 1 ? 's' : ''}` : ''}
        </T>
      </View>

      <View>
        {g.milestones.map((m) => (
          <Row key={m.id} style={{ gap: 0 }}>
            <Check done={m.done} onPress={() => toggleMilestone(g.id, m.id)} label={m.title} />
            <T v="body" c={m.done ? 'faint' : 'ink'} style={{ flex: 1, textDecorationLine: m.done ? 'line-through' : 'none' }}>{m.title}</T>
            <RemoveX label={`Remove step ${m.title}`} onPress={() => patch('goals', g.id, { milestones: g.milestones.filter((x) => x.id !== m.id) })} />
          </Row>
        ))}
        {!g.milestones.length ? <Empty text="Break it into 3–7 steps. Progress is measured by these." /> : null}
        <Row style={{ gap: 14 }}>
          <Ionicons name="add" size={18} color={t.faint} style={{ width: 18 }} />
          <View style={{ flex: 1 }}>
            <Field look="bare" value={step} onChangeText={setStep} onSubmitEditing={addStep} submitBehavior="submit" placeholder="Add a step" accessibilityLabel="Add a step" />
          </View>
          {step.trim() ? <Btn small kind="ghost" label="Add" onPress={addStep} /> : null}
        </Row>
      </View>

      <Row wrap style={{ justifyContent: 'space-between', marginLeft: -6 }}>
        <Row wrap style={{ gap: 2 }}>
          <Btn small kind="quiet" icon="add" label="Task" onPress={() => router.push({ pathname: '/task', params: { goalId: g.id, areaId: g.areaId ?? '' } })} />
          <Btn small kind="quiet" label="Mark achieved" icon="trophy-outline" onPress={() => { success(); patch('goals', g.id, { status: 'achieved' }); }} />
        </Row>
        <ConfirmBtn label="Delete" onConfirm={() => remove('goals', g.id)} />
      </Row>
    </View>
  );
}

/** Sparks: things that light you up. Today shows one a day. Folded by default to keep goals first. */
function Sparks() {
  const sparks = useStore(useShallow(selectSparks));
  const { addSpark } = useStore.getState();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const add = () => { if (addSpark(text)) setText(''); };

  return (
    <Section>
      <Toggle label="Sparks" meta={sparks.length ? `${sparks.length} · one shows on Today each day` : 'what lights you up'} open={open} onToggle={() => setOpen((v) => !v)}>
        {sparks.map((sp) => <SparkRow key={sp.id} id={sp.id} text={sp.text} category={sp.category ?? null} />)}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" submitBehavior="submit"
              placeholder="Live music on a weeknight #fun" accessibilityLabel="Add a spark" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!text.trim()} />
        </Row>
        <T v="meta" c="mute">A #word at the end sets a category.</T>
      </Toggle>
    </Section>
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
    <Row style={{ borderBottomWidth: 1, borderColor: t.lineSoft, gap: 12 }}>
      <Ionicons name="sparkles-outline" size={16} color={t.ember} />
      <View style={{ flex: 1 }}>
        <Field look="bare" value={draft} onChangeText={setDraft} onBlur={save} onSubmitEditing={save} accessibilityLabel="Edit spark" />
      </View>
      <RemoveX label={`Remove spark ${text}`} onPress={() => remove('sparks', id)} />
    </Row>
  );
}
