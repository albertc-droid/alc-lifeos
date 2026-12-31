import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Avatar } from '@/components/People';
import { Btn, Empty, Field, Row, Screen, Section, T } from '@/components/ui';
import { cadenceLabel, dueRatio, fmtAgo, lastCatchUp, latest, nextBirthday, reachOut } from '@/lib/people';
import { selectPeople, today, uid, useStore } from '@/lib/store';
import type { Person } from '@/lib/types';
import { useTheme } from '@/theme';

/** People (v1.16.0): who's due for a catch-up, upcoming birthdays, and everyone; add someone in one line. */
export default function People() {
  const people = useStore(useShallow(selectPeople));
  const d = today();
  const [name, setName] = useState('');
  const due = reachOut(people, d, 50);

  const add = () => {
    const n = name.trim();
    if (!n) return;
    const id = uid();
    useStore.getState().upsert('people', { id, name: n, relation: null, cadenceDays: 30, birthday: null, notes: '', log: [], createdAt: Date.now(), updatedAt: Date.now() });
    setName('');
    router.push({ pathname: '/person', params: { id } });
  };

  return (
    <Screen eyebrow="Who matters" title="People" back sub={people.length ? `${people.length} ${people.length === 1 ? 'person' : 'people'}${due.length ? ` · ${due.length} to reach out to` : ''}` : undefined}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={name} onChangeText={setName} onSubmitEditing={add} returnKeyType="done" placeholder="Add someone: Dad, Sarah, Coach Tim…" accessibilityLabel="Add someone" />
        </View>
        <Btn label="Add" icon="add" onPress={add} disabled={!name.trim()} />
      </Row>
      {due.length ? (
        <Section label="Reach out" gap={2}>
          {due.map((r) => <PersonRow key={r.person.id} p={r.person} d={d} highlight={r.text} birthday={r.why === 'birthday'} />)}
        </Section>
      ) : null}
      <Section label="Everyone" gap={2}>
        {people.length ? people.map((p) => <PersonRow key={p.id} p={p} d={d} />)
          : <Empty text="No one yet. Start with the few people you'd most regret losing touch with." />}
      </Section>
    </Screen>
  );
}

function PersonRow({ p, d, highlight, birthday }: { p: Person; d: string; highlight?: string; birthday?: boolean }) {
  const t = useTheme();
  const nb = nextBirthday(p.birthday, d);
  const meta = highlight ?? [
    latest(p, 'job'), p.relation, p.cadenceDays ? cadenceLabel(p.cadenceDays) : null,
    `last talked ${fmtAgo(lastCatchUp(p), d)}`,
    nb && nb.inDays <= 30 ? `birthday in ${nb.inDays} ${nb.inDays === 1 ? 'day' : 'days'}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => router.push({ pathname: '/person', params: { id: p.id } })} accessibilityRole="button" accessibilityLabel={`${p.name}. ${meta}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderColor: t.lineSoft, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <Avatar person={p} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="bodyMedium">{p.name}</T>
        <T v="small" c={highlight ? (birthday ? 'ember' : 'ink2') : 'mute'} numberOfLines={1}>{highlight ? (birthday ? highlight : `Due · ${highlight.split(' · ')[1] ?? ''}`) : meta}</T>
      </View>
      {dueRatio(p, d) >= 1 && !highlight ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.ember }} /> : null}
      <Ionicons name="chevron-forward" size={14} color={t.faint} />
    </Pressable>
  );
}
