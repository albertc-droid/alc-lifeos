// Rough day mode (v1.72.0): after a Rough check-in, Today is one thing that must happen, one kind thing, and nothing else asking.
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { scoreCard } from '@/components/ScoreCards';
import { MeetCard } from '@/components/Meet';
import { useDayItems, useNowMinute } from '@/components/Time';
import { Btn, Check, Muted, Row, Scale, Section, T, TaskRow } from '@/components/ui';
import { big3TaskIds } from '@/lib/bigThree';
import { success, tap, tick } from '@/lib/haptics';
import { MOODS } from '@/lib/labels';
import { kindThing, mustDos, putBack, roughRun, theRest, toTomorrow } from '@/lib/rough';
import { settle } from '@/lib/settle';
import { selectAreas, selectSparks, selectTasks, useStore } from '@/lib/store';
import { fmtTime } from '@/lib/time';
import type { Journal, Task } from '@/lib/types';
import { useTheme } from '@/theme';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Move what can wait to tomorrow, with the way back. */
function useMoveRest(d: string, mustId: string | null) {
  const tasks = useStore(useShallow(selectTasks));
  const { move, stay } = theRest(tasks, mustId, d);
  const [moved, setMoved] = useState<Task[] | null>(null);
  const go = () => {
    settle(); success();
    setMoved(move);
    for (const t of move) useStore.getState().patch('tasks', t.id, toTomorrow(t, d));
  };
  const back = () => {
    settle(); tick();
    for (const t of moved ?? []) if (useStore.getState().tasks[t.id] && !useStore.getState().tasks[t.id].done) useStore.getState().patch('tasks', t.id, putBack(t));
    setMoved(null);
  };
  return { move, stay, moved, go, back };
}

function MoveRow({ m }: { m: ReturnType<typeof useMoveRest> }) {
  if (m.moved) {
    return (
      <Row>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite"><T v="small" c="ink2">{`${plural(m.moved.length, 'task')} moved to tomorrow. None of it counts against you.`}</T></View>
        <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={m.back} />
      </Row>
    );
  }
  return m.move.length ? <Row><Btn small icon="arrow-forward" label={`Move ${plural(m.move.length, 'task')} to tomorrow`} onPress={m.go} /></Row> : null;
}

