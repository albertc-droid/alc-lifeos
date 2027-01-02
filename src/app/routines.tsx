import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { startRoutine } from '@/components/Routines';
import { Btn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { success } from '@/lib/haptics';
import { historyText, ROUTINE, routinesIn, sizeText, STARTERS } from '@/lib/routines';
import { settle } from '@/lib/settle';
import { uid, useStore } from '@/lib/store';
import type { Routine } from '@/lib/types';
import { useTheme } from '@/theme';

/** Routines (v1.81.0): a few steps in a row, one at a time, with a timer where it helps. */
export default function Routines() {
  const t = useTheme();
  const all = routinesIn(useStore(useShallow((s) => s.prefs)));
  const [name, setName] = useState('');
  const make = (r: Pick<Routine, 'name' | 'part' | 'steps'>) => {
    const id = `${ROUTINE}${uid()}`;
    success(); settle();
    useStore.getState().upsert('prefs', { id, updatedAt: 0, routine: { ...r, log: {}, createdAt: Date.now() } });
    setName('');
    router.push({ pathname: '/routine', params: { id } });
  };
  const add = () => { if (name.trim()) make({ name: name.trim().slice(0, 40), part: /morning|pagi/i.test(name) ? 'morning' : /evening|night|bed|malam/i.test(name) ? 'evening' : 'any', steps: [] }); };
  const left = STARTERS.filter((s) => !all.some((x) => x.r.name.toLowerCase() === s.name.toLowerCase()));
  return (
    <Screen eyebrow="One thing at a time" title="Routines" back sub="Tell Buddy “start my morning” and he walks you through it.">
      {all.length ? (
        <Section label="Yours" gap={0}>
          {all.map(({ id, r }) => (
            <Row key={id} style={{ borderBottomWidth: 1, borderBottomColor: t.lineSoft, gap: 12 }}>
              <Pressable onPress={() => router.push({ pathname: '/routine', params: { id } })} accessibilityRole="button" accessibilityLabel={`Edit ${r.name}`}
                style={({ pressed }) => ({ flex: 1, paddingVertical: 12, gap: 2, opacity: pressed ? 0.6 : 1 })}>
                <T v="bodyMedium">{r.name}</T>
                <T v="meta" c="mute">{r.steps.length ? `${sizeText(r.steps)} · ${historyText(r)}` : 'No steps yet'}</T>
              </Pressable>
              {r.steps.length ? <Btn small label="Start" icon="play" a11y={`Start ${r.name}`} onPress={() => startRoutine(id)} /> : null}
            </Row>
          ))}
        </Section>
      ) : <Empty text="None yet. Borrow one below and bend it into shape." />}
      <Section label="New routine" gap={10}>
        <Row>
          <View style={{ flex: 1 }}><Field value={name} onChangeText={setName} onSubmitEditing={add} returnKeyType="done" placeholder="Gym bag, Sunday reset…" accessibilityLabel="Routine name" /></View>
          <Btn label="Make it" icon="add" onPress={add} disabled={!name.trim()} />
        </Row>
        {left.length ? (
          <>
            <Muted>Or start from one of these:</Muted>
            <Row wrap>{left.map((s) => <Btn key={s.name} small kind="ghost" label={s.name} a11y={`Start from ${s.name}`} onPress={() => make({ name: s.name, part: s.part, steps: s.steps.map(([title, mins]) => ({ id: uid(), title, mins })) })} />)}</Row>
          </>
        ) : null}
      </Section>
    </Screen>
  );
}
