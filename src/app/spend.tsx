import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { QuickSpend, useMoney } from '@/components/Money';
import { Receipt } from '@/components/money/Receipt';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Chip, Muted, Row, Segmented } from '@/components/ui';
import { ratedTrips } from '@/lib/abroad';
import { selectTrips, today, useStore } from '@/lib/store';
import { tripPhase } from '@/lib/trips';
import { useShallow } from 'zustand/react/shallow';

/**
 * Log a spend, from the button at the bottom of Money (v1.41.0). Stays open, so several can go in one go. Typed in one line, or
 * read from a receipt (v1.46.0); `receipt=1` (search, or lifeos://spend?receipt=1) opens the camera straight away on phones.
 */
export default function SpendSheet() {
  const m = useMoney();
  const { receipt } = useLocalSearchParams<{ receipt?: string }>();
  const [cat, setCat] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // On a trip with its own money, a plain number can mean either: say which (v1.80.0).
  const trips = useStore(useShallow(selectTrips));
  const there = ratedTrips(trips, today()).find((x) => tripPhase(x, today()) === 'on' && x.currency !== m.currency)?.currency ?? null;
  const [bare, setBare] = useState<'home' | 'there'>('home');
  return (
    <Sheet title={busy ? 'Receipt' : 'Log a spend'} onClose={() => closeSheet()} unsaved={busy}>
      {busy ? null : (
        <>
          <QuickSpend d={today()} categoryId={cat} autoFocus={receipt !== '1'} bare={there && bare === 'there' ? there : null} />
          {there && m.currency ? <Segmented label="Plain numbers are in" value={bare} onChange={setBare} options={[{ value: 'home', label: `Numbers in ${m.currency}` }, { value: 'there', label: `Numbers in ${there}` }]} /> : null}
          <Row wrap style={{ gap: 6 }}>
            {m.categories.map((c) => <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(cat === c.id ? null : c.id)} />)}
          </Row>
          <Muted>Amount and what it was: “40k toll”. Money in: “+8jt salary”. Shared: “300k dinner split with Sam”.</Muted>
          <View style={{ alignItems: 'flex-start' }}><Btn small kind="ghost" icon="people-outline" label="Split a bill" onPress={() => router.replace('/split')} /></View>
        </>
      )}
      <Receipt auto={receipt === '1'} onBusy={setBusy} />
    </Sheet>
  );
}
