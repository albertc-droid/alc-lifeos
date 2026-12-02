import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { Btn, Chip, Field, Muted, Row, Screen, T } from '@/components/ui';
import { big3DoneCount, resolveBig3 } from '@/lib/bigThree';
import { addDays, dayInitial, fmtDay, isValidYmd, toDate, weekStart } from '@/lib/dates';
import { success, tick } from '@/lib/haptics';
import { MOODS } from '@/lib/labels';
import { matchArea } from '@/lib/quickAdd';
import { selectAreas, selectBlocks, selectFocus, selectGoals, selectHabits, selectTasks, today, uid, useStore } from '@/lib/store';
import { fmtMins, fmtRange, lookback, planWeekFor } from '@/lib/time';
import { addBlock, patchPlan } from '@/lib/timeActions';
import type { Outcome } from '@/lib/types';
import { font, radius, useTheme } from '@/theme';

const STEPS = ['Look back', 'Outcomes', 'Tasks', 'Focus time'] as const;
const SLOTS: [string, number][] = [['Morning', 9 * 60], ['Afternoon', 14 * 60], ['Evening', 19 * 60]];

/**
 * Sunday planning (v1.19.0): four cards, one at a time. 1) last week in numbers + "what worked, what will you change?";
 * 2) three outcomes for the week (typed, or picked from goals); 3) give open tasks a day; 4) block focus time for each
 * outcome and set a focus aim. Then a summary. Saved as you go to `plans/<monday>`; `?week=` picks the week.
 */
export default function Plan() {
  const t = useTheme();
  const params = useLocalSearchParams<{ week?: string }>();
  const d = today();
  const week = params.week && isValidYmd(params.week) ? weekStart(params.week) : planWeekFor(d);
  const plan = useStore((s) => s.plans?.[week]);
  const [step, setStep] = useState<number | 'summary'>(plan?.plannedAt ? 'summary' : 0);
  const finish = () => { patchPlan(week, { plannedAt: Date.now() }); success(); setStep('summary'); };
  const label = week === weekStart(d) ? 'this week' : week === addDays(weekStart(d), 7) ? 'next week' : `the week of ${fmtDay(week)}`;

  return (
    <Screen eyebrow={`Week of ${fmtDay(week)}`} title="Plan your week" back sub={`Ten calm minutes for ${label}.`}>
      {step === 'summary' ? <Summary week={week} onEdit={setStep} /> : (
        <View style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 16, borderWidth: t.dark ? 1 : 0, borderColor: t.line }}>
          <View style={{ gap: 8 }}>
            <T v="meta" c="mute">{step + 1} of {STEPS.length} · {STEPS[step]}</T>
            <Row style={{ gap: 4 }}>
              {STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= step ? t.ink : t.field }} />)}
            </Row>
          </View>
          {step === 0 ? <LookBack week={week} /> : step === 1 ? <Outcomes week={week} /> : step === 2 ? <Tasks week={week} /> : <FocusBlocks week={week} />}
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            {step > 0 ? <Btn small kind="quiet" icon="arrow-back" label="Back" onPress={() => { tick(); setStep(step - 1); }} /> : <View />}
            {step < STEPS.length - 1 ? <Btn small label="Next" icon="arrow-forward" onPress={() => { tick(); setStep(step + 1); }} />
              : <Btn small label="Finish" icon="checkmark" onPress={finish} />}
          </Row>
        </View>
      )}
    </Screen>
  );
}

function Question({ children }: { children: string }) {
  return <T v="title" accessibilityRole="header">{children}</T>;
}

