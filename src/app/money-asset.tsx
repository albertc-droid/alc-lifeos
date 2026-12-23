// Investments: the list, and for one its value month by month against what was paid for it (the break-even line).
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle as Dot, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { addAccount, AddAccount, patchAccount } from '@/components/money/accounts';
import { Card, goBack, M, Page, TopBar, useInk } from '@/components/money/kit';
import { ConfirmBtn, Field, Muted } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { accountKind, assetSeries, fmtMonth, fmtMonthShort, monthOf, parseAmount, worthStart } from '@/lib/money';
import { getMoney, setMoney, setWorthValue, smooth } from '@/lib/moneyActions';
import { selectWorth, today, useStore } from '@/lib/store';

export default function Asset() {
  const k = useInk();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const m = useMoney();
  const { f, short, hidden } = useMoneyFmt();
  const worth = useStore(useShallow(selectWorth));
  const d = today();
  const month = monthOf(d);
  const values = worthStart(worth, month);
  const all = m.accounts.filter((a) => accountKind(a) === 'invest');
  const one = all.find((a) => a.id === id) ?? (all.length === 1 && !id ? all[0] : undefined);

  if (!one) {
    return (
      <Page top={<TopBar title="Investments" close right={<HideAmounts />} />}>
        {all.map((a) => (
          <Pressable key={a.id} onPress={() => { tick(); router.push({ pathname: '/money-asset', params: { id: a.id } }); }} accessibilityRole="button" accessibilityLabel={`${a.name} ${f(values[a.id] ?? 0)}`}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name="trending-up" size={20} color={k.green} />
              <M s={16} w={700} style={{ flex: 1 }} lines={1}>{a.name}</M>
              <M s={15} w={700}>{f(values[a.id] ?? 0)}</M>
              <Ionicons name="chevron-forward" size={16} color={k.grey} />
            </Card>
          </Pressable>
        ))}
        {!all.length ? <M s={14} c={k.sub}>Gold, funds, stocks, crypto: add one, type what you paid, then update what it's worth each month.</M> : null}
        <AddAccount kind="invest" placeholder="e.g. Gold (LM UBS)" onAdded={(added) => router.push({ pathname: '/money-asset', params: { id: added } })} />
      </Page>
    );
  }

  const series = assetSeries(worth, one.id);
  const value = values[one.id];
  const cost = one.cost ?? null;
  const change = cost && value !== undefined ? ((value - cost) / cost) * 100 : null;
  return (
    <Page top={<TopBar title={one.name} close right={<HideAmounts />} />}>
      <Chart series={series} cost={cost} short={short} full={f} hidden={hidden} />
      <Card style={{ alignItems: 'center', gap: 4 }}>
        <M s={32} w={700} lines={1}>{value === undefined ? '—' : f(value)}</M>
        <M s={13} c={k.sub}>{series.length ? `As of ${fmtMonth(series[series.length - 1].month)}` : 'No value typed yet'}</M>
        <View style={{ flexDirection: 'row', alignSelf: 'stretch', marginTop: 14 }}>
          {[[String(series.length), series.length === 1 ? 'Check-in' : 'Check-ins'], [cost ? f(cost) : '—', 'Bought for'],
            [change === null ? '—' : `${change >= 0 ? '↗ +' : '↘ −'}${Math.abs(change).toFixed(1)}%`, 'vs BEP']].map(([top, label], i) => (
            <View key={label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: k.line, gap: 2 }}>
              <M s={15} w={700} c={i === 2 && change !== null ? (change >= 0 ? k.green : k.rust) : k.ink} lines={1}>{top}</M>
              <M s={12} c={k.grey}>{label}</M>
            </View>
          ))}
        </View>
      </Card>
      <Edit key={one.id} label="What it's worth now" value={value} hidden={hidden} onSave={(n) => { smooth(); setWorthValue(month, one.id, n); }} />
      <Edit key={`${one.id}c`} label="What you paid for it (BEP)" value={cost ?? undefined} hidden={hidden} onSave={(n) => { smooth(); patchAccount(one.id, { cost: n }); }} />
      <AddAccount kind="invest" placeholder="Add another investment" onAdded={(added) => router.replace({ pathname: '/money-asset', params: { id: added } })} />
      <View style={{ alignItems: 'center' }}>
        <ConfirmBtn label="Remove" confirmLabel="Tap again to remove" onConfirm={() => { setMoney({ accounts: getMoney().accounts.filter((a) => a.id !== one.id) }); goBack(); }} />
      </View>
    </Page>
  );
}

