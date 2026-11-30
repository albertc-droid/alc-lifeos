import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { addDays, fmtLong, weekStart } from '@/lib/dates';
import {
  checkInWritten, entryText, groupDays, journalStreak, KIND_LABEL, pickQuote, type Day,
} from '@/lib/journal';
import { MOODS } from '@/lib/labels';
import { weekStats } from '@/lib/stats';
import { selectEntries, selectGoals, selectHabits, selectTasks, useStore } from '@/lib/store';
import type { Entry, EntryKind } from '@/lib/types';
import { useJournalDay } from '@/lib/useJournalDay';
import { font, useTheme, useWide } from '@/theme';

const PAGE_DAYS = 14;

const openEntry = (params: Record<string, string>) => router.push({ pathname: '/entry', params });

/** Journal: daily quote, write buttons (free / morning / evening), weekly review, then the timeline. */
export default function JournalTab() {
  const wide = useWide();
  const { day } = useJournalDay();
  const entries = useStore(useShallow(selectEntries));
  const journalMap = useStore((s) => s.journal);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE_DAYS);

  const checkIns = useMemo(() => Object.values(journalMap).filter((j) => !j.deleted), [journalMap]);
  const days = useMemo(() => groupDays(entries, checkIns, q), [entries, checkIns, q]);
  const allDays = useMemo(() => {
    const set = new Set(entries.filter((e) => entryText(e).trim()).map((e) => e.date));
    checkIns.filter(checkInWritten).forEach((j) => set.add(j.date));
    return set;
  }, [entries, checkIns]);
  const streak = journalStreak(allDays, day);
  const count = entries.filter((e) => entryText(e).trim()).length;
  const sub = [streak ? `${streak}-day streak` : 'Start a streak today', `${count} ${count === 1 ? 'entry' : 'entries'}`].join(' · ');

  const side = (
    <>
      <QuoteCard date={day} />
      <WeekCard date={day} />
    </>
  );

  return (
    <Screen eyebrow="Write it down" title="Journal" sub={sub} aside={wide ? side : undefined}>
      <WriteButtons day={day} entries={entries} />
      {!wide ? side : null}
      <Section label="Entries" gap={14}>
        <Field value={q} onChangeText={(v) => { setQ(v); setShown(PAGE_DAYS); }} placeholder="Search your journal" accessibilityLabel="Search your journal" />
        {days.length ? days.slice(0, shown).map((d) => <DayGroup key={d.date} d={d} today={day} />)
          : <Empty text={q ? 'Nothing matches that.' : 'Nothing here yet. Tap Write, or try the morning or evening guide. Your daily check-ins from Today show up here too.'} />}
        {days.length > shown ? <Btn kind="ghost" label="Show older" onPress={() => setShown((n) => n + PAGE_DAYS)} /> : null}
      </Section>
    </Screen>
  );
}

function WriteButtons({ day, entries }: { day: string; entries: Entry[] }) {
  const { suggested } = useJournalDay();
  const small = !useWide(); // three across on a phone
  const todays = (k: EntryKind) => entries.find((e) => e.date === day && e.kind === k);
  const guide = (k: 'morning' | 'evening', label: string, icon: 'sunny-outline' | 'moon-outline') => {
    const done = todays(k);
    return (
      <Btn key={k} small={small} kind={suggested === k ? 'primary' : 'ghost'} icon={done ? 'checkmark' : icon} label={label}
        a11y={done ? `${label}, done today. Open it` : `${label} guide`}
        onPress={() => openEntry(done ? { id: done.id } : { kind: k, date: day })} />
    );
  };
  return (
    <Row wrap style={{ gap: small ? 8 : 10 }}>
      <Btn small={small} kind={suggested === 'free' ? 'primary' : 'ghost'} icon="create-outline" label="Write" a11y="Write a new entry"
        onPress={() => openEntry({ kind: 'free', date: day })} />
      {guide('morning', 'Morning', 'sunny-outline')}
      {guide('evening', 'Evening', 'moon-outline')}
    </Row>
  );
}

