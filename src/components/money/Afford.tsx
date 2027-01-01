// Money → Actions → Can I afford it? (v1.51.0): the thing and its price, and a straight answer with the sums under it.
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Field, Muted, Section } from '@/components/ui';
import { affordHeadline, affordLines, affordTip, canAfford } from '@/lib/afford';
import { addDays } from '@/lib/dates';
import { parseWant } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { uid, useStore } from '@/lib/store';
import { Card, M, useInk } from './kit';

export function AffordTab({ d }: { d: string }) {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const [text, setText] = useState('');
  const [parked, setParked] = useState(false);
  const data = useStore(useShallow((s) => ({ spends: s.spends, incomes: s.incomes, bills: s.bills, pots: s.pots, worth: s.worth, journal: s.journal, facts: s.facts })));
  const p = parseWant(text);
  const a = p.price === null ? null : canAfford({
    money: m, spends: Object.values(data.spends ?? {}), incomes: Object.values(data.incomes ?? {}), bills: Object.values(data.bills ?? {}),
    pots: Object.values(data.pots ?? {}), wants: [], worth: Object.values(data.worth ?? {}), journal: data.journal,
  }, p.name, p.price, d, Object.values(data.facts ?? {}).filter((x) => !x.deleted).map((x) => x.text));
  const tone = !a ? k.ink : a.verdict === 'yes' || a.verdict === 'fits' ? k.green : a.verdict === 'no' || a.verdict === 'over' ? k.rust : a.verdict === 'unknown' ? k.ink : k.brown;

  const park = () => {
    if (!p.name) return;
    smooth();
    useStore.getState().upsert('wants', { id: uid(), name: p.name, price: p.price, addedOn: d, until: addDays(d, 7), createdAt: Date.now(), updatedAt: Date.now() });
    setParked(true);
  };

  return (
    <>
      <Section gap={8}>
        <Field big value={text} onChangeText={(v) => { setText(v); setParked(false); }} placeholder="e.g. Jacket 250" accessibilityLabel="What you want to buy and its price" autoFocus />
        {!a ? <Muted>Type the thing and its price. Nothing is logged, and no AI is asked.</Muted> : null}
      </Section>
      {a ? (
        <>
          <Card>
            <View style={{ gap: 10 }} accessibilityLiveRegion="polite">
              <M s={24} w={700} c={tone}>{affordHeadline(a)}</M>
              {affordLines(a, (n) => f(n)).map((l) => (
                <View key={l.label} style={{ flexDirection: 'row', gap: 12, justifyContent: 'space-between', ...(l.total ? { borderTopWidth: 1, borderTopColor: k.line, paddingTop: 10 } : null) }}>
                  <M s={14} w={l.total ? 700 : 500} c={l.total ? k.ink : k.sub} style={{ flex: 1 }}>{l.label}</M>
                  <M s={14} w={l.total ? 700 : 600}>{l.value}</M>
                </View>
              ))}
              <M s={13} c={k.sub}>{affordTip(a, d)}</M>
            </View>
          </Card>
          {a.work ? null : <Muted>Want it in hours of your work? Set your pay in Money → Settings → Price in hours.</Muted>}
          {p.name ? <Btn kind="ghost" icon={parked ? 'checkmark' : 'hourglass-outline'} label={parked ? 'Parked for a week' : 'Park it on the wait list'} onPress={park} disabled={parked} /> : null}
        </>
      ) : null}
    </>
  );
}
