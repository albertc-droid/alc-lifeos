import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Gaps } from '@/components/Gaps';
import { QuickAdd } from '@/components/QuickAdd';
import {
  Btn, Callout, Check, Chip, Divider, Empty, Field, GlassIconButton, Muted, Row, Scale, Screen, Section, T, TaskRow, Toggle,
} from '@/components/ui';
import { Wheel, WheelLegend } from '@/components/Wheel';
import { useClock } from '@/lib/clock';
import { addDays, fmtLong, greeting } from '@/lib/dates';
import { EVENING_ENDS, EVENING_QUESTION } from '@/lib/evening';
import { ENERGY, MOODS } from '@/lib/labels';
import { streak } from '@/lib/stats';
import { filterTasks, selectAreas, selectGoals, selectHabits, selectSparks, selectTasks, today, useStore } from '@/lib/store';
import type { Journal } from '@/lib/types';
import { parseFriction, pickSpark } from '@/lib/why';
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
  const big3Done = j.big3.filter((b) => b.title && b.done).length;
  const sub = [
    `${doneToday.length} of ${due.length + doneToday.length} tasks`,
    habits.length ? `${habitsDone}/${habits.length} habits` : null,
    `big three ${big3Done}/3`,
  ].filter(Boolean).join(' · ');
  return { j, due, doneToday, sub };
}

const settingsBtn = <GlassIconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />;

function Morning({ d }: { d: string }) {
  const wide = useWide();
  const { j, sub } = useDay(d);
  const patchJournal = useStore((s) => s.patchJournal);

  const checkIn = (
    <Section label="Check-in" hint="Ten seconds. Your future self reads these." gap={10}>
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
      <SparkCallout date={d} />
      <BigThree d={d} j={j} />
      <Divider />
      <OnDeck d={d} />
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

      <Section label="How was today?" gap={10}>
        <Scale name="Mood" value={j.mood} onChange={(v) => patchJournal(d, { mood: v })} labels={MOODS} />
      </Section>

      <Section label="Something bugged me" gap={6}>
        <FrictionCapture date={d} bare />
      </Section>

      <TomorrowBigThree d={tomorrow} />

      <Toggle label="Today’s list" meta={due.length ? `${due.length} still open` : 'all clear'} open={showList} onToggle={() => setShowList((v) => !v)}>
        <View style={{ gap: 24, paddingTop: 4 }}>
          <OnDeck d={d} />
          {!wide ? <HabitPills d={d} /> : null}
        </View>
      </Toggle>
    </Screen>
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

function BigThree({ d, j }: { d: string; j: Journal }) {
  const t = useTheme();
  const patchJournal = useStore((s) => s.patchJournal);
  const setBig3 = (i: number, changes: Partial<{ title: string; done: boolean }>) =>
    patchJournal(d, { big3: j.big3.map((b, k) => (k === i ? { ...b, ...changes } : b)) });
  return (
    <Section label="Big three" meta="If only these happen, today was a win.">
      {j.big3.map((b, i) => (
        <Row key={i} style={{ gap: 0 }}>
          <Check done={b.done} onPress={() => setBig3(i, { done: !b.done })} label={`Big three item ${i + 1} done`} />
          <View style={{ flex: 1 }}>
            <Field look="bare" value={b.title} onChangeText={(v) => setBig3(i, { title: v })} placeholder={BIG3_HINTS[i]}
              accessibilityLabel={`Big three item ${i + 1}`}
              style={b.done ? { color: t.faint, textDecorationLine: 'line-through' } : undefined} />
          </View>
        </Row>
      ))}
    </Section>
  );
}

function TomorrowBigThree({ d }: { d: string }) {
  const t = useTheme();
  const journal = useStore((s) => s.journal[d]);
  const patchJournal = useStore((s) => s.patchJournal);
  const j = journal ?? useStore.getState().journalFor(d);
  return (
    <Section label="Tomorrow’s big three" meta="Decide tonight, start fast tomorrow.">
      {j.big3.map((b, i) => (
        <Row key={i} style={{ gap: 14 }}>
          <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: t.box }} />
          <View style={{ flex: 1 }}>
            <Field look="bare" value={b.title} placeholder={BIG3_HINTS[i]} accessibilityLabel={`Tomorrow’s big three item ${i + 1}`}
              onChangeText={(v) => patchJournal(d, { big3: j.big3.map((x, k) => (k === i ? { ...x, title: v } : x)) })} />
          </View>
        </Row>
      ))}
    </Section>
  );
}

function OnDeck({ d }: { d: string }) {
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const tasks = useStore(useShallow(selectTasks));
  const { toggleTask, patch } = useStore.getState();
  const due = filterTasks(tasks, 'today', d);
  const doneToday = tasks.filter((x) => x.done && x.doneAt === d);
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