function Edit({ label, value, hidden, onSave }: { label: string; value?: number; hidden: boolean; onSave: (n: number | null) => void }) {
  const k = useInk();
  const [val, setVal] = useState(value !== undefined ? String(value) : '');
  useEffect(() => { setVal(value !== undefined ? String(value) : ''); }, [value]);
  const save = () => {
    if (!val.trim()) { if (value !== undefined) onSave(null); return; }
    const n = parseAmount(val);
    if (n !== null && n !== value) onSave(n);
  };
  return (
    <View style={{ gap: 6 }}>
      <M s={13} w={700} c={k.sub}>{label}</M>
      <Field value={val} onChangeText={setVal} onBlur={save} onSubmitEditing={save} placeholder="0" secureTextEntry={hidden} keyboardType="decimal-pad" accessibilityLabel={label} />
    </View>
  );
}

/** A smooth line of the value, with a dashed gold line where it breaks even. */
function Chart({ series, cost, short, full, hidden }: { series: { month: string; value: number }[]; cost: number | null; short: (n: number) => string; full: (n: number) => string; hidden: boolean }) {
  const k = useInk();
  const [w, setW] = useState(0);
  const H = 240;
  if (!series.length) return <Muted>The chart starts with your first value below, and grows with each month's check-in.</Muted>;
  const max = Math.max(...series.map((x) => x.value), cost ?? 0) * 1.15 || 1;
  const right = 36;
  const x = (i: number) => 8 + (series.length === 1 ? 1 : i / (series.length - 1)) * (w - 16 - right);
  const y = (v: number) => 10 + (1 - v / max) * (H - 36);
  const line = series.map((p, i) => {
    if (!i) return `M ${x(0)} ${y(p.value)}`;
    const mid = (x(i - 1) + x(i)) / 2;
    return `C ${mid} ${y(series[i - 1].value)} ${mid} ${y(p.value)} ${x(i)} ${y(p.value)}`;
  }).join(' ');
  const last = series.length - 1;
  return (
    <View style={{ height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible
      accessibilityLabel={hidden ? 'Value chart, amounts hidden' : series.map((p) => `${fmtMonth(p.month)} ${short(p.value)}`).join(', ')}>
      {w > 0 ? (
        <Svg width={w} height={H}>
          {[1, 0.66, 0.33, 0].map((part) => (
            <SvgText key={part} x={w} y={y(max * part) + 4} fontSize={10} fontFamily="Figtree_500Medium" fill={k.grey} textAnchor="end">{part ? short(max * part) : '0'}</SvgText>
          ))}
          {series.length > 1 ? <Path d={`${line} L ${x(last)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill={k.green} opacity={0.1} /> : null}
          <Path d={line} stroke={k.green} strokeWidth={2.5} fill="none" />
          {cost ? (
            <>
              <Line x1={0} y1={y(cost)} x2={w - right} y2={y(cost)} stroke="#C9A376" strokeWidth={1.5} strokeDasharray="6 6" />
              <Rect x={4} y={y(cost) + 6} width={128} height={20} rx={8} fill={k.soft} />
              <SvgText x={68} y={y(cost) + 20} fontSize={10} fontFamily="Figtree_700Bold" fill={k.brown} textAnchor="middle">{`BEP: ${full(cost)}`}</SvgText>
            </>
          ) : null}
          {series.map((p, i) => <Dot key={p.month} cx={x(i)} cy={y(p.value)} r={i === last ? 6 : 4} fill={k.green} />)}
          <SvgText x={x(0)} y={H - 4} fontSize={10} fontFamily="Figtree_500Medium" fill={k.grey} textAnchor={series.length === 1 ? 'middle' : 'start'}>{fmtMonthShort(series[0].month)}</SvgText>
          {series.length > 1 ? <SvgText x={x(last)} y={H - 4} fontSize={10} fontFamily="Figtree_500Medium" fill={k.grey} textAnchor="end">{fmtMonthShort(series[last].month)}</SvgText> : null}
        </Svg>
      ) : null}
    </View>
  );
}
