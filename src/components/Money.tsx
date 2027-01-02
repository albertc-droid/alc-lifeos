import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import {
  billsDue, budgetStatus, fmtMoney, maskMoney, MONEY_ID, moneyOrDefault, noSpendStreak, parseSpend, shortMoney, typedIncome, wantsReady, worthDue,
} from '@/lib/money';
import { decideWant, logSpendText, payBillNow, runAutoBills, smooth, toggleNoSpend } from '@/lib/moneyActions';
import { tick } from '@/lib/haptics';
import { equalParts, openDebts, owedTotal, splitSaid } from '@/lib/split';
import { convertLine, curOf, fmtPaid, needsRate, ratedTrips } from '@/lib/abroad';
import { selectBills, selectSpends, selectTrips, selectWants, selectWorth, useStore } from '@/lib/store';
import type { MoneyCategory } from '@/lib/types';
import { useTheme } from '@/theme';
import { Btn, Chip, Field, GlassIconButton, Muted, Progress, Row, Section, T, type IconName } from './ui';

export const useMoney = () => moneyOrDefault(useStore((s) => s.money?.[MONEY_ID]));

/** Amounts as they should be shown: dots while the eye is closed (kept on this device only). */
export function useMoneyFmt() {
  const currency = useStore((s) => s.money?.[MONEY_ID]?.currency);
  const hidden = useStore((s) => !!s.settings.hideMoney);
  return {
    hidden,
    f: (n: number, opts?: { sign?: boolean }) => (hidden ? maskMoney(currency) : fmtMoney(n, currency, opts)),
    short: (n: number) => (hidden ? '••' : shortMoney(n, currency)),
  };
}

/** The eye at the top of Money and History: hide or show every amount. */
export function HideAmounts() {
  const { hidden } = useMoneyFmt();
  return (
    <GlassIconButton icon={hidden ? 'eye-off-outline' : 'eye-outline'} label={hidden ? 'Show amounts' : 'Hide amounts'}
      onPress={() => { tick(); useStore.setState((s) => ({ settings: { ...s.settings, hideMoney: !s.settings.hideMoney } })); }} />
  );
}

export function CatIcon({ cat }: { cat?: MoneyCategory }) {
  const t = useTheme();
  return (
    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.block, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={(cat?.icon ?? 'pricetag-outline') as IconName} size={16} color={t.ink2} />
    </View>
  );
}

