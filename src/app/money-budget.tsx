// Monthly budgets, one box per category.
import { useShallow } from 'zustand/react/shallow';
import { useMoney } from '@/components/Money';
import { CategoryRow } from '@/components/money/parts';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Muted } from '@/components/ui';
import { budgetStatus } from '@/lib/money';
import { selectSpends, today, useStore } from '@/lib/store';

export default function BudgetSheet() {
  const m = useMoney();
  const spends = useStore(useShallow(selectSpends));
  const b = budgetStatus(m, spends, today());
  return (
    <Sheet title="Budgets" onClose={() => closeSheet()}>
      <Muted>A monthly amount for each category you want to watch. Leave the rest empty.</Muted>
      {b.lines.map((l) => <CategoryRow key={l.cat.id} cat={l.cat} spent={l.spent} budget={l.budget} edit />)}
    </Sheet>
  );
}
