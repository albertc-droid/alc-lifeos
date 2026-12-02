import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { AttachBar, MediaStrip } from '@/components/Brain';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, T } from '@/components/ui';
import { BECAME } from '@/lib/brain';
import { fileNote, patchNote, removeNote, smooth, turnNote, type TurnInto } from '@/lib/brainActions';
import { fmtDay } from '@/lib/dates';
import { forgetMedia } from '@/lib/media';
import { selectAreas, useStore } from '@/lib/store';

const TURN: { as: TurnInto; label: string }[] = [
  { as: 'task', label: 'Task' }, { as: 'goal', label: 'Goal' }, { as: 'journal', label: 'Journal entry' },
  { as: 'reading', label: 'Reading list' }, { as: 'spark', label: 'Spark' },
];

/** One note (v1.20.0): write, photos and voice notes, area, tags, pin, turn it into something, file or delete. Saves as you type. */
export default function NotePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const n = useStore((s) => (id ? s.notes?.[id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const [text, setText] = useState(n?.text ?? '');
  const [tag, setTag] = useState('');

  if (!n || n.deleted) return <Screen title="Not found" back><Empty text="This note isn't here any more." /></Screen>;
  const created = new Date(n.createdAt);
  const day = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
  const addTag = () => {
    const x = tag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');
    if (x && !(n.tags ?? []).includes(x)) patchNote(n.id, { tags: [...(n.tags ?? []), x] });
    setTag('');
  };
  const goTo = () => {
    const b = n.became;
    if (!b) return;
    if (b.kind === 'task') router.push({ pathname: '/task', params: { id: b.id } });
    else if (b.kind === 'entry') router.push({ pathname: '/entry', params: { id: b.id } });
    else if (b.kind === 'read') router.push({ pathname: '/read', params: { id: b.id } });
    else if (b.kind === 'goal') router.push('/goals');
    else router.push('/goals');
  };

  return (
    <Screen eyebrow={`${n.filed ? 'Note' : 'Inbox'} · ${fmtDay(day)}`} title={n.pinned ? 'Pinned note' : 'Note'} back
      right={<Btn small kind="ghost" icon={n.pinned ? 'pin' : 'pin-outline'} label={n.pinned ? 'Pinned' : 'Pin'} a11y={n.pinned ? 'Unpin note' : 'Pin note'}
        onPress={() => patchNote(n.id, { pinned: !n.pinned })} />}>
      <Field look="bare" multiline autoFocus={!n.text && !n.media?.length} value={text} placeholder="Write it down…" accessibilityLabel="Note"
        onChangeText={(v) => { setText(v); patchNote(n.id, { text: v }); }}
        style={{ fontSize: 17, lineHeight: 26, minHeight: 160, textAlignVertical: 'top' }} />
      <View style={{ gap: 10 }}>
        <MediaStrip media={n.media} onRemove={(m) => { forgetMedia(m); smooth(); patchNote(n.id, { media: (n.media ?? []).filter((x) => x.id !== m.id) }); }} />
        <AttachBar onAdd={(m) => { smooth(); patchNote(n.id, { media: [...(useStore.getState().notes[n.id]?.media ?? []), ...m] }); }} />
      </View>

      {n.became ? (
        <Row style={{ gap: 6 }}>
          <T v="small" c="mute">Turned into: {BECAME[n.became.kind]}</T>
          <Btn small kind="quiet" icon="open-outline" label="Open" onPress={goTo} />
        </Row>
      ) : null}

      <Section label="Life area" gap={8}>
        <Row wrap style={{ gap: 6 }}>
          <Chip label="None" active={!n.areaId} onPress={() => patchNote(n.id, { areaId: null })} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={n.areaId === a.id} onPress={() => patchNote(n.id, { areaId: a.id })} />)}
        </Row>
      </Section>

      <Section label="Tags" gap={8}>
        {(n.tags ?? []).length ? (
          <Row wrap style={{ gap: 6 }}>
            {(n.tags ?? []).map((x) => (
              <Row key={x} style={{ gap: 0 }}>
                <T v="smallMedium">#{x}</T>
                <RemoveX label={`Remove tag ${x}`} onPress={() => patchNote(n.id, { tags: (n.tags ?? []).filter((y) => y !== x) })} />
              </Row>
            ))}
          </Row>
        ) : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={tag} onChangeText={setTag} onSubmitEditing={addTag} onBlur={() => { if (tag.trim()) addTag(); }} returnKeyType="done" placeholder="Add a tag" accessibilityLabel="Add a tag" autoCapitalize="none" />
          </View>
        </Row>
      </Section>

      {!n.became ? (
        <Section label="Turn it into" gap={8} hint={n.media?.length ? 'A journal entry takes the photos and voice notes with it.' : undefined}>
          <Row wrap style={{ gap: 6 }}>
            {TURN.map((x) => <Chip key={x.as} label={x.label} onPress={() => { turnNote(n.id, x.as); }} />)}
          </Row>
        </Section>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <Row>
          {!n.filed ? <Btn icon="checkmark" label="File it" onPress={() => { fileNote(n.id); router.canGoBack() ? router.back() : router.replace('/notes'); }} />
            : <Btn kind="ghost" icon="file-tray-outline" label="Back to inbox" onPress={() => patchNote(n.id, { filed: false })} />}
          <Muted>Saved</Muted>
        </Row>
        <ConfirmBtn label="Delete" a11y="Delete note" onConfirm={() => { removeNote(n.id); router.canGoBack() ? router.back() : router.replace('/notes'); }} />
      </Row>
    </Screen>
  );
}
