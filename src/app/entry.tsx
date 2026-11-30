import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Btn, ConfirmBtn, Field, Muted, Row, Screen, T } from '@/components/ui';
import { fmtLong } from '@/lib/dates';
import { GUIDES, isEmptyEntry, pickPrompt, pickQuote } from '@/lib/journal';
import { uid, useStore } from '@/lib/store';
import type { Entry, EntryKind } from '@/lib/types';
import { useJournalDay } from '@/lib/useJournalDay';
import { useTheme } from '@/theme';

const TITLES: Record<EntryKind, string> = { free: 'Write', morning: 'Morning', evening: 'Evening review', quote: 'Reflection' };

/**
 * Write or edit a journal entry. Params: id (edit), or kind (free | morning | evening | quote) + date,
 * plus quote/by for a quote reflection. Saves as you type; an entry left empty is never kept.
 */
export default function EntryEditor() {
  const t = useTheme();
  const params = useLocalSearchParams<{ id?: string; kind?: EntryKind; date?: string; quote?: string; by?: string }>();
  const { day } = useJournalDay();
  const existing = useStore((s) => (params.id ? s.entries[params.id] : undefined));
  const { upsert, remove } = useStore.getState();

  // Fixed for the life of this page.
  const [base] = useState(() => {
    const kind: EntryKind = existing?.kind ?? (params.kind && params.kind in TITLES ? params.kind : 'free');
    const id = existing?.id ?? uid();
    const date = existing?.date ?? params.date ?? day;
    return {
      id, kind, date, createdAt: existing?.createdAt ?? Date.now(),
      quote: kind === 'quote' ? existing?.quote ?? (params.quote ? { text: params.quote, by: params.by ?? '' } : pickQuote(date)) : null,
    };
  });
  const guide = base.kind === 'morning' || base.kind === 'evening' ? GUIDES[base.kind] : null;

  const [promptOffset, setPromptOffset] = useState(0);
  const [prompt, setPrompt] = useState<string | null>(base.kind === 'free' ? existing?.prompt ?? pickPrompt(base.id) : null);
  const [body, setBody] = useState(existing?.body ?? '');
  const [answers, setAnswers] = useState<{ q: string; a: string }[]>(
    existing?.answers ?? guide?.questions.map((x) => ({ q: x.q, a: '' })) ?? [],
  );
  const stored = useStore((s) => !!s.entries[base.id] && !s.entries[base.id].deleted);

  const build = (next: { body?: string; answers?: { q: string; a: string }[]; prompt?: string | null }): Entry => ({
    id: base.id, date: base.date, createdAt: base.createdAt, updatedAt: Date.now(), kind: base.kind, deleted: false,
    prompt: next.prompt !== undefined ? next.prompt : prompt,
    body: next.body !== undefined ? next.body : body,
    answers: guide ? (next.answers ?? answers) : undefined,
    quote: base.quote,
  });
  const save = (next: Parameters<typeof build>[0]) => {
    const e = build(next);
    if (!isEmptyEntry(e)) upsert('entries', e);
  };

  // Leaving with everything cleared: drop the entry instead of keeping an empty one.
  const latest = useRef({ body, answers });
  latest.current = { body, answers };
  useEffect(() => () => {
    const e = useStore.getState().entries[base.id];
    if (e && !e.deleted && isEmptyEntry(latest.current)) useStore.getState().remove('entries', base.id);
  }, [base.id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  const now = new Date(base.createdAt);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return (
    <Screen eyebrow={`${fmtLong(base.date)} · ${time}`} title={TITLES[base.kind]} back>
      {base.kind === 'free' ? (
        <View style={{ gap: 10 }}>
          {prompt ? <T v="quote" c="ink2">{prompt}</T> : null}
          {!body.trim() ? (
            <Row>
              <Btn small kind="quiet" icon="refresh" label="Another prompt" onPress={() => {
                const o = promptOffset + 1; setPromptOffset(o); setPrompt(pickPrompt(base.id, o));
              }} />
              {prompt ? <Btn small kind="quiet" label="No prompt" onPress={() => setPrompt(null)} /> : null}
            </Row>
          ) : null}
          <Field look="bare" multiline autoFocus={!existing} value={body} placeholder="Start writing…" accessibilityLabel="Entry"
            onChangeText={(v) => { setBody(v); save({ body: v }); }}
            style={{ fontSize: 17, lineHeight: 26, minHeight: 280, textAlignVertical: 'top' }} />
        </View>
      ) : null}

      {base.kind === 'quote' && base.quote ? (
        <View style={{ gap: 14 }}>
          <View style={{ borderLeftWidth: 2, borderColor: t.ember, paddingLeft: 16, gap: 8 }}>
            <T v="quote" selectable>“{base.quote.text}”</T>
            <T v="meta" c="mute">{base.quote.by}</T>
          </View>
          <T v="smallMedium" c="mute">What does this mean for you today?</T>
          <Field look="bare" multiline autoFocus={!existing} value={body} placeholder="Start writing…" accessibilityLabel="Reflection"
            onChangeText={(v) => { setBody(v); save({ body: v }); }}
            style={{ fontSize: 17, lineHeight: 26, minHeight: 220, textAlignVertical: 'top' }} />
        </View>
      ) : null}

      {guide ? (
        <View style={{ gap: 26 }}>
          <Muted>{guide.intro}</Muted>
          {answers.map((x, i) => {
            const hint = guide.questions.find((g) => g.q === x.q)?.hint;
            return (
              <View key={x.q} style={{ gap: 6 }}>
                <T v="quote">{x.q}</T>
                {hint ? <T v="small" c="mute">{hint}</T> : null}
                <Field multiline value={x.a} accessibilityLabel={x.q} placeholder="Write here…"
                  onChangeText={(v) => {
                    const next = answers.map((y, j) => (j === i ? { ...y, a: v } : y));
                    setAnswers(next); save({ answers: next });
                  }} />
              </View>
            );
          })}
        </View>
      ) : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <Row>
          <Btn icon="checkmark" label="Done" onPress={close} />
          {stored ? <T v="meta" c="mute">Saved</T> : null}
        </Row>
        {stored ? <ConfirmBtn label="Delete" a11y="Delete entry" onConfirm={() => { remove('entries', base.id); close(); }} /> : null}
      </Row>
    </Screen>
  );
}
