import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { LayoutAnimation, Platform, Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { addDays } from '@/lib/dates';
import { DEFAULT_LOOK_BACK, dueReviews, lookBackOn, OUTCOMES, outcomeOf, reviewStatus, SNOOZE_DAYS, statusLine } from '@/lib/decisions';
import { fmtDate } from '@/lib/renewals';
import { tap, tick } from '@/lib/haptics';
import { selectDecisions, uid, useStore } from '@/lib/store';
import type { Decision, DecisionOutcome } from '@/lib/types';
import { useTheme } from '@/theme';
import { Btn, Chip, Row, Section, T } from './ui';

const native = Platform.OS !== 'web';
/** A soft re-layout, so a decision that moves after an answer glides instead of jumping. */
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity')); };

/** A new decision, decided today, looking back in 3 months unless said otherwise; returns its id. */
export function addDecision(title: string, d: string, opts: { why?: string | null; expect?: string | null; reviewOn?: string | null } = {}): string {
  const id = uid();
  smooth();
  tap();
  useStore.getState().upsert('decisions', {
    id, title, why: opts.why ?? undefined, expect: opts.expect ?? undefined, date: d,
    reviewOn: opts.reviewOn === undefined ? lookBackOn(d, DEFAULT_LOOK_BACK) : opts.reviewOn, review: null, areaId: null,
    createdAt: Date.now(), updatedAt: Date.now(),
  });
  return id;
}

/** How it turned out (one tap), keeping a note or "same call again" already given. */
export function recordOutcome(x: Decision, outcome: DecisionOutcome, d: string) {
  smooth();
  tap();
  useStore.getState().patch('decisions', x.id, { review: { ...(x.review ?? {}), on: x.review?.on ?? d, outcome } });
}

/** Take the answer back: it's due again. */
export function clearOutcome(x: Decision) {
  smooth();
  tick();
  useStore.getState().patch('decisions', x.id, { review: null });
}

/** Not yet: ask again in two weeks. */
export function snooze(x: Decision, d: string) {
  smooth();
  tick();
  useStore.getState().patch('decisions', x.id, { reviewOn: addDays(d, SNOOZE_DAYS) });
}

/** The colour of the status line: ember when it's time to look back, quieter otherwise. */
const tone = (x: Decision, d: string): 'ember' | 'mute' => (reviewStatus(x, d) === 'due' ? 'ember' : 'mute');

/** One decision in a list: what was decided and where it stands. Opens its page. */
export function DecisionRow({ x, d, last }: { x: Decision; d: string; last?: boolean }) {
  const t = useTheme();
  const st = reviewStatus(x, d);
  const o = outcomeOf(x.review?.outcome);
  const line = statusLine(x, d);
  return (
    <Pressable onPress={() => router.push({ pathname: '/decision', params: { id: x.id } })} accessibilityRole="button"
      accessibilityLabel={`${x.title}. ${line}. Open`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: t.block }}>
        <Ionicons name={(o?.icon ?? 'git-branch-outline') as never} size={18} color={st === 'due' ? t.ember : t.ink2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="bodyMedium" numberOfLines={2}>{x.title}</T>
        <T v="small" c={tone(x, d)} numberOfLines={1}>{line}</T>
      </View>
    </Pressable>
  );
}

/** One decision to look back on: what was decided, what they expected, and the three answers (plus Not yet). */
export function LookBack({ x, d, last }: { x: Decision; d: string; last?: boolean }) {
  const t = useTheme();
  const answered = x.review?.on === d ? outcomeOf(x.review.outcome) : null;
  return (
    <View style={{ gap: 8, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft }}>
      <Pressable onPress={() => router.push({ pathname: '/decision', params: { id: x.id } })} accessibilityRole="button" accessibilityLabel={`Open ${x.title}`}
        style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.6 : 1 })}>
        <T v="bodyMedium">{x.title}</T>
        <T v="small" c="mute" numberOfLines={3}>{[`Decided ${fmtDate(x.date, d)}`, x.expect ? `you expected: ${x.expect}` : null].filter(Boolean).join(' · ')}</T>
      </Pressable>
      {answered ? (
        <Row style={{ gap: 8 }}>
          <Ionicons name="checkmark-circle" size={16} color={t.ember} />
          <T v="small" style={{ flex: 1 }}>{answered.label}</T>
          <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" a11y={`Undo the answer for ${x.title}`} onPress={() => clearOutcome(x)} />
        </Row>
      ) : (
        <>
          <T v="small" c="ink2">How did it turn out?</T>
          <Row wrap style={{ gap: 8 }}>
            {OUTCOMES.map((o) => <Chip key={o.value} label={o.short} onPress={() => recordOutcome(x, o.value, d)} />)}
            <Btn small kind="quiet" label="Not yet" a11y={`Ask about ${x.title} again in two weeks`} onPress={() => snooze(x, d)} />
          </Row>
        </>
      )}
    </View>
  );
}

/**
 * Today's "Look back" card (v1.39.0): only decisions whose look-back day has come, at most three, and the ones answered today
 * (so Undo stays in reach). Nothing due: no card at all, so it never nags.
 */
export function LookBackCard({ d }: { d: string }) {
  const all = useStore(useShallow(selectDecisions));
  const due = dueReviews(all, d, 3);
  const doneToday = all.filter((x) => x.review?.on === d && !due.includes(x));
  const rows = [...due, ...doneToday].slice(0, 4);
  if (!rows.length) return null;
  return (
    <Section label="Look back" right={<Btn small kind="quiet" label="All" icon="git-branch-outline" a11y="Open Decisions" onPress={() => router.push('/decisions')} />} gap={0}>
      {rows.map((x, i) => <LookBack key={x.id} x={x} d={d} last={i === rows.length - 1} />)}
    </Section>
  );
}
