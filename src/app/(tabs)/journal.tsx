import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { PhotoThumb } from '@/components/Brain';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Empty, Field, Muted, Row, Screen, Section, T, Tag } from '@/components/ui';
import { addDays, dayInitial, fmtDay, fmtLong, toDate, weekStart } from '@/lib/dates';
import {
  checkInWritten, entryText, groupDays, isEmptyEntry, journalStreak, KIND_LABEL, memoryDay, pickQuote, promptCards, SLEEP, themeToday, weekDays, type Day,
} from '@/lib/journal';
import { MOODS } from '@/lib/labels';
import { weekStats } from '@/lib/stats';
import { selectAreas, selectEntries, selectGoals, selectHabits, selectTasks, useStore } from '@/lib/store';
import type { Area, Entry, EntryKind, Journal } from '@/lib/types';
import { useJournalDay } from '@/lib/useJournalDay';
import { font, radius, useTheme, useWide } from '@/theme';
import { KeyBadge, badgeKey } from '@/components/Shortcuts';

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
  const [picked, setPicked] = useState<string | null>(null);

  const checkIns = useMemo(() => Object.values(journalMap).filter((j) => !j.deleted), [journalMap]);
  const days = useMemo(() => groupDays(entries, checkIns, q), [entries, checkIns, q]);
  const allDays = useMemo(() => {
    const set = new Set(entries.filter((e) => !isEmptyEntry(e)).map((e) => e.date));
    checkIns.filter(checkInWritten).forEach((j) => set.add(j.date));
    return set;
  }, [entries, checkIns]);
  const streak = journalStreak(allDays, day);
  const count = entries.filter((e) => !isEmptyEntry(e)).length;
  const memory = memoryDay(allDays, day);
  const shownDays = picked ? days.filter((d) => d.date === picked) : days;
  const sub = [streak ? `${streak}-day streak` : 'Start a streak today', `${count} ${count === 1 ? 'entry' : 'entries'}`].join(' · ');

  const side = (
    <>
      <QuoteCard date={day} />
      <WeekCard date={day} />
    </>
  );

  return (
    <Screen eyebrow="Write it down" title="Journal" sub={sub} aside={wide ? side : undefined}>
      <WeekStrip today={day} written={allDays} picked={picked} onPick={(d) => setPicked((p) => (p === d ? null : d))} />
      <WriteButtons day={day} entries={entries} />
      {memory ? <MemoryCard memory={memory} day={days.find((d) => d.date === memory.date)} onOpen={() => setPicked(memory.date)} /> : null}
      <ThemeCard day={day} entries={entries} />
      <PromptCards day={day} entries={entries} />
      {!wide ? side : null}
      <Section label="Entries" gap={14}>
        <KeyBadge k={badgeKey('search')} at="inside"><Field value={q} onChangeText={(v) => { setQ(v); setShown(PAGE_DAYS); }} placeholder="Search your journal" accessibilityLabel="Search your journal" /></KeyBadge>
        {picked ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small" c="mute">Showing {fmtLong(picked)}</T>
            <Btn small kind="quiet" label="Show all" onPress={() => setPicked(null)} />
          </Row>
        ) : null}
        {shownDays.length ? shownDays.slice(0, shown).map((d) => <DayGroup key={d.date} d={d} today={day} />)
          : <Empty text={q ? 'Nothing matches that.' : picked ? 'Nothing written that day.' : 'Nothing here yet. Tap Write, or try the morning or evening guide. Your daily check-ins from Today show up here too.'} />}
        {shownDays.length > shown ? <Btn kind="ghost" label="Show older" onPress={() => setShown((n) => n + PAGE_DAYS)} /> : null}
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
      <KeyBadge k={badgeKey('entry')}>
        <Btn small={small} kind={suggested === 'free' ? 'primary' : 'ghost'} icon="create-outline" label="Write" a11y="Write a new entry"
          onPress={() => openEntry({ kind: 'free', date: day })} />
      </KeyBadge>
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
      <Row wrap>
        <Btn small kind={isSunday && !reflected ? 'primary' : 'ghost'} icon="compass-outline" label="Open weekly review" onPress={() => router.push('/review')} />
        <Btn small kind="ghost" icon="analytics-outline" label="Insights" a11y="See insights" onPress={() => router.push('/insights')} />
      </Row>
    </Section>
  );
}

