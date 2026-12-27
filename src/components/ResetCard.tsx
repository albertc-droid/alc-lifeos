import { router } from 'expo-router';
import { LayoutAnimation, Platform, View } from 'react-native';
import { addDays, fmtDay } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { goalYear, isNewYear, RESET_ID, resetDue, resetName } from '@/lib/reset';
import { useReset } from '@/lib/resetStore';
import { selectReset, today, useStore } from '@/lib/store';
import { useTheme } from '@/theme';
import { BuddyFace } from './Buddy';
import { scoreCard } from './ScoreCards';
import { Btn, Row, T } from './ui';

/** Days "Later" hides the card: soon again around New Year, a week for a check-in. */
const LATER = { 'new-year': 3, 'check-in': 7 } as const;

/**
 * The way into the reset (v1.52.0). On Today it's a card, only when it's due (around New Year, or three months after the last
 * one). On Goals (`always`) there's a quiet line the rest of the year.
 */
export function ResetCard({ always }: { always?: boolean }) {
  const t = useTheme();
  const d = today();
  const prefs = useStore(selectReset);
  const started = useReset((s) => s.step !== null);
  const due = resetDue(prefs, d);
  const open = () => router.push('/reset');

  if (!due) {
    if (!always) return null;
    const next = prefs?.reset?.next;
    return (
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <T v="small" c="mute" style={{ flexShrink: 1 }}>{next && next > d ? `Next goals check-in: ${fmtDay(next)}` : 'Look back, clear out, pick what matters.'}</T>
        <Btn small kind="quiet" icon="flag-outline" label={started ? 'Carry on' : resetName(d)} a11y={started ? `Carry on with your ${resetName(d)}` : resetName(d)} onPress={open} />
      </Row>
    );
  }
  const later = () => {
    if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity'));
    tick();
    useStore.getState().upsert('prefs', { ...(prefs ?? { id: RESET_ID, updatedAt: 0 }), deleted: false, reset: { ...(prefs?.reset ?? {}), hiddenUntil: addDays(d, LATER[due]) } });
  };
  const fresh = due === 'new-year' && isNewYear(d);
  return (
    <View style={[scoreCard(t), { gap: 12 }]}>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={36} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="title" accessibilityRole="header">{fresh ? `Ready for ${goalYear(d)}?` : 'Three months on.'}</T>
          <T v="small" c="ink2">{fresh ? 'Ten calm minutes: look back, clear out, and pick up to three goals that get a real day in your week.' : 'Which goals still matter? Ten minutes to look back and pick again.'}</T>
        </View>
      </Row>
      <Row wrap>
        <Btn small label={started ? 'Carry on' : 'Start'} icon="arrow-forward" a11y={`${started ? 'Carry on with' : 'Start'} your ${resetName(d)}`} onPress={open} />
        <Btn small kind="quiet" label="Later" a11y={`Later: hide the ${resetName(d)} for ${LATER[due]} days`} onPress={later} />
      </Row>
    </View>
  );
}
