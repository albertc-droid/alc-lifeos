// Histories: the list with its search pill, or the month calendar; the pill at the bottom sums it up.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { tick } from '@/lib/haptics';
import { addMonths, budgetStatus, byDay, calendarRows, dayTotals, fmtMonth, monthOf, searchSpends } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { selectSpends, useStore } from '@/lib/store';
import type { Spend } from '@/lib/types';
import type { IconName } from '../ui';
import { Card, Circle, M, shadow, useInk } from './kit';
import { filled } from './colors';

export type HistoryView = 'list' | 'calendar';
const PAGE_SIZE = 60;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "26 Nov 2026" */
export const longDay = (date: string) => `${Number(date.slice(8, 10))} ${SHORT[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

export function History({ d, view, onView }: { d: string; view: HistoryView; onView: (v: HistoryView) => void }) {
  const k = useInk();
  const toggle = (v: HistoryView, icon: IconName, label: string) => (
    <Pressable onPress={() => { smooth(); onView(v); }} accessibilityRole="radio" aria-checked={view === v} accessibilityLabel={label}
      style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? k.soft : 'transparent' }}>
      <Ionicons name={icon} size={20} color={view === v ? k.ink : k.sub} />
    </Pressable>
  );
  return (
    <View style={{ gap: 18 }}>
      <View accessibilityRole="radiogroup" style={[{ alignSelf: 'flex-end', flexDirection: 'row', gap: 6, padding: 4, borderRadius: 28, backgroundColor: k.card, borderWidth: 1, borderColor: k.line }, shadow(k.dark)]}>
        {toggle('list', 'list', 'List')}
        {toggle('calendar', 'calendar', 'Calendar')}
      </View>
      <M s={36} w={700} header>Histories</M>
      {view === 'list' ? <List /> : <Calendar d={d} />}
    </View>
  );
}

function SpendLine({ s }: { s: Spend }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const [open, setOpen] = useState(false);
  const cat = m.categories.find((c) => c.id === s.categoryId) ?? m.categories.find((c) => c.id === 'other');
  const amount = `-${f(s.amount)}`;
  return (
    <View>
      <Pressable onPress={() => { tick(); smooth(false); setOpen((v) => !v); }} accessibilityRole="button" accessibilityLabel={`${cat?.name ?? 'Other'}${s.note ? `, ${s.note}` : ''}, ${f(s.amount)}`} aria-expanded={open}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 74, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: k.soft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={filled(cat?.icon as IconName)} size={22} color={k.ink} />
        </View>
        <View style={{ flex: 1 }}>
          {s.billId ? <M s={11} c={k.grey}>Bill</M> : null}
          <M s={15} w={700} lines={1}>{cat?.name ?? 'Other'}</M>
          {s.note ? <M s={13} c={k.sub} lines={1}>{s.note}</M> : null}
        </View>
        <M s={15} w={700}>{amount}</M>
      </Pressable>
      {open ? (
        <Pressable onPress={() => { smooth(); useStore.getState().remove('spends', s.id); }} accessibilityRole="button" accessibilityLabel={`Remove ${f(s.amount)} ${s.note ?? ''}`.trim()}
          style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: k.soft, marginBottom: 6 }}>
          <Ionicons name="trash-outline" size={15} color={k.rust} />
          <M s={13} w={600} c={k.rust}>Delete</M>
        </Pressable>
      ) : null}
    </View>
  );
}

function Days({ spends }: { spends: Spend[] }) {
  const k = useInk();
  return (
    <>
      {byDay(spends).map((g) => (
        <View key={g.date} style={{ gap: 4 }}>
          <M s={13} w={700} c={k.sub} style={{ paddingHorizontal: 4 }}>{longDay(g.date)}</M>
          {g.spends.map((s) => <SpendLine key={s.id} s={s} />)}
        </View>
      ))}
    </>
  );
}

function List() {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const spends = useStore(useShallow(selectSpends));
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [filters, setFilters] = useState(false);
  const [count, setCount] = useState(PAGE_SIZE);
  const found = searchSpends(spends, m.categories, q).filter((s) => !cat || s.categoryId === cat);
  const total = found.reduce((a, s) => a + s.amount, 0);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, height: 58, borderRadius: 29, paddingHorizontal: 20, backgroundColor: k.card, borderWidth: 1, borderColor: k.line }, shadow(k.dark)]}>
          <Ionicons name="search" size={20} color={k.ink} />
          <TextInput value={q} onChangeText={(v) => { setQ(v); setCount(PAGE_SIZE); }} placeholder="Search transactions..." placeholderTextColor={k.grey}
            accessibilityLabel="Search transactions" autoCorrect={false} returnKeyType="search"
            style={{ flex: 1, fontFamily: 'Figtree_500Medium', fontSize: 15, color: k.ink, height: 50 }} />
        </View>
        <Circle size={58} icon="options-outline" label="Filter by category" filled={!!cat} onPress={() => { smooth(false); setFilters((v) => !v); }} />
      </View>
      {filters ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {m.categories.map((c) => (
            <Pressable key={c.id} onPress={() => { tick(); setCat(cat === c.id ? null : c.id); }} accessibilityRole="button" aria-selected={cat === c.id} accessibilityLabel={c.name}
              style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: cat === c.id ? k.pill : k.soft }}>
              <M s={13} w={600} c={cat === c.id ? k.onPill : k.ink}>{c.name}</M>
            </Pressable>
          ))}
        </View>
      ) : null}
      {q.trim() || cat ? <M s={13} c={k.sub}>{found.length ? `${found.length} ${found.length === 1 ? 'spend' : 'spends'} · ${f(total)}` : 'No spend matches that.'}</M> : null}
      {spends.length ? <Days spends={found.slice(0, count)} /> : <M s={14} c={k.sub}>Nothing logged yet.</M>}
      {found.length > count ? (
        <Pressable onPress={() => setCount(count + PAGE_SIZE)} accessibilityRole="button" style={{ alignSelf: 'center', padding: 12 }}><M s={14} w={700}>Show more</M></Pressable>
      ) : null}
    </>
  );
}

function Calendar({ d }: { d: string }) {
  const k = useInk();
  const spends = useStore(useShallow(selectSpends));
  const { short, f } = useMoneyFmt();
  const [month, setMonth] = useState(monthOf(d));
  const [day, setDay] = useState<string | null>(null);
  const totals = dayTotals(spends, month);
  const move = (n: number) => { smooth(); setMonth(addMonths(month, n)); setDay(null); };
  const picked = day ? spends.filter((s) => s.date === day) : [];
  return (
    <>
      <Card style={{ paddingHorizontal: 10, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
          <Circle icon="chevron-back" label="Previous month" size={44} onPress={() => move(-1)} />
          <M s={20} w={700} header style={{ flex: 1, textAlign: 'center' }}>{fmtMonth(month)}</M>
          <View style={{ width: 44, opacity: month < monthOf(d) ? 1 : 0.3 }}>
            <Circle icon="chevron-forward" label="Next month" size={44} onPress={() => { if (month < monthOf(d)) move(1); }} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', paddingTop: 6 }}>
          {WEEKDAYS.map((w, i) => <M key={i} s={12} w={700} c={k.grey} style={{ flex: 1, textAlign: 'center' }}>{w}</M>)}
        </View>
        {calendarRows(month).map((row, i) => (
          <View key={i} style={{ flexDirection: 'row' }}>
            {row.map((date, j) => {
              if (!date) return <View key={j} style={{ flex: 1 }} />;
              const spent = totals[date] ?? 0;
              return (
                <Pressable key={date} onPress={() => { tick(); setDay(date); }} accessibilityRole="button" aria-selected={day === date}
                  accessibilityLabel={`${longDay(date)}, ${spent ? `${f(spent)} spent` : 'nothing spent'}`}
                  style={{ flex: 1, height: 62, alignItems: 'center', paddingTop: 4 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: date === d ? 1.5 : 0, borderColor: k.ink, backgroundColor: day === date ? k.soft : 'transparent' }}>
                    <M s={14} w={700}>{Number(date.slice(8, 10))}</M>
                  </View>
                  <M s={10.5} w={700} c={k.rust} lines={1}>{spent ? `-${short(spent)}` : ''}</M>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Ionicons name="finger-print-outline" size={15} color={k.grey} />
        <M s={13} c={k.grey}>Tap any date to inspect all transactions</M>
      </View>
      {day ? (picked.length ? <Days spends={picked} /> : <M s={14} c={k.sub} style={{ textAlign: 'center' }}>{`Nothing spent on ${longDay(day)}.`}</M>) : null}
    </>
  );
}

/** ↙ what's left of the budget · ↗ what's gone out this month. */
export function FlowPill({ d }: { d: string }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const spends = useStore(useShallow(selectSpends));
  const b = budgetStatus(m, spends, d);
  const bit = (color: string, icon: IconName, value: string, label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessible accessibilityLabel={`${label} ${value}`}>
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={15} color="#FFFFFF" />
      </View>
      <M s={13} w={700}>{value}</M>
    </View>
  );
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 14, height: 54, paddingHorizontal: 16, borderRadius: 27, backgroundColor: k.card, borderWidth: 1, borderColor: k.line }, shadow(k.dark)]}>
      {b.left !== null ? (
        <>
          {bit('#3E5A43', 'arrow-down', f(b.left), 'Left this month')}
          <View style={{ width: 1, height: 24, backgroundColor: k.line }} />
        </>
      ) : null}
      {bit('#A0503E', 'arrow-up', f(b.spent), 'Spent this month')}
    </View>
  );
}
