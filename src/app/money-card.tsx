// A credit card: a half ring of ticks showing how much of the limit is used, with its statement and due days.
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText, G } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { AddAccount, patchAccount } from '@/components/money/accounts';
import { Card, Circle, goBack, InfoChip, M, Page, TopBar, useInk } from '@/components/money/kit';
import { Btn, ConfirmBtn, Field, Row } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { accountKind, monthOf, nth, parseAmount, worthStart } from '@/lib/money';
import { getMoney, setMoney, setWorthValue, smooth } from '@/lib/moneyActions';
import { selectWorth, today, useStore } from '@/lib/store';
import type { MoneyAccount } from '@/lib/types';

export default function CreditCard() {
  const k = useInk();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const m = useMoney();
  const { f, short } = useMoneyFmt();
  const worth = useStore(useShallow(selectWorth));
  const d = today();
  const values = worthStart(worth, monthOf(d));
  const all = m.accounts.filter((a) => accountKind(a) === 'card');
  const one = all.find((a) => a.id === id) ?? (all.length === 1 && !id ? all[0] : undefined);
  const [edit, setEdit] = useState(false);

  if (!one) {
    return (
      <Page top={<TopBar title="Credit cards" close right={<HideAmounts />} />}>
        {all.map((a) => (
          <Pressable key={a.id} onPress={() => { tick(); router.push({ pathname: '/money-card', params: { id: a.id } }); }} accessibilityRole="button" accessibilityLabel={`${a.name}, ${f(values[a.id] ?? 0)} owed`}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Ionicons name="card" size={20} color={k.brown} />
              <M s={16} w={700} style={{ flex: 1 }} lines={1}>{a.name}</M>
              <M s={15} w={700}>{f(values[a.id] ?? 0)}</M>
              <Ionicons name="chevron-forward" size={16} color={k.grey} />
            </Card>
          </Pressable>
        ))}
        {!all.length ? <M s={14} c={k.sub}>Add a card, then its limit, statement day and due day.</M> : null}
        <AddAccount kind="card" placeholder="e.g. Mandiri Visa" onAdded={(added) => router.push({ pathname: '/money-card', params: { id: added } })} />
      </Page>
    );
  }

  const used = values[one.id] ?? 0;
  const limit = one.limit ?? 0;
  const part = limit ? Math.min(1, used / limit) : 0;
  const open = edit || !one.limit;
  return (
    <Page top={<TopBar title={one.name} close right={<Circle icon="ellipsis-horizontal" label="Card details" onPress={() => { smooth(false); setEdit((v) => !v); }} />} />}>
      <View style={{ alignItems: 'center', paddingTop: 20 }}>
        <Gauge part={part} label={short(used)} />
        <View style={{ position: 'absolute', top: 96, alignItems: 'center', gap: 4 }}>
          <M s={13} c={k.sub}>Credit Limit</M>
          <M s={30} w={700} lines={1}>{limit ? f(limit) : 'Not set'}</M>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: k.line, backgroundColor: k.card }}>
            <Ionicons name="card" size={14} color="#C98A2B" />
            <M s={12} w={700}>{limit ? `${Math.round((used / limit) * 100)}% used` : `${f(used)} owed`}</M>
          </View>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingVertical: 8 }}>
        <InfoChip icon="business-outline" label="Issuer" value={one.issuer || '—'} />
        <InfoChip icon="document-text-outline" label="Statement" value={one.statementDay ? `${nth(one.statementDay)} each month` : '—'} />
        <InfoChip icon="calendar-outline" label="Due" value={one.dueDay ? `${nth(one.dueDay)} each month` : '—'} />
        <InfoChip icon="wallet-outline" label="Available" value={limit ? f(Math.max(0, limit - used)) : '—'} />
      </ScrollView>
      {open ? <CardForm key={one.id} a={one} used={values[one.id]} month={monthOf(d)} onDone={() => { smooth(false); setEdit(false); }} />
        : <View style={{ alignItems: 'center' }}><Btn kind="ghost" icon="create-outline" label="Update what's owed" onPress={() => { smooth(false); setEdit(true); }} /></View>}
      {all.length === 1 && open ? <AddAccount kind="card" placeholder="Add another card" onAdded={(added) => router.replace({ pathname: '/money-card', params: { id: added } })} /> : null}
    </Page>
  );
}

