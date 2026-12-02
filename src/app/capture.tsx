import { tap } from '@/lib/haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useQuickPreview } from '@/components/QuickAdd';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Field, Muted, Row, Segmented } from '@/components/ui';
import { selectAreas, today, useStore } from '@/lib/store';
import { isUrl, parseNoteLine, parseReadLine } from '@/lib/brain';
import { addNote, addRead } from '@/lib/brainActions';
import { parseFriction } from '@/lib/why';

type Kind = 'task' | 'note' | 'friction' | 'spark';

const COPY: Record<Kind, { placeholder: string; hint: string; done: string }> = {
  task: { placeholder: 'Pay rent tomorrow #money !1', hint: '#area, !1 for high priority, and a day like “fri” or “next week”.', done: 'Add task' },
  note: { placeholder: 'Idea for the blog #work, or paste a link', hint: 'Lands in your notes inbox. A link goes on your reading list.', done: 'Save note' },
  friction: { placeholder: 'Meetings ran over again #work', hint: 'One line. It shows up in this week’s review.', done: 'Log it' },
  spark: { placeholder: 'Live music on a weeknight #fun', hint: 'Something that lights you up. One shows on Today each day.', done: 'Save spark' },
};

/** Quick capture from anywhere: the glass + button, or ⌘K on the web. */
export default function Capture() {
  // `kind` comes from the Quick capture widget (lifeos://capture?kind=note).
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Kind>(params.kind && params.kind in COPY ? (params.kind as Kind) : 'task');
  const [text, setText] = useState('');
  const areas = useStore(useShallow(selectAreas));
  const preview = useQuickPreview(kind === 'task' ? text : '');
  const frictionArea = kind === 'friction' && text.trim() ? areas.find((a) => a.id === parseFriction(text, areas).areaId) : undefined;
  const c = COPY[kind];
  const link = kind === 'note' && isUrl(text.trim().split(/\s+/).pop() ?? '') ? parseReadLine(text, areas) : null;
  const noteArea = kind === 'note' && !link && text.trim() ? areas.find((a) => a.id === parseNoteLine(text, areas).areaId) : undefined;
  const notePreview = link ? `→ Reading list: ${link.title}` : noteArea ? `→ Inbox · ${noteArea.name}` : null;

  const submit = () => {
    if (!text.trim()) return;
    const s = useStore.getState();
    const ok = kind === 'task' ? s.quickAdd(text) : kind === 'note' ? (isUrl(text.trim().split(/\s+/).pop() ?? '') ? addRead(text) : addNote(text))
      : kind === 'friction' ? s.logFriction(text, today()) : s.addSpark(text);
    if (ok) { tap(); closeSheet(); }
  };

  return (
    <Sheet
      title="Capture"
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {kind === 'task' ? (
            <Btn kind="quiet" small label="More details" icon="open-outline"
              onPress={() => router.replace({ pathname: '/task', params: { title: text } })} />
          ) : <View />}
          <Btn label={c.done} icon="arrow-up" onPress={submit} disabled={!text.trim()} />
        </Row>
      }
    >
      <Segmented<Kind> label="What are you capturing?" value={kind} onChange={setKind}
        options={[{ value: 'task', label: 'Task' }, { value: 'note', label: 'Note' }, { value: 'friction', label: 'Bugged me' }, { value: 'spark', label: 'Spark' }]} />
      <View style={{ gap: 6 }}>
        <Field
          key={kind}
          autoFocus
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          returnKeyType="done"
          submitBehavior="submit"
          placeholder={c.placeholder}
          accessibilityLabel={kind === 'task' ? 'New task' : kind === 'note' ? 'New note' : kind === 'friction' ? 'Something bugged me' : 'New spark'}
        />
        <Muted style={{ fontSize: 13 }}>{preview ?? (frictionArea ? `→ ${frictionArea.name}` : notePreview ?? c.hint)}</Muted>
      </View>
    </Sheet>
  );
}
