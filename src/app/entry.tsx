import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { AttachBar, MediaStrip } from '@/components/Brain';
import { GuideCards, TagGroup, type TagCard } from '@/components/GuideCards';
import { Btn, Chip, ConfirmBtn, Field, Muted, Row, Screen, T, Tag } from '@/components/ui';
import { fmtLong } from '@/lib/dates';
import { FEELINGS_GOOD, FEELINGS_HARD, GUIDES, isEmptyEntry, pickPrompt, pickQuote, SLEEP, toggleIn } from '@/lib/journal';
import { MOODS } from '@/lib/labels';
import { selectAreas, uid, useStore } from '@/lib/store';
import { forgetMedia } from '@/lib/media';
import type { Entry, EntryKind, Media } from '@/lib/types';
import { useJournalDay } from '@/lib/useJournalDay';
import { useTheme } from '@/theme';

const TITLES: Record<EntryKind, string> = { free: 'Write', morning: 'Morning', evening: 'Evening review', quote: 'Reflection' };

/**
 * Write or edit a journal entry. Params: id (edit), or kind (free | morning | evening | quote) + date,
 * plus quote/by for a quote reflection. Saves as you type; an entry left empty is never kept.
 */
export default function EntryEditor() {
  const t = useTheme();
  const params = useLocalSearchParams<{ id?: string; kind?: EntryKind; date?: string; quote?: string; by?: string; prompt?: string; title?: string }>();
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
      // A prompt chosen on the Journal page (weekly theme, prompt card) stays fixed.
      title: existing?.title ?? params.title ?? null,
      fixedPrompt: !!(existing ? existing.title || (existing.prompt && params.prompt) : params.prompt),
      quote: kind === 'quote' ? existing?.quote ?? (params.quote ? { text: params.quote, by: params.by ?? '' } : pickQuote(date)) : null,
    };
  });
  const guide = base.kind === 'morning' || base.kind === 'evening' ? GUIDES[base.kind] : null;

  const [promptOffset, setPromptOffset] = useState(0);
  const [prompt, setPrompt] = useState<string | null>(base.kind === 'free' ? existing?.prompt ?? params.prompt ?? pickPrompt(base.id) : null);
  const [body, setBody] = useState(existing?.body ?? '');
  const [answers, setAnswers] = useState<{ q: string; a: string }[]>(
    existing?.answers ?? guide?.questions.map((x) => ({ q: x.q, a: '' })) ?? [],
  );
  const [sleep, setSleep] = useState<number | null>(existing?.sleep ?? null);
  const [focus, setFocus] = useState<string[]>(existing?.focus ?? []);
  const [feelings, setFeelings] = useState<string[]>(existing?.feelings ?? []);
  const [media, setMedia] = useState<Media[]>(existing?.media ?? []);
  const areas = useStore(useShallow(selectAreas));
  // The evening's mood is the day's check-in mood (one source of truth, also shown on Today).
  const mood = useStore((s) => s.journal[base.date]?.mood);
  const patchJournal = useStore((s) => s.patchJournal);
  // Guides: one card at a time for a new entry; an existing one opens on the summary.
  const [step, setStep] = useState<number | 'summary'>(existing ? 'summary' : 0);
  const stored = useStore((s) => !!s.entries[base.id] && !s.entries[base.id].deleted);

  type Next = { body?: string; answers?: { q: string; a: string }[]; prompt?: string | null; sleep?: number | null; focus?: string[]; feelings?: string[]; media?: Media[] };
  const build = (next: Next): Entry => ({
    id: base.id, date: base.date, createdAt: base.createdAt, updatedAt: Date.now(), kind: base.kind, deleted: false, title: base.title,
    prompt: next.prompt !== undefined ? next.prompt : prompt,
    body: next.body !== undefined ? next.body : body,
    answers: guide ? (next.answers ?? answers) : undefined,
    quote: base.quote,
    media: next.media ?? media,
    ...(base.kind === 'morning' ? { sleep: next.sleep !== undefined ? next.sleep : sleep, focus: next.focus ?? focus } : {}),
    ...(base.kind === 'evening' ? { feelings: next.feelings ?? feelings } : {}),
  });
  const save = (next: Parameters<typeof build>[0]) => {
    const e = build(next);
    if (!isEmptyEntry(e)) upsert('entries', e);
  };

  // Leaving with everything cleared: drop the entry instead of keeping an empty one.
  const latest = useRef({ body, answers, sleep, focus, feelings, media });
  latest.current = { body, answers, sleep, focus, feelings, media };
  useEffect(() => () => {
    const e = useStore.getState().entries[base.id];
    if (e && !e.deleted && isEmptyEntry(latest.current)) useStore.getState().remove('entries', base.id);
  }, [base.id]);

  const areaById = (id: string) => areas.find((a) => a.id === id);
  const tags: TagCard | undefined = base.kind === 'morning' ? {
    title: 'Sleep and focus',
    body: (
      <>
        <TagGroup label="How did you sleep?">
          {SLEEP.map((l, i) => (
            <Chip key={l} label={l} active={sleep === i + 1}
              onPress={() => { const v = sleep === i + 1 ? null : i + 1; setSleep(v); save({ sleep: v }); }} />
          ))}
        </TagGroup>
        <TagGroup label="What’s today about?">
          {areas.map((a) => (
            <Chip key={a.id} label={a.name} color={a.color} accessibilityRole="checkbox" active={focus.includes(a.id)}
              onPress={() => { const v = toggleIn(focus, a.id); setFocus(v); save({ focus: v }); }} />
          ))}
        </TagGroup>
      </>
    ),
    summary: sleep || focus.length ? (
      <Row wrap style={{ gap: 6 }}>
        {sleep ? <Tag label={SLEEP[sleep - 1]} /> : null}
        {focus.map((id) => areaById(id)).filter(Boolean).map((a) => <Tag key={a!.id} label={a!.name} color={a!.color} />)}
      </Row>
    ) : null,
  } : base.kind === 'evening' ? {
    title: 'Mood and feelings',
    body: (
      <>
        <TagGroup label="How was today?">
          {MOODS.map((l, i) => (
            <Chip key={l} label={l} active={mood === i + 1} onPress={() => patchJournal(base.date, { mood: i + 1 })} />
          ))}
        </TagGroup>
        <TagGroup label="How did you feel?">
          {[...FEELINGS_GOOD, ...FEELINGS_HARD].map((f) => (
            <Chip key={f} label={f} accessibilityRole="checkbox" active={feelings.includes(f)}
              onPress={() => { const v = toggleIn(feelings, f); setFeelings(v); save({ feelings: v }); }} />
          ))}
        </TagGroup>
      </>
    ),
    summary: mood || feelings.length ? (
      <Row wrap style={{ gap: 6 }}>
        {mood ? <Tag label={`Day: ${MOODS[mood - 1]}`} /> : null}
        {feelings.map((f) => <Tag key={f} label={f} />)}
      </Row>
    ) : null,
  } : undefined;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/journal'));
  const now = new Date(base.createdAt);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return (
    <Screen eyebrow={`${fmtLong(base.date)} · ${time}`} title={base.title ?? TITLES[base.kind]} back>
      {base.kind === 'free' ? (
        <View style={{ gap: 10 }}>
          {prompt ? <T v="quote" c="ink2">{prompt}</T> : null}
          {!body.trim() && !base.fixedPrompt ? (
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
        <View style={{ gap: 14 }}>
          <Muted>{guide.intro}</Muted>
          <GuideCards guide={guide} answers={answers} tags={tags} step={step} onStep={setStep}
            onAnswer={(i, v) => {
              const next = answers.map((y, j) => (j === i ? { ...y, a: v } : y));
              setAnswers(next); save({ answers: next });
            }} />
        </View>
      ) : null}

      {guide && step !== 'summary' ? null : (
        <View style={{ gap: 10 }}>
          <MediaStrip media={media} onRemove={(m) => { forgetMedia(m); const v = media.filter((x) => x.id !== m.id); setMedia(v); save({ media: v }); }} />
          <AttachBar onAdd={(m) => { const v = [...latest.current.media, ...m]; setMedia(v); save({ media: v }); }} />
        </View>
      )}

      {guide && step !== 'summary' ? null : (
      <Row style={{ justifyContent: 'space-between' }}>
        <Row>
          <Btn icon="checkmark" label="Done" onPress={close} />
          {stored ? <T v="meta" c="mute">Saved</T> : null}
        </Row>
        {stored ? <ConfirmBtn label="Delete" a11y="Delete entry" onConfirm={() => { media.forEach(forgetMedia); remove('entries', base.id); close(); }} /> : null}
      </Row>
      )}
    </Screen>
  );
}
