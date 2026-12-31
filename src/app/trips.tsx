import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoneyFmt } from '@/components/Money';
import { Btn, Chip, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { addDays, fmtDay, isValidYmd } from '@/lib/dates';
import { success } from '@/lib/haptics';
import { parseAmount } from '@/lib/money';
import { parseDueDate } from '@/lib/renewals';
import { selectSpends, selectTrips, today, uid, useStore } from '@/lib/store';
import { tripPhase, tripSummary, validTrip } from '@/lib/trips';
import type { Trip } from '@/lib/types';
import { useTheme } from '@/theme';

const dayOf = (v: string, d: string) => (isValidYmd(v) ? v : parseDueDate(v, d) ?? '');

/** Trips (v1.61.0): one budget for a holiday; spends on its days count toward it by themselves. */
export default function Trips() {
  const trips = useStore(useShallow(selectTrips));
  const spends = useStore(useShallow(selectSpends));
  const { f } = useMoneyFmt();
  const t = useTheme();
  const d = today();
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [budget, setBudget] = useState('');
  const start = dayOf(from.trim(), d);
  const end = dayOf(to.trim(), d);
  const money = budget.trim() ? parseAmount(budget.trim()) : null;
  const ok = validTrip(name, start, end) && (!budget.trim() || money !== null);

  const add = () => {
    if (!ok) return;
    const id = uid();
    useStore.getState().upsert('trips', { id, name: name.trim(), from: start, to: end, budget: money, createdAt: Date.now(), updatedAt: Date.now() });
    success();
    setName(''); setFrom(''); setTo(''); setBudget('');
    router.push({ pathname: '/trip', params: { id } });
  };

  const row = (x: Trip) => {
    const s = tripSummary(x, spends, d);
    const phase = tripPhase(x, d);
    return (
      <Pressable key={x.id} onPress={() => router.push({ pathname: '/trip', params: { id: x.id } })} accessibilityRole="button" accessibilityLabel={`Open ${x.name}`}
        style={({ pressed }) => ({ paddingVertical: 10, gap: 2, borderBottomWidth: 1, borderBottomColor: t.lineSoft, opacity: pressed ? 0.6 : 1 })}>
        <T v="bodyMedium">{x.name}</T>
        <T v="meta" c="mute">{[`${fmtDay(x.from)} to ${fmtDay(x.to)}`, phase === 'on' ? `day ${s.day} of ${s.days}` : phase === 'ahead' ? 'coming up' : null,
          x.budget ? `${f(s.spent)} of ${f(x.budget)}` : s.count ? `${f(s.spent)} spent` : null].filter(Boolean).join(' · ')}</T>
      </Pressable>
    );
  };

  return (
    <Screen eyebrow="Money, on the road" title="Trips" back sub="One budget for a trip. Whatever you spend on those days counts toward it.">
      <Section label="New trip" gap={8}>
        <Field value={name} onChangeText={setName} placeholder="Where to? “Bali”" accessibilityLabel="Trip name" />
        <Row>
          <View style={{ flex: 1 }}><Field value={from} onChangeText={setFrom} placeholder="From: 3 March" autoCapitalize="none" accessibilityLabel="Trip starts" /></View>
          <View style={{ flex: 1 }}><Field value={to} onChangeText={setTo} placeholder="To: 9 March" autoCapitalize="none" accessibilityLabel="Trip ends" /></View>
        </Row>
        <Row wrap>
          <Chip label="Starts today" active={start === d} onPress={() => setFrom(d)} />
          <Chip label="Tomorrow" active={start === addDays(d, 1)} onPress={() => setFrom(addDays(d, 1))} />
        </Row>
        <Field value={budget} onChangeText={setBudget} placeholder="Budget (optional): 5jt, 800" keyboardType="numbers-and-punctuation" accessibilityLabel="Trip budget" />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>{ok ? `${fmtDay(start)} to ${fmtDay(end)}${money ? `, ${f(money)}` : ''}` : name && start && end && start > end ? 'It ends before it starts.' : ''}</Muted>
          <Btn label="Add trip" icon="airplane-outline" onPress={add} disabled={!ok} />
        </Row>
      </Section>
      <Section label="Your trips" gap={0}>
        {trips.length ? trips.map(row) : <Empty text="No trips yet. Add one above, and pack your optimism." />}
      </Section>
    </Screen>
  );
}