/** This week's theme (like Stoic): one question a day, Monday = day 1. */
function ThemeCard({ day, entries }: { day: string; entries: Entry[] }) {
  const t = useTheme();
  const { theme, day: n, question } = themeToday(weekStart(day), day);
  const done = entries.find((e) => e.date === day && e.prompt === question && !isEmptyEntry(e));
  return (
    <Section label="Weekly theme" meta={`Day ${n} of 7`} gap={10}>
      <View style={[cardStyle(t), { gap: 10, alignItems: 'center', paddingVertical: 22 }]}>
        <T v="title" style={{ textAlign: 'center' }}>{theme.name}</T>
        <T v="body" c="ink2" style={{ textAlign: 'center', maxWidth: 420 }}>{question}</T>
        <Btn small kind={done ? 'quiet' : 'ghost'} icon={done ? 'checkmark' : 'create-outline'} label={done ? 'Reflected' : 'Reflect'}
          a11y={done ? 'Open your reflection' : `Reflect: ${question}`}
          onPress={() => openEntry(done ? { id: done.id } : { kind: 'free', date: day, prompt: question, title: `${theme.name} · Day ${n}` })} />
      </View>
    </Section>
  );
}

/** Two single-question cards a day, swipe sideways on a phone. */
function PromptCards({ day, entries }: { day: string; entries: Entry[] }) {
  const t = useTheme();
  const wide = useWide();
  const cards = promptCards(day);
  const body = cards.map((q) => {
    const done = entries.find((e) => e.date === day && e.prompt === q && !isEmptyEntry(e));
    return (
      <View key={q} style={[cardStyle(t), { width: wide ? undefined : 260, flex: wide ? 1 : undefined, gap: 12, alignItems: 'center', paddingVertical: 20 }]}>
        <Ionicons name="bulb-outline" size={22} color={t.ember} />
        <T v="quote" style={{ textAlign: 'center', fontSize: 18, lineHeight: 24, flexGrow: 1 }}>{q}</T>
        <Btn small kind={done ? 'quiet' : 'ghost'} icon={done ? 'checkmark' : undefined} label={done ? 'Written' : 'Write it out'}
          a11y={done ? `Open what you wrote: ${q}` : `Write it out: ${q}`}
          onPress={() => openEntry(done ? { id: done.id } : { kind: 'free', date: day, prompt: q })} />
      </View>
    );
  });
  return (
    <Section label="Prompts for today" gap={10}>
      {wide ? <Row style={{ alignItems: 'stretch', gap: 12 }}>{body}</Row> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 22 }} style={{ marginRight: -22 }}>
          {body}
        </ScrollView>
      )}
    </Section>
  );
}

/** Mon–Sun of this week: dot on days with writing, today ringed, tap a day to show just that day. */
function WeekStrip({ today, written, picked, onPick }: { today: string; written: Set<string>; picked: string | null; onPick: (d: string) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel="This week" style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -8 }}>
      {weekDays(weekStart(today)).map((d) => {
        const on = picked === d;
        const isToday = d === today;
        const future = d > today;
        return (
          <Pressable key={d} onPress={() => onPick(d)} disabled={future} accessibilityRole="tab" aria-selected={on}
            accessibilityLabel={`${fmtLong(d)}${written.has(d) ? ', written' : ''}`}
            style={{ alignItems: 'center', gap: 4, width: 40, opacity: future ? 0.35 : 1 }}>
            <T v="meta" c="mute">{dayInitial(d)}</T>
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
              backgroundColor: on ? t.ink : 'transparent', borderWidth: isToday && !on ? 1 : 0, borderColor: t.ink }}>
              <T v="smallSemi" style={{ color: on ? t.onInk : t.ink }}>{toDate(d).getDate()}</T>
            </View>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: written.has(d) ? t.ember : 'transparent' }} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** "On this day": something you wrote a year / six months / a month / a week ago. */