function CardForm({ a, used, month, onDone }: { a: MoneyAccount; used?: number; month: string; onDone: () => void }) {
  const k = useInk();
  const [owed, setOwed] = useState(used !== undefined ? String(used) : '');
  const [limit, setLimit] = useState(a.limit ? String(a.limit) : '');
  const [issuer, setIssuer] = useState(a.issuer ?? '');
  const [statement, setStatement] = useState(a.statementDay ? String(a.statementDay) : '');
  const [due, setDue] = useState(a.dueDay ? String(a.dueDay) : '');
  const day = (s: string) => { const n = Number(s.replace(/\D/g, '')); return n >= 1 && n <= 31 ? n : null; };
  const save = () => {
    smooth();
    patchAccount(a.id, { limit: parseAmount(limit), issuer: issuer.trim(), statementDay: day(statement), dueDay: day(due) });
    const n = owed.trim() === '0' ? 0 : parseAmount(owed);
    if (n !== null) setWorthValue(month, a.id, n);
    onDone();
  };
  const box = (label: string, value: string, set: (v: string) => void, placeholder: string, numbers = true) => (
    <View style={{ flex: 1, gap: 6 }}>
      <M s={13} w={700} c={k.sub}>{label}</M>
      <Field value={value} onChangeText={set} onSubmitEditing={save} placeholder={placeholder} keyboardType={numbers ? 'decimal-pad' : 'default'} accessibilityLabel={label} />
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <Row>{box('Owed now', owed, setOwed, '0')}{box('Limit', limit, setLimit, 'e.g. 17jt')}</Row>
      {box('Issuer', issuer, setIssuer, 'e.g. Mandiri', false)}
      <Row>{box('Statement day', statement, setStatement, 'e.g. 17')}{box('Due day', due, setDue, 'e.g. 5')}</Row>
      <Btn label="Save" icon="checkmark" onPress={save} />
      <View style={{ alignItems: 'center' }}>
        <ConfirmBtn label="Remove card" confirmLabel="Tap again to remove" onConfirm={() => { setMoney({ accounts: getMoney().accounts.filter((x) => x.id !== a.id) }); goBack(); }} />
      </View>
    </View>
  );
}

/** The half ring: ticks fill from the left as the limit is used, with a black tag at the spot. */
function Gauge({ part, label }: { part: number; label: string }) {
  const k = useInk();
  const W = 320;
  const H = 210;
  const cx = W / 2;
  const cy = 180;
  const r = 130;
  const n = 45;
  const at = (i: number, radius: number) => { const a = Math.PI * (1 - i); return [cx + radius * Math.cos(a), cy - radius * Math.sin(a)] as const; };
  const [tx, ty] = at(part, r + 24);
  return (
    <Svg width={W} height={H} accessibilityLabel={`${Math.round(part * 100)} percent of the limit used`}>
      {Array.from({ length: n }, (_, i) => {
        const p = i / (n - 1);
        const [x1, y1] = at(p, r - 14);
        const [x2, y2] = at(p, r + 8);
        return <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={p <= part && part > 0 ? k.brown : k.track} strokeWidth={4} strokeLinecap="round" />;
      })}
      <G rotation={part * 180 - 90} origin={`${tx}, ${ty}`}>
        <Rect x={tx - 16} y={ty - 25} width={32} height={50} rx={14} fill="#08080A" />
        <SvgText x={tx} y={ty + 3} fontSize={10} fontWeight="700" fill="#FFFFFF" textAnchor="middle" fontFamily="Figtree_700Bold" transform={`rotate(${part < 0.5 ? 90 : -90} ${tx} ${ty})`}>{label}</SvgText>
      </G>
    </Svg>
  );
}
