import { router } from 'expo-router';
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BrainCard } from '@/components/Brain';
import { BriefingCard } from '@/components/Briefing';
import { MoneyCard } from '@/components/Money';
import { DriftCard } from '@/components/Drift';
import { LookBackCard } from '@/components/Decisions';
import { RenewalsCard } from '@/components/Renewals';
import { ReachOutCard } from '@/components/People';
import { ResetCard } from '@/components/ResetCard';
import { RecapCard } from '@/components/RecapCard';
import { TimeCard } from '@/components/Time';
import { TripCard } from '@/components/Trips';
import { StuckCard } from '@/components/Stuck';
import { RoughDay, RoughEvening } from '@/components/RoughDay';
import { MeetCard } from '@/components/Meet';
import { ExperimentCard } from '@/components/Experiments';
import { LetterCard } from '@/components/Letters';
import { BetCard } from '@/components/Bets';
import { MissionCard } from '@/components/Missions';
import { RoutineCard } from '@/components/Routines';
import { healthLine, healthToday } from '@/lib/health';
import { Gaps } from '@/components/Gaps';
import { QuickAdd } from '@/components/QuickAdd';
import {
  Btn, Callout, Check, Chip, Divider, Empty, Field, GlassIconButton, Muted, RemoveX, Row, Scale, Screen, Section, T, TaskRow, Toggle,
} from '@/components/ui';
import { Wheel, WheelLegend } from '@/components/Wheel';
import { big3DoneCount, big3TaskIds, matchSource, resolveBig3 } from '@/lib/bigThree';
import { useClock } from '@/lib/clock';
import { addDays, fmtLong, greeting } from '@/lib/dates';
import { EVENING_ENDS, EVENING_QUESTION } from '@/lib/evening';
import { ENERGY, MOODS } from '@/lib/labels';
import { isRough } from '@/lib/rough';
import { streak } from '@/lib/stats';
import { filterTasks, selectAreas, selectGoals, selectHabits, selectSparks, selectTasks, today, useStore } from '@/lib/store';
import type { BigThree as BigThreeSlot, Journal } from '@/lib/types';
import { parseFriction, pickSpark } from '@/lib/why';
import { success, tap, tick } from '@/lib/haptics';
import { useEvening, useTheme, useWide } from '@/theme';

const BIG3_HINTS = ['The one thing that moves the needle', 'Something for future you', 'Something for someone you love'];

export default function Today() {
  const evening = useEvening();
  const hour = useClock((s) => s.hour);
  // After midnight in the evening window, "today" is still the day you're reflecting on.
  const d = evening && hour < EVENING_ENDS ? addDays(today(), -1) : today();
  return evening ? <Evening d={d} late={hour < EVENING_ENDS} /> : <Morning d={d} />;
}

function useDay(d: string) {
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const journal = useStore((s) => s.journal[d]);
  const j = journal ?? useStore.getState().journalFor(d);
  const due = filterTasks(tasks, 'today', d);
  const doneToday = tasks.filter((x) => x.done && x.doneAt === d);
  const habitsDone = habits.filter((h) => h.log[d]).length;
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const big3Done = big3DoneCount(resolveBig3(j.big3, tasksMap, habitsMap, d));
  const sub = [
    `${doneToday.length} of ${due.length + doneToday.length} tasks`,
    habits.length ? `${habitsDone}/${habits.length} habits` : null,
    `big three ${big3Done}/3`,
  ].filter(Boolean).join(' · ');
  return { j, due, doneToday, sub };
}

// Phones: Settings, top right. Search sits with Buddy and the + since v1.33.1.
const settingsBtn = <GlassIconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />;

