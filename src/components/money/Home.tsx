// Money's first screen: net worth, huge, with a row of chips; a black tab on the right edge flips to Actions.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, NoSpendChip, useMoney, useMoneyFmt } from '@/components/Money';
import { daysBetween } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { accountKind, billsDue, budgetStatus, kindTotal, LIQUID, netWorth, potSaved, wantsReady, worthDue, worthStart, monthOf } from '@/lib/money';
import { openDebts, owedTotal } from '@/lib/split';
import { selectBills, selectPots, selectSpends, selectWants, selectWorth, useStore } from '@/lib/store';
import type { IconName } from '../ui';
import { goBack, Circle, InfoChip, M, shadow, useInk } from './kit';

export type HomeSide = 'summary' | 'actions';

export function HomeTop() {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Circle icon="chevron-back" label="Back" onPress={() => goBack('/')} />
    </View>
  );
}

export function Summary({ d, onPockets }: { d: string; onPockets: () => void }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const worth = useStore(useShallow(selectWorth));
  const pots = useStore(useShallow(selectPots));
  const spends = useStore(useShallow(selectSpends));
  const values = worthStart(worth, monthOf(d));
  const cards = m.accounts.filter((a) => accountKind(a) === 'card');
  const b = budgetStatus(m, spends, d);
  return (
    <View style={{ gap: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingRight: 30 }}>
        <View style={{ flex: 1 }}>
          <M s={52} w={600} c={k.grey} header>Networth</M>
          <M s={48} w={700} lines={1}>{spaced(f(netWorth(values, m.accounts)))}</M>
        </View>
        <View style={{ marginTop: 14 }}><HideAmounts /></View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 26 }}>
        <InfoChip icon="cash-outline" label="Liquid Asset" value={f(kindTotal(values, m.accounts, LIQUID))} onPress={() => router.push('/money-liquid')} />
        <InfoChip icon="trending-up-outline" label="Investments" value={f(kindTotal(values, m.accounts, ['invest']))} onPress={() => router.push('/money-asset')} />
        <InfoChip icon="card-outline" label="Credit card" value={f(kindTotal(values, m.accounts, ['card']))}
          onPress={() => router.push(cards.length === 1 ? { pathname: '/money-card', params: { id: cards[0].id } } : '/money-card')} />
        <InfoChip icon="wallet-outline" label="Pockets" value={f(pots.reduce((a, p) => a + potSaved(p), 0))} onPress={onPockets} />
        <InfoChip icon="arrow-up-circle-outline" label="Spent this month" value={f(b.spent)} onPress={() => router.push('/money-analytics')} />
      </ScrollView>
      {!m.accounts.length ? (
        <Pressable onPress={() => router.push('/money-liquid')} accessibilityRole="button">
          <M s={14} c={k.sub}>Add your bank, e-wallet and cash to see your net worth →</M>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Rp5.394.765" → "Rp 5.394.765" for the big numbers, as in the look. */
export const spaced = (s: string) => s.replace(/^(−?)Rp(?=[\d•])/, '$1Rp ');

export function Actions({ d, open }: { d: string; open: (tab: 'weather' | 'afford' | 'bills' | 'worth' | 'wait' | 'split') => void }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const bills = useStore(useShallow(selectBills));
  const wants = useStore(useShallow(selectWants));
  const worth = useStore(useShallow(selectWorth));
  const due = billsDue(bills, d, 7);
  const ready = wantsReady(wants, d);
  const debts = openDebts(useStore(useShallow(selectSpends)));
  const rows: { icon: IconName; title: string; sub: string; alert?: boolean; onPress: () => void }[] = [
    { icon: 'partly-sunny-outline', title: 'Money weather', sub: 'Will it last until payday?', onPress: () => open('weather') },
    { icon: 'help-circle-outline', title: 'Can I afford it?', sub: 'A straight answer from your money', onPress: () => open('afford') },
    { icon: 'receipt-outline', title: 'Bills & subscriptions', sub: due.length ? `${due[0].bill.name} · ${f(due[0].bill.amount)} · ${due[0].text}` : bills.length ? 'Nothing due this week' : 'Add rent, phone, streaming…', alert: due.some((x) => daysBetween(d, x.bill.due) < 0), onPress: () => open('bills') },
    { icon: 'people-outline', title: 'Split bills', sub: debts.length ? [owedTotal(debts) ? `${f(owedTotal(debts))} owed to you` : null, owedTotal(debts, true) ? `you owe ${f(owedTotal(debts, true))}` : null].filter(Boolean).join(' · ') : 'Share a bill and track who paid', onPress: () => open('split') },
    { icon: 'hourglass-outline', title: 'Wait list', sub: ready.length ? `Still want ${ready[0].name}?` : 'Park something before buying it', alert: !!ready.length, onPress: () => open('wait') },
    { icon: 'calendar-outline', title: 'Monthly check-in', sub: worthDue(worth, m.accounts, d) ? 'Due: type what each account holds' : 'Your accounts and net worth by month', alert: worthDue(worth, m.accounts, d), onPress: () => open('worth') },
    { icon: 'stats-chart-outline', title: 'Expense analytics', sub: 'Week by week, and where it went', onPress: () => router.push('/money-analytics') },
    { icon: 'bulb-outline', title: 'What makes you spend', sub: 'Your spending against mood and sleep', onPress: () => router.push('/money-why') },
    { icon: 'pricetags-outline', title: 'Cost per use', sub: 'The gym, the air fryer: worth it yet?', onPress: () => router.push('/gear') },
    { icon: 'airplane-outline', title: 'Trips', sub: 'One budget for a holiday', onPress: () => router.push('/trips') },
  ];
  return (
    <View style={{ gap: 12, paddingRight: 36 }}>
      <M s={52} w={600} c={k.grey} header>Actions</M>
      {rows.map((r) => (
        <Pressable key={r.title} onPress={() => { tick(); r.onPress(); }} accessibilityRole="button" accessibilityLabel={`${r.title}. ${r.sub}`}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 20, backgroundColor: k.card, borderWidth: 1, borderColor: k.line, opacity: pressed ? 0.6 : 1 }, shadow(k.dark)]}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: k.soft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={r.icon} size={20} color={r.alert ? k.rust : k.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <M s={15} w={700}>{r.title}</M>
            <M s={13} c={r.alert ? k.rust : k.sub} lines={1}>{r.sub}</M>
          </View>
          <Ionicons name="chevron-forward" size={16} color={k.grey} />
        </Pressable>
      ))}
      <NoSpendChip d={d} />
    </View>
  );
}

