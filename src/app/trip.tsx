import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { ABROAD, curOf, fmtPaid, rateFrom, ratePer } from '@/lib/abroad';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Progress, Row, Screen, Section, T, TaskRow } from '@/components/ui';
import { addDays, fmtDay } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { parseAmount } from '@/lib/money';
import { selectAreas, selectSpends, selectTasks, today, uid, useStore } from '@/lib/store';
import { PACKING_STARTERS, tripPhase, tripSpends, tripSummary } from '@/lib/trips';
import { useState } from 'react';
import type { Trip } from '@/lib/types';
import { useTheme } from '@/theme';

/** One trip: the budget, what's gone, who owes whom, and the packing list. */
export default function TripPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useStore((s) => s.trips?.[id ?? '']);
  const spends = useStore(useShallow(selectSpends));
  const tasks = useStore(useShallow(selectTasks));
  const areas = useStore(useShallow(selectAreas));
  const money = useMoney();
  const { f } = useMoneyFmt();
  const t = useTheme();
  const d = today();
  const [budget, setBudget] = useState<string | null>(null);

  if (!trip || trip.deleted) {
    return <Screen title="Trip" back><Empty text="That trip is gone." /></Screen>;
  }
  const s = tripSummary(trip, spends, d);
  const rows = tripSpends(trip, spends);
  const cat = (x: string) => money.categories.find((c) => c.id === x)?.name ?? 'Other';
  // The packing list is an ordinary task with a checklist, found by its name.
  const packName = `Pack for ${trip.name}`;
  const pack = tasks.find((x) => x.title === packName);
  const phase = tripPhase(trip, d);

  const makePack = () => {
    const before = addDays(trip.from, -1);
    const now = Date.now();
    useStore.getState().upsert('tasks', {
      id: uid(), title: packName, due: before < d ? d : before, priority: 2, done: false, createdAt: now, updatedAt: now,
      items: PACKING_STARTERS.map((title) => ({ id: uid(), title, done: false })),
    });
    tick();
  };
  const saveBudget = () => {
    if (budget === null) return;
    const n = budget.trim() ? parseAmount(budget.trim()) : null;
    if (budget.trim() && n === null) return;
    useStore.getState().patch('trips', trip.id, { budget: n });
    setBudget(null);
  };

  return (
    <Screen eyebrow={`${fmtDay(trip.from)} to ${fmtDay(trip.to)}`} title={trip.name} back right={<HideAmounts />}
      sub={phase === 'on' ? `Day ${s.day} of ${s.days}` : phase === 'ahead' ? `${s.days} days, not started` : `${s.days} days, done`}>
      <Section label="Budget" gap={8}>
        <T v="title">{trip.budget ? `${f(s.spent)} of ${f(trip.budget)}` : `${f(s.spent)} spent`}</T>
        {trip.budget ? <Progress value={Math.min(1, s.spent / trip.budget)} /> : null}
        {s.left !== null ? <T v="small" c={s.left < 0 ? 'ember' : 'ink2'}>{s.left < 0 ? `${f(-s.left)} over budget.` : phase === 'over' ? `${f(s.left)} under budget. Show-off.` : `${f(s.left)} left, about ${f(s.perDay ?? 0)} a day.`}</T> : null}
        {budget === null ? <Row><Btn small kind="quiet" label={trip.budget ? 'Change budget' : 'Set a budget'} icon="pencil-outline" onPress={() => setBudget(trip.budget ? String(trip.budget) : '')} /></Row> : (
          <Row>
            <View style={{ flex: 1 }}><Field value={budget} onChangeText={setBudget} onSubmitEditing={saveBudget} autoFocus placeholder="5jt, 800" keyboardType="numbers-and-punctuation" accessibilityLabel="Budget" /></View>
            <Btn small label="Save" onPress={saveBudget} />
          </Row>
        )}
      </Section>

      <MoneyThere key={trip.id} trip={trip} home={money.currency} />

      <Section label="Packing list" gap={6}>
        {pack ? <TaskRow task={pack} area={areas.find((a) => a.id === pack.areaId)} today={d} last onToggle={() => useStore.getState().toggleTask(pack.id)} />
          : <Row><Btn small kind="ghost" label="Make a packing list" icon="checkbox-outline" onPress={makePack} /></Row>}
      </Section>

      {s.owed.length || s.owe.length ? (
        <Section label="Who owes who" gap={4}>
          {s.owed.map((x) => <T key={`in:${x.name}`} v="body">{`${x.name} owes you ${f(x.amount)}`}</T>)}
          {s.owe.map((x) => <T key={`out:${x.name}`} v="body">{`You owe ${x.name} ${f(x.amount)}`}</T>)}
        </Section>
      ) : null}

      {s.byCategory.length ? (
        <Section label="Where it went" gap={4}>
          {s.byCategory.map((c) => (
            <Row key={c.categoryId} style={{ justifyContent: 'space-between' }}><T v="body">{cat(c.categoryId)}</T><T v="body" c="ink2">{f(c.amount)}</T></Row>
          ))}
        </Section>
      ) : null}

      <Section label="Spends" gap={0} hint="Everything logged on these days, bills aside. Leave out what wasn’t part of the trip.">
        <Row wrap style={{ marginBottom: 8 }}>
          <Btn small label="Log a spend" icon="add" onPress={() => router.push('/spend')} />
          <Btn small kind="ghost" label="Split a bill" icon="people-outline" onPress={() => router.push('/split')} />
        </Row>
        {rows.map((x) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.lineSoft, opacity: x.noTrip ? 0.5 : 1 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="body" numberOfLines={1}>{x.note || cat(x.categoryId)}</T>
              <T v="meta" c="mute">{`${fmtDay(x.date)} · ${f(x.amount)}${x.abroad ? ` (${fmtPaid(x.abroad)})` : ''}${x.noTrip ? ' · left out' : ''}`}</T>
            </View>
            <Btn small kind="quiet" label={x.noTrip ? 'Count it' : 'Leave out'} a11y={`${x.noTrip ? 'Count' : 'Leave out'} ${x.note || cat(x.categoryId)}`}
              onPress={() => { tick(); useStore.getState().patch('spends', x.id, { noTrip: !x.noTrip }); }} />
          </View>
        ))}
        {!rows.length ? <Empty text="Nothing spent on these days yet." /> : null}
      </Section>

      <Section label="Good to know" gap={8}>
        <Field multiline value={trip.notes ?? ''} onChangeText={(v) => useStore.getState().patch('trips', trip.id, { notes: v })} placeholder="Booking codes, flight times, the hotel’s address" accessibilityLabel="Trip notes" />
      </Section>

      <Row><ConfirmBtn label="Delete trip" confirmLabel="Tap again: your spends stay" onConfirm={() => { useStore.getState().remove('trips', trip.id); router.canGoBack() ? router.back() : router.replace('/trips'); }} /></Row>
    </Screen>
  );
}

