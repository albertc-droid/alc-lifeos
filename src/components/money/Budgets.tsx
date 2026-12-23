// Budgets as the ring of ticks: one slice per budget, sized by it, coloured as far as it's spent.
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { budgetStatus, fmtMonth } from '@/lib/money';
import { selectSpends, useStore } from '@/lib/store';
import type { IconName } from '../ui';
import { InfoChip, M, shadow, useInk } from './kit';
import { TickRing, type Slice } from './TickRing';
import { catColor, filled } from './colors';

export function Budgets({ d }: { d: string }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const spends = useStore(useShallow(selectSpends));
  const [picked, setPicked] = useState<string | null>(null);
  const b = budgetStatus(m, spends, d);
  const lines = b.lines.filter((l) => l.budget !== null);
  const one = lines.find((l) => l.cat.id === picked);
  const slices: Slice[] = lines.map((l) => ({
    id: l.cat.id, size: l.budget!, used: l.spent / l.budget!, color: catColor(m.categories, l.cat.id), icon: filled(l.cat.icon as IconName),
    label: `${l.cat.name}, ${f(l.spent)} of ${f(l.budget!)}`,
  }));
  const budget = one ? one.budget! : b.budget;
  const left = one ? one.left! : b.left;
  return (
    <View style={{ gap: 26, alignItems: 'center' }}>
      <M s={32} w={700} header>Budgets</M>
      <TickRing slices={slices.length ? slices : [{ id: 'none', size: 1, used: 0, color: k.grey, icon: 'add', label: 'No budgets yet' }]}
        picked={picked} onPick={(id) => { if (slices.length) setPicked(id); else router.push('/money-budget'); }}>
        {one ? <M s={13} w={600} c={k.sub} lines={1}>{one.cat.name}</M> : null}
        {budget !== null ? (
          <>
            <M s={26} w={700} lines={1}>{f(budget)}</M>
            <View style={[{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: k.line, backgroundColor: k.card }, shadow(k.dark)]}>
              <M s={12} w={600} c={left! < 0 ? k.rust : k.ink}>{left! < 0 ? `Over by ${f(-left!)}` : `Remaining ${f(left!)}`}</M>
            </View>
          </>
        ) : <M s={14} c={k.sub} style={{ textAlign: 'center' }}>No budgets yet</M>}
      </TickRing>
      {b.budget !== null ? (
        <M s={13} c={k.sub} style={{ textAlign: 'center' }}>
          {`${fmtMonth(b.month, d)}: ${b.perDay !== null && b.left! > 0 ? `about ${f(b.perDay)} a day keeps you on budget.` : `${f(b.spent)} spent.`}`}
          {b.unbudgeted > 0 ? ` Plus ${f(b.unbudgeted)} outside these budgets.` : ''}
        </M>
      ) : null}
      <InfoChip icon="stats-chart-outline" label="Expense analytics" value="›" onPress={() => router.push('/money-analytics')} />
    </View>
  );
}
