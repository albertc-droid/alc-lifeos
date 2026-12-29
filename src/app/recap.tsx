import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BuddyFace } from '@/components/Buddy';
import { Glass } from '@/components/Glass';
import { HideAmounts, useMoneyFmt } from '@/components/Money';
import { markRecapSeen, useRecapData } from '@/components/RecapCard';
import { scoreCard } from '@/components/ScoreCards';
import { Btn, Empty, Muted, Row, Screen, Section, T } from '@/components/ui';
import { fmtDay } from '@/lib/dates';
import { success, tap, tick } from '@/lib/haptics';
import { fmtSleep } from '@/lib/health';
import { MOODS } from '@/lib/labels';
import { addMonths, fmtMonth, monthOf } from '@/lib/money';
import { changes, defaultMonth, isMonth, monthRecap, type Change, type Recap } from '@/lib/recap';
import { today, uid, useStore } from '@/lib/store';
import { fmtMins } from '@/lib/time';
import { useTheme, useWide } from '@/theme';

/** Wins and bugs shown before "Show all". */
const WORDS_SHOWN = 4;

/** Monthly recap (v1.56.0): where the money went, which habits held, how the mood ran, what got done, one thing to change. */
export default function RecapPage() {
  const wide = useWide();
  const d = today();
  const asked = useLocalSearchParams<{ month?: string }>().month;
  const open = () => (isMonth(asked) && asked <= monthOf(d) ? asked : defaultMonth(d));
  const [month, setMonth] = useState(open);
  // A second reminder tapped while the page is already up.
  useEffect(() => { if (isMonth(asked)) setMonth(open()); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useRecapData();
  const r = useMemo(() => monthRecap(data, month, d), [data, month, d]);
  const { f, hidden } = useMoneyFmt();
  const ideas = useMemo(() => (r.empty ? [] : changes(data, r, f)), [data, r, hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = fmtMonth(month, d);
  const isNow = month === monthOf(d);
  // Opening last month's recap puts Today's card away.
  useEffect(() => { if (month === addMonths(monthOf(d), -1) && !r.empty) markRecapSeen(month); }, [month, d, r.empty]);

  const one = ideas.length ? <OneThing key={month} ideas={ideas} /> : null;

  return (
    <Screen eyebrow="Monthly recap" title={name} sub={r.partial ? 'So far, next to the same days of the month before.' : undefined}
      back topOn={month} right={r.money ? <HideAmounts /> : undefined} aside={wide ? <>{one}<Words r={r} /></> : undefined}>
      <View style={{ alignItems: wide ? 'flex-start' : 'center', marginTop: -6 }}>
        <Glass radius={22} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
          <MonthBtn icon="chevron-back" label="Previous month" onPress={() => { tick(); setMonth(addMonths(month, -1)); }} />
          <T v="smallSemi" style={{ minWidth: 110, textAlign: 'center' }}>{fmtMonth(month, d)}</T>
          <MonthBtn icon="chevron-forward" label="Next month" disabled={isNow} onPress={() => { tick(); setMonth(addMonths(month, 1)); }} />
        </Glass>
      </View>

      {r.empty ? (
        <Empty text={`Nothing logged in ${name}. Tick a habit, log a spend or rate a day, and it shows up here.`} />
      ) : (
        <>
          <Numbers r={r} />
          {!wide ? one : null}
          <Money r={r} />
          <Habits r={r} />
          <Mood r={r} />
          <Done r={r} />
          {!wide ? <Words r={r} /> : null}
        </>
      )}
    </Screen>
  );
}

function MonthBtn({ icon, label, onPress, disabled }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} aria-disabled={!!disabled}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <Ionicons name={icon} size={16} color={t.ink} />
    </Pressable>
  );
}

/** Four big numbers: the month at a glance. */
function Numbers({ r }: { r: Recap }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const possible = r.habits.reduce((n, h) => n + h.possible, 0);
  const ticks = r.habits.reduce((n, h) => n + h.done, 0);
  const tiles = [
    { label: 'Tasks done', value: String(r.done.tasks) },
    { label: 'Habits kept', value: possible ? `${Math.round((ticks / possible) * 100)}%` : '—' },
    { label: 'Mood, mostly', value: r.moodAvg === null ? '—' : MOODS[Math.round(r.moodAvg) - 1] },
    r.money ? { label: 'Spent', value: f(r.money.spent) } : { label: 'Focus', value: r.done.focusMins ? fmtMins(r.done.focusMins) : '—' },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {tiles.map((x) => (
        <View key={x.label} style={[scoreCard(t), { flexBasis: '45%', flexGrow: 1, gap: 4, padding: 16 }]} accessible accessibilityLabel={`${x.label}: ${x.value}`}>
          <T v="meta" c="mute">{x.label}</T>
          <T v="title" numberOfLines={1} adjustsFontSizeToFit>{x.value}</T>
        </View>
      ))}
    </View>
  );
}

/** One thing to change, and a tap to put it on the list. */
function OneThing({ ideas }: { ideas: Change[] }) {
  const t = useTheme();
  const [i, setI] = useState(0);
  const [added, setAdded] = useState<Record<string, string>>({});
  const x = ideas[i % ideas.length];
  const id = added[x.key];
  const add = () => {
    if (!x.task) return;
    const task = { id: uid(), title: x.task, done: false, priority: 2 as const, due: today(), createdAt: Date.now(), updatedAt: Date.now() };
    useStore.getState().upsert('tasks', task);
    setAdded({ ...added, [x.key]: task.id });
    success();
  };
  const undo = () => {
    useStore.getState().remove('tasks', id);
    const { [x.key]: _, ...rest } = added;
    setAdded(rest);
    tap();
  };
  return (
    <View style={[scoreCard(t), { gap: 12, borderWidth: 1.5, borderColor: t.ember }]}>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={36} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="label" c="ember" accessibilityRole="header">One thing to change</T>
          <T v="body">{x.text}</T>
          {x.task ? <Muted>{id ? `On today’s list: ${x.task}` : x.task}</Muted> : null}
        </View>
      </Row>
      <Row wrap>
        {x.task ? (id
          ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" a11y="Undo adding the task" onPress={undo} />
          : <Btn small icon="add" label="Make it a task" onPress={add} />) : null}
        {ideas.length > 1 ? <Btn small kind="quiet" icon="shuffle-outline" label="Show another" onPress={() => { tick(); setI(i + 1); }} /> : null}
      </Row>
    </View>
  );
}

function Money({ r }: { r: Recap }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const m = r.money;
  if (!m) return null;
  const top = m.cats.slice(0, 4);
  const rest = m.cats.slice(4).reduce((n, c) => n + c.spent, 0);
  const max = Math.max(1, ...top.map((c) => c.spent), rest);
  const change = m.before === null ? null : m.spent - m.before;
  const last = fmtMonth(addMonths(r.month, -1), r.to);
  return (
    <Section label="Money" gap={10}>
      <View style={{ gap: 2 }}>
        <T v="number">{f(m.spent)}</T>
        <Muted>{[
          change === null ? null : Math.abs(change) < 0.5 ? `Same as ${last}` : `${f(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than ${last}`,
          m.income ? `${f(m.income)} came in` : null,
          m.budget ? (m.budget.spent > m.budget.total ? `${f(m.budget.spent - m.budget.total)} over budget` : `${f(m.budget.total - m.budget.spent)} of budget unspent`) : null,
        ].filter(Boolean).join(' · ') || 'Spent'}</Muted>
      </View>
      {top.map((c) => (
        <Bar key={c.cat.id} label={c.cat.name} value={c.spent / max} text={f(c.spent)}
          color={c.budget !== null && c.spent > c.budget ? t.ember : t.ink} />
      ))}
      {rest ? <Bar label="Everything else" value={rest / max} text={f(rest)} color={t.mute} /> : null}
      {m.biggest ? <Muted>{`Biggest: ${m.biggest.note}, ${f(m.biggest.amount)} on ${fmtDay(m.biggest.date)}`}</Muted> : null}
      <Row><Btn small kind="quiet" icon="wallet-outline" label="Open Money" onPress={() => router.push('/money')} /></Row>
    </Section>
  );
}

function Habits({ r }: { r: Recap }) {
  const t = useTheme();
  if (!r.habits.length) return null;
  return (
    <Section label="Habits" gap={10}>
      {r.habits.map((h) => (
        <Bar key={h.id} label={h.name} value={h.done / h.possible} text={`${h.done} of ${h.possible}`}
          color={h.done / h.possible >= 0.4 ? t.ink : t.ember} />
      ))}
    </Section>
  );
}

/** The month as a calendar of dots: darker is a better day. */
function Mood({ r }: { r: Recap }) {
  const t = useTheme();
  if (!r.moodDays && r.sleepAvg === null) return null;
  const lead = (new Date(`${r.from}T12:00:00`).getDay() + 6) % 7;
  const cells = [...Array.from({ length: lead }, () => undefined), ...r.moods];
  while (cells.length % 7) cells.push(undefined);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const diff = r.moodAvg !== null && r.moodBefore !== null ? r.moodAvg - r.moodBefore : null;
  const last = fmtMonth(addMonths(r.month, -1), r.to);
  return (
    <Section label="Mood" gap={10} meta={r.moodDays ? `${r.moodDays} of ${r.days} days rated` : undefined}>
      {r.moodDays ? (
        <View style={{ gap: 6, maxWidth: 320 }} accessibilityLabel={`Mood calendar: ${r.moodDays} days rated`}>
          {weeks.map((w, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {w.map((m, j) => (
                <View key={j} style={{ width: 26, height: 26, borderRadius: 13, borderWidth: m === null ? 1 : 0, borderColor: t.field,
                  backgroundColor: m ? t.ink : 'transparent', opacity: m === undefined ? 0 : m ? 0.2 + 0.16 * m : 1 }} />
              ))}
            </View>
          ))}
        </View>
      ) : null}
      <Muted>{[
        diff === null ? null : Math.abs(diff) < 0.2 ? `About the same as ${last}` : `${diff > 0 ? 'Brighter' : 'Heavier'} than ${last}`,
        r.feelings.length ? `You felt ${r.feelings.join(', ').toLowerCase()} most` : null,
        r.sleepAvg !== null ? `Slept ${fmtSleep(r.sleepAvg)} a night` : null,
      ].filter(Boolean).join(' · ')}</Muted>
    </Section>
  );
}

function Done({ r }: { r: Recap }) {
  const x = r.done;
  const lines = [
    x.tasks ? `${x.tasks} ${x.tasks === 1 ? 'task' : 'tasks'} finished` : null,
    x.steps ? `${x.steps} goal ${x.steps === 1 ? 'step' : 'steps'} taken` : null,
    ...x.goals.map((g) => `Goal reached: ${g}`),
    x.focusMins ? `${fmtMins(x.focusMins)} of focus` : null,
    x.journalDays ? `${x.journalDays} ${x.journalDays === 1 ? 'day' : 'days'} with something written down` : null,
    ...x.books.map((b) => `Finished: ${b}`),
    x.caughtUp ? `Caught up with ${x.caughtUp} ${x.caughtUp === 1 ? 'person' : 'people'}` : null,
  ].filter((v): v is string => !!v);
  if (!lines.length) return null;
  return (
    <Section label="What you did" gap={6}>
      {lines.map((l, i) => <T key={`${i}${l}`} v="body">{l}</T>)}
    </Section>
  );
}

/** Your own words: the wins you noted, and what bugged you. */
function Words({ r }: { r: Recap }) {
  return (
    <>
      <List label="Your wins" items={r.wins} />
      <List label="What bugged you" items={r.bugs} />
    </>
  );
}
function List({ label, items }: { label: string; items: { date: string; text: string }[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <Section label={label} gap={10}>
      {(all ? items : items.slice(0, WORDS_SHOWN)).map((x, i) => (
        <View key={i} style={{ gap: 2 }}>
          <T v="meta" c="mute">{fmtDay(x.date)}</T>
          <T v="body">{x.text}</T>
        </View>
      ))}
      {items.length > WORDS_SHOWN ? <Row><Btn small kind="quiet" label={all ? 'Show fewer' : `Show all ${items.length}`} onPress={() => { tick(); setAll(!all); }} /></Row> : null}
    </Section>
  );
}

function Bar({ label, value, text, color }: { label: string; value: number; text: string; color: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${label}: ${text}`}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small" numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
        <T v="meta" c="mute">{text}</T>
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: t.lineSoft, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(1, value) * 100}%`, height: '100%', backgroundColor: color, borderRadius: 4 }} />
      </View>
    </View>
  );
}
