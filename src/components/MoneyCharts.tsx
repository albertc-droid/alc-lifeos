import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { categoryShares, fmtMonth, weekTotals } from '@/lib/money';
import { tick } from '@/lib/haptics';
import { selectSpends, today, useStore } from '@/lib/store';
import type { MoneyCategory } from '@/lib/types';
import { radius, useTheme } from '@/theme';
import { CatIcon, useMoney, useMoneyFmt } from './Money';
import { Muted, Row, Section, T } from './ui';

/**
 * One colour per spending category, always the same one (never by rank). Checked for colour blindness on Buddy's
 * light and dark grounds; the list beside the ring names every slice, so colour is never the only clue.
 */
const COLORS: Record<string, [light: string, dark: string]> = {
  food: ['#257de0', '#338ced'],
  groceries: ['#f47230', '#e76624'],
  transport: ['#00b894', '#00a888'],
  bills: ['#f2a600', '#d28e05'],
  shopping: ['#ee7fac', '#e24d8b'],
  fun: ['#008a17', '#0aac23'],
  health: ['#6a4ce2', '#9887ef'],
  other: ['#ec4647', '#eb6263'],
};

const BAR = 96;

/** A month in two pictures: what each week cost, and where it went. Nothing to draw, nothing shown. */
export function MonthCharts({ month }: { month: string }) {
  const m = useMoney();
  const spends = useStore(useShallow(selectSpends));
  const { f } = useMoneyFmt();
  const shares = categoryShares(m, spends, month);
  if (!shares.length) return null;
  const total = shares.reduce((a, x) => a + x.spent, 0);
  return (
    <>
      <Section label="Week by week" meta={fmtMonth(month, today())} gap={8}>
        <WeekBars month={month} />
      </Section>
      <Section label="Where it went" meta={f(total)} gap={8}>
        <CategoryRing shares={shares} total={total} />
      </Section>
    </>
  );
}

/** Bars by week. The biggest is labelled; tap another to read it. This week is in ember. */
function WeekBars({ month }: { month: string }) {
  const t = useTheme();
  const spends = useStore(useShallow(selectSpends));
  const { f, short } = useMoneyFmt();
  const weeks = weekTotals(spends, month);
  const max = Math.max(...weeks.map((w) => w.total), 1);
  const [picked, setPicked] = useState<number | null>(null);
  const d = today();
  const now = d.slice(0, 7) === month ? Math.floor((Number(d.slice(8, 10)) - 1) / 7) : -1;
  const peak = weeks.reduce((best, w, i) => (w.total > weeks[best].total ? i : best), 0);
  const shown = picked !== null && picked < weeks.length ? picked : peak;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 2 }}>
        {weeks.map((w, i) => (
          <Pressable key={w.label} style={{ flex: 1, alignItems: 'center', gap: 4 }} onPress={() => { tick(); setPicked(i); }}
            accessibilityRole="button" accessibilityLabel={`${w.label}, days ${w.from} to ${w.to}, ${f(w.total)}`} aria-selected={shown === i}>
            <View style={{ height: BAR + 18, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
              {shown === i && w.total > 0 ? <T v="metaMedium" numberOfLines={1}>{short(w.total)}</T> : null}
              <View style={{
                width: '62%', maxWidth: 44, marginTop: 2, height: w.total ? Math.max(4, (w.total / max) * BAR) : 2,
                borderTopLeftRadius: 4, borderTopRightRadius: 4,
                backgroundColor: !w.total ? t.line : i === now ? t.ember : t.ink, opacity: !w.total || shown === i || i === now ? 1 : 0.55,
              }} />
            </View>
            <T v="metaMedium" c={shown === i ? 'ink' : 'mute'}>{w.label}</T>
            <T v="meta" c="mute">{w.from}–{w.to}</T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The ring, then each slice by name. Tap a row to put it in the middle. */
function CategoryRing({ shares, total }: { shares: { cat: MoneyCategory; spent: number; share: number }[]; total: number }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const [picked, setPicked] = useState<string | null>(null);
  const size = 196;
  const stroke = 18;
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  const gap = shares.length > 1 ? 2 : 0;
  const color = (id: string) => (COLORS[id] ?? COLORS.other)[t.dark ? 1 : 0];
  const one = shares.find((x) => x.cat.id === picked);
  const pick = (id: string) => { tick(); setPicked((p) => (p === id ? null : id)); };
  let from = 0;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', top: 0, left: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg width={size} height={size}>
            {shares.map((x) => {
              const len = Math.max(1, x.share * around - gap);
              const start = from;
              from += x.share * around;
              return (
                <Circle key={x.cat.id} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color(x.cat.id)} strokeWidth={stroke}
                  strokeDasharray={[len, around - len]} strokeDashoffset={-start} opacity={picked && picked !== x.cat.id ? 0.25 : 1}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`} />
              );
            })}
          </Svg>
        </View>
        <View style={{ alignItems: 'center', maxWidth: size - stroke * 2 - 16 }}>
          <T v="meta" c="mute">{one ? one.cat.name : 'Total'}</T>
          <T v="title" numberOfLines={1} adjustsFontSizeToFit>{f(one ? one.spent : total)}</T>
          <T v="meta" c="mute">{one ? `${Math.round(one.share * 100)}%` : `${shares.length} ${shares.length === 1 ? 'category' : 'categories'}`}</T>
        </View>
      </View>
      <View>
        {[...shares].sort((a, b) => b.spent - a.spent).map((x) => (
          <Pressable key={x.cat.id} onPress={() => pick(x.cat.id)} accessibilityRole="button" aria-selected={picked === x.cat.id}
            accessibilityLabel={`${x.cat.name}, ${f(x.spent)}, ${Math.round(x.share * 100)} percent`}
            style={{ borderRadius: radius.s, backgroundColor: picked === x.cat.id ? t.block : 'transparent' }}>
            <Row style={{ minHeight: 44, gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color(x.cat.id) }} />
              <CatIcon cat={x.cat} />
              <T v="small" style={{ flex: 1 }} numberOfLines={1}>{x.cat.name}</T>
              <Muted>{`${Math.round(x.share * 100)}%`}</Muted>
              <T v="smallMedium" style={{ minWidth: 76, textAlign: 'right' }}>{f(x.spent)}</T>
            </Row>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
