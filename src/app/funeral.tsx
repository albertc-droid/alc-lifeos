import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BuddyFace } from '@/components/Buddy';
import { Rise } from '@/components/Press';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Headstone, lastWords } from '@/components/Stuck';
import { Btn, Empty, Row, T } from '@/components/ui';
import { success, tick } from '@/lib/haptics';
import { settle } from '@/lib/settle';
import { today, useStore } from '@/lib/store';
import { bury } from '@/lib/stuck';
import type { Task } from '@/lib/types';

/** A tiny funeral (v1.72.0) for a task that was never going to happen. Nothing is gone for good: it can be dug up again. */
export default function Funeral() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const task = useStore((s) => (id ? s.tasks[id] : undefined));
  const [before, setBefore] = useState<Task | null>(null);
  const patch = (changes: Partial<Task>) => { settle(); useStore.getState().patch('tasks', task!.id, changes); };
  if (!task || (task.deleted && !task.buried)) return <Sheet title="A tiny funeral"><Empty text="There’s nobody here. It must have got up and left." /></Sheet>;
  const resting = !!task.deleted;

  return (
    <Sheet title="A tiny funeral" onClose={() => closeSheet()}
      footer={(
        <Row wrap>
          {resting ? (
            <>
              <Btn label="Done" icon="checkmark" onPress={() => closeSheet()} />
              <Btn kind="ghost" label="The graveyard" icon="flower-outline" onPress={() => router.replace('/graveyard')} />
              {before ? <Btn kind="quiet" label="Undo" icon="arrow-undo-outline" onPress={() => { tick(); patch({ deleted: false, buried: null, moved: before.moved ?? null }); setBefore(null); }} /> : null}
            </>
          ) : (
            <>
              <Btn label="Say goodbye" icon="flower-outline" onPress={() => { success(); setBefore(task); patch(bury(task, today())); }} />
              <Btn kind="quiet" label="Not yet" onPress={() => closeSheet()} />
            </>
          )}
        </Row>
      )}>
      <View style={{ alignItems: 'center', gap: 18, paddingVertical: 6 }}>
        <Row style={{ gap: 12 }}>
          <BuddyFace size={34} />
          <T v="small" c="ink2" style={{ flexShrink: 1 }} accessibilityLabel={resting ? 'It is at rest' : undefined}>
            {resting ? 'It’s at rest. So are you, a little.' : 'We are gathered here today because somebody kept tapping “tomorrow”.'}
          </T>
        </Row>
        <Rise from={40}><Headstone task={task} big /></Rise>
        <T v="quote" c="ink2" style={{ textAlign: 'center' }}>{lastWords(task)}</T>
        {task.repeat && !resting ? <T v="small" c="ember">This one repeats. Burying it stops it for good.</T> : null}
      </View>
    </Sheet>
  );
}
