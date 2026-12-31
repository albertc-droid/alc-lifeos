import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Muted, Row, Screen, Section, T } from '@/components/ui';
import { factorLine, ranked, spendWhy, type Factor } from '@/lib/spendWhy';
import { today, useStore } from '@/lib/store';
import { radius, useTheme } from '@/theme';

/**
 * What makes you spend (v1.61.0): day-to-day spending against mood, sleep, energy and weekends, worked out on the device.
 * It says so plainly when there aren't enough days to tell.
 */
export default function SpendWhyPage() {
  const d = today();
  const money = useMoney();
  const { f } = useMoneyFmt();
  const maps = useStore(useShallow((s) => ({ spends: s.spends, journal: s.journal, entries: s.entries, health: s.health })));
  const why = useMemo(() => spendWhy({
    spends: Object.values(maps.spends ?? {}), journal: Object.values(maps.journal), entries: Object.values(maps.entries), health: Object.values(maps.health ?? {}),
  }, d), [maps, d]);
  const cat = (id: string | null) => money.categories.find((c) => c.id === id)?.name;

  return (
    <Screen eyebrow="Money" title="What makes you spend" back right={<HideAmounts />}
      sub={why.days ? `${why.days} days looked at · ${f(Math.round(why.usual))} on a usual day` : 'Nothing to go on yet.'}>
      {why.days ? (
        <Section gap={10}>
          {ranked(why.factors).map((x) => <FactorCard key={x.id} x={x} line={factorLine(x, (n) => f(Math.round(n)))} top={x.result === 'more' ? cat(x.a.top) : undefined} />)}
          <Muted>A pattern, not proof: a rough day and a big spend can share a cause. Bills are left out, and so is today.</Muted>
        </Section>
      ) : (
        <Section gap={10}>
          <Muted>Log what you spend and check in with your mood. After a couple of weeks this page starts to notice things.</Muted>
          <Row><Btn small label="Log a spend" icon="add" onPress={() => router.push('/spend')} /></Row>
        </Section>
      )}
    </Screen>
  );
}

function FactorCard({ x, line, top }: { x: Factor; line: string; top?: string }) {
  const t = useTheme();
  const thin = x.result === 'thin';
  const most = Math.max(x.a.avg, x.b.avg, 1);
  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.l, padding: 14, gap: 10 }}>
      <T v="label" c="mute">{x.title}</T>
      <T v="body" c={thin ? 'mute' : 'ink'}>{line}</T>
      {thin ? null : [x.a, x.b].map((s, i) => (
        <View key={s.label} style={{ gap: 4 }}>
          <T v="meta" c="mute">{`${s.label} · ${s.days} days`}</T>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.field, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(2, (s.avg / most) * 100)}%`, height: 8, backgroundColor: i === 0 && x.result === 'more' ? t.ember : t.ink2 }} />
          </View>
        </View>
      ))}
      {top && !thin ? <T v="small" c="ink2">{`Mostly on ${top}.`}</T> : null}
    </View>
  );
}
