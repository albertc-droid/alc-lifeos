import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { addDrift, DriftRow } from '@/components/Drift';
import { Btn, Chip, Empty, Field, Muted, Row, Screen, Section } from '@/components/ui';
import { driftState, gapLabel, parseDriftLine, sortDrift } from '@/lib/drift';
import { selectDrift, today, useStore } from '@/lib/store';

const IDEAS = ['Haircut every 6 weeks', 'Car service every 6 months', 'AC filter every 3 months', 'Dentist every 6 months', 'Deep clean every month', 'Bloodwork every year'];

/**
 * Drift (v1.36.0): things done every so often, not every day. Each shows the days since it was last done; with a
 * usual gap it can be due soon or overdue. No streaks to break: one tap resets the count.
 */
export default function DriftPage() {
  const items = useStore(useShallow(selectDrift));
  const d = today();
  const [line, setLine] = useState('');
  const parsed = parseDriftLine(line);
  const sorted = sortDrift(items, d);
  const due = sorted.filter((x) => { const s = driftState(x, d).status; return s === 'overdue' || s === 'soon'; });
  const rest = sorted.filter((x) => !due.includes(x));

  const add = (text = line) => {
    const p = parseDriftLine(text);
    if (!p.name) return;
    addDrift(p.name, p.everyDays);
    setLine('');
  };

  return (
    <Screen eyebrow="Every so often" title="Drift" back
      sub={items.length ? `${items.length} tracked${due.length ? ` · ${due.length} due` : ''}` : 'Days since you last did the things you do every so often.'}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={line} onChangeText={setLine} onSubmitEditing={() => add()} returnKeyType="done"
            placeholder="Haircut every 6 weeks…" accessibilityLabel="Add something to track" />
        </View>
        <Btn label="Add" icon="add" onPress={() => add()} disabled={!parsed.name} />
      </Row>
      {line.trim() && parsed.name ? <Muted>{`Track “${parsed.name}” · ${gapLabel(parsed.everyDays).toLowerCase()}. Tap Done the first time you do it.`}</Muted> : null}

      {due.length ? (
        <Section label="Due again" gap={0}>
          {due.map((x, i) => <DriftRow key={x.id} item={x} d={d} last={i === due.length - 1} />)}
        </Section>
      ) : null}

      <Section label={due.length ? 'Everything else' : 'Tracking'} gap={0}
        hint={items.length ? undefined : 'No streaks to break: just how long it has been. Add a usual gap and Buddy shows when it is due again.'}>
        {rest.length ? rest.map((x, i) => <DriftRow key={x.id} item={x} d={d} last={i === rest.length - 1} />)
          : items.length ? <Empty text="Nothing else: everything is in Due again above." />
            : <Empty text="Nothing tracked yet. Tap an idea, or type your own above." />}
      </Section>

      {items.length < 4 ? (
        <Section label="Ideas" gap={8}>
          <Row wrap style={{ gap: 8 }}>
            {IDEAS.filter((x) => !items.some((i) => x.toLowerCase().startsWith(i.name.toLowerCase()))).map((x) => (
              <Chip key={x} label={x} onPress={() => add(x)} />
            ))}
          </Row>
          <Muted>You can also tell Buddy: “got a haircut today” or “changed the AC filter on Monday”.</Muted>
        </Section>
      ) : null}
    </Screen>
  );
}