function MemoryCard({ memory, day, onOpen }: { memory: { date: string; label: string }; day?: Day; onOpen: () => void }) {
  const t = useTheme();
  const first = day?.entries.find((e) => entryText(e).trim());
  const preview = first ? entryText(first) : day?.checkIn?.win ?? day?.checkIn?.grateful ?? '';
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Memory: ${memory.label}. Show that day`}
      style={({ pressed }) => [cardStyle(t), { gap: 6, opacity: pressed ? 0.85 : 1 }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label" c="mute">Memory</T>
        <T v="meta" c="mute">{fmtDay(memory.date)}</T>
      </Row>
      <T v="title" style={{ fontSize: 20, lineHeight: 26 }}>{memory.label}</T>
      {preview ? <T v="small" c="ink2" numberOfLines={2}>{preview}</T> : null}
    </Pressable>
  );
}

function DayGroup({ d, today }: { d: Day; today: string }) {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const label = d.date === today ? 'Today' : d.date === addDays(today, -1) ? 'Yesterday' : fmtLong(d.date);
  return (
    <View style={{ gap: 10, paddingTop: 6 }}>
      <T v="smallSemi" c="mute" accessibilityRole="header" style={{ borderBottomWidth: 1, borderColor: t.line, paddingBottom: 6 }}>{label}</T>
      {d.entries.map((e) => <EntryCard key={e.id} e={e} areas={areas} />)}
      {d.checkIn ? <CheckInCard j={d.checkIn} /> : null}
    </View>
  );
}

const hhmm = (ms: number) => {
  const time = new Date(ms);
  return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
};

/** A timeline entry as a card (like Stoic's history): title and time, the question, your words, the tags. */
function EntryCard({ e, areas }: { e: Entry; areas: Area[] }) {
  const t = useTheme();
  const qa = e.answers?.find((x) => x.a.trim());
  const question = qa?.q ?? (e.kind === 'free' ? e.prompt : e.kind === 'quote' ? e.quote?.text : null);
  const words = qa ? qa.a : e.body ?? '';
  const more = (e.answers?.filter((x) => x.a.trim()).length ?? 0) - 1;
  const focus = (e.focus ?? []).map((id) => areas.find((a) => a.id === id)).filter(Boolean) as Area[];
  const tags = !!(e.sleep || focus.length || e.feelings?.length);
  return (
    <Pressable onPress={() => openEntry({ id: e.id })} accessibilityRole="button"
      accessibilityLabel={`${e.title ?? KIND_LABEL[e.kind]}, ${hhmm(e.createdAt)}: ${entryText(e).slice(0, 80) || (e.feelings ?? []).join(', ')}`}
      style={({ pressed }) => [cardStyle(t), { gap: 6, opacity: pressed ? 0.85 : 1 }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="bodyMedium" style={{ flexShrink: 1 }} numberOfLines={1}>{e.title ?? KIND_LABEL[e.kind]}</T>
        <T v="meta" c="mute">{hhmm(e.createdAt)}</T>
      </Row>
      {question ? (
        <T v="small" c="mute" numberOfLines={e.kind === 'quote' ? 1 : 2} style={e.kind === 'quote' ? { fontFamily: font.serifItalic } : undefined}>
          {e.kind === 'quote' ? `“${question}”` : question}
        </T>
      ) : null}
      {words.trim() ? <T v="body" numberOfLines={3}>{words}</T> : null}
      {more > 0 ? <T v="meta" c="faint">+{more} more {more === 1 ? 'answer' : 'answers'}</T> : null}
      {e.media?.length ? (
        <Row wrap style={{ gap: 6, marginTop: 2 }}>
          {e.media.filter((m) => m.kind === 'photo').slice(0, 4).map((m) => <PhotoThumb key={m.id} m={m} size={54} />)}
          {e.media.some((m) => m.kind === 'voice') ? <Tag label={`🎙 ${e.media.filter((m) => m.kind === 'voice').length} voice note${e.media.filter((m) => m.kind === 'voice').length === 1 ? '' : 's'}`} /> : null}
        </Row>
      ) : null}
      {tags ? (
        <Row wrap style={{ gap: 6, marginTop: 4 }}>
          {e.sleep ? <Tag label={SLEEP[e.sleep - 1]} /> : null}
          {focus.map((a) => <Tag key={a.id} label={a.name} color={a.color} />)}
          {(e.feelings ?? []).map((f) => <Tag key={f} label={f} />)}
        </Row>
      ) : null}
    </Pressable>
  );
}

/** The day's check-in from Today, as a card in the timeline. */
function CheckInCard({ j }: { j: Journal }) {
  const t = useTheme();
  return (
    <View style={[cardStyle(t), { gap: 6 }]}>
      <T v="bodyMedium">Check-in</T>
      {j.win ? <T v="small" c="ink2">Win: {j.win}</T> : null}
      {j.grateful ? <T v="small" c="ink2">Grateful: {j.grateful}</T> : null}
      {j.mood ? <Row style={{ marginTop: 4 }}><Tag label={`Mood: ${MOODS[j.mood - 1]}`} /></Row> : null}
    </View>
  );
}

const cardStyle = (t: ReturnType<typeof useTheme>) => ({
  backgroundColor: t.block, borderRadius: radius.l, padding: 14, borderWidth: t.dark ? 1 : 0, borderColor: t.line,
});