function Morning({ d }: { d: string }) {
  const wide = useWide();
  const { j, sub } = useDay(d);
  const patchJournal = useStore((s) => s.patchJournal);

  const checkIn = (
    <Section label="Check-in" hint="Ten seconds. Your future self reads these." gap={10}>
      <HealthLine d={d} />
      <Muted>Mood</Muted>
      <Scale name="Mood" value={j.mood} onChange={(v) => patchJournal(d, { mood: v })} labels={MOODS} />
      <Muted>Energy</Muted>
      <Scale name="Energy" value={j.energy} onChange={(v) => patchJournal(d, { energy: v })} labels={ENERGY} />
      <Field label="Today’s win" value={j.win ?? ''} onChangeText={(v) => patchJournal(d, { win: v })} placeholder="One thing that went right" />
      <Field label="Grateful for" value={j.grateful ?? ''} onChangeText={(v) => patchJournal(d, { grateful: v })} placeholder="Small counts" />
      {!wide ? <FrictionCapture date={d} /> : null}
      <JournalLink kind="morning" d={d} />
    </Section>
  );

  // Rough day mode (v1.72.0): the whole page shrinks to what matters, until they say otherwise.
  if (isRough(j)) {
    return (
      <Screen key="rough" eyebrow={fmtLong(d)} title="Go easy today." right={wide ? undefined : settingsBtn}>
        <RoughDay d={d} j={j} />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow={fmtLong(d)}
      title={`${greeting()}.`}
      sub={sub}
      right={wide ? undefined : settingsBtn}
      aside={wide ? (
        <>
          <HabitPills d={d} />
          <WheelSection compact />
          <Section label="Something bugged me"><FrictionCapture date={d} bare /></Section>
        </>
      ) : undefined}
    >
      <BriefingCard d={d} />
      <RoutineCard d={d} part="morning" />
      <RecapCard />
      <ResetCard />
      <SparkCallout date={d} />
      <BigThree d={d} />
      <SpareLink />
      <MeetCard d={d} />
      <StuckCard d={d} />
      <TripCard d={d} />
      <TimeCard d={d} />
      <Divider />
      <OnDeck d={d} />
      <ExperimentCard d={d} />
      <DriftCard d={d} />
      <RenewalsCard d={d} />
      <MissionCard d={d} />
      <BetCard d={d} />
      <LookBackCard d={d} />
      <LetterCard d={d} />
      <ReachOutCard d={d} />
      <MoneyCard d={d} />
      <BrainCard d={d} />
      {!wide ? <HabitPills d={d} /> : null}
      {checkIn}
      {!wide ? <WheelSection /> : null}
    </Screen>
  );
}

/** Evening: dark, reflection-first. Tonight's question, mood, friction, tomorrow's big three; the day's list folds away. */
function Evening({ d, late }: { d: string; late: boolean }) {
  const wide = useWide();
  const { j, due, sub } = useDay(d);
  const patchJournal = useStore((s) => s.patchJournal);
  const [showList, setShowList] = useState(false);
  const tomorrow = addDays(d, 1);

  return (
    <Screen
      eyebrow={`${fmtLong(d)} · Evening`}
      title={late ? 'Still up.' : 'Good evening.'}
      sub={sub}
      right={wide ? undefined : settingsBtn}
      aside={wide ? <><WheelSection compact /><HabitPills d={d} /></> : undefined}
    >
      <EveningQuestion d={d} j={j} />
      <JournalLink kind="evening" d={d} />
      <RoutineCard d={d} part="evening" />
      {isRough(j) ? <RoughEvening d={d} /> : null}
      <MeetCard d={d} />
      <ExperimentCard d={d} />
      <SpareLink />
      <RecapCard />
      <ResetCard />

      <Section label="How was today?" gap={10}>
        <Scale name="Mood" value={j.mood} onChange={(v) => patchJournal(d, { mood: v })} labels={MOODS} />
      </Section>

      <Section label="Something bugged me" gap={6}>
        <FrictionCapture date={d} bare />
      </Section>

      <LetterCard d={d} />
      <TripCard d={d} />
      <MoneyCard d={d} compact />
      <TimeCard d={d} compact />
      <BrainCard d={d} compact />

      <BigThree d={tomorrow} planning />

      <Toggle label="Today’s list" meta={due.length ? `${due.length} still open` : 'all clear'} open={showList} onToggle={() => setShowList((v) => !v)}>
        <View style={{ gap: 24, paddingTop: 4 }}>
          <OnDeck d={d} />
          {!wide ? <HabitPills d={d} /> : null}
        </View>
      </Toggle>
    </Screen>
  );
}

/** "I've got 20 minutes" (v1.53.0): one tap to something that fits. */
function SpareLink() {
  return (
    <View style={{ alignItems: 'flex-start', marginTop: -10 }}>
      <Btn small kind="quiet" icon="hourglass-outline" label="Got a few minutes?" onPress={() => router.push('/spare')} />
    </View>
  );
}

/** Quiet link from Today's check-in into the journal's guided session. */
function JournalLink({ kind, d }: { kind: 'morning' | 'evening'; d: string }) {
  const done = useStore((s) => Object.values(s.entries).find((e) => !e.deleted && e.date === d && e.kind === kind));
  const label = kind === 'morning' ? 'Morning journal: set your intention' : 'Evening review: three questions';
  return (
    <View style={{ alignItems: 'flex-start', marginTop: kind === 'evening' ? -14 : 0 }}>
      <Btn small kind="quiet" icon={done ? 'checkmark' : 'book-outline'} label={done ? `${label} ✓` : label}
        onPress={() => router.push({ pathname: '/entry', params: done ? { id: done.id } : { kind, date: d } })} />
    </View>
  );
}

function EveningQuestion({ d, j }: { d: string; j: Journal }) {
  const t = useTheme();
  const patchJournal = useStore((s) => s.patchJournal);
  return (
    <View style={{ gap: 14, paddingVertical: 22, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.line }}>
      <T v="label" c="mute" accessibilityRole="header">Tonight’s question</T>
      <T v="prompt">{EVENING_QUESTION}</T>
      <Field look="line" value={j.win ?? ''} onChangeText={(v) => patchJournal(d, { win: v })} placeholder="Write one honest line…" accessibilityLabel="Today’s win" />
      <Field look="line" value={j.grateful ?? ''} onChangeText={(v) => patchJournal(d, { grateful: v })} placeholder="And one thing you’re grateful for…" accessibilityLabel="Grateful for" />
    </View>
  );
}

/**
 * Big three: today's three most important things, each a link to a real task or habit (v1.8.0), so nothing is listed
 * or ticked twice: ticking a slot ticks the task or habit, and linked tasks leave On deck. An empty slot opens a picker:
 * type something new (it becomes a task for that day) or pick from On deck and your habits. `planning` = tomorrow's,
 * set in the evening (no ticks).
 */
function BigThree({ d, planning }: { d: string; planning?: boolean }) {
  const t = useTheme();
  const journal = useStore((s) => s.journal[d]);
  const j = journal ?? useStore.getState().journalFor(d);
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const areas = useStore(useShallow(selectAreas));
  const { patchJournal, toggleTask, toggleHabit } = useStore.getState();
  const [picking, setPicking] = useState<number | null>(null);
  const view = resolveBig3(j.big3, tasksMap, habitsMap, d);
  const setSlot = (i: number, slot: BigThreeSlot) =>
    patchJournal(d, { big3: useStore.getState().journalFor(d).big3.map((b, k) => (k === i ? slot : b)) });
  const clear = (i: number) => setSlot(i, { title: '', done: false, ref: null });
  const link = (i: number, kind: 'task' | 'habit', id: string, title: string) => { setSlot(i, { title, done: false, ref: { kind, id } }); setPicking(null); };

  return (
    <Section label={planning ? 'Tomorrow’s big three' : 'Big three'}
      meta={planning ? 'Decide tonight, start fast tomorrow.' : 'If only these happen, today was a win.'}>
      {view.map((v) => {
        const i = v.i;
        if (v.kind === 'empty') {
          return (
            <View key={i}>
              <Pressable onPress={() => setPicking(picking === i ? null : i)} accessibilityRole="button"
                accessibilityLabel={`${planning ? 'Tomorrow’s big three' : 'Big three'} item ${i + 1}: choose`} aria-expanded={picking === i}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 14, paddingLeft: 13, backgroundColor: pressed ? t.selected : 'transparent', borderRadius: 8 })}>
                <Ionicons name={picking === i ? 'close' : 'add'} size={18} color={t.faint} />
                <T v="body" c="faint" style={{ flex: 1 }} numberOfLines={1}>{BIG3_HINTS[i]}</T>
              </Pressable>
              {picking === i ? <Big3Picker d={d} j={j} planning={planning} onPick={(kind, id, title) => link(i, kind, id, title)} onClose={() => setPicking(null)} /> : null}
            </View>
          );
        }
        const task = v.kind === 'task' ? tasksMap[v.id!] : undefined;
        const habit = v.kind === 'habit' ? habitsMap[v.id!] : undefined;
        const meta = task ? ['Task', areas.find((a) => a.id === task.areaId)?.name].filter(Boolean).join(' · ')
          : habit ? ['Habit', streak(habit.log, d) > 1 ? `${streak(habit.log, d)}-day streak` : null].filter(Boolean).join(' · ')
          : null;
        const toggle = () => {
          const wasDone = v.done;
          if (task) toggleTask(task.id);
          else if (habit) toggleHabit(habit.id, d);
          else { (v.done ? tick : tap)(); setSlot(i, { ...j.big3[i], done: !v.done }); }
          // All three done: a little celebration buzz.
          if (!planning && !wasDone && view.filter((x, k) => k !== i && x.done).length === 2) setTimeout(success, 120);
        };
        const suggestion = v.kind === 'text'
          ? matchSource(v.title, Object.values(tasksMap), Object.values(habitsMap)) : null;
        const sugName = suggestion ? (suggestion.kind === 'habit' ? habitsMap[suggestion.id]?.name : tasksMap[suggestion.id]?.title) : null;
        return (
          <View key={i}>
            <Row style={{ gap: 0, minHeight: 52 }}>
              {planning ? <View style={{ width: 44, alignItems: 'center' }}><View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: t.box }} /></View>
                : <Check done={v.done} onPress={toggle} label={`${v.title} done`} />}
              <View style={{ flex: 1, paddingVertical: 6 }}>
                {v.kind === 'text' ? (
                  <Field look="bare" value={v.title} onChangeText={(x) => setSlot(i, { ...j.big3[i], title: x })} accessibilityLabel={`Big three item ${i + 1}`}
                    style={v.done ? { color: t.faint, textDecorationLine: 'line-through' } : undefined} />
                ) : (
                  <Pressable onPress={task ? () => router.push({ pathname: '/task', params: { id: task.id } }) : undefined} disabled={!task}
                    accessibilityRole={task ? 'button' : undefined} accessibilityLabel={task ? `Open task: ${v.title}` : undefined}>
                    <T v="body" style={v.done ? { color: t.faint, textDecorationLine: 'line-through' } : undefined}>{v.title}</T>
                    {meta ? <T v="meta" c="mute">{meta}</T> : null}
                  </Pressable>
                )}
              </View>
              <RemoveX label={`Take “${v.title}” out of the big three`} onPress={() => clear(i)} />
            </Row>
            {suggestion && sugName ? (
              <View style={{ alignItems: 'flex-start', marginLeft: 38, marginTop: -6 }}>
                <Btn small kind="quiet" icon="link-outline" label={`Link to ${suggestion.kind} “${sugName}”`}
                  onPress={() => link(i, suggestion.kind, suggestion.id, sugName)} />
              </View>
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}

/** The picker under an empty big-three slot: type a new one (becomes a task for that day) or pick a task or habit. */
function Big3Picker({ d, j, planning, onPick, onClose }: {
  d: string; j: Journal; planning?: boolean; onPick: (kind: 'task' | 'habit', id: string, title: string) => void; onClose: () => void;
}) {
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const [text, setText] = useState('');
  const taken = new Set(j.big3.filter((b) => b.ref).map((b) => b.ref!.id));
  const due = filterTasks(tasks, 'today', d).filter((x) => !taken.has(x.id));
  const later = planning ? [] : filterTasks(tasks, 'inbox', d).filter((x) => !taken.has(x.id));
  const pickTasks = [...due, ...later].slice(0, 8);
  const pickHabits = habits.filter((h) => !taken.has(h.id));
  const add = () => {
    const task = useStore.getState().quickAdd(text, { due: d });
    if (task) onPick('task', task.id, task.title);
  };
  return (
    <View style={{ gap: 10, paddingLeft: 13, paddingBottom: 12 }}>
      <Field autoFocus value={text} onChangeText={setText} placeholder="Type a new one, or pick below" returnKeyType="done"
        onSubmitEditing={add} accessibilityLabel="New big three item" />
      {text.trim() ? <View style={{ alignItems: 'flex-start' }}><Btn small icon="add" label={`Add “${text.trim()}”`} onPress={add} /></View> : null}
      {pickTasks.length ? (
        <View style={{ gap: 6 }}>
          <T v="meta" c="mute">{planning ? 'Tasks due by then' : 'From your tasks'}</T>
          <Row wrap style={{ gap: 6 }}>{pickTasks.map((x) => <Chip key={x.id} label={x.title} onPress={() => onPick('task', x.id, x.title)} />)}</Row>
        </View>
      ) : null}
      {pickHabits.length ? (
        <View style={{ gap: 6 }}>
          <T v="meta" c="mute">Habits</T>
          <Row wrap style={{ gap: 6 }}>{pickHabits.map((h) => <Chip key={h.id} label={h.name} onPress={() => onPick('habit', h.id, h.name)} />)}</Row>
        </View>
      ) : null}
      <View style={{ alignItems: 'flex-start' }}><Btn small kind="quiet" label="Cancel" onPress={onClose} /></View>
    </View>
  );
}

function OnDeck({ d }: { d: string }) {
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const tasks = useStore(useShallow(selectTasks));
  const { toggleTask, patch } = useStore.getState();
  // Tasks in the big three are shown up there, not twice.
  const inBig3 = big3TaskIds(useStore((s) => s.journal[d]?.big3) ?? []);
  const due = filterTasks(tasks, 'today', d).filter((x) => !inBig3.has(x.id));
  const doneToday = tasks.filter((x) => x.done && x.doneAt === d && !inBig3.has(x.id));
  const inbox = filterTasks(tasks, 'inbox', d).slice(0, 3);
  const areaOf = (id?: string | null) => areas.find((a) => a.id === id);
  const goalOf = (id?: string | null) => goals.find((g) => g.id === id);

  return (
    <Section label="On deck" meta={due.length ? `${due.length} open` : undefined}>
      {due.map((x) => (
        <TaskRow key={x.id} task={x} area={areaOf(x.areaId)} goal={goalOf(x.goalId)} today={d} onToggle={() => toggleTask(x.id)} />
      ))}
      {doneToday.map((x) => (
        <TaskRow key={x.id} task={x} area={areaOf(x.areaId)} today={d} onToggle={() => toggleTask(x.id)} />
      ))}
      {!due.length && !doneToday.length ? <Empty text="Nothing due today. Pull something forward from your inbox, or enjoy the space." /> : null}
      <QuickAdd inline defaults={{ due: d }} placeholder="Add for today — “Pay rent #money !1”" />
      {!due.length && inbox.length ? (
        <View style={{ gap: 2, marginTop: 10 }}>
          <T v="meta" c="mute">From your inbox</T>
          {inbox.map((x) => (
            <Row key={x.id} style={{ justifyContent: 'space-between', minHeight: 44 }}>
              <T v="body" style={{ flex: 1 }} numberOfLines={1}>{x.title}</T>
              <Btn small kind="ghost" label="Do today" onPress={() => patch('tasks', x.id, { due: d })} />
            </Row>
          ))}
        </View>
      ) : null}
    </Section>
  );
}

function HabitPills({ d }: { d: string }) {
  const habits = useStore(useShallow(selectHabits));
  const toggleHabit = useStore((s) => s.toggleHabit);
  return (
    <Section label="Habits" meta={habits.length ? 'Tap to tick off' : undefined} gap={4}>
      {habits.length ? (
        <Row wrap>
          {habits.map((h) => {
            const n = streak(h.log, d);
            return <Chip key={h.id} accessibilityRole="checkbox" active={!!h.log[d]} label={n > 1 ? `${h.name} · ${n}d` : h.name} onPress={() => toggleHabit(h.id, d)} />;
          })}
        </Row>
      ) : (
        <Btn small kind="quiet" icon="add" label="Add your first habit" onPress={() => router.push('/habits')} />
      )}
    </Section>
  );
}

function WheelSection({ compact }: { compact?: boolean }) {
  const areas = useStore(useShallow(selectAreas));
  const rescore = () => router.push({ pathname: '/review', params: { score: '1' } });
  return (
    <Section label="Wheel of life" right={<Btn small kind="ghost" icon="create-outline" label="Rescore" a11y="Rescore your wheel of life" onPress={rescore} />} gap={8}>
      <Gaps compact={compact} />
      {/* The wheel itself opens the score cards too. */}
      <Pressable onPress={rescore} accessibilityRole="button" accessibilityLabel="Rescore your wheel of life"
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
        <Wheel areas={areas} compact={compact} height={compact ? 210 : 260} />
      </Pressable>
      {!compact ? <WheelLegend /> : null}
      <T v="meta" c="faint" style={{ textAlign: 'center' }}>Tap the wheel to rescore</T>
    </Section>
  );
}

/** One spark a day (stable for the day); "Another" steps through the rest. */
function SparkCallout({ date }: { date: string }) {
  const sparks = useStore(useShallow(selectSparks));
  const [offset, setOffset] = useState(0);
  const sp = pickSpark(sparks, date, offset);
  if (!sp) {
    return (
      <Callout right={<Btn small kind="quiet" label="Add" onPress={() => router.push('/goals')} />}>
        <T v="small" c="ink2">Add a few sparks (things that light you up) in Goals, and one shows here each day.</T>
      </Callout>
    );
  }
  return (
    <Callout right={sparks.length > 1 ? <Btn small kind="quiet" label="Another" onPress={() => setOffset((o) => o + 1)} /> : undefined}>
      <T v="quote">{sp.text}</T>
      <T v="meta" c="mute">Today’s spark{sp.category ? ` · ${sp.category}` : ''}</T>
    </Callout>
  );
}

/** "Something bugged me": one line, saved instantly, reviewed weekly. */
function FrictionCapture({ date, bare }: { date: string; bare?: boolean }) {
  const [text, setText] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const areas = useStore(useShallow(selectAreas));
  const count = useStore((s) => Object.values(s.friction).filter((f) => !f.deleted && f.date === date).length);
  const area = text.trim() ? areas.find((a) => a.id === parseFriction(text, areas).areaId) : undefined;

  const submit = () => {
    const f = useStore.getState().logFriction(text, date);
    if (!f) return;
    setText('');
    setSaved('Logged. It’ll be in this week’s review.');
    setTimeout(() => setSaved(null), 2500);
  };

  return (
    <View style={{ gap: 6 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field label={bare ? undefined : 'Something bugged me'} accessibilityLabel="Something bugged me" value={text} onChangeText={setText}
            onSubmitEditing={submit} returnKeyType="done" submitBehavior="submit" placeholder="One line, e.g. “Meetings ran over again #work”" />
        </View>
        <View style={{ alignSelf: 'flex-end' }}>
          <Btn kind="ghost" label="Log" onPress={submit} disabled={!text.trim()} />
        </View>
      </Row>
      <T v="meta" c="mute">
        {saved ?? (area ? `→ ${area.name}` : count ? `${count} logged today · they show up in Sunday’s review` : 'They show up in Sunday’s review.')}
      </T>
    </View>
  );
}

/** "Slept 7h 12m · 9,120 steps yesterday · resting heart 57", from Apple Health (v1.15.0). Nothing until data arrives. */
function HealthLine({ d }: { d: string }) {
  const t = useTheme();
  const records = useStore((s) => s.health);
  const line = healthLine(healthToday(records ?? {}, d), d);
  if (!line) return null;
  return (
    <Row style={{ gap: 8, marginBottom: 2 }}>
      <Ionicons name="heart-outline" size={15} color={t.ember} />
      <T v="small" c="ink2" style={{ flex: 1 }}>{line}</T>
    </Row>
  );
}
