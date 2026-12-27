import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Platform, TextInput, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace, Thinking } from '@/components/Buddy';
import { scoreCard } from '@/components/ScoreCards';
import { Btn, Chip, Field, Muted, RemoveX, Row, Screen, T, Tag } from '@/components/ui';
import { askAI } from '@/lib/ai';
import { addDays, dueLabel, fmtDay } from '@/lib/dates';
import { success, tap, tick } from '@/lib/haptics';
import { jsonFromText } from '@/lib/interview';
import { MOODS } from '@/lib/labels';
import { fmtDate } from '@/lib/renewals';
import {
  goalYear, isNewYear, keptGoals, MAX_PICKS, parseStepIdea, planLines, planReset, resetLook, resetName, sinceText, soonDay, staleTasks,
  STEP_SYSTEM, stepLine, stepTask, validPicks, withRhythm, type GoalChoice, type GoalPick, type ResetDraft, type ResetPlan, type TaskChoice, type Write,
} from '@/lib/reset';
import { useReset, type ResetStep } from '@/lib/resetStore';
import { quickAddOptions, selectAreas, selectGoals, selectReset, selectTasks, today, uid, useStore } from '@/lib/store';
import { fmtMins } from '@/lib/time';
import type { Goal } from '@/lib/types';
import { font, useTheme } from '@/theme';

const LABEL: Record<ResetStep, string> = { look: 'Look back', goals: 'Goals', tasks: 'Old tasks', pick: 'Pick', save: 'Save' };
/** Old tasks shown at once; the rest come after a tap. */
const TASKS_SHOWN = 12;
const RHYTHMS = ['every day 8am', 'every Monday 7pm', 'every weekday 7am', 'every Saturday 9am'];
const smooth = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

type Before = { coll: Write['coll']; id: string; item: Write['item'] | null };
/** Write a finished reset, and remember what was there for the Undo. */
function apply(plan: ResetPlan): Before[] {
  const s = useStore.getState();
  const before: Before[] = plan.writes.map((w) => ({ coll: w.coll, id: w.item.id, item: (s[w.coll]?.[w.item.id] as Write['item'] | undefined) ?? null }));
  for (const w of plan.writes) useStore.getState().upsert(w.coll, w.item as never);
  return before;
}
function putBack(before: Before[]) {
  for (const b of [...before].reverse()) {
    if (b.item) useStore.getState().upsert(b.coll, b.item as never);
    else useStore.getState().remove(b.coll, b.id);
  }
}

/**
 * New Year reset (v1.52.0), and the goals check-in every three months: look back at what really happened, decide about each
 * goal and each stale task, pick up to three goals with a first step on a day, save. A draft until the last button; one Undo
 * takes everything back. Steps with nothing in them are left out.
 */
