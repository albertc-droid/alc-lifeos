// Expense Analytics: the month's total, a striped week-by-week chart, and the ring of where it went.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { ClipPath, Defs, G, Line, Rect } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { catColor, filled } from '@/components/money/colors';
import { Card, Circle, M, Page, TopBar, useInk } from '@/components/money/kit';
import { TickRing } from '@/components/money/TickRing';
import type { IconName } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { addMonths, categoryShares, fmtMonth, monthOf, weekTotals, type WeekTotal } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { selectSpends, today, useStore } from '@/lib/store';

const BAR = 200;

export default function Analytics() {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const spends = useStore(useShallow(selectSpends));
  const d = today();
  const [month, setMonth] = useState(monthOf(d));
  const [picked, setPicked] = useState<string | null>(null);
  const inMonth = spends.filter((s) => monthOf(s.date) === month);
  const total = inMonth.reduce((a, s) => a + s.amount, 0);
  const shares = categoryShares(m, spends, month);
  const one = shares.find((x) => x.cat.id === picked);
  const move = (n: number) => { smooth(); setMonth(addMonths(month, n)); setPicked(null); };
  return (
    <Page top={<TopBar title="Expense Analytics" right={<HideAmounts />} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Circle icon="chevron-back" label="Previous month" size={36} onPress={() => move(-1)} />
        <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          <M s={13} c={k.sub}>{month === monthOf(d) ? 'Total Monthly Expenses' : `${fmtMonth(month)} Expenses`}</M>
          <M s={34} w={700} lines={1}>{f(total)}</M>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: k.line }}>
            <Ionicons name="card" size={14} color={k.rust} />
            <M s={13} w={600}>{`${inMonth.length} ${inMonth.length === 1 ? 'transaction' : 'transactions'}`}</M>
          </View>
        </View>
        <View style={{ width: 36, opacity: month < monthOf(d) ? 1 : 0.3 }}>
          <Circle icon="chevron-forward" label="Next month" size={36} onPress={() => { if (month < monthOf(d)) move(1); }} />
        </View>
      </View>

      <WeekCard key={month} weeks={weekTotals(spends, month)} />

      {shares.length ? (
        <>
          <TickRing picked={picked} onPick={setPicked} slices={shares.map((x) => ({
            id: x.cat.id, size: x.spent, used: 1, color: catColor(m.categories, x.cat.id), icon: filled(x.cat.icon as IconName), label: `${x.cat.name}, ${f(x.spent)}`,
          }))}>
            <M s={13} c={k.sub} lines={1}>{one ? one.cat.name : 'Total Expense'}</M>
            <M s={22} w={700} lines={1}>{f(one ? one.spent : total)}</M>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: k.line }}>
              <Ionicons name="grid" size={12} color={k.sub} />
              <M s={12} w={600}>{one ? `${Math.round(one.share * 100)}%` : `${shares.length} ${shares.length === 1 ? 'Category' : 'Categories'}`}</M>
            </View>
          </TickRing>
          <View>
            {[...shares].sort((a, b) => b.spent - a.spent).map((x) => (
              <Pressable key={x.cat.id} onPress={() => { tick(); setPicked(picked === x.cat.id ? null : x.cat.id); }} accessibilityRole="button" aria-selected={picked === x.cat.id}
                accessibilityLabel={`${x.cat.name}, ${f(x.spent)}, ${Math.round(x.share * 100)} percent`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: 1, borderColor: k.line }}>
                <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: catColor(m.categories, x.cat.id) }} />
                <M s={14} w={600} style={{ flex: 1 }} lines={1}>{x.cat.name}</M>
                <M s={13} c={k.sub}>{`${Math.round(x.share * 100)}%`}</M>
                <M s={14} w={700} style={{ minWidth: 92, textAlign: 'right' }}>{f(x.spent)}</M>
              </Pressable>
            ))}
          </View>
        </>
      ) : <M s={14} c={k.sub} style={{ textAlign: 'center' }}>Nothing spent in {fmtMonth(month, d)}.</M>}
    </Page>
  );
}

function WeekCard({ weeks }: { weeks: WeekTotal[] }) {
  const k = useInk();
  const { f, short } = useMoneyFmt();
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(...weeks.map((w) => w.total), 1);
  const peak = weeks.reduce((best, w, i) => (w.total > weeks[best].total ? i : best), 0);
  const shown = picked ?? peak;
  const badge = weeks[shown].total ? `${shown === peak ? 'Peak: ' : ''}${weeks[shown].label} (${short(weeks[shown].total)})` : null;
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <M s={17} w={700} style={{ flex: 1 }}>Weekly Expense Trend</M>
        {badge ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: k.soft }}>
            {shown === peak ? <Ionicons name="arrow-up" size={12} color={k.ink} style={{ transform: [{ rotate: '45deg' }] }} /> : null}
            <M s={12} w={700}>{badge}</M>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        {weeks.map((w, i) => (
          <Pressable key={w.label} onPress={() => { tick(); setPicked(i); }} style={{ flex: 1, alignItems: 'center', gap: 2 }}
            accessibilityRole="button" aria-selected={shown === i} accessibilityLabel={`${w.label}, days ${w.from} to ${w.to}, ${f(w.total)}`}>
            <View style={{ height: BAR, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
              {w.total ? <Striped id={`w${i}`} height={Math.max(30, (w.total / max) * BAR)} label={short(w.total)} strong={shown === i} />
                : <View style={{ width: '100%', height: 5, borderRadius: 3, backgroundColor: k.soft }} />}
            </View>
            <M s={13} w={700} style={{ marginTop: 8 }}>{w.label}</M>
            <M s={11} c={k.grey}>{`${w.from}–${w.to}`}</M>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

/** A grey bar with diagonal stripes and its amount in a white tag. */
function Striped({ id, height, label, strong }: { id: string; height: number; label: string; strong: boolean }) {
  const k = useInk();
  const [w, setW] = useState(0);
  return (
    <View style={{ width: '100%', height, justifyContent: 'center', alignItems: 'center' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? (
        <Svg width={w} height={height} style={{ position: 'absolute', top: 0, left: 0 }}>
          <Defs><ClipPath id={id}><Rect x={0} y={0} width={w} height={height} rx={10} /></ClipPath></Defs>
          <G clipPath={`url(#${id})`}>
            <Rect x={0} y={0} width={w} height={height} fill={k.soft} />
            {Array.from({ length: Math.ceil((w + height) / 9) }, (_, i) => (
              <Line key={i} x1={i * 9} y1={0} x2={i * 9 - height} y2={height} stroke={strong ? k.grey : k.tick} strokeWidth={3} />
            ))}
          </G>
        </Svg>
      ) : null}
      <View style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 9, backgroundColor: k.card }}>
        <M s={11} w={700} lines={1}>{label}</M>
      </View>
    </View>
  );
}
