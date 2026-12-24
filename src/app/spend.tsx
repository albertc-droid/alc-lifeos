import { useState } from 'react';
import { QuickSpend, useMoney } from '@/components/Money';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Chip, Muted, Row } from '@/components/ui';
import { today } from '@/lib/store';

/** Log a spend, from the button at the bottom of Money (v1.41.0). Stays open, so several can go in one go. */
export default function SpendSheet() {
  const m = useMoney();
  const [cat, setCat] = useState<string | null>(null);
  return (
    <Sheet title="Log a spend" onClose={() => closeSheet()}>
      <QuickSpend d={today()} categoryId={cat} autoFocus />
      <Row wrap style={{ gap: 6 }}>
        {m.categories.map((c) => <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(cat === c.id ? null : c.id)} />)}
      </Row>
      <Muted>Amount and what it was: “40k toll”. Money in: “+8jt salary”. Add “yesterday” if it was.</Muted>
    </Sheet>
  );
}