function LookBack({ week }: { week: string }) {
  const t = useTheme();
  const prev = addDays(week, -7);
  const tasks = useStore(useShallow(selectTasks));
  const focus = useStore(useShallow(selectFocus));
  const habits = useStore(useShallow(selectHabits));
  const areas = useStore(useShallow(selectAreas));
  const journalMap = useStore((s) => s.journal);
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const plan = useStore((s) => s.plans?.[week]);
  const lastPlan = useStore((s) => s.plans?.[prev]);
  const lb = useMemo(() => lookback(prev, {
    tasks, focus, habits, journal: Object.values(journalMap),
    big3Done: (date) => big3DoneCount(resolveBig3(journalMap[date]?.big3 ?? [], tasksMap, habitsMap, date)),
  }), [prev, tasks, focus, habits, journalMap, tasksMap, habitsMap]);
  const stats: [string, string][] = [
    [String(lb.tasksDone), 'tasks done'],
    [fmtMins(lb.focus.total), 'focus'],
    [`${lb.big3Days}/7`, 'big-three days'],
    [lb.habitRate === null ? '—' : `${Math.round(lb.habitRate * 100)}%`, 'habits'],
  ];
  const lastOutcomes = lastPlan && !lastPlan.deleted ? lastPlan.outcomes : [];
  return (
    <View style={{ gap: 14 }}>
      <Question>How did last week go?</Question>
      <Row style={{ justifyContent: 'space-between' }}>
        {stats.map(([n, l]) => (
          <View key={l} style={{ alignItems: 'center', flex: 1, gap: 2 }}>
            <T v="number" style={{ fontSize: 24, lineHeight: 28 }}>{n}</T>
            <T v="meta" c="mute" style={{ textAlign: 'center' }}>{l}</T>
          </View>
        ))}
      </Row>
      {lb.moodAvg !== null ? <Muted>Average mood: {MOODS[Math.round(lb.moodAvg) - 1]}.</Muted> : null}
      {lb.focus.byArea.length ? <Muted>Most focus went to {lb.focus.byArea.slice(0, 2).map(([a, m]) => `${areas.find((x) => x.id === a)?.name ?? 'no area'} (${fmtMins(m)})`).join(' and ')}.</Muted> : null}
      {lastOutcomes.length ? <Muted>Last week’s outcomes: {lastOutcomes.map((o) => `${o.done ? '✓' : '○'} ${o.title}`).join(' · ')}</Muted> : null}
      <T v="body" c="ink2">What worked, and what will you do differently?</T>
      <TextInput multiline value={plan?.lookback ?? ''} onChangeText={(v) => patchPlan(week, { lookback: v })} placeholder="One or two honest lines…"
        placeholderTextColor={t.faint} accessibilityLabel="What worked, and what will you do differently"
        style={[{ fontFamily: font.serif, fontSize: 17, lineHeight: 25, color: t.ink, minHeight: 80, borderTopWidth: 1, borderTopColor: t.line, paddingTop: 10, textAlignVertical: 'top' }, { outlineStyle: 'none' } as object]} />
    </View>
  );
}

function Outcomes({ week }: { week: string }) {
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals)).filter((g) => g.status === 'active');
  const plan = useStore((s) => s.plans?.[week]);
  const outcomes = plan && !plan.deleted ? plan.outcomes : [];
  const [text, setText] = useState('');
  const set = (list: Outcome[]) => patchPlan(week, { outcomes: list.slice(0, 3) });
  const add = (title: string, areaId?: string | null) => {
    let tt = title.trim();
    let a = areaId ?? null;
    const m = tt.match(/\s#([\p{L}\d-]+)$/u);
    if (m) { const id = matchArea(m[1], areas); if (id) { a = id; tt = tt.slice(0, m.index).trim(); } }
    if (!tt || outcomes.length >= 3) return;
    tick();
    set([...outcomes, { id: uid(), title: tt, areaId: a }]);
    setText('');
  };
  const picks = goals.filter((g) => !outcomes.some((o) => o.title === g.title)).slice(0, 6);
  return (
    <View style={{ gap: 14 }}>
      <Question>Which three outcomes would make this week a win?</Question>
      <Muted>Results, not chores: “Report sent to Anna”, “3 runs done”. Add #work or #health to file one under an area.</Muted>
      {outcomes.map((o, i) => (
        <Row key={o.id} style={{ gap: 10, minHeight: 44 }}>
          <T v="number" style={{ fontSize: 20, width: 20 }}>{i + 1}</T>
          <View style={{ flex: 1 }}>
            <T v="body">{o.title}</T>
            {o.areaId ? <T v="meta" c="mute">{areas.find((a) => a.id === o.areaId)?.name}</T> : null}
          </View>
          <Btn small kind="quiet" icon="close" label="" a11y={`Remove ${o.title}`} onPress={() => set(outcomes.filter((x) => x.id !== o.id))} />
        </Row>
      ))}
      {outcomes.length < 3 ? (
        <>
          <Row>
            <View style={{ flex: 1 }}>
              <Field value={text} onChangeText={setText} onSubmitEditing={() => add(text)} returnKeyType="done"
                placeholder={`Outcome ${outcomes.length + 1}`} accessibilityLabel={`Outcome ${outcomes.length + 1}`} />
            </View>
            <Btn small label="Add" icon="add" onPress={() => add(text)} disabled={!text.trim()} />
          </Row>
          {picks.length ? (
            <View style={{ gap: 6 }}>
              <T v="meta" c="mute">From your goals</T>
              <Row wrap style={{ gap: 6 }}>{picks.map((g) => <Chip key={g.id} label={g.title} onPress={() => add(g.title, g.areaId)} />)}</Row>
            </View>
          ) : null}
        </>
      ) : <Muted>Three it is. Fewer, done well, beats many, half done.</Muted>}
    </View>
  );
}

