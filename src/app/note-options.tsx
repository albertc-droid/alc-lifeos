import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Chip, ConfirmBtn, Empty, Field, RemoveX, Row, Section, T } from '@/components/ui';
import { fileNote, patchNote, removeNote, turnNote, type TurnInto } from '@/lib/brainActions';
import { selectAreas, useStore } from '@/lib/store';

const TURN: { as: TurnInto; label: string }[] = [
  { as: 'task', label: 'Task' }, { as: 'goal', label: 'Goal' }, { as: 'journal', label: 'Journal entry' },
  { as: 'reading', label: 'Reading list' }, { as: 'spark', label: 'Spark' },
];

/** Behind ⋯ on a note (its own sheet since v1.68.2): life area, tags, turn it into something, file or back to the inbox, delete. */
export default function NoteOptions() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  const nav = useNavigation();
  const n = useStore((s) => s.notes?.[id]);
  const areas = useStore(useShallow(selectAreas));
  const [tag, setTag] = useState('');

  const addTag = () => {
    const x = tag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');
    const cur = useStore.getState().notes[id];
    if (x && cur && !cur.deleted && !(cur.tags ?? []).includes(x)) patchNote(id, { tags: [...(cur.tags ?? []), x] });
    setTag('');
  };
  // Flicked away with a tag still in the box: keep it.
  const last = useRef(addTag);
  last.current = addTag;
  useEffect(() => () => last.current(), []);

  /** Closes this and the note behind it, back to where the note was opened from. */
  const leaveNote = () => {
    if ((nav.getState()?.index ?? 0) >= 2) { router.dismiss(2); return; }
    closeSheet();
    router.replace('/notes'); // the note was opened by a link, with nothing under it
  };

  if (!n || n.deleted) return <Sheet title="Note"><Empty text="This note isn't here any more." /></Sheet>;

  return (
    <Sheet title="Note" footer={
      <Row style={{ justifyContent: 'space-between' }}>
        {!n.filed ? <Btn icon="checkmark" label="File it" onPress={() => { leaveNote(); fileNote(id); }} />
          : <Btn kind="ghost" icon="file-tray-outline" label="Back to inbox" onPress={() => patchNote(id, { filed: false })} />}
        {/* Deleted once both screens are on their way out, so neither shows "not here any more" as it goes. */}
        <ConfirmBtn label="Delete" a11y="Delete note" onConfirm={() => { leaveNote(); setTimeout(() => removeNote(id), 350); }} />
      </Row>
    }>
      <Section label="Life area" gap={8}>
        <Row wrap style={{ gap: 6 }}>
          <Chip label="None" active={!n.areaId} onPress={() => patchNote(id, { areaId: null })} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={n.areaId === a.id} onPress={() => patchNote(id, { areaId: a.id })} />)}
        </Row>
      </Section>

      <Section label="Tags" gap={8} hint="Or type #idea anywhere in the note.">
        {(n.tags ?? []).length ? (
          <Row wrap style={{ gap: 6 }}>
            {(n.tags ?? []).map((x) => (
              <Row key={x} style={{ gap: 0 }}>
                <T v="smallMedium">#{x}</T>
                <RemoveX label={`Remove tag ${x}`} onPress={() => patchNote(id, { tags: (n.tags ?? []).filter((y) => y !== x) })} />
              </Row>
            ))}
          </Row>
        ) : null}
        <Field value={tag} onChangeText={setTag} onSubmitEditing={addTag} onBlur={() => { if (tag.trim()) addTag(); }} returnKeyType="done" placeholder="Add a tag" accessibilityLabel="Add a tag" autoCapitalize="none" />
      </Section>

      {!n.became ? (
        <Section label="Turn it into" gap={8} hint={n.media?.length ? 'A journal entry takes the photos and voice notes with it.' : undefined}>
          <Row wrap style={{ gap: 6 }}>
            {TURN.map((x) => <Chip key={x.as} label={x.label} onPress={() => { turnNote(id, x.as); }} />)}
          </Row>
        </Section>
      ) : null}
    </Sheet>
  );
}
