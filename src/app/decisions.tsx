import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { addDecision, DecisionRow, LookBack } from '@/components/Decisions';
import { Btn, Chip, Empty, Field, Muted, Row, Screen, Section } from '@/components/ui';
import { byNewest, DEFAULT_LOOK_BACK, dueReviews, lookBackOn, outcomeLine, parseDecisionLine, PROMPTS, reviewStatus } from '@/lib/decisions';
import { fmtDate } from '@/lib/renewals';
import { selectDecisions, today, useStore } from '@/lib/store';

/**
 * Decisions (v1.39.0): a decision journal. Note what you decided and why, what you expect, and a day to look back; on that day
 * it comes back with one question, how did it turn out? Kept light: one line to add, the rest on the decision's own page.
 */
export default function DecisionsPage() {
  const all = useStore(useShallow(selectDecisions));
  const d = today();
  const [line, setLine] = useState('');
  const parsed = parseDecisionLine(line);
  const due = dueReviews(all, d, 50);
  const waiting = byNewest(all.filter((x) => reviewStatus(x, d) === 'waiting' || reviewStatus(x, d) === 'none'));
  const done = [...all.filter((x) => x.review)].sort((a, b) => (b.review!.on).localeCompare(a.review!.on));
  const summary = outcomeLine(all);

  const add = (text = line) => {
    const p = parseDecisionLine(text);
    if (!text.trim() || !p.title) return;
    const id = addDecision(p.title, d, { why: p.why });
    setLine('');
    // Open it, so what they expect (the part worth having when they look back) can go in straight away.
    router.push({ pathname: '/decision', params: { id, fresh: '1' } });
  };

  return (
    <Screen eyebrow="Decision journal" title="Decisions" back
      sub={all.length ? [`${all.length} ${all.length === 1 ? 'decision' : 'decisions'}`, due.length ? `${due.length} to look back on` : '', summary].filter(Boolean).join(' · ')
        : 'Note a decision, why, and what you expect. Buddy brings it back later to see how it turned out.'}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={line} onChangeText={setLine} onSubmitEditing={() => add()} returnKeyType="done"
            placeholder="Took the new job because it's closer to home…" accessibilityLabel="Add a decision" />
        </View>
        <Btn label="Add" icon="add" onPress={() => add()} disabled={!line.trim()} />
      </Row>
      {line.trim() ? (
        <Muted>{`Add “${parsed.title}”${parsed.why ? `, because ${parsed.why.charAt(0).toLowerCase()}${parsed.why.slice(1)}` : ''}. Look back ${fmtDate(lookBackOn(d, DEFAULT_LOOK_BACK)!, d)} (you can change it next).`}</Muted>
      ) : null}

      {due.length ? (
        <Section label="Time to look back" gap={0}>
          {due.map((x, i) => <LookBack key={x.id} x={x} d={d} last={i === due.length - 1} />)}
        </Section>
      ) : null}

      <Section label={due.length ? 'Waiting' : 'Decisions'} gap={0}
        hint={all.length ? undefined : 'Big or small: a job, a purchase, saying no to something. Writing down what you expect now is what makes looking back useful.'}>
        {waiting.length ? waiting.map((x, i) => <DecisionRow key={x.id} x={x} d={d} last={i === waiting.length - 1} />)
          : all.length ? <Empty text="Nothing waiting: every decision has been looked back on." />
            : <Empty text="Nothing yet. Type one above, or tap an example." />}
      </Section>

      {done.length ? (
        <Section label="Looked back" gap={0}>
          {done.map((x, i) => <DecisionRow key={x.id} x={x} d={d} last={i === done.length - 1} />)}
        </Section>
      ) : null}

      {all.length < 3 ? (
        <Section label="Examples" gap={8}>
          <Row wrap style={{ gap: 8 }}>
            {PROMPTS.map((x) => <Chip key={x} label={x} onPress={() => add(x)} />)}
          </Row>
          <Muted>You can also tell Buddy: “log a decision: I'm taking the new job because it's closer to home”.</Muted>
        </Section>
      ) : null}
    </Screen>
  );
}