/**
 * The money used there (v1.80.0): pick the currency, type once what it's worth, and "1200 yen ramen" logs as money from home.
 * The rate is the user's own (from the money changer or the bank), so nothing is looked up online.
 */
function MoneyThere({ trip, home }: { trip: Trip; home?: string | null }) {
  const c = curOf(trip.currency);
  const [typed, setTyped] = useState(trip.rate && c ? String(ratePer(trip.rate, c.code)) : '');
  const [open, setOpen] = useState(false);
  const { f } = useMoneyFmt();
  const patch = (x: Partial<Trip>) => useStore.getState().patch('trips', trip.id, x);
  const list = ABROAD.filter((x) => x.code !== home);
  const pick = (code: string) => {
    tick();
    setOpen(false);
    setTyped('');
    patch({ currency: trip.currency === code ? null : code, rate: null });
  };
  const type = (v: string) => { setTyped(v); if (c) patch({ rate: rateFrom(v, c.code) }); };
  const show = (x: number) => new Intl.NumberFormat('en-US').format(x);
  return (
    <Section label="Money there" gap={10} hint={c ? undefined : 'Going abroad? Pick the currency and Buddy turns “1200 yen ramen” into your own money.'}>
      {c && !open ? (
        <>
          <Row>
            <T v="body" style={{ flexShrink: 1 }}>{`${show(c.per)} ${c.code} is`}</T>
            <View style={{ flex: 1 }}><Field value={typed} onChangeText={type} keyboardType="numbers-and-punctuation" placeholder="How much?" accessibilityLabel={`What ${show(c.per)} ${c.code} is worth${home ? ` in ${home}` : ''}`} /></View>
            {home ? <T v="body">{home}</T> : null}
          </Row>
          <Muted>{trip.rate ? `“${show(c.per * 12)} ${c.words[0] ?? c.code.toLowerCase()} lunch” logs ${f(Math.round(c.per * 12 * trip.rate * 100) / 100)}. In the spend box, on a receipt, or told to Buddy. Changing the rate leaves earlier spends alone.` : 'Use the rate you really got at the money changer or on your card.'}</Muted>
          <Row><Btn small kind="quiet" icon="swap-horizontal-outline" label="Another currency" onPress={() => { tick(); setOpen(true); }} /></Row>
        </>
      ) : (
        <Row wrap style={{ gap: 6 }}>
          {list.map((x) => <Chip key={x.code} label={x.code} active={x.code === trip.currency} onPress={() => pick(x.code)} />)}
        </Row>
      )}
    </Section>
  );
}
