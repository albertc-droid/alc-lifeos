import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { LayoutAnimation, Platform, Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { KINDS, newCatchUp, reachOut } from '@/lib/people';
import { selectPeople, uid, useStore } from '@/lib/store';
import type { CatchUp, Person } from '@/lib/types';
import { type, useTheme } from '@/theme';
import { Btn, Chip, Row, Section, T } from './ui';

const native = Platform.OS !== 'web';
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

/** Log a catch-up (today by default): a light tick on phones and a soft re-layout, like everything else in Buddy. */
export function logCatchUp(person: Person, kind: CatchUp['kind'], date: string, note?: string) {
  smooth();
  Haptics.selectionAsync().catch(() => {});
  useStore.getState().patch('people', person.id, { log: [...(person.log ?? []), newCatchUp(uid(), kind, date, note)] });
}

const RELATION_COLORS: Record<string, string> = { Family: '#F59E0B', Partner: '#EC4899', Friend: '#22C55E', Work: '#3B82F6', Other: '#8B8A85' };

/** A round initial, tinted by relation. */
export function Avatar({ person, size = 36 }: { person: Pick<Person, 'name' | 'relation'>; size?: number }) {
  const c = RELATION_COLORS[person.relation ?? ''] ?? RELATION_COLORS.Other;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${c}33`, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[type.smallSemi, { color: c, fontSize: size * 0.42 }]}>{(person.name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

/**
 * Today's "Reach out" card (v1.16.0): birthdays in the next week and the most overdue catch-ups, each with one-tap
 * Called / Messaged / Met and "+ Today" (a task for today). Nothing due: one quiet line. No people yet: an invitation.
 */
export function ReachOutCard({ d }: { d: string }) {
  const t = useTheme();
  const people = useStore(useShallow(selectPeople));
  const list = reachOut(people, d, 3);
  const open = () => router.push('/people');

  if (!people.length) {
    return (
      <Section label="Reach out" gap={8}>
        <T v="small" c="ink2">Add the people who matter, and Buddy nudges you when it's been a while, and before birthdays.</T>
        <View style={{ alignItems: 'flex-start' }}><Btn small kind="ghost" icon="person-add-outline" label="Add people" onPress={open} /></View>
      </Section>
    );
  }
  return (
    <Section label="Reach out" right={<Btn small kind="quiet" label="People" icon="people-outline" a11y="Open People" onPress={open} />} gap={10}>
      {list.length ? list.map((r) => (
        <View key={r.person.id} style={{ gap: 8, paddingBottom: 6 }}>
          <Pressable onPress={() => router.push({ pathname: '/person', params: { id: r.person.id } })} accessibilityRole="button" accessibilityLabel={`Open ${r.person.name}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}>
            <Avatar person={r.person} size={32} />
            {r.why === 'birthday' ? <Ionicons name="gift-outline" size={15} color={t.ember} /> : null}
            <T v="body" style={{ flex: 1, fontSize: 15 }}>{r.text}</T>
          </Pressable>
          <Row wrap style={{ gap: 6, marginLeft: 42 }}>
            {KINDS.map((k) => <Chip key={k.kind} label={k.label} onPress={() => logCatchUp(r.person, k.kind, d)} />)}
            <Chip label={r.why === 'birthday' && r.order > 0 ? 'Plan something' : '+ Today'} onPress={() => {
              // Ahead of time it's about the present; on the day it's the call.
              if (r.why === 'birthday' && r.order > 0) { router.push({ pathname: '/person', params: { id: r.person.id } }); return; }
              useStore.getState().quickAdd(r.why === 'birthday' ? `Wish ${r.person.name} a happy birthday` : `Reach out to ${r.person.name}`, { due: d });
              Haptics.selectionAsync().catch(() => {});
            }} />
          </Row>
        </View>
      )) : <T v="small" c="mute">Everyone's up to date.</T>}
    </Section>
  );
}