function Tasks({ week }: { week: string }) {
  const tasks = useStore(useShallow(selectTasks));
  const d = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((x) => x >= d);
  const open = tasks.filter((x) => !x.done && (!x.due || x.due < week || (x.due >= week && x.due <= addDays(week, 6))))
    .sort((a, b) => a.priority - b.priority || (a.due ?? '9999').localeCompare(b.due ?? '9999')).slice(0, 12);
  const setDue = (id: string, due: string | null) => { tick(); useStore.getState().patch('tasks', id, { due }); };
  return (
    <View style={{ gap: 14 }}>
      <Question>Give your open tasks a day.</Question>
      <Muted>Overdue, undated and this week’s tasks. Spread them out: two or three a day is plenty.</Muted>
      {open.length ? open.map((x) => (
        <View key={x.id} style={{ gap: 6 }}>
          <T v="body" numberOfLines={2}>{x.title}{x.due && x.due < d ? <T v="small" c="ember">  · overdue</T> : null}</T>
          <Row wrap style={{ gap: 4 }}>
            {days.map((day) => <DayChip key={day} label={dayInitial(day) + toDate(day).getDate()} on={x.due === day} a11y={`${x.title}: ${fmtDay(day)}`} onPress={() => setDue(x.id, x.due === day ? null : day)} />)}
            <DayChip label="Later" on={!x.due} a11y={`${x.title}: no date`} onPress={() => setDue(x.id, null)} />
          </Row>
        </View>
      )) : <Muted>Nothing open. A clear deck.</Muted>}
    </View>
  );
}

function DayChip({ label, on, onPress, a11y }: { label: string; on: boolean; onPress: () => void; a11y: string }) {
  return <View style={{ minWidth: 40 }}><Btn small kind={on ? 'primary' : 'ghost'} label={label} a11y={a11y} onPress={onPress} /></View>;
}

function FocusBlocks({ week }: { week: string }) {
  const t = useTheme();
  const plan = useStore((s) => s.plans?.[week]);
  const blocks = useStore(useShallow(selectBlocks));
  const outcomes = plan && !plan.deleted ? plan.outcomes : [];
  const d = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter((x) => x >= d);
  return (
    <View style={{ gap: 14 }}>
      <Question>When will you work on them?</Question>
      <Muted>Block time in your week for each outcome. It shows on that day’s plan, ready for a focus session.</Muted>
      {outcomes.length ? outcomes.map((o) => <OutcomeSlot key={o.id} week={week} title={o.title} areaId={o.areaId ?? null} days={days}
        booked={blocks.filter((b) => b.title === o.title && b.date >= week && b.date <= addDays(week, 6))} />) : <Muted>Add outcomes on the last card first.</Muted>}
      <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: t.line, paddingTop: 12 }}>
        <T v="body" c="ink2">How many hours of focus will you aim for?</T>
        <Row wrap style={{ gap: 6 }}>
          {[5, 10, 15, 20].map((h) => <Chip key={h} label={`${h}h`} active={plan?.focusTarget === h} onPress={() => patchPlan(week, { focusTarget: plan?.focusTarget === h ? null : h })} />)}
        </Row>
      </View>
    </View>
  );
}