export default function Reset() {
  const t = useTheme();
  const d = today();
  const { step, draft, go, set, reset } = useReset();
  const goals = useStore(useShallow(selectGoals));
  const tasks = useStore(useShallow(selectTasks));
  const areas = useStore(useShallow(selectAreas));
  const prefs = useStore(selectReset);
  const [done, setDone] = useState<{ plan: ResetPlan; before: Before[]; draft: ResetDraft } | null>(null);
  const [putBackNote, setPutBackNote] = useState(false);

  const active = goals.filter((g) => g.status === 'active');
  const stale = staleTasks(tasks, d).filter((x) => !(x.goalId && draft.goals[x.goalId] === 'drop' && draft.withTasks[x.goalId]));
  const steps: ResetStep[] = ['look', ...(active.length ? ['goals' as const] : []), ...(stale.length ? ['tasks' as const] : []), 'pick', 'save'];
  const found = step ? steps.indexOf(step) : -1;
  // A step whose things are gone since (sorted on another device) falls to the next one.
  const at = step && found < 0 ? steps.indexOf('pick') : found;
  const plan = useMemo(
    () => planReset(draft, { goals, tasks, areas, prefs }, { today: d, now: Date.now(), uid, quick: quickAddOptions(useStore.getState().settings) }),
    [draft, goals, tasks, areas, prefs, d],
  );
  const move = (to: number) => { tick(); smooth(); go(steps[to]); };
  const save = () => { setPutBackNote(false); setDone({ plan, before: apply(plan), draft }); reset(); success(); };
  // Back to the last step with every answer still there, so one thing can be changed and saved again.
  const undo = () => { if (!done) return; tap(); smooth(); putBack(done.before); set(done.draft); go('save'); setDone(null); setPutBackNote(true); };

  return (
    <Screen eyebrow="About ten minutes" title={resetName(d)} back topOn={done ? 'done' : step ?? 'start'}>
      {done ? (
        <View style={[scoreCard(t), { gap: 14, alignItems: 'center', paddingVertical: 28 }]}>
          <BuddyFace size={72} />
          <T v="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{done.plan.picks ? 'That’s a plan.' : 'All tidied up.'}</T>
          <View style={{ gap: 4 }}>
            {(planLines(done.plan, d).length ? planLines(done.plan, d) : ['Nothing needed changing']).map((x) => <T key={x} v="body" c="ink2" style={{ textAlign: 'center' }}>{x}</T>)}
          </View>
          <T v="small" c="mute" style={{ textAlign: 'center' }}>{`Buddy brings your goals back on ${fmtDate(done.plan.next, d)}.`}</T>
          <Row wrap style={{ justifyContent: 'center' }}>
            <Btn label="Go to Goals" icon="arrow-forward" onPress={() => router.replace('/goals')} />
            <Btn kind="quiet" icon="arrow-undo-outline" label="Undo" a11y="Undo the whole reset" onPress={undo} />
          </Row>
        </View>
      ) : at < 0 ? (
        <View style={[scoreCard(t), { gap: 14 }]}>
          <Row style={{ gap: 12 }}>
            <BuddyFace size={44} />
            <T v="title" accessibilityRole="header" style={{ flex: 1 }}>{isNewYear(d) ? `Let’s set up ${goalYear(d)}.` : 'Let’s see what still matters.'}</T>
          </Row>
          <T v="body" c="ink2">Look back at what you really did, let go of what’s been lying around, then pick up to three goals. Each one gets a first step on a real day, so it doesn’t fade by February.</T>
          <Muted>Nothing changes until you tap Save it at the end.</Muted>
          <Row><Btn label="Start" icon="arrow-forward" onPress={() => move(0)} /></Row>
        </View>
      ) : (
        <View style={[scoreCard(t), { gap: 16 }]}>
          <View style={{ gap: 8 }}>
            <T v="meta" c="mute">{at + 1} of {steps.length} · {LABEL[steps[at]]}</T>
            <Row style={{ gap: 4 }}>
              {steps.map((x, i) => <View key={x} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= at ? t.ink : t.field }} />)}
            </Row>
          </View>
          {putBackNote && steps[at] === 'save' ? <T v="small" c="ember">All put back. Nothing is saved until you tap Save it again.</T> : null}
          {steps[at] === 'look' ? <Look d={d} /> : steps[at] === 'goals' ? <ClearGoals goals={active} d={d} /> : steps[at] === 'tasks' ? <ClearTasks stale={stale} d={d} />
            : steps[at] === 'pick' ? <PickGoals d={d} /> : <Summary plan={plan} d={d} />}
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            {at > 0 ? <Btn small kind="quiet" icon="arrow-back" label="Back" onPress={() => move(at - 1)} /> : <View />}
            {steps[at] === 'save' ? <Btn small label="Save it" icon="checkmark" onPress={save} /> : <Btn small label="Next" icon="arrow-forward" onPress={() => move(at + 1)} />}
          </Row>
        </View>
      )}
      {at >= 0 && !done ? (
        <View style={{ alignItems: 'flex-start' }}><Btn small kind="quiet" label="Start over" a11y="Start the reset over" onPress={() => { tick(); reset(); }} /></View>
      ) : null}
    </Screen>
  );
}

