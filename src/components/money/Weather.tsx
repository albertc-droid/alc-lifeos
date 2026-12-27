// Money → Actions → Money weather (v1.53.0): sunny, cloudy or storm between now and payday, the line of what's free to
// spend day by day, and the bills on the way. The sums are in lib/weather.ts; no AI.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { Btn } from '@/components/ui';
import { fmtDay } from '@/lib/dates';
import { useStore } from '@/lib/store';
import { moneyWeather, SKY_ICON, SKY_NAME, weatherHeadline, weatherTip, type Weather } from '@/lib/weather';
import type { IconName } from '../ui';
import { Card, M, useInk } from './kit';

const H = 130;

export function WeatherTab({ d }: { d: string }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const data = useStore(useShallow((s) => ({ spends: s.spends, incomes: s.incomes, bills: s.bills, pots: s.pots, worth: s.worth, journal: s.journal, facts: s.facts })));
  const w = moneyWeather({
    money: m, spends: Object.values(data.spends ?? {}), incomes: Object.values(data.incomes ?? {}), bills: Object.values(data.bills ?? {}),
    pots: Object.values(data.pots ?? {}), wants: [], worth: Object.values(data.worth ?? {}), journal: data.journal,
  }, d, Object.values(data.facts ?? {}).filter((x) => !x.deleted).map((x) => x.text));
  const tone = w.sky === 'sunny' ? k.green : w.sky === 'storm' ? k.rust : w.sky === 'cloudy' ? k.brown : k.grey;
  const bills = w.days.flatMap((x) => x.bills.map((b) => ({ ...b, date: x.date })));

  return (
    <>
      <Card>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Ionicons name={SKY_ICON[w.sky] as IconName} size={40} color={tone} />
            <M s={30} w={700} c={tone} header>{SKY_NAME[w.sky]}</M>
          </View>
          <M s={16} w={600}>{weatherHeadline(w, f)}</M>
          {w.sky !== 'unknown' ? <Chart w={w} tone={tone} label={`Free to spend from ${f(w.start)} today to ${f(w.days[w.days.length - 1].balance)} on ${fmtDay(w.until)}`} /> : null}
          <M s={13} c={k.sub}>{weatherTip(w, f)}</M>
        </View>
      </Card>
      {w.sky === 'unknown' ? (
        <Btn kind="ghost" icon="calendar-outline" label="Do a Monthly check-in" onPress={() => router.push({ pathname: '/money', params: { tab: 'worth' } })} />
      ) : (
        <Card>
          <View style={{ gap: 10 }}>
            <Row label="Free to spend today" value={f(w.start)} strong />
            {bills.map((b) => <Row key={`${b.name}-${b.date}`} label={`${b.name} · ${b.date === d ? 'due now' : fmtDay(b.date)}`} value={f(-b.amount)} />)}
            {w.perDay ? <Row label={`Everyday spending, ${w.days.length - 1} days, about`} value={f(-w.perDay * (w.days.length - 1))} /> : null}
            <Row label={w.payday ? `Left the day before payday` : `Left on ${fmtDay(w.until)}`} value={f(w.days[w.days.length - 1].balance)} strong />
            <M s={13} c={k.sub}>{`From your ${fmtDay(w.asOf!)} check-in, updated with what you’ve logged since. Money in savings pockets isn’t counted.`}</M>
          </View>
        </Card>
      )}
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const k = useInk();
  return (
    <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'space-between' }}>
      <M s={14} w={strong ? 700 : 500} c={strong ? k.ink : k.sub} style={{ flex: 1 }}>{label}</M>
      <M s={14} w={strong ? 700 : 600}>{value}</M>
    </View>
  );
}

/** The balance line, with a dashed line where the money runs out. */
function Chart({ w, tone, label }: { w: Weather; tone: string; label: string }) {
  const k = useInk();
  const [width, setWidth] = useState(0);
  const values = w.days.map((x) => x.balance);
  const top = Math.max(...values, 0);
  const bottom = Math.min(...values, 0);
  const span = top - bottom || 1;
  const x = (i: number) => 4 + (i / Math.max(1, values.length - 1)) * Math.max(0, width - 8);
  const y = (v: number) => 6 + ((top - v) / span) * (H - 12);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const low = values.indexOf(Math.min(...values));
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={label}>
      {width ? (
        <Svg width={width} height={H}>
          <Path d={`${line} L${x(values.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={tone} opacity={0.12} />
          <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={k.tick} strokeWidth={1} strokeDasharray="4 4" />
          <Path d={line} stroke={tone} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={x(low)} cy={y(values[low])} r={4.5} fill={tone} stroke={k.card} strokeWidth={2} />
        </Svg>
      ) : <View style={{ height: H }} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <M s={12} c={k.sub}>Today</M>
        <M s={12} c={k.sub}>{fmtDay(w.until)}</M>
      </View>
    </View>
  );
}
