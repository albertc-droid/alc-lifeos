import { router } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { View } from 'react-native';
import { useMoneyFmt } from '@/components/Money';
import { Btn, Muted, Progress, Row, Section, T } from '@/components/ui';
import { dueLabel } from '@/lib/dates';
import { selectSpends, selectTrips, useStore } from '@/lib/store';
import { currentTrip, tripPhase, tripSummary } from '@/lib/trips';

/** Today, while a trip is on (or starts tomorrow): what's spent and what's left a day. */
export function TripCard({ d }: { d: string }) {
  const trips = useStore(useShallow(selectTrips));
  const spends = useStore(useShallow(selectSpends));
  const { f } = useMoneyFmt();
  const trip = currentTrip(trips, d);
  if (!trip) return null;
  const s = tripSummary(trip, spends, d);
  const ahead = tripPhase(trip, d) === 'ahead';
  const open = () => router.push({ pathname: '/trip', params: { id: trip.id } });
  return (
    <Section label={ahead ? `Trip ${dueLabel(trip.from, d).text.toLowerCase()}` : `On a trip · day ${s.day} of ${s.days}`}
      right={<Btn small kind="quiet" label="Open" icon="airplane-outline" a11y={`Open ${trip.name}`} onPress={open} />} gap={8}>
      <T v="title">{trip.name}</T>
      <T v="small" c="ink2">{[trip.budget ? `${f(s.spent)} of ${f(trip.budget)}` : `${f(s.spent)} spent`,
        s.perDay !== null && !ahead ? `${f(s.perDay)} a day left` : null].filter(Boolean).join(' · ')}</T>
      {trip.budget ? <View><Progress value={Math.min(1, s.spent / trip.budget)} /></View> : null}
      {s.left !== null && s.left < 0 ? <Muted>{`${f(-s.left)} over. Holidays do that.`}</Muted> : null}
      {ahead ? <Row><Btn small kind="ghost" label="Check the packing list" icon="checkbox-outline" onPress={open} /></Row> : null}
    </Section>
  );
}
