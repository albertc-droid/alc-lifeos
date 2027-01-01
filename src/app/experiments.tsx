import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { AskDay, Compared, decideExperiment, Dots, useCompare } from '@/components/Experiments';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { addDays, fmtDay } from '@/lib/dates';
import { dayOf, IDEAS, lastDay, leaning, liveExperiments, parseExperiment, phaseOf, readout, stuckTo, VERDICTS } from '@/lib/experiment';
import { success, tick } from '@/lib/haptics';
import { fmtDate } from '@/lib/renewals';
import { settle } from '@/lib/settle';
import { selectExperiments, selectHabits, today, uid, useStore } from '@/lib/store';
import type { Experiment } from '@/lib/types';
import { radius, useTheme } from '@/theme';

const SPANS = [7, 14, 30];
const VERDICT = { keep: 'Kept', drop: 'Dropped', unsure: 'Couldn’t tell' } as const;

/**
 * Experiments (v1.72.0): change one thing for two weeks, answer yes or no each day, then see mood, energy, sleep, steps and
 * spending before and during. The verdict is theirs: keep it, drop it, or can't tell.
 */
export default function Experiments() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const all = useStore(useShallow(selectExperiments));
  const d = today();
  const [line, setLine] = useState('');
  const [span, setSpan] = useState<number | null>(null);
  const p = parseExperiment(line, d);
  const days = span ?? p.days;
  const live = liveExperiments(all, d);
  const past = all.filter((e) => phaseOf(e, d) === 'closed').sort((a, b) => b.verdict!.on.localeCompare(a.verdict!.on));

  const add = () => {
    if (!p.name) return;
    success(); settle();
    useStore.getState().upsert('experiments', { id: uid(), name: p.name, start: p.start, days, checks: {}, verdict: null, createdAt: Date.now(), updatedAt: Date.now() });
    setLine(''); setSpan(null);
  };

  return (
    <Screen eyebrow="Change one thing" title="Experiments" back sub="Try it for two weeks, then let your own numbers talk.">
      {live.map((e) => <LiveCard key={e.id} e={e} d={d} />)}

      <Section label={live.length ? 'Start another' : 'Start one'} gap={10}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={line} onChangeText={setLine} onSubmitEditing={add} returnKeyType="done" placeholder="No coffee after 2pm" accessibilityLabel="What you want to try" />
          </View>
          <Btn label="Start" icon="flask-outline" onPress={add} disabled={!p.name} />
        </Row>
        {p.name ? (
          <>
            <Row wrap style={{ gap: 6 }}>
              {[...new Set([...SPANS, p.days])].sort((a, b) => a - b).map((n) => <Chip key={n} label={`${n} days`} active={days === n} onPress={() => { tick(); setSpan(n); }} />)}
            </Row>
            <Muted>{`“${p.name}”, ${p.start === d ? 'today' : fmtDay(p.start)} to ${fmtDay(addDays(p.start, days - 1))}, against the ${days} days before.${live.length ? ' One at a time gives a clearer answer.' : ''}`}</Muted>
          </>
        ) : (
          <Row wrap style={{ gap: 8 }}>{IDEAS.map((x) => <Chip key={x} label={x} onPress={() => setLine(x)} />)}</Row>
        )}
      </Section>

      {past.length ? (
        <Section label="Done" gap={4}>
          {past.map((e) => <PastRow key={e.id} e={e} d={d} first={e.id === id} />)}
        </Section>
      ) : !live.length ? <Empty text="Nothing tested yet. For science, pick something small." /> : null}
    </Screen>
  );
}

