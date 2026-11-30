import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { selectAreas, selectGoals, useStore } from '@/lib/store';
import { biggestGaps, fmtGap, gapNeedingGoal } from '@/lib/why';
import { type, useTheme } from '@/theme';
import { Btn } from './ui';

/** "Biggest gaps  Money 4→8 · Health 5→8", plus a nudge to set a goal where none exists. */
export function Gaps({ showWhenNone, compact }: { showWhenNone?: boolean; compact?: boolean }) {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals));
  const gaps = biggestGaps(areas);
  const tx = compact ? type.small : type.body;
  if (!gaps.length) {
    return showWhenNone && areas.length ? <Text style={[type.small, { color: t.mute }]}>No gaps: every area is at or above its target.</Text> : null;
  }
  const needs = gapNeedingGoal(gaps, goals);
  return (
    <View style={{ gap: 4 }}>
      <Text style={[tx, { color: t.ink2 }]}>
        <Text style={[tx, { fontFamily: type.smallSemi.fontFamily, color: t.ink }]}>Biggest gaps  </Text>
        {gaps.map(fmtGap).join(' · ')}
      </Text>
      {needs ? (
        <View style={{ alignItems: 'flex-start', marginLeft: -6 }}>
          <Btn small kind="quiet" icon="flag-outline" label={`Set a goal for ${needs.name}?`}
            onPress={() => router.push({ pathname: '/goals', params: { area: needs.id } })} />
        </View>
      ) : null}
    </View>
  );
}