function Look({ d }: { d: string }) {
  const t = useTheme();
  const { draft, set } = useReset();
  const prefs = useStore(selectReset);
  const s = useStore(useShallow((x) => ({ tasks: x.tasks, goals: x.goals, habits: x.habits, journal: x.journal, entries: x.entries, focus: x.focus, friction: x.friction })));
  const lb = useMemo(() => resetLook({
    tasks: Object.values(s.tasks), goals: Object.values(s.goals), habits: Object.values(s.habits), journal: Object.values(s.journal),
    entries: Object.values(s.entries ?? {}), focus: Object.values(s.focus ?? {}), friction: Object.values(s.friction ?? {}),
  }, prefs?.reset?.last, d), [s, prefs, d]);
  const stats = ([[String(lb.tasksDone), lb.tasksDone === 1 ? 'task done' : 'tasks done'], [String(lb.journalDays), lb.journalDays === 1 ? 'day noted' : 'days noted'],
    lb.focusMins ? [fmtMins(lb.focusMins), 'focus'] : null, lb.stepsDone ? [String(lb.stepsDone), lb.stepsDone === 1 ? 'goal step' : 'goal steps'] : null] as ([string, string] | null)[]).filter((x): x is [string, string] => !!x);
  const lines = [
    lb.habit ? `Steadiest habit: ${lb.habit.name}, ${lb.habit.days} of ${lb.days} days.` : null,
    lb.moodAvg !== null ? `Average mood: ${MOODS[Math.round(lb.moodAvg) - 1]}${lb.feelings.length ? `. Most felt: ${lb.feelings.join(', ').toLowerCase()}` : ''}.` : null,
    lb.goalsDone.length ? `Goals reached: ${lb.goalsDone.join(', ')}.` : null,
  ].filter(Boolean);
  return (
    <View style={{ gap: 14 }}>
      <T v="title" accessibilityRole="header">{lb.days > 1 ? `What you did since ${sinceText(lb.from, d)}` : 'A fresh start'}</T>
      {lb.days > 1 ? (
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {stats.map(([n, l]) => (
            <View key={l} style={{ alignItems: 'center', flex: 1, gap: 2 }}>
              <T v="number" style={{ fontSize: 24, lineHeight: 28 }}>{n}</T>
              <T v="meta" c="mute" style={{ textAlign: 'center' }}>{l}</T>
            </View>
          ))}
        </Row>
      ) : <Muted>Nothing to look back on yet, and that’s fine.</Muted>}
      {lines.map((x) => <Muted key={x}>{x}</Muted>)}
      <Words label="Your wins" items={lb.wins} />
      <Words label="What bugged you" items={lb.bugs} />
      {prefs?.reset?.note ? <View style={{ gap: 4 }}><T v="label" c="mute">Last time you wrote</T><T v="quote" c="ink2" style={{ fontSize: 17, lineHeight: 24 }}>“{prefs.reset.note}”</T></View> : null}
      <T v="body" c="ink2">What do you want more of, and what stays behind?</T>
      <TextInput multiline value={draft.note} onChangeText={(v) => set({ note: v })} placeholder="One or two honest lines…" placeholderTextColor={t.faint}
        accessibilityLabel="What do you want more of, and what stays behind"
        style={[{ fontFamily: font.serif, fontSize: 17, lineHeight: 25, color: t.ink, minHeight: 80, borderTopWidth: 1, borderTopColor: t.line, paddingTop: 10, textAlignVertical: 'top' }, { outlineStyle: 'none' } as object]} />
    </View>
  );
}