/** The black tab on the right edge: Summary above, Actions below, written up the side. */
export function SideTab({ side, onSide }: { side: HomeSide; onSide: (s: HomeSide) => void }) {
  const item = (value: HomeSide, label: string) => (
    <Pressable onPress={() => { tick(); onSide(value); }} accessibilityRole="tab" aria-selected={side === value} accessibilityLabel={label} hitSlop={8}
      style={{ width: 34, height: 92, alignItems: 'center', justifyContent: 'center' }}>
      <Text maxFontSizeMultiplier={1}
        style={{ width: 88, flexShrink: 0, textAlign: 'center', fontFamily: 'Inter_700Bold', fontSize: 11.5, color: side === value ? '#FFFFFF' : '#77787F', transform: [{ rotate: '-90deg' }] }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View accessibilityRole="tablist" style={{ position: 'absolute', right: 0, top: '20%', backgroundColor: '#08080A', borderTopLeftRadius: 16, borderBottomLeftRadius: 16, borderWidth: 1, borderRightWidth: 0, borderColor: '#2A2A2F', paddingVertical: 8, alignItems: 'center' }}>
      {item('summary', 'Summary')}
      <View style={{ width: 16, height: 1, backgroundColor: '#3C3D43' }} />
      {item('actions', 'Actions')}
    </View>
  );
}
