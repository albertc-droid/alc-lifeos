import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { MediaStrip } from '@/components/Brain';
import { HideAmounts, useMoneyFmt } from '@/components/Money';
import { Rise } from '@/components/Press';
import { Btn, Chip, Empty, Field, Muted, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { addDays, isValidYmd } from '@/lib/dates';
import { parseDoneDate } from '@/lib/drift';
import { tap, tick } from '@/lib/haptics';
import { fmtAgo } from '@/lib/people';
import { today, useStore } from '@/lib/store';
import { dayPage, dayTitle, daysWithLife, echoes, feltLine, randomDay, type Tables } from '@/lib/timeMachine';
import { useTheme } from '@/theme';

/** The time machine (v1.81.0): one past day, everything from it. `date`: which; `random=1`: surprise me. */
export default function TimeMachine() {
  const t = useTheme();
  const d = today();
  const p = useLocalSearchParams<{ date?: string; random?: string }>();
  const s = useStore(useShallow((x) => ({ journal: x.journal, entries: x.entries, notes: x.notes, health: x.health, money: x.money, spends: x.spends, incomes: x.incomes, focus: x.focus, trips: x.trips, friction: x.friction,
    people: x.people, goals: x.goals, tasks: x.tasks, reads: x.reads, drift: x.drift, decisions: x.decisions, habits: x.habits, blocks: x.blocks })));
  const tables = s as Tables;
  const days = useMemo(() => daysWithLife(tables, d), [s, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState<string>(() => (p.date && isValidYmd(p.date) && p.date <= d ? p.date : (p.random ? randomDay(days, d, String(Date.now())) : null) ?? days.filter((x) => x < d).at(-1) ?? addDays(d, -1)));
  const asked = useRef(p.date);
  useEffect(() => { if (p.date && p.date !== asked.current && isValidYmd(p.date) && p.date <= d) { asked.current = p.date; setAt(p.date); } }, [p.date, d]);
  const [typed, setTyped] = useState('');
  const page = useMemo(() => dayPage(tables, at), [s, at]); // eslint-disable-line react-hooks/exhaustive-deps
  const { f } = useMoneyFmt();
  const go = (x: string | null | undefined) => { if (x) { tick(); setTyped(''); setAt(x); } };
  const before = days.filter((x) => x < at).at(-1);
  const after = days.find((x) => x > at);
  const back = echoes(days, d);
  const want = typed.trim() ? (isValidYmd(typed.trim()) ? typed.trim() : parseDoneDate(typed, d)) : null;
  const felt = feltLine(page);

  return (
    <Screen eyebrow="Time machine" title={dayTitle(at, d)} back topOn={at} right={<HideAmounts />} sub={[fmtAgo(at, d), felt].filter(Boolean).join(' · ')}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Btn small kind="ghost" label="Earlier" icon="chevron-back" disabled={!before} onPress={() => go(before)} />
        <Btn small label="Surprise me" icon="shuffle-outline" disabled={!randomDay(days, d, 'x', at)} onPress={() => { tap(); go(randomDay(days, d, `${Date.now()}`, at)); }} />
        <Btn small kind="ghost" label="Later" icon="chevron-forward" disabled={!after} onPress={() => go(after)} />
      </Row>

      <Rise key={at} style={{ gap: 24 }}>
        {page.media.length ? <MediaStrip media={page.media} size={104} /> : null}
        {page.sections.map((x) => (
          <Section key={x.id} label={x.label} meta={x.id === 'money' && page.spent ? `${f(page.spent)} spent` : undefined} gap={0}>
            {x.id === 'habits' ? <Row wrap style={{ gap: 6 }}>{x.lines.map((l, i) => <View key={i} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: t.block }}><T v="small">{`✓ ${l.text}`}</T></View>)}</Row>
              : x.lines.map((l, i) => {
                const body = (
                  <>
                    <Ionicons name={x.icon as IconName} size={16} color={t.faint} style={{ marginTop: 3 }} />
                    <View style={{ flex: 1, gap: 1 }}>
                      <T v="body">{l.text}</T>
                      {l.sub ? <T v="meta" c="mute">{l.sub}</T> : null}
                    </View>
                    {l.amount !== undefined ? <T v="body" c="ink2">{f(l.amount)}</T> : null}
                  </>
                );
                const style = { flexDirection: 'row' as const, gap: 10, paddingVertical: 9, borderBottomWidth: i === x.lines.length - 1 ? 0 : 1, borderBottomColor: t.lineSoft };
                return l.path ? (
                  <Pressable key={i} onPress={() => router.push(l.path as Href)} accessibilityRole="button" accessibilityLabel={`Open: ${l.text}`} style={({ pressed }) => [style, { opacity: pressed ? 0.6 : 1 }]}>{body}</Pressable>
                ) : <View key={i} style={style}>{body}</View>;
              })}
          </Section>
        ))}
        {page.empty ? <Empty text="A quiet day. Nothing was written down, which doesn’t mean nothing happened." /> : null}
      </Rise>

      <Section label="Set the dial" gap={10}>
        {back.length ? <Row wrap style={{ gap: 6 }}>{back.map((b) => <Chip key={b.date} label={b.label} active={b.date === at} onPress={() => go(b.date)} />)}</Row> : null}
        <Row>
          <View style={{ flex: 1 }}><Field value={typed} onChangeText={setTyped} onSubmitEditing={() => go(want)} returnKeyType="go" autoCapitalize="none" placeholder="3 Dec, last Monday, 2026-12-08" accessibilityLabel="Which day" /></View>
          <Btn label="Go" onPress={() => go(want)} disabled={!want || want > d} />
        </Row>
        {typed.trim() && !want ? <Muted>Try “3 Dec” or “monday”.</Muted> : null}
        <Muted>{days.length ? `${days.length} days of you in here.` : 'Empty for now. Every day you use Buddy adds one.'}</Muted>
      </Section>
    </Screen>
  );
}
