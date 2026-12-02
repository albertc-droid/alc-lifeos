import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { fmtWhere, READ_KINDS, READ_STATUS } from '@/lib/brain';
import { addHighlight, patchHighlight, patchRead, removeHighlight, setReadStatus, smooth } from '@/lib/brainActions';
import { fmtDay } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { selectAreas, useStore } from '@/lib/store';
import type { ReadStatus } from '@/lib/types';
import { useTheme } from '@/theme';

/**
 * One book, article, video or podcast (v1.21.0): status, rating, the one takeaway, highlights (♥ comes back more
 * often, "Not again" never), kind, link, life area. `?add=1` puts the cursor in the highlight box.
 */
export default function ReadPage() {
  const t = useTheme();
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const r = useStore((s) => (id ? s.reads?.[id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const [hl, setHl] = useState('');
  const [where, setWhere] = useState('');
  const [title, setTitle] = useState(r?.title ?? '');
  const [by, setBy] = useState(r?.by ?? '');
  const [url, setUrl] = useState(r?.url ?? '');

  if (!r || r.deleted) return <Screen title="Not found" back><Empty text="This isn't on your list any more." /></Screen>;
  const keep = () => { if (addHighlight(r.id, hl, where)) { setHl(''); setWhere(''); } };
  const list = [...(r.highlights ?? [])].sort((a, b) => a.at - b.at);
  const kind = READ_KINDS.find((k) => k.value === r.kind);
  const dates = [r.startedOn ? `Started ${fmtDay(r.startedOn)}` : null, r.finishedOn ? `finished ${fmtDay(r.finishedOn)}` : null].filter(Boolean).join(', ');

  return (
    <Screen eyebrow={`${kind?.label ?? 'Reading'}${r.by ? ` · ${r.by}` : ''}`} title={r.title} back sub={dates || undefined}>
      <Segmented<ReadStatus> label="Status" value={r.status} options={READ_STATUS} onChange={(v) => setReadStatus(r, v)} />

      {r.status === 'done' ? (
        <Section label="How was it?" gap={10}>
          <Row style={{ gap: 2 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => { tick(); patchRead(r.id, { rating: r.rating === n ? null : n }); }} hitSlop={4}
                accessibilityRole="radio" aria-checked={r.rating === n} accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`} style={{ padding: 4 }}>
                <Ionicons name={(r.rating ?? 0) >= n ? 'star' : 'star-outline'} size={24} color={(r.rating ?? 0) >= n ? t.ember : t.box} />
              </Pressable>
            ))}
          </Row>
        </Section>
      ) : null}

      <Section label="The one idea to keep" gap={6} hint={r.status === 'done' ? undefined : 'Fill it in when you finish. It\'s what Buddy remembers.'}>
        <Field multiline value={r.takeaway ?? ''} onChangeText={(v) => patchRead(r.id, { takeaway: v })} placeholder="In one or two sentences…" accessibilityLabel="Takeaway" />
      </Section>

      <Section label={list.length ? `Highlights · ${list.length}` : 'Highlights'} gap={14} hint={list.length ? undefined : 'Quotes and passages worth keeping. One comes back on Today each day.'}>
        <View style={{ gap: 8 }}>
          <Field multiline autoFocus={add === '1'} value={hl} onChangeText={setHl} placeholder="Type or paste a passage…" accessibilityLabel="New highlight" />
          <Row>
            <View style={{ flex: 1 }}>
              <Field value={where} onChangeText={setWhere} onSubmitEditing={keep} returnKeyType="done" placeholder={r.kind === 'book' ? 'Page (optional)' : 'Where (optional)'} accessibilityLabel="Page or place" />
            </View>
            <Btn label="Keep" icon="add" onPress={keep} disabled={!hl.trim()} />
          </Row>
        </View>
        {list.map((h) => (
          <View key={h.id} style={{ gap: 6, borderLeftWidth: 2, borderColor: h.fav ? t.ember : t.field, paddingLeft: 14, opacity: h.hidden ? 0.55 : 1 }}>
            <T v="quote" selectable style={{ fontSize: 17, lineHeight: 23 }}>“{h.text}”</T>
            <Field look="line" value={h.note ?? ''} onChangeText={(v) => patchHighlight(r.id, h.id, { note: v })} placeholder="Your thought on it…" accessibilityLabel="Your thought on this highlight" />
            <Row style={{ gap: 2 }}>
              <T v="meta" c="mute" style={{ flex: 1 }}>{fmtWhere(r.kind, h.where)}</T>
              <Btn small kind="quiet" icon={h.fav ? 'heart' : 'heart-outline'} label="" a11y={h.fav ? 'Unfavourite' : 'Favourite'} onPress={() => { tick(); patchHighlight(r.id, h.id, { fav: !h.fav }); }} />
              <Btn small kind="quiet" icon={h.hidden ? 'eye-outline' : 'eye-off-outline'} label="" a11y={h.hidden ? 'Let it resurface again' : 'Don\'t resurface this'} onPress={() => patchHighlight(r.id, h.id, { hidden: !h.hidden })} />
              <Btn small kind="quiet" icon="trash-outline" label="" a11y="Delete highlight" onPress={() => removeHighlight(r.id, h.id)} />
            </Row>
          </View>
        ))}
      </Section>

      <Section label="Details" gap={10}>
        <Field label="Title" value={title} onChangeText={setTitle} onBlur={() => { if (title.trim() && title.trim() !== r.title) patchRead(r.id, { title: title.trim() }); }} accessibilityLabel="Title" />
        <Field label={r.kind === 'book' ? 'Author' : 'By'} value={by} onChangeText={setBy} onBlur={() => patchRead(r.id, { by: by.trim() || null })} placeholder="Optional" accessibilityLabel="Author" />
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="Link" value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="Optional"
              onBlur={() => { const u = url.trim(); patchRead(r.id, { url: u ? (/^https?:\/\//i.test(u) ? u : `https://${u}`) : null }); }} accessibilityLabel="Link" />
          </View>
          {r.url ? <Btn small kind="ghost" icon="open-outline" label="Open" onPress={() => void Linking.openURL(r.url!)} /> : null}
        </Row>
        <Muted>What is it?</Muted>
        <Row wrap style={{ gap: 6 }}>
          {READ_KINDS.map((k) => <Chip key={k.value} label={k.label} active={r.kind === k.value} onPress={() => { smooth(); patchRead(r.id, { kind: k.value }); }} />)}
        </Row>
        <Muted>Life area</Muted>
        <Row wrap style={{ gap: 6 }}>
          <Chip label="None" active={!r.areaId} onPress={() => patchRead(r.id, { areaId: null })} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={r.areaId === a.id} onPress={() => patchRead(r.id, { areaId: a.id })} />)}
        </Row>
      </Section>

      <Row style={{ justifyContent: 'flex-end' }}>
        <ConfirmBtn label="Remove from list" a11y="Remove from reading list" onConfirm={() => { useStore.getState().remove('reads', r.id); router.canGoBack() ? router.back() : router.replace('/notes'); }} />
      </Row>
    </Screen>
  );
}
