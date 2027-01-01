import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Headstone, lastWords } from '@/components/Stuck';
import { Btn, Empty, Muted, Row, Screen, Section, T } from '@/components/ui';
import { success, tick } from '@/lib/haptics';
import { settle } from '@/lib/settle';
import { today, useStore } from '@/lib/store';
import { digUp, graves } from '@/lib/stuck';

/** The graveyard (v1.72.0): every task that was buried. Tap a stone to read it, or dig it up. */
export default function Graveyard() {
  const all = useStore(useShallow((s) => graves(Object.values(s.tasks))));
  const [open, setOpen] = useState<string | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const it = all.find((x) => x.id === open);
  return (
    <Screen eyebrow="Rest in peace" title="The graveyard" back
      sub={all.length ? `${all.length} ${all.length === 1 ? 'task' : 'tasks'} you were brave enough to let go.` : 'Quiet out here.'}>
      {back ? <Muted>{`“${back}” walks again. It’s on today’s list.`}</Muted> : null}
      {it ? (
        <Section gap={10}>
          <T v="quote">{lastWords(it)}</T>
          <Row>
            <Btn small kind="ghost" label={`Dig up “${it.title.length > 24 ? `${it.title.slice(0, 23)}…` : it.title}”`} icon="arrow-up-outline"
              onPress={() => { success(); settle(); useStore.getState().patch('tasks', it.id, digUp(today())); setBack(it.title); setOpen(null); }} />
          </Row>
        </Section>
      ) : null}
      {all.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
          {all.map((x) => (
            <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`Headstone: ${x.title}`} aria-expanded={open === x.id}
              onPress={() => { tick(); settle(); setBack(null); setOpen(open === x.id ? null : x.id); }}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : open && open !== x.id ? 0.55 : 1 })}>
              <Headstone task={x} />
            </Pressable>
          ))}
        </View>
      ) : <Empty text="No graves yet. Push a task back five times and Buddy will bring the shovel." />}
    </Screen>
  );
}