/** One-line spend logger: "12.50 lunch #food". Shows what it understood, then a quiet "Logged" line. */
export function QuickSpend({ d, categoryId, onLogged, autoFocus, bare }: { d: string; categoryId?: string | null; onLogged?: () => void; autoFocus?: boolean; /** On a trip: a plain number is in this currency */ bare?: string | null }) {
  const m = useMoney();
  const trips = useStore(useShallow(selectTrips));
  const [line, setText] = useState('');
  const there = convertLine(line, trips, d, m.currency, bare);
  const noRate = needsRate(line, there, m.currency);
  const text = there.text;
  const rated = ratedTrips(trips, d)[0];
  const [done, setDone] = useState('');
  const shared = splitSaid(text);
  const came = shared ? null : typedIncome(text);
  const p = parseSpend(shared ? shared.rest : came ?? text, m.categories, d);
  const cat = m.categories.find((c) => c.id === (p.categoryId ?? categoryId ?? 'other'));
  const log = () => {
    const got = logSpendText(line, d, categoryId, bare);
    if (!got) return;
    const s = got.spend;
    setText('');
    setDone(s.split ? `Logged your share ${fmtMoney(s.amount, m.currency)} of ${fmtMoney(s.split.total, m.currency)} · split with ${s.split.shares.map((x) => x.name).join(', ')}` : got.income ? `Logged money in: ${fmtMoney(s.amount, m.currency)}${s.note ? ` · ${s.note}` : ''}` : `Logged ${fmtMoney(s.amount, m.currency)} · ${m.categories.find((c) => c.id === s.categoryId)?.name ?? 'Other'}${s.note ? ` · ${s.note}` : ''}${s.abroad ? ` · was ${fmtPaid(s.abroad)}` : ''}${got.driftName ? ` · ${got.driftName} reset in Drift` : ''}`);
    onLogged?.();
  };
  return (
    <View style={{ gap: 6 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={line} onChangeText={(v) => { setText(v); setDone(''); }} onSubmitEditing={log} returnKeyType="done" autoFocus={autoFocus} {...(autoFocus ? { submitBehavior: 'submit' as const, blurOnSubmit: false } : null)}
            placeholder={rated ? `1200 ${rated.currency!.toLowerCase()} lunch` : '12.50 lunch #food'} accessibilityLabel="Log a spend" />
        </View>
        <Btn label="Log" icon="add" onPress={log} disabled={p.amount === null || !!noRate} />
      </Row>
      {text.trim() ? (
        <Muted>{noRate ? `Buddy doesn’t know the ${curOf(noRate)?.name ?? noRate} rate yet. Set it on a trip (Hub → Trips), or type what it cost in ${m.currency}.` : p.amount === null ? 'Add an amount, e.g. 12.50' : shared ? `${fmtMoney(p.amount, m.currency)} split ${shared.names.length + 1} ways with ${shared.names.join(', ')} · your share ${fmtMoney(equalParts(p.amount, shared.names.length + 1, m.currency)[0], m.currency)}` : `${came !== null ? 'Money in · ' : ''}${fmtMoney(p.amount, m.currency)}${came !== null ? '' : ` · ${cat?.name ?? 'Other'}`}${p.note ? ` · ${p.note}` : ''}${p.date !== d ? ' · yesterday' : ''}${there.paid.length ? ` · was ${there.paid.map((x) => fmtPaid(x.was)).join(' + ')}` : ''}`}</Muted>
      ) : done ? <Muted>{done}</Muted> : null}
    </View>
  );
}

/** "No-spend day" chip for a day with nothing logged, with the streak. */
export function NoSpendChip({ d }: { d: string }) {
  const marked = useStore((s) => !!s.journal[d]?.noSpend);
  const journal = useStore((s) => s.journal);
  const spends = useStore(useShallow(selectSpends));
  const spentToday = spends.some((s) => s.date === d);
  const streak = noSpendStreak(journal, spends, d);
  if (spentToday) return null;
  return (
    <Row wrap style={{ gap: 8 }}>
      <Chip label={marked ? 'No-spend day ✓' : 'No spend today'} active={marked} accessibilityRole="checkbox" onPress={() => toggleNoSpend(d)} />
      {streak > 1 ? <T v="small" c="mute">{streak}-day no-spend streak</T> : null}
    </Row>
  );
}

/**
 * Today's Money card (v1.17.0): budget left this month (and per day), bills due in the next 3 days with "Paid",
 * wait-list items whose cooling-off is over, the monthly net-worth check-in, one-line logging and no-spend days.
 * Not set up yet: an invitation.
 */
export function MoneyCard({ d, compact }: { d: string; compact?: boolean }) {
  const t = useTheme();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const started = useStore((s) => !!s.money?.[MONEY_ID] || Object.keys(s.spends ?? {}).length > 0);
  const spends = useStore(useShallow(selectSpends));
  const bills = useStore(useShallow(selectBills));
  const wants = useStore(useShallow(selectWants));
  const worth = useStore(useShallow(selectWorth));
  useEffect(() => { runAutoBills(d); }, [d, bills.length]);
  const open = (tab?: string) => router.push(tab ? { pathname: '/money', params: { tab } } : '/money');

  if (!started) {
    return (
      <Section label="Money" gap={8}>
        <T v="small" c="ink2">Log spending in one line, set monthly budgets, keep bills, savings and net worth in view. You type it in: no bank login.</T>
        <View style={{ alignItems: 'flex-start' }}><Btn small kind="ghost" icon="wallet-outline" label="Set up Money" onPress={() => open()} /></View>
      </Section>
    );
  }

  const b = budgetStatus(m, spends, d);
  const due = billsDue(bills, d, 3);
  const ready = wantsReady(wants, d);
  const checkIn = worthDue(worth, m.accounts, d);
  const debts = openDebts(spends);

  return (
    <Section label={compact ? 'Money today' : 'Money'} right={<Btn small kind="quiet" label="Money" icon="wallet-outline" a11y="Open Money" onPress={() => open()} />} gap={10}>
      {!compact ? (
        b.budget !== null ? (
          <View style={{ gap: 6 }}>
            <T v="body" style={{ fontSize: 15 }}>
              {b.left! >= 0 ? `${f(b.left!)} left this month` : `${f(-b.left!)} over budget`}
              <T v="small" c="mute">{b.left! >= 0 && b.perDay !== null ? `  ·  about ${f(b.perDay)} a day` : `  ·  budgets total ${f(b.budget)}`}</T>
            </T>
            <Progress value={b.budget && b.left !== null ? (b.budget - b.left) / b.budget : 0} />
          </View>
        ) : <T v="small" c="ink2">{f(b.spent)} spent this month{b.spent ? '' : ' so far'}. <T v="small" c="mute">Set budgets on the Money page.</T></T>
      ) : null}

      {!compact ? due.map(({ bill, text }) => (
        <View key={bill.id} style={{ gap: 6 }}>
          <Row style={{ gap: 10 }}>
            <Ionicons name="receipt-outline" size={15} color={text.includes('late') ? t.ember : t.mute} />
            <T v="body" style={{ flex: 1, fontSize: 15 }}>{bill.name} · {f(bill.amount)} <T v="small" c={text.includes('late') ? 'ember' : 'mute'}>{text}</T></T>
            {bill.auto ? <T v="meta" c="mute">pays itself</T> : <Chip label="Paid" onPress={() => payBillNow(bill, d)} />}
          </Row>
        </View>
      )) : null}

      {!compact ? ready.slice(0, 2).map((w) => (
        <View key={w.id} style={{ gap: 6 }}>
          <Row style={{ gap: 10 }}>
            <Ionicons name="hourglass-outline" size={15} color={t.ember} />
            <T v="body" style={{ flex: 1, fontSize: 15 }}>Still want {w.name}{w.price ? ` (${f(w.price)})` : ''}?</T>
          </Row>
          <Row wrap style={{ gap: 6, marginLeft: 25 }}>
            <Chip label="Bought it" onPress={() => decideWant(w, 'bought', d)} />
            <Chip label="Don't want it" onPress={() => decideWant(w, 'skipped', d)} />
            <Chip label="Wait a week" onPress={() => decideWant(w, 'later', d)} />
          </Row>
        </View>
      )) : null}

      {!compact && checkIn ? (
        <Row style={{ gap: 10 }}>
          <Ionicons name="trending-up-outline" size={15} color={t.mute} />
          <T v="body" style={{ flex: 1, fontSize: 15 }}>Monthly net-worth check-in</T>
          <Chip label="Do it" onPress={() => open('worth')} />
        </Row>
      ) : null}

      {!compact && debts.length ? (
        <Row style={{ gap: 10 }}>
          <Ionicons name="people-outline" size={15} color={t.mute} />
          <T v="body" style={{ flex: 1, fontSize: 15 }}>
            {[owedTotal(debts) ? `Owed to you: ${f(owedTotal(debts))}` : null, owedTotal(debts, true) ? `You owe: ${f(owedTotal(debts, true))}` : null].filter(Boolean).join(' · ')}
          </T>
          <Chip label="See" onPress={() => open('split')} />
        </Row>
      ) : null}

      <QuickSpend d={d} />
      <NoSpendChip d={d} />
    </Section>
  );
}

/** A tiny trend line for net worth: 2 px line, the latest month marked. Single series, so no legend. */
export function Sparkline({ values, height = 56 }: { values: number[]; height?: number }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 6;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) => (max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - pad * 2));
  const dPath = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = values.length - 1;
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Path d={dPath} stroke={t.ink} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={x(last)} cy={y(values[last])} r={4} fill={t.ember} stroke={t.ground} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}
