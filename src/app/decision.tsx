import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { clearOutcome, recordOutcome, snooze } from '@/components/Decisions';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { LOOK_BACKS, lookBackOn, OUTCOMES, parseLookBack, reviewStatus, statusLine } from '@/lib/decisions';
import { tick } from '@/lib/haptics';
import { fmtDate } from '@/lib/renewals';
import { today, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/** One decision (v1.40.0): what, why, what else was weighed, what you expect, when to look back, and how it turned out. */
export default function DecisionPage() {
  const t = useTheme();
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const x = useStore((s) => (id ? s.decisions?.[id] : undefined));
  const patch = useStore((s) => s.patch);
  const d = today();
  const [when, setWhen] = useState('');

  if (!x || x.deleted) {
    return <Screen title="Not found" back><Empty text="This decision isn't kept any more." /></Screen>;
  }
  const st = reviewStatus(x, d);
  const typed = when.trim() ? parseLookBack(when, d) : null;
  const setReview = (on: string | null) => { tick(); patch('decisions', x.id, { reviewOn: on }); };
  const chipOn = (months: number | null) => (months === null ? !x.reviewOn : x.reviewOn === lookBackOn(x.date, months));
  const custom = x.reviewOn && !LOOK_BACKS.some((l) => l.months && x.reviewOn === lookBackOn(x.date, l.months));
  const again = (v: boolean) => { tick(); if (x.review) patch('decisions', x.id, { review: { ...x.review, again: x.review.again === v ? null : v } }); };

  return (
    <Screen eyebrow="Decision" title={x.title} back sub={`Decided ${fmtDate(x.date, d)} · ${statusLine(x, d)}`}>
      {st === 'due' || st === 'reviewed' ? (
        <Section label="Looking back" gap={10}>
          <T v="bodyMedium" c={st === 'due' ? 'ember' : 'ink'}>How did it turn out?</T>
          {x.expect ? <Muted>{`You expected: ${x.expect}`}</Muted> : null}
          <Row wrap style={{ gap: 8 }}>
            {OUTCOMES.map((o) => <Chip key={o.value} label={o.label} active={x.review?.outcome === o.value} onPress={() => recordOutcome(x, o.value, d)} />)}
          </Row>
          {x.review ? (
            <>
              <T v="small" c="mute">Knowing what you knew then, would you decide the same way?</T>
              <Row wrap style={{ gap: 8 }}>
                <Chip label="Same call again" active={x.review.again === true} onPress={() => again(true)} />
                <Chip label="I'd choose differently" active={x.review.again === false} onPress={() => again(false)} />
              </Row>
              <Field value={x.review.note ?? ''} multiline accessibilityLabel="What happened" placeholder="What happened, and what you'd take from it…"
                onChangeText={(v) => x.review && patch('decisions', x.id, { review: { ...x.review, note: v } })} />
              <View style={{ alignItems: 'flex-start' }}>
                <Btn small kind="quiet" icon="arrow-undo-outline" label="Clear the answer" onPress={() => clearOutcome(x)} />
              </View>
            </>
          ) : (
            <View style={{ alignItems: 'flex-start' }}>
              <Btn small kind="quiet" label="Not yet: ask again in 2 weeks" onPress={() => snooze(x, d)} />
            </View>
          )}
          <Muted>A good decision can turn out badly, and a poor one well. The answer is about what happened, not about you.</Muted>
        </Section>
      ) : null}

      <Section label="What you decided" gap={6}>
        <Field value={x.title} onChangeText={(v) => v.trim() && patch('decisions', x.id, { title: v })} multiline accessibilityLabel="What you decided" placeholder="What you decided" />
      </Section>

      <Section label="What you expect" gap={6} hint={x.review ? undefined : 'What do you think will happen? This is what you compare against when you look back.'}>
        <Field value={x.expect ?? ''} onChangeText={(v) => patch('decisions', x.id, { expect: v })} multiline autoFocus={fresh === '1' && !x.expect}
          accessibilityLabel="What you expect" placeholder="Less time commuting, a calmer month…" />
      </Section>

      <Section label="Why" gap={6}>
        <Field value={x.why ?? ''} onChangeText={(v) => patch('decisions', x.id, { why: v })} multiline accessibilityLabel="Why" placeholder="The reasons that tipped it…" />
      </Section>

      <Section label="What else you weighed" gap={6}>
        <Field value={x.options ?? ''} onChangeText={(v) => patch('decisions', x.id, { options: v })} multiline accessibilityLabel="What else you weighed" placeholder="The other options, and why not…" />
      </Section>

      {!x.review ? (
        <Section label="Look back" gap={8} hint="On that day it shows on Today and Buddy may ask how it went. Nothing shows before then.">
          <Row wrap style={{ gap: 8 }}>
            {LOOK_BACKS.map((l) => <Chip key={String(l.months)} label={l.label} active={chipOn(l.months)} onPress={() => setReview(lookBackOn(x.date, l.months))} />)}
            {custom ? <Chip label={fmtDate(x.reviewOn!, d)} active onPress={() => {}} /> : null}
          </Row>
          <Field value={when} onChangeText={setWhen} returnKeyType="done"
            onSubmitEditing={() => { if (typed) { setReview(typed); setWhen(''); } }}
            placeholder="Or a day: in 2 weeks, March, 1 Jun 2027…" accessibilityLabel="When to look back" />
          {when.trim() ? <Muted style={typed ? undefined : { color: t.ember }}>{typed ? `Tap return to look back ${fmtDate(typed, d)}.` : 'Try "in 2 weeks", "March" or "1 Jun 2027" (a day after today).'}</Muted> : null}
        </Section>
      ) : null}

      <View style={{ alignItems: 'flex-start' }}>
        <ConfirmBtn label="Remove" a11y={`Remove ${x.title}`} onConfirm={() => { useStore.getState().remove('decisions', x.id); router.back(); }} />
      </View>
    </Screen>
  );
}