function QuoteCard({ date }: { date: string }) {
  const t = useTheme();
  const [offset, setOffset] = useState(0);
  const quote = pickQuote(date, offset);
  return (
    <Section label="Today’s quote" gap={10}>
      <View style={{ borderLeftWidth: 2, borderColor: t.ember, paddingLeft: 16, gap: 8 }}>
        <T v="quote" selectable>“{quote.text}”</T>
        <T v="meta" c="mute">{quote.by}</T>
      </View>
      <Row>
        <Btn small kind="ghost" icon="create-outline" label="Reflect on it"
          onPress={() => openEntry({ kind: 'quote', date, quote: quote.text, by: quote.by })} />
        <Btn small kind="quiet" icon="refresh" label="Another" onPress={() => setOffset((o) => o + 1)} />
      </Row>
    </Section>
  );
}

function WeekCard({ date }: { date: string }) {
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const goals = useStore(useShallow(selectGoals));
  const journalMap = useStore((s) => s.journal);
  const week = weekStart(date);
  const review = useStore((s) => s.reviews[week]);
  const st = weekStats({ tasks, habits, journal: Object.values(journalMap).filter((j) => !j.deleted), goals }, week, date);
  const bits = [
    `${st.tasksDone} ${st.tasksDone === 1 ? 'task' : 'tasks'} done`,
    st.habitRate === null ? null : `habits ${Math.round(st.habitRate * 100)}%`,
    st.avgMood === null ? null : `mood ${MOODS[Math.round(st.avgMood) - 1].toLowerCase()}`,
  ].filter(Boolean).join(' · ');
  const reflected = !!(review?.wins || review?.friction || review?.focus);
  const isSunday = addDays(week, 6) === date;
  return (
    <Section label="Weekly review" meta={reflected ? 'Reflected ✓' : isSunday ? 'It’s Sunday' : undefined} gap={8}>
      <Muted>This week so far: {bits}.</Muted>
      <View style={{ alignItems: 'flex-start' }}>
        <Btn small kind={isSunday && !reflected ? 'primary' : 'ghost'} icon="compass-outline" label="Open weekly review" onPress={() => router.push('/review')} />
      </View>
    </Section>
  );
}

function DayGroup({ d, today }: { d: Day; today: string }) {
  const t = useTheme();
  const label = d.date === today ? 'Today' : d.date === addDays(today, -1) ? 'Yesterday' : fmtLong(d.date);
  const c = d.checkIn;
  const lines = c ? [c.win ? `Win: ${c.win}` : null, c.grateful ? `Grateful: ${c.grateful}` : null].filter(Boolean) as string[] : [];
  return (
    <View style={{ gap: 6, paddingTop: 6 }}>
      <Row style={{ justifyContent: 'space-between', borderBottomWidth: 1, borderColor: t.line, paddingBottom: 6 }}>
        <T v="smallSemi" accessibilityRole="header">{label}</T>
        {c?.mood ? <T v="meta" c="mute">Mood: {MOODS[c.mood - 1]}</T> : null}
      </Row>
      {lines.length ? (
        <View style={{ paddingVertical: 4, gap: 2 }}>
          <T v="meta" c="faint">Check-in</T>
          {lines.map((l) => <Muted key={l}>{l}</Muted>)}
        </View>
      ) : null}
      {d.entries.map((e) => <EntryRow key={e.id} e={e} />)}
    </View>
  );
}

function EntryRow({ e }: { e: Entry }) {
  const t = useTheme();
  const time = new Date(e.createdAt);
  const hhmm = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  const preview = entryText(e);
  return (
    <Pressable onPress={() => openEntry({ id: e.id })} accessibilityRole="button"
      accessibilityLabel={`${KIND_LABEL[e.kind]}, ${hhmm}: ${preview.slice(0, 80)}`}
      style={({ pressed }) => ({ paddingVertical: 10, paddingHorizontal: 10, marginHorizontal: -10, borderRadius: 10, gap: 4, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <T v="meta" c="mute">{KIND_LABEL[e.kind]} · {hhmm}</T>
      {e.kind === 'quote' && e.quote ? <T v="small" c="mute" numberOfLines={1} style={{ fontFamily: font.serifItalic }}>“{e.quote.text}”</T> : null}
      <T v="body" numberOfLines={3}>{preview}</T>
    </Pressable>
  );
}
