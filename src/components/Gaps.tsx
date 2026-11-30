import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { selectAreas, selectGoals, useStore } from '@/lib/store';
import { biggestGaps, fmtGap, gapNeedingGoal } from '@/lib/why';
import { useTheme } from '@/theme';
import { Btn } from './ui';

/** "Biggest gaps: Money 4→8 · Health 5→8", plus a nudge to set a goal where none exists. */
export function Gaps({ showWhenNone }: { showWhenNone?: boolean }) {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const gaps = biggestGaps(areas);
  if (!gaps.length) {
    return showWhenNone && areas.length ? <Text style={{ color: t.mute, fontSize: 14 }}>No gaps: every area is at or above its target.</Text> : null;
  }
  const needs = gapNeedingGoal(gaps, goals);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: t.ink, fontSize: 15 }}>
        <Text style={{ fontWeight: '700' }}>Biggest gaps: </Text>
        {gaps.map(fmtGap).join(' · ')}
      </Text>
      {needs ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Btn small kind="ghost" icon="flag-outline" label={`Set a goal for ${needs.name}?`}
            onPress={() => router.push({ pathname: '/goals', params: { area: needs.id } })} />
        </View>
      ) : null}
    </View>
  );
}
