import { router } from 'expo-router';
import { useMemo } from 'react';
import { LayoutAnimation, Platform, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { tick } from '@/lib/haptics';
import { MOODS } from '@/lib/labels';
import { fmtMonth } from '@/lib/money';
import { monthRecap, RECAP_ID, recapDue, recapLine, type RecapData } from '@/lib/recap';
import { today, useStore } from '@/lib/store';
import { useTheme } from '@/theme';
import { BuddyFace } from './Buddy';
import { useMoney } from './Money';
import { scoreCard } from './ScoreCards';
import { Btn, Row, T } from './ui';

/** Everything a recap is worked out from. Deleted records are left for recap.ts to skip. */
export function useRecapData(): RecapData {
  const money = useMoney();
  const maps = useStore(useShallow((s) => ({
    spends: s.spends, incomes: s.incomes, habits: s.habits, journal: s.journal, entries: s.entries, health: s.health,
    tasks: s.tasks, goals: s.goals, focus: s.focus, friction: s.friction, reads: s.reads, people: s.people,
  })));
  return useMemo(() => {
    const all = <T,>(r: Record<string, T> | undefined) => Object.values(r ?? {});
    return {
      money, spends: all(maps.spends), incomes: all(maps.incomes), habits: all(maps.habits), journal: all(maps.journal),
      entries: all(maps.entries), health: all(maps.health), tasks: all(maps.tasks), goals: all(maps.goals), focus: all(maps.focus),
      friction: all(maps.friction), reads: all(maps.reads), people: all(maps.people),
    };
  }, [money, maps]);
}

/** Remember that this month's recap has been seen, on every device. */
export function markRecapSeen(month: string) {
  const cur = useStore.getState().prefs?.[RECAP_ID];
  if (!cur?.deleted && cur?.recapSeen && cur.recapSeen >= month) return;
  useStore.getState().upsert('prefs', { ...(cur ?? { id: RECAP_ID, updatedAt: 0 }), deleted: false, recapSeen: month });
}

/** Today, in the first week of a month: last month's recap is ready (v1.56.0). Gone once opened or put away. */
export function RecapCard() {
  const d = today();
  const seen = useStore((s) => (s.prefs?.[RECAP_ID]?.deleted ? null : s.prefs?.[RECAP_ID]?.recapSeen));
  const month = recapDue(seen, d);
  return month ? <Ready month={month} d={d} /> : null;
}

/** Split off so the month is only added up while the card could show. */
function Ready({ month, d }: { month: string; d: string }) {
  const t = useTheme();
  const data = useRecapData();
  const r = useMemo(() => monthRecap(data, month, d), [data, month, d]);
  if (r.empty) return null;
  const name = fmtMonth(month, `${month}-01`);
  const notNow = () => {
    if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity'));
    tick();
    markRecapSeen(month);
  };
  return (
    <View style={[scoreCard(t), { gap: 12 }]}>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={36} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="title" accessibilityRole="header">{`Your ${name}, on one page.`}</T>
          <T v="small" c="ink2">{recapLine(r, MOODS) || 'See how it went.'}</T>
        </View>
      </Row>
      <Row wrap>
        <Btn small label="See it" icon="arrow-forward" a11y={`See your ${name} recap`} onPress={() => router.push({ pathname: '/recap', params: { month } })} />
        <Btn small kind="quiet" label="Not now" a11y={`Not now: put away the ${name} recap`} onPress={notNow} />
      </Row>
    </View>
  );
}
