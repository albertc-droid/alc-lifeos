// Liquid Assets: three tall columns, bank, digital wallet and cash. Tap one to type its balances.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { Balances } from '@/components/money/accounts';
import { spaced } from '@/components/money/Home';
import { M, Page, TopBar, useInk } from '@/components/money/kit';
import { tick } from '@/lib/haptics';
import { kindTotal, LIQUID, monthOf, worthStart } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { selectWorth, today, useStore } from '@/lib/store';
import type { AccountKind } from '@/lib/types';

const HEIGHT = 400;
const COLUMNS: { kind: AccountKind; label: string; color: string; ink: string; hint: string }[] = [
  { kind: 'bank', label: 'Bank', color: '#3E5A43', ink: '#FFFFFF', hint: 'e.g. BCA' },
  { kind: 'wallet', label: 'Digital Wallet', color: '#C9A376', ink: '#141A29', hint: 'e.g. GoPay' },
  { kind: 'cash', label: 'Cash', color: '#CDB1AF', ink: '#141A29', hint: 'e.g. Wallet' },
];

export default function Liquid() {
  const k = useInk();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const worth = useStore(useShallow(selectWorth));
  const d = today();
  const values = worthStart(worth, monthOf(d));
  const totals = COLUMNS.map((c) => kindTotal(values, m.accounts, [c.kind]));
  const max = Math.max(...totals, 1) * 1.12;
  const [open, setOpen] = useState<AccountKind | null>(null);
  const column = COLUMNS.find((c) => c.kind === open);
  return (
    <Page top={<TopBar close right={<HideAmounts />} />}>
      <View style={{ alignItems: 'center' }}>
        <M s={32} w={600} c={k.grey} header>Liquid Assets</M>
        <M s={38} w={700} lines={1}>{spaced(f(kindTotal(values, m.accounts, LIQUID)))}</M>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {COLUMNS.map((c, i) => {
          const h = Math.max(56, (Math.max(0, totals[i]) / max) * HEIGHT);
          return (
            <Pressable key={c.kind} onPress={() => { tick(); smooth(false); setOpen(open === c.kind ? null : c.kind); }} style={{ flex: 1, alignItems: 'center', gap: 10 }}
              accessibilityRole="button" aria-expanded={open === c.kind} accessibilityLabel={`${c.label} ${f(totals[i])}`}>
              <View style={{ width: '100%', height: HEIGHT, borderRadius: 24, overflow: 'hidden', backgroundColor: k.soft, borderWidth: open === c.kind ? 2 : 0, borderColor: k.ink, justifyContent: 'flex-end', padding: 4 }}>
                <Svg width="100%" height={HEIGHT} style={{ position: 'absolute', top: 0, left: 0 }}>
                  {Array.from({ length: 60 }, (_, j) => <Line key={j} x1={0} y1={j * 12 - 160} x2={220} y2={j * 12 + 60} stroke={k.line} strokeWidth={2} />)}
                </Svg>
                <View style={{ height: h, borderRadius: 20, backgroundColor: c.color, alignItems: 'center', paddingTop: 10, gap: 8 }}>
                  <View style={{ width: 34, height: 4, borderRadius: 2, backgroundColor: c.ink, opacity: 0.7 }} />
                  <M s={11.5} w={700} c={c.ink} lines={1}>{f(totals[i])}</M>
                </View>
              </View>
              <M s={13} w={600} c={k.sub} lines={1}>{c.label}</M>
            </Pressable>
          );
        })}
      </View>
      {column ? (
        <View style={{ gap: 8 }}>
          <M s={15} w={700}>{`${column.label}: what's in there now`}</M>
          <Balances key={column.kind} kind={column.kind} d={d} placeholder={column.hint} />
        </View>
      ) : <M s={13} c={k.grey} style={{ textAlign: 'center' }}>Tap a column to add accounts and update balances.</M>}
    </Page>
  );
}
