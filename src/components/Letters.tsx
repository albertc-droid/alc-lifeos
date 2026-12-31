import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { View } from 'react-native';
import { BuddyFace } from '@/components/Buddy';
import { scoreCard } from '@/components/ScoreCards';
import { Btn, Row, T } from '@/components/ui';
import { fmtDate } from '@/lib/renewals';
import { readyLetters } from '@/lib/letters';
import { selectLetters, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/** Today, once a letter's day has come and it hasn't been opened. */
export function LetterCard({ d }: { d: string }) {
  const t = useTheme();
  const ready = readyLetters(useStore(useShallow(selectLetters)), d);
  if (!ready.length) return null;
  return (
    <View style={[scoreCard(t), { gap: 12 }]}>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={36} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="title" accessibilityRole="header">A letter from past you.</T>
          <T v="small" c="ink2">{ready.length > 1 ? `${ready.length} are ready to open.` : `Written ${fmtDate(ready[0].writtenOn, d)}. It has waited long enough.`}</T>
        </View>
      </Row>
      <Row><Btn small label="Open it" icon="mail-open-outline" onPress={() => router.push('/letters')} /></Row>
    </View>
  );
}