/** A few of their own lines, newest first; the rest on a tap. */
function Words({ label, items }: { label: string; items: { date: string; text: string }[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items.slice(0, 40) : items.slice(0, 3);
  return (
    <View style={{ gap: 6 }}>
      <T v="label" c="mute" accessibilityRole="header">{label}</T>
      {shown.map((x, i) => <T key={`${x.date}${i}`} v="small" c="ink2">{x.text} <T v="meta" c="mute">{fmtDay(x.date)}</T></T>)}
      {items.length > 3 && !all ? <Row style={{ marginLeft: -12 }}><Btn small kind="quiet" label={`${items.length - 3} more`} a11y={`${items.length - 3} more: ${label}`} onPress={() => { smooth(); setAll(true); }} /></Row> : null}
    </View>
  );
}

function ClearGoals({ goals, d }: { goals: Goal[]; d: string }) {
  const t = useTheme();
  const { draft, set } = useReset();
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const pick = (id: string, c: GoalChoice) => { tick(); smooth(); set({ goals: { ...draft.goals, [id]: c } }); };
  return (
    <View style={{ gap: 14 }}>
      <T v="title" accessibilityRole="header">Which goals still matter?</T>
      <Muted>Letting go isn’t failing. It’s making room.</Muted>
      {goals.map((g, i) => {
        const c = draft.goals[g.id] ?? 'keep';
        const area = areas.find((a) => a.id === g.areaId);
        const open = tasks.filter((x) => x.goalId === g.id && !x.done).length;
        const late = g.target && g.target < d;
        return (
          <View key={g.id} style={{ gap: 8, paddingTop: i ? 14 : 0, borderTopWidth: i ? 1 : 0, borderColor: t.line }}>
            <T v="bodyMedium" c={c === 'drop' ? 'mute' : 'ink'} style={{ textDecorationLine: c === 'drop' ? 'line-through' : 'none' }}>{g.title}</T>
            {area || g.target ? <Row wrap style={{ gap: 6 }}>{area ? <Tag label={area.name} color={area.color} /> : null}{g.target ? <Tag label={`${late ? 'was due' : 'by'} ${fmtDate(g.target, d)}`} /> : null}</Row> : null}
            <Row wrap>
              <Chip label="Keep" active={c === 'keep'} onPress={() => pick(g.id, 'keep')} />
              <Chip label="Done it" active={c === 'done'} onPress={() => pick(g.id, 'done')} />
              <Chip label="Let go" active={c === 'drop'} onPress={() => pick(g.id, 'drop')} />
            </Row>
            {c === 'drop' && open ? (
              <Row wrap><Chip accessibilityRole="checkbox" label={`Its ${open === 1 ? 'open task' : `${open} open tasks`} too`} active={!!draft.withTasks[g.id]}
                onPress={() => { tick(); const w = { ...draft.withTasks }; if (w[g.id]) delete w[g.id]; else w[g.id] = true; set({ withTasks: w }); }} /></Row>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function ClearTasks({ stale, d }: { stale: ReturnType<typeof staleTasks>; d: string }) {
  const t = useTheme();
  const { draft, set } = useReset();
  const [all, setAll] = useState(false);
  const shown = all ? stale : stale.slice(0, TASKS_SHOWN);
  const soon = dueLabel(soonDay(d), d).text;
  const pick = (id: string, c: TaskChoice) => { tick(); set({ tasks: { ...draft.tasks, [id]: c } }); };
  const rest = stale.filter((x) => !draft.tasks[x.id]);
  return (
    <View style={{ gap: 14 }}>
      <T v="title" accessibilityRole="header">{stale.length === 1 ? 'One task has been lying around' : `${stale.length} tasks have been lying around`}</T>
      <Muted>If it hasn’t happened by now, it may never need to.</Muted>
      {shown.map((x, i) => {
        const c = draft.tasks[x.id] ?? 'keep';
        return (
          <View key={x.id} style={{ gap: 8, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderColor: t.line }}>
            <View style={{ gap: 2 }}>
              <T v="bodyMedium" c={c === 'drop' ? 'mute' : 'ink'} style={{ textDecorationLine: c === 'drop' ? 'line-through' : 'none' }}>{x.title}</T>
              <T v="meta" c="mute">{x.due ? dueLabel(x.due, d).text : 'No day set'}</T>
            </View>
            <Row wrap>
              <Chip label="Keep" active={c === 'keep'} onPress={() => pick(x.id, 'keep')} />
              <Chip label={`By ${soon}`} active={c === 'soon'} onPress={() => pick(x.id, 'soon')} />
              <Chip label="Let go" active={c === 'drop'} onPress={() => pick(x.id, 'drop')} />
            </Row>
          </View>
        );
      })}
      {!all && stale.length > TASKS_SHOWN ? <Row><Btn small kind="ghost" label={`Show ${stale.length - TASKS_SHOWN} more`} onPress={() => { smooth(); setAll(true); }} /></Row> : null}
      {(all || stale.length <= TASKS_SHOWN) && rest.length > 2 ? (
        <Row><Btn small kind="ghost" label={`Let go of the ${rest.length === stale.length ? rest.length : `other ${rest.length}`}`} onPress={() => { tick(); set({ tasks: { ...draft.tasks, ...Object.fromEntries(rest.map((x) => [x.id, 'drop' as const])) } }); }} /></Row>
      ) : null}
    </View>
  );
}

function PickGoals({ d }: { d: string }) {
  const { draft, set } = useReset();
  const goals = useStore(useShallow(selectGoals));
  const kept = keptGoals(goals, draft);
  const keptIds = new Set(kept.map((g) => g.id));
  // One whose goal was let go after it was picked isn't shown (or saved).
  const picks = draft.picks.filter((p) => !p.goalId || keptIds.has(p.goalId));
  const setPicks = (list: GoalPick[]) => set({ picks: list });
  const add = (g?: Goal) => {
    if (picks.length >= MAX_PICKS) return;
    tick(); smooth();
    setPicks([...picks, g ? { goalId: g.id, title: g.title, why: g.why ?? '', areaId: g.areaId ?? null, target: g.target && g.target > d ? g.target : `${goalYear(d)}-12-31`, step: '' }
      : { title: '', why: '', areaId: null, target: `${goalYear(d)}-12-31`, step: '' }]);
  };
  const left = kept.filter((g) => !picks.some((p) => p.goalId === g.id));
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <T v="title" accessibilityRole="header">{isNewYear(d) ? `Up to three goals for ${goalYear(d)}` : 'Up to three goals to put first'}</T>
        <Muted>Fewer is stronger. One is plenty.</Muted>
      </View>
      {picks.map((p, i) => (
        <PickCard key={p.goalId ?? `new${i}`} n={i + 1} pick={p} d={d} onChange={(c) => setPicks(picks.map((x, j) => (j === i ? { ...x, ...c } : x)))} onRemove={() => { tick(); smooth(); setPicks(picks.filter((_, j) => j !== i)); }} />
      ))}
      {picks.length < MAX_PICKS ? (
        <View style={{ gap: 8 }}>
          {left.length ? <T v="meta" c="mute">From the ones you kept</T> : null}
          <Row wrap>
            {left.map((g) => <Chip key={g.id} label={g.title} onPress={() => add(g)} />)}
            <Btn small kind={picks.length || left.length ? 'ghost' : 'primary'} icon="add" label="New goal" onPress={() => add()} />
          </Row>
        </View>
      ) : null}
    </View>
  );
}

function PickCard({ n, pick: p, d, onChange, onRemove }: { n: number; pick: GoalPick; d: string; onChange: (c: Partial<GoalPick>) => void; onRemove: () => void }) {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const settings = useStore((s) => s.settings);
  const has = useStore(useShallow((s) => (p.goalId ? selectTasks(s).filter((x) => x.goalId === p.goalId && !x.done && (x.repeat || x.due)) : []))).slice(0, 2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  const latest = useRef(p);
  latest.current = p;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const task = p.step.trim() ? stepTask(p.step, areas, d, quickAddOptions(settings)) : null;
  const year = goalYear(d);
  const dates: [string, string | null][] = [['3 months', addDays(d, 91)], ['6 months', addDays(d, 182)], [`End of ${year}`, `${year}-12-31`], ['No date', null]];
  const area = areas.find((a) => a.id === p.areaId);

  const suggest = async () => {
    setErr(null); setBusy(true);
    const asked = p.title;
    try {
      const r = await askAI({ system: STEP_SYSTEM, messages: [{ role: 'user', content: [`Goal: ${p.title.trim()}`, p.why.trim() ? `Why: ${p.why.trim()}` : '', area ? `Life area: ${area.name}` : ''].filter(Boolean).join('\n') }], effort: 'low' });
      const idea = parseStepIdea(jsonFromText(r.text));
      // Gone to another page, or the goal was changed or a step typed in the meantime: theirs stands.
      if (!alive.current || latest.current.title !== asked || latest.current.step !== p.step) return;
      if (idea) { tap(); onChange({ step: idea }); } else setErr('Buddy couldn’t think of one. Try again, or write your own.');
    } catch (e) {
      if (alive.current) setErr(e instanceof Error ? e.message : String(e));
    } finally { if (alive.current) setBusy(false); }
  };

  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 16, backgroundColor: t.ground, borderWidth: 1, borderColor: t.line }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="number" style={{ fontSize: 22, lineHeight: 26 }}>{n}</T>
        <RemoveX label={`Remove goal ${n}${p.title.trim() ? `: ${p.title.trim()}` : ''}`} onPress={onRemove} />
      </Row>
      <Field label="Goal" value={p.title} onChangeText={(v) => onChange({ title: v })} placeholder="Run a 10K" accessibilityLabel={`Goal ${n}`} autoFocus={!p.goalId && !p.title} />
      <Field label="Why it matters" value={p.why} onChangeText={(v) => onChange({ why: v })} placeholder="The reason you’ll read on a bad day" accessibilityLabel={`Why goal ${n} matters`} />
      <Row wrap>{areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={p.areaId === a.id} onPress={() => onChange({ areaId: p.areaId === a.id ? null : a.id })} />)}</Row>
      <Row wrap>
        {dates.map(([l, v]) => <Chip key={l} label={l} active={p.target === v} onPress={() => onChange({ target: v })} />)}
        {p.target && !dates.some(([, v]) => v === p.target) ? <Chip label={`By ${fmtDate(p.target, d)}`} active onPress={() => undefined} /> : null}
      </Row>
      <View style={{ gap: 8 }}>
        <Field label="First step, and when" value={p.step} onChangeText={(v) => onChange({ step: v })} placeholder="Run 2 km every Tuesday 7am" accessibilityLabel={`First step for goal ${n}`} />
        {has.length ? <Muted>{`Already in your tasks: ${has.map((x) => x.title).join(', ')}.`}</Muted> : null}
        {busy ? <Thinking /> : null}
        {err ? <T v="small" c="ember">{err}</T> : null}
        {task ? (
          task.due ? <Muted>{`${stepLine(task, d)}${task.time ? '. Your phone will buzz.' : ''}`}</Muted>
            : (
              <>
                <T v="small" c="ember">No day yet. Goals die without one. When?</T>
                <Row wrap>{RHYTHMS.map((r) => <Chip key={r} label={r[0].toUpperCase() + r.slice(1)} onPress={() => { tick(); onChange({ step: withRhythm(p.step, r) }); }} />)}</Row>
              </>
            )
        ) : null}
        {p.title.trim() && !busy ? <Row><Btn small kind="ghost" icon="sparkles-outline" label={p.step.trim() ? 'Another idea' : 'Suggest a first step'} a11y={`Suggest a first step for goal ${n}`} onPress={() => void suggest()} /></Row> : null}
      </View>
    </View>
  );
}

function Summary({ plan, d }: { plan: ResetPlan; d: string }) {
  const t = useTheme();
  const draft = useReset((s) => s.draft);
  const goals = useStore(useShallow(selectGoals));
  const areas = useStore(useShallow(selectAreas));
  const settings = useStore((s) => s.settings);
  const picks = validPicks(draft, goals);
  const tidy = planLines({ ...plan, picks: 0, steps: 0 }, d);
  return (
    <View style={{ gap: 14 }}>
      <T v="title" accessibilityRole="header">{picks.length ? (isNewYear(d) ? `Your ${goalYear(d)}` : 'What comes first now') : 'No goals picked'}</T>
      {picks.map((p, i) => {
        const s = stepTask(p.step, areas, d, quickAddOptions(settings));
        return (
          <View key={i} style={{ gap: 4, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderColor: t.line }}>
            <T v="bodyMedium">{p.title.trim()}</T>
            {p.why.trim() ? <T v="quote" c="mute" style={{ fontFamily: font.serifItalic, fontSize: 16, lineHeight: 22 }}>“{p.why.trim()}”</T> : null}
            <T v="small" c={s ? 'ink2' : 'mute'}>{s ? [s.title, stepLine(s, d)].filter(Boolean).join(' · ') : 'No first step yet'}</T>
          </View>
        );
      })}
      {!picks.length ? <Muted>That’s allowed. You can still save the clear-out, or go back and pick one.</Muted> : null}
      {tidy.length ? <View style={{ gap: 4 }}><T v="label" c="mute">Cleared out</T>{tidy.map((x) => <T key={x} v="small" c="ink2">{x}</T>)}</View> : null}
      <Muted>{`Buddy brings your goals back on ${fmtDate(plan.next, d)}.`}</Muted>
    </View>
  );
}
