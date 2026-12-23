import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, SpendRow, useMoney, useMoneyFmt } from '@/components/Money';
import { MonthCharts } from '@/components/MoneyCharts';
import { Btn, Empty, Field, GlassIconButton, Muted, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { fmtDay } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { addMonths, byDay, calendarRows, dayTotals, fmtMonth, monthOf, searchSpends } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { selectSpends, today, useStore } from '@/lib/store';
import type { Spend } from '@/lib/types';
import { radius, useTheme } from '@/theme';

type View_ = 'calendar' | 'list';
const PAGE_SIZE = 60;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Every spend (v1.41.0): a calendar with each day's total and the month's charts, or a list you can search. */
export default function MoneyHistory() {
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<View_>(params.view === 'list' ? 'list' : 'calendar');
  const d = today();
  return (
    <Screen eyebrow="Money" title="History" back right={<HideAmounts />}>
      <Segmented label="History view" value={view} options={[{ value: 'calendar', label: 'Calendar' }, { value: 'list', label: 'List' }]}
        onChange={(v) => { smooth(false); setView(v); }} />
      {view === 'calendar' ? <Calendar d={d} /> : <List d={d} />}
    </Screen>
  );
}

function Calendar({ d }: { d: string }) {
  const t = useTheme();
  const spends = useStore(useShallow(selectSpends));
  const { f, short, hidden } = useMoneyFmt();
  const [month, setMonth] = useState(monthOf(d));
  const [day, setDay] = useState<string | null>(d);
  const totals = dayTotals(spends, month);
  const total = Object.values(totals).reduce((a, x) => a + x, 0);
  const top = Math.max(0, ...Object.values(totals));
  const picked = day && monthOf(day) === month ? spends.filter((s) => s.date === day) : [];
  const move = (n: number) => { smooth(); const next = addMonths(month, n); setMonth(next); setDay(next === monthOf(d) ? d : null); };

  return (
    <>
      <View style={{ gap: 10 }}>
        <Row>
          <GlassIconButton icon="chevron-back" label="Previous month" onPress={() => move(-1)} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T v="title" accessibilityRole="header">{fmtMonth(month, d)}</T>
            <Muted>{total ? `${f(total)} spent` : 'Nothing logged'}</Muted>
          </View>
          {month < monthOf(d)
            ? <GlassIconButton icon="chevron-forward" label="Next month" onPress={() => move(1)} />
            : <View style={{ width: 44 }} />}
        </Row>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((w, i) => <T key={i} v="meta" c="mute" style={{ flex: 1, textAlign: 'center' }}>{w}</T>)}
        </View>
        {calendarRows(month).map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 2 }}>
            {row.map((date, j) => {
              if (!date) return <View key={j} style={{ flex: 1 }} />;
              const spent = totals[date] ?? 0;
              const on = day === date;
              return (
                <Pressable key={date} onPress={() => { tick(); setDay(date); }} accessibilityRole="button" aria-selected={on}
                  accessibilityLabel={`${fmtDay(date)}, ${spent ? `${f(spent)} spent` : 'nothing spent'}`}
                  style={{ flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.m, borderWidth: 1.5,
                    borderColor: on ? t.ink : 'transparent', backgroundColor: date === d ? t.block : 'transparent' }}>
                  <T v={date === d ? 'smallSemi' : 'small'} c={date > d ? 'faint' : 'ink'}>{Number(date.slice(8, 10))}</T>
                  {/* The month's dearest day stands out. */}
                  <T v="nav" c={!hidden && spent && spent === top ? 'ember' : 'mute'} numberOfLines={1} style={{ minHeight: 12 }}>{spent ? short(spent) : ''}</T>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {day && monthOf(day) === month ? (
        <Section label={day === d ? 'Today' : fmtDay(day)} meta={picked.length ? f(totals[day] ?? 0) : undefined} gap={2}>
          {picked.length ? picked.map((s) => <SpendRow key={s.id} s={s} />) : <Empty text="Nothing spent." />}
        </Section>
      ) : <Muted>Tap a day to see what you spent.</Muted>}

      <MonthCharts key={month} month={month} />
    </>
  );
}

function List({ d }: { d: string }) {
  const m = useMoney();
  const spends = useStore(useShallow(selectSpends));
  const { f } = useMoneyFmt();
  const [q, setQ] = useState('');
  const [count, setCount] = useState(PAGE_SIZE);
  const found: Spend[] = searchSpends(spends, m.categories, q);
  const total = found.reduce((a, s) => a + s.amount, 0);

  return (
    <>
      <View style={{ gap: 6 }}>
        <Field value={q} onChangeText={(v) => { setQ(v); setCount(PAGE_SIZE); }} placeholder="Search: coffee, transport, 40k"
          accessibilityLabel="Search spends" autoCorrect={false} returnKeyType="search" />
        <Muted>{found.length ? `${found.length} ${found.length === 1 ? 'spend' : 'spends'} · ${f(total)}` : q.trim() ? 'No spend matches that.' : 'Nothing logged yet.'}</Muted>
      </View>
      {byDay(found.slice(0, count)).map((g) => (
        <Section key={g.date} label={g.date === d ? 'Today' : `${fmtDay(g.date)}${g.date.slice(0, 4) !== d.slice(0, 4) ? ` ${g.date.slice(0, 4)}` : ''}`}
          meta={f(found.reduce((a, s) => a + (s.date === g.date ? s.amount : 0), 0))} gap={2}>
          {g.spends.map((s) => <SpendRow key={s.id} s={s} />)}
        </Section>
      ))}
      {found.length > count ? <View style={{ alignItems: 'flex-start' }}><Btn small kind="ghost" label="Show more" onPress={() => setCount(count + PAGE_SIZE)} /></View> : null}
    </>
  );
}