function OutcomeSlot({ title, areaId, days, booked }: { week: string; title: string; areaId: string | null; days: string[]; booked: { id: string; date: string; start: number; mins: number }[] }) {
  const [day, setDay] = useState(days[0]);
  const [slot, setSlot] = useState(SLOTS[0][1]);
  const [mins, setMins] = useState(120);
  return (
    <View style={{ gap: 8 }}>
      <T v="bodyMedium">{title}</T>
      {booked.map((b) => <T key={b.id} v="small" c="ink2">✓ {fmtDay(b.date)} · {fmtRange(b.start, b.mins)}</T>)}
      {days.length ? (
        <>
          <Row wrap style={{ gap: 4 }}>{days.map((x) => <Chip key={x} label={fmtDay(x).slice(0, 3)} active={day === x} onPress={() => setDay(x)} />)}</Row>
          <Row wrap style={{ gap: 4 }}>
            {SLOTS.map(([l, m]) => <Chip key={l} label={l} active={slot === m} onPress={() => setSlot(m)} />)}
            {[60, 120].map((m) => <Chip key={m} label={fmtMins(m)} active={mins === m} onPress={() => setMins(m)} />)}
          </Row>
          <View style={{ alignItems: 'flex-start' }}>
            <Btn small kind="ghost" icon="add" label={`Block ${fmtDay(day).slice(0, 3)} ${fmtRange(slot, mins)}`}
              onPress={() => addBlock({ date: day, start: slot, mins, title, areaId, focus: true })} />
          </View>
        </>
      ) : <Muted>This week is over; plan next week instead.</Muted>}
    </View>
  );
}

function Summary({ week, onEdit }: { week: string; onEdit: (s: number) => void }) {
  const t = useTheme();
  const plan = useStore((s) => s.plans?.[week]);
  const blocks = useStore(useShallow(selectBlocks)).filter((b) => b.date >= week && b.date <= addDays(week, 6) && b.focus);
  const areas = useStore(useShallow(selectAreas));
  const outcomes = plan && !plan.deleted ? plan.outcomes : [];
  const hours = blocks.reduce((a, b) => a + b.mins, 0);
  return (
    <View style={{ gap: 18 }}>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <BuddyFace size={72} />
        <T v="title" style={{ textAlign: 'center' }}>Your week is set.</T>
        <T v="body" c="ink2" style={{ textAlign: 'center', maxWidth: 340 }}>
          {outcomes.length ? `${outcomes.length} ${outcomes.length === 1 ? 'outcome' : 'outcomes'}` : 'No outcomes yet'}{hours ? `, ${fmtMins(hours)} of focus blocked` : ''}{plan?.focusTarget ? `, aiming for ${plan.focusTarget}h` : ''}. Do the next right thing; let the rest wait its turn.
        </T>
      </View>
      {outcomes.map((o, i) => (
        <Row key={o.id} style={{ gap: 12, backgroundColor: t.block, borderRadius: radius.l, padding: 14 }}>
          <T v="number" style={{ fontSize: 20 }}>{i + 1}</T>
          <View style={{ flex: 1 }}>
            <T v="body">{o.title}</T>
            <T v="meta" c="mute">{[o.areaId ? areas.find((a) => a.id === o.areaId)?.name : null, ...blocks.filter((b) => b.title === o.title).map((b) => `${fmtDay(b.date).slice(0, 3)} ${fmtRange(b.start, b.mins)}`)].filter(Boolean).join(' · ') || 'No time blocked'}</T>
          </View>
        </Row>
      ))}
      {plan?.lookback ? <T v="quote" style={{ fontSize: 17 }}>“{plan.lookback}”</T> : null}
      <Row wrap style={{ gap: 8 }}>
        <Btn icon="checkmark" label="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        <Btn kind="ghost" icon="create-outline" label="Change it" onPress={() => onEdit(1)} />
        <Btn kind="quiet" icon="time-outline" label="See the week" onPress={() => router.replace({ pathname: '/time', params: { tab: 'week' } })} />
      </Row>
    </View>
  );
}