/** The body of Today on a rough morning. */
export function RoughDay({ d, j }: { d: string; j: Journal }) {
  const t = useTheme();
  const tasks = useStore(useShallow(selectTasks));
  const areas = useStore(useShallow(selectAreas));
  const sparks = useStore(useShallow(selectSparks));
  const journal = useStore((s) => s.journal);
  const { patchJournal, toggleTask } = useStore.getState();
  const r = j.rough ?? {};
  const choices = mustDos(tasks, [...big3TaskIds(j.big3)], d);
  // The one picked stays on show after it's ticked; else the one that can least wait.
  const picked = r.must ? tasks.find((x) => x.id === r.must) : undefined;
  const must = picked && (picked.done ? picked.doneAt === d : !!picked.due && picked.due <= d) ? picked : choices[0];
  const set = (changes: NonNullable<Journal['rough']>) => patchJournal(d, { rough: { ...useStore.getState().journalFor(d).rough, ...changes } });
  const other = () => { tick(); settle(); const i = choices.findIndex((x) => x.id === must?.id); set({ must: choices[(i + 1) % choices.length].id }); };
  const rest = useMoveRest(d, must?.id ?? null);
  const kind = kindThing(sparks.map((s) => s.text), d, r.kind ?? 0);
  const run = roughRun(journal, d);

  return (
    <>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={40} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="body">{must ? 'Small day. One thing that has to happen, one kind thing, and that’s the whole list.' : 'Small day. Nothing has to happen today. Just the kind thing.'}</T>
          {run >= 3 ? <T v="small" c="ink2">{`That’s ${run} rough days in a row. Worth telling someone you trust, out loud.`}</T> : null}
        </View>
      </Row>

      <MeetCard d={d} />

      {must ? (
        <Section label="One must-do" gap={4} right={choices.length > 1 && !must.done ? <Btn small kind="quiet" icon="shuffle-outline" label="Something else" onPress={other} /> : undefined}>
          <TaskRow task={must} area={areas.find((a) => a.id === must.areaId)} today={d} last
            onToggle={() => { if (!must.done) set({ must: must.id }); toggleTask(must.id); }} />
          {must.done ? <Muted>Done. Anything after this is a bonus.</Muted> : null}
        </Section>
      ) : null}

      <Section label="One kind thing" gap={4} right={r.kindDone ? undefined : <Btn small kind="quiet" icon="shuffle-outline" label="Another" onPress={() => { tick(); settle(); set({ kind: (r.kind ?? 0) + 1 }); }} />}>
        <Row style={{ minHeight: 52, gap: 4 }}>
          <Check done={!!r.kindDone} label={`Kind thing: ${kind}`} onPress={() => { (r.kindDone ? tick : tap)(); set({ kindDone: !r.kindDone }); }} />
          <T v="body" c={r.kindDone ? 'faint' : 'ink'} style={{ flex: 1, textDecorationLine: r.kindDone ? 'line-through' : 'none' }}>{kind}</T>
        </Row>
      </Section>

      {rest.move.length || rest.moved || rest.stay.length ? (
        <Section label="Everything else" gap={10}>
          <MoveRow m={rest} />
          {rest.stay.length ? (
            <View>
              <Muted>{rest.stay.length === 1 ? 'This one stays: it has a time, or someone’s counting on it.' : 'These stay: they have a time, or someone’s counting on them.'}</Muted>
              {rest.stay.map((x, i) => <TaskRow key={x.id} task={x} area={areas.find((a) => a.id === x.areaId)} today={d} last={i === rest.stay.length - 1} onToggle={() => toggleTask(x.id)} />)}
            </View>
          ) : null}
        </Section>
      ) : null}

      <Calendar d={d} />

      <View style={[scoreCard(t), { gap: 12 }]}>
        <T v="small" c="ink2">Feeling different now?</T>
        <Scale name="Mood" value={j.mood} onChange={(v) => { settle(); patchJournal(d, { mood: v }); }} labels={MOODS} />
        <Row><Btn small kind="quiet" icon="list-outline" label="Show my whole day" onPress={() => { settle(); set({ off: true }); }} /></Row>
      </View>
    </>
  );
}

/** What's still to come in the calendar today: a rough day shouldn't cost an appointment. */
function Calendar({ d }: { d: string }) {
  const { items } = useDayItems(d);
  const now = useNowMinute();
  const left = items.filter((x) => x.start + x.mins > now);
  if (!left.length) return null;
  return (
    <Section label="In your calendar" gap={6}>
      {left.map((x) => (
        <Row key={x.id} style={{ gap: 12, minHeight: 32 }}>
          <T v="small" c="mute" style={{ width: 46 }}>{fmtTime(x.start)}</T>
          <T v="body" style={{ flex: 1 }} numberOfLines={1}>{x.title}</T>
        </Row>
      ))}
    </Section>
  );
}

/** Evening: the day is nearly over, so only the offer to let the rest go. */
export function RoughEvening({ d }: { d: string }) {
  const t = useTheme();
  const m = useMoveRest(d, null);
  if (!m.move.length && !m.moved) return null;
  return (
    <View style={[scoreCard(t), { gap: 12 }]}>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <BuddyFace size={36} />
        <View style={{ flex: 1, gap: 4 }}>
          <T v="title" accessibilityRole="header">Rough one. Put it down.</T>
          {m.moved ? null : <T v="small" c="ink2">What’s still open can be tomorrow’s problem.</T>}
        </View>
      </Row>
      <MoveRow m={m} />
    </View>
  );
}
