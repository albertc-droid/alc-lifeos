import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { QuickAdd } from '@/components/QuickAdd';
import { Btn, Card, Check, Empty, Field, Muted, Row, Scale, Screen, TaskRow } from '@/components/ui';
import { Gaps } from '@/components/Gaps';
import { Wheel, WheelLegend } from '@/components/Wheel';
import { fmtLong, greeting } from '@/lib/dates';
import { ENERGY, MOODS } from '@/lib/labels';
import { streak } from '@/lib/stats';
import { filterTasks, selectAreas, selectFriction, selectGoals, selectHabits, selectSparks, selectTasks, today, useStore } from '@/lib/store';
import { parseFriction, pickSpark } from '@/lib/why';
import { useTheme } from '@/theme';

export default function Today() {
  const t = useTheme();
  const d = today();
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const goals = useStore(useShallow(selectGoals));
  const journal = useStore((s) => s.journal[d]);
  const { journalFor, patchJournal, toggleTask, toggleHabit, patch } = useStore.getState();
  const j = journal ?? journalFor(d);

  const due = filterTasks(tasks, 'today', d);
  const doneToday = tasks.filter((x) => x.done && x.doneAt === d);
  const inbox = filterTasks(tasks, 'inbox', d).slice(0, 3);
  const habitsDone = habits.filter((h) => h.log[d]).length;
  const big3Done = j.big3.filter((b) => b.title && b.done).length;
  const areaOf = (id?: string | null) => areas.find((a) => a.id === id);
  const goalOf = (id?: string | null) => goals.find((g) => g.id === id);

  const setBig3 = (i: number, changes: Partial<{ title: string; done: boolean }>) =>
    patchJournal(d, { big3: j.big3.map((b, k) => (k === i ? { ...b, ...changes } : b)) });

  const sub = [
    `${doneToday.length} of ${due.length + doneToday.length} tasks done`,
    habits.length ? `${habitsDone}/${habits.length} habits` : null,
    `big three ${big3Done}/3`,
  ].filter(Boolean).join(' · ');

  return (
    <Screen
      title={`${greeting()}.`}
      sub={`${fmtLong(d)} — ${sub}`}
      right={
        <Link href="/settings" asChild>
          <Pressable accessibilityLabel="Settings" hitSlop={10} style={{ padding: 8 }}>
            <Ionicons name="settings-outline" size={24} color={t.brandInk} />
          </Pressable>
        </Link>
      }
    >
      <Card title="Today’s big three" hint="If only these happen, today was a win.">
        {j.big3.map((b, i) => (
          <Row key={i} style={{ gap: 4 }}>
            <Check done={b.done} onPress={() => setBig3(i, { done: !b.done })} label={`Big three item ${i + 1}`} color={t.accent} />
            <View style={{ flex: 1 }}>
              <Field
                value={b.title}
                onChangeText={(v) => setBig3(i, { title: v })}
                placeholder={['The one thing that moves the needle', 'Something for future you', 'Something for someone you love'][i]}
                accessibilityLabel={`Big three item ${i + 1}`}
              />
            </View>
          </Row>
        ))}
      </Card>

      <Card title="On deck today" hint={due.length ? `${due.length} open` : undefined}>
        <QuickAdd defaults={{ due: d }} placeholder="Add for today — “Pay rent #money !1”" />
        {due.map((x) => (
          <TaskRow key={x.id} task={x} area={areaOf(x.areaId)} goal={goalOf(x.goalId)} today={d} onToggle={() => toggleTask(x.id)} />
        ))}
        {!due.length && !doneToday.length ? <Empty text="Nothing due today. Pull something forward from your inbox, or enjoy the space." /> : null}
        {!due.length && inbox.length ? (
          <View style={{ gap: 6 }}>
            <Muted>From your inbox</Muted>
            {inbox.map((x) => (
              <Row key={x.id} style={{ justifyContent: 'space-between' }}>
                <Text style={{ color: t.ink, fontSize: 15, flex: 1 }} numberOfLines={1}>{x.title}</Text>
                <Btn small kind="ghost" label="Do today" onPress={() => patch('tasks', x.id, { due: d })} />
              </Row>
            ))}
          </View>
        ) : null}
        {doneToday.map((x) => (
          <TaskRow key={x.id} task={x} area={areaOf(x.areaId)} today={d} onToggle={() => toggleTask(x.id)} />
        ))}
      </Card>

      <Card title="Habits" hint={habits.length ? 'Tap to tick off today' : undefined}>
        {habits.length ? (
          <Row wrap>
            {habits.map((h) => {
              const on = !!h.log[d];
              const c = areaOf(h.areaId)?.color ?? t.good;
              const n = streak(h.log, d);
              return (
                <Pressable
                  key={h.id}
                  onPress={() => toggleHabit(h.id, d)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={{ minHeight: 48, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: c, backgroundColor: on ? c : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={on ? '#fff' : c} />
                  <Text style={{ color: on ? '#fff' : t.ink, fontWeight: '600', fontSize: 15 }}>{h.name}</Text>
                  {n > 1 ? <Text style={{ color: on ? '#fff' : t.mute, fontSize: 13 }}>{n}d</Text> : null}
                </Pressable>
              );
            })}
          </Row>
        ) : (
          <Link href="/habits" asChild><Pressable><Empty text="No habits yet — add your first one →" /></Pressable></Link>
        )}
      </Card>

      <SparkCard date={d} />

      <Card title="Check-in" hint="Ten seconds. Your future self reads these.">
        <Muted>Mood</Muted>
        <Scale value={j.mood} onChange={(v) => patchJournal(d, { mood: v })} labels={MOODS} />
        <Muted>Energy</Muted>
        <Scale value={j.energy} onChange={(v) => patchJournal(d, { energy: v })} labels={ENERGY} />
        <Field label="Today’s win" value={j.win ?? ''} onChangeText={(v) => patchJournal(d, { win: v })} placeholder="One thing that went right" />
        <Field label="Grateful for" value={j.grateful ?? ''} onChangeText={(v) => patchJournal(d, { grateful: v })} placeholder="Small counts" />
        <FrictionCapture date={d} />
      </Card>

      <Card title="Wheel of life" right={<Link href="/review" asChild><Pressable hitSlop={8}><Text style={{ color: t.accent, fontWeight: '700' }}>Rescore</Text></Pressable></Link>}>
        <Gaps />
        <Wheel areas={areas} />
        <WheelLegend />
      </Card>
    </Screen>
  );
}

/** One spark a day (stable for the day); "Another" steps through the rest. */
function SparkCard({ date }: { date: string }) {
  const t = useTheme();
  const sparks = useStore(useShallow(selectSparks));
  const [offset, setOffset] = useState(0);
  const sp = pickSpark(sparks, date, offset);
  if (!sp) {
    return (
      <Link href="/goals" asChild>
        <Pressable accessibilityRole="button">
          <Card><Muted>✦ Add a few sparks (things that light you up) in Goals, and one shows here each day →</Muted></Card>
        </Pressable>
      </Link>
    );
  }
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Muted style={{ fontSize: 13, fontWeight: '700', color: t.accent }}>✦ SPARK{sp.category ? ` · ${sp.category.toUpperCase()}` : ''}</Muted>
          <Text style={{ color: t.ink, fontSize: 17, fontWeight: '600', lineHeight: 23 }}>{sp.text}</Text>
        </View>
        {sparks.length > 1 ? <Btn small kind="ghost" label="Another" icon="shuffle-outline" onPress={() => setOffset((o) => o + 1)} /> : null}
      </Row>
    </Card>
  );
}

/** "Something bugged me": one line, saved instantly, reviewed weekly. */
function FrictionCapture({ date }: { date: string }) {
  const t = useTheme();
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
          <Field label="Something bugged me" value={text} onChangeText={setText} onSubmitEditing={submit} returnKeyType="done" submitBehavior="submit"
            placeholder="One line, e.g. “Meetings ran over again #work”" />
        </View>
        <View style={{ alignSelf: 'flex-end' }}>
          <Btn label="Log" onPress={submit} disabled={!text.trim()} />
        </View>
      </Row>
      {saved ? <Text style={{ color: t.good, fontSize: 13 }}>{saved}</Text>
        : area ? <Muted style={{ fontSize: 13 }}>→ {area.name}</Muted>
        : count ? <Muted style={{ fontSize: 13 }}>{count} logged today</Muted> : null}
    </View>
  );
}
