// Before you meet (v1.72.0): Today shows who's coming up and what's worth remembering about them. Tap for their page.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoneyFmt } from '@/components/Money';
import { useDayItems, useNowMinute } from '@/components/Time';
import { Section, T, type IconName } from '@/components/ui';
import { brief, meetings, type BriefLine } from '@/lib/meet';
import { selectPeople, selectSpends, selectTasks, today, useStore } from '@/lib/store';
import { fmtTime } from '@/lib/time';
import { radius, useTheme } from '@/theme';

const ICON: Record<BriefLine['kind'], IconName> = {
  promised: 'hand-left-outline', waiting: 'hourglass-outline', owes: 'wallet-outline', owe: 'wallet-outline', talked: 'chatbubble-outline', note: 'bulb-outline',
};

export function MeetCard({ d }: { d: string }) {
  const t = useTheme();
  const { items } = useDayItems(d);
  const now = useNowMinute();
  const people = useStore(useShallow(selectPeople));
  const tasks = useStore(useShallow(selectTasks));
  const spends = useStore(useShallow(selectSpends));
  const { f } = useMoneyFmt();
  if (!people.length || !items.length) return null;
  // Until it's half over: the first minutes are when a name slips.
  const coming = meetings(items.map((x) => ({ ...x, date: d })), people).filter((m) => d !== today() || m.start + m.mins / 2 > now)
    .map((m) => ({ m, who: m.people.map((p) => ({ p, lines: brief(p, { tasks, spends, today: d, f }) })).filter((x) => x.lines.length) }))
    .filter((x) => x.who.length).slice(0, 2);
  if (!coming.length) return null;
  return (
    <Section label="Before you meet" gap={10}>
      {coming.map(({ m, who }) => who.map(({ p, lines }) => (
        <Pressable key={`${m.id}-${p.id}`} onPress={() => router.push({ pathname: '/person', params: { id: p.id } })} accessibilityRole="button"
          accessibilityLabel={`${p.name} at ${fmtTime(m.start)}. ${lines.map((l) => l.text).join('. ')}`}
          style={({ pressed }) => ({ backgroundColor: t.block, borderRadius: radius.l, padding: 14, gap: 8, opacity: pressed ? 0.75 : 1 })}>
          <View>
            <T v="bodyMedium">{p.name}</T>
            <T v="small" c="mute" numberOfLines={1}>{`${fmtTime(m.start)} · ${m.title}`}</T>
          </View>
          {lines.map((l) => (
            <View key={l.text} style={{ flexDirection: 'row', gap: 8 }}>
              <Ionicons name={ICON[l.kind]} size={15} color={l.kind === 'promised' || l.kind === 'owe' ? t.ember : t.mute} style={{ marginTop: 3 }} />
              <T v="small" c="ink2" style={{ flex: 1 }}>{l.text}</T>
            </View>
          ))}
        </Pressable>
      )))}
    </Section>
  );
}