function LiveCard({ e, d }: { e: Experiment; d: string }) {
  const t = useTheme();
  const phase = phaseOf(e, d);
  const ms = useCompare(e, d);
  const { yes, answered } = stuckTo(e);
  const [soFar, setSoFar] = useState(false);
  const lean = leaning(e, ms);
  const store = useStore.getState();
  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 14 }}>
      <View style={{ gap: 2 }}>
        <T v="label" c="mute">{phase === 'over' ? 'Time for a verdict' : phase === 'ahead' ? `Starts ${fmtDay(e.start)}` : `Day ${dayOf(e, d)} of ${e.days}`}</T>
        <T v="title" accessibilityRole="header">{e.name}</T>
        {answered ? <T v="small" c="ink2">{`Stuck to it on ${yes} of ${answered} ${answered === 1 ? 'day' : 'days'}`}</T> : null}
      </View>
      {phase === 'on' ? <AskDay e={e} date={d} d={d} /> : null}
      {phase !== 'ahead' ? <Dots e={e} d={d} /> : null}
      {phase === 'over' ? (
        <>
          <T v="body">{readout(e, ms)}</T>
          <Compared ms={ms} />
          <Muted>A pattern, not proof. Two weeks is short, and life happens in the middle of it.</Muted>
          <Row wrap>
            {VERDICTS.map((v) => <Btn key={v.pick} small={false} kind={v.pick === lean ? 'primary' : 'ghost'} label={v.label} onPress={() => decideExperiment(e, v.pick, d)} />)}
          </Row>
        </>
      ) : phase === 'on' ? (
        <Toggle label="So far" open={soFar} onToggle={() => setSoFar((v) => !v)}>
          <View style={{ gap: 12 }}>
            <Muted>{readout(e, ms)}</Muted>
            <Compared ms={ms} />
          </View>
        </Toggle>
      ) : null}
      {phase !== 'over' ? (
        <Row wrap>
          {phase === 'on' && dayOf(e, d) > 1 ? <ConfirmBtn label="Stop early" confirmLabel="Tap again to stop" onConfirm={() => { settle(); store.patch('experiments', e.id, { stoppedOn: addDays(d, -1) }); }} /> : null}
          <ConfirmBtn label="Delete" onConfirm={() => { settle(); store.remove('experiments', e.id); }} />
        </Row>
      ) : null}
    </View>
  );
}

function PastRow({ e, d, first }: { e: Experiment; d: string; first: boolean }) {
  const [open, setOpen] = useState(first);
  const ms = useCompare(e, d);
  const habits = useStore(useShallow(selectHabits));
  const { yes, answered } = stuckTo(e);
  const pick = e.verdict!.pick;
  const isHabit = habits.some((h) => h.name.trim().toLowerCase() === e.name.trim().toLowerCase());
  const makeHabit = () => {
    success(); settle();
    useStore.getState().upsert('habits', { id: uid(), name: e.name, areaId: null, log: {}, order: habits.length, createdAt: Date.now(), updatedAt: Date.now() });
  };
  return (
    <View style={{ gap: 8 }}>
      <Toggle label={e.name} meta={VERDICT[pick]} open={open} onToggle={() => setOpen((v) => !v)}>
        <View style={{ gap: 12, paddingBottom: 12 }}>
          <Muted>{`${fmtDate(e.start, d)} to ${fmtDate(lastDay(e), d)}${answered ? ` · stuck to it ${yes} of ${answered} days` : ''}`}</Muted>
          <T v="body">{readout(e, ms)}</T>
          <Compared ms={ms} />
          <Row wrap>
            <Btn small kind="quiet" label="Change the verdict" icon="arrow-undo-outline" onPress={() => { tick(); settle(); useStore.getState().patch('experiments', e.id, { verdict: null }); }} />
            <ConfirmBtn label="Delete" onConfirm={() => { settle(); useStore.getState().remove('experiments', e.id); }} />
          </Row>
        </View>
      </Toggle>
      {pick === 'keep' ? <Row>{isHabit ? <Muted>It’s one of your habits now.</Muted> : <Btn small kind="ghost" icon="repeat-outline" label="Make it a daily habit" onPress={makeHabit} />}</Row> : null}
    </View>
  );
}
