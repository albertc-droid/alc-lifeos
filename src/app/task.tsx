import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Check, Chip, ConfirmBtn, Field, Muted, RemoveX, Row, T } from '@/components/ui';
import { addItems, progressText, splitItems } from '@/lib/checklist';
import { chaseDay, promiseDay } from '@/lib/waiting';
import { tap, tick } from '@/lib/haptics';
import { addDays, dueLabel, isValidYmd } from '@/lib/dates';
import { remindersSupported } from '@/lib/notifications';
import { parseQuickAdd } from '@/lib/quickAdd';
import { taskMoment } from '@/lib/reminders';
import { openPhoneSettings, useReminders } from '@/lib/reminderSync';
import { quickAddOptions, selectAreas, selectGoals, today, uid, useStore } from '@/lib/store';
import { anchored, comingDays, firstDue, repeatFrom, repeatText } from '@/lib/repeat';
import { cleanClock, clockMinutes, withClock } from '@/lib/timeWords';
import type { Energy, Priority, Repeat, Task, TaskItem } from '@/lib/types';

const REPEATS: { label: string; r: Repeat }[] = [
  { label: 'Every day', r: { unit: 'day', n: 1 } }, { label: 'Weekdays', r: { unit: 'week', n: 1, days: [1, 2, 3, 4, 5] } },
  { label: 'Every week', r: { unit: 'week', n: 1 } }, { label: 'Every month', r: { unit: 'month', n: 1 } },
];
const TIMES = ['09:00', '12:00', '15:00', '18:00', '20:00'];

/** Create or edit a task in a glass sheet. Params: id (edit), or goalId / areaId / title (prefill a new one). */
export default function TaskEditor() {
  const params = useLocalSearchParams<{ id?: string; goalId?: string; areaId?: string; title?: string }>();
  const existing = useStore((s) => (params.id ? s.tasks[params.id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const goals = useStore(useShallow(selectGoals)).filter((g) => g.status === 'active');
  const { upsert, remove } = useStore.getState();
  const d = today();

  // A line from quick capture ("Call the bank fri 3pm #money") arrives filled in, not as one long title (v1.44.0).
  const [typed] = useState(() => (existing || !params.title ? null : parseQuickAdd(params.title, areas, d, quickAddOptions(useStore.getState().settings))));
  const [title, setTitle] = useState(existing?.title ?? (typed?.title || params.title) ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [areaId, setAreaId] = useState<string | null>(existing?.areaId ?? (params.areaId || typed?.areaId || null));
  const [goalId, setGoalId] = useState<string | null>(existing?.goalId ?? (params.goalId || null));
  const [due, setDue] = useState(existing?.due ?? typed?.due ?? '');
  const [time, setTime] = useState(existing?.time ?? typed?.time ?? '');
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? typed?.priority ?? 2);
  const [energy, setEnergy] = useState<Energy | null>(existing?.energy ?? null);

  // How often it comes back (v1.48.0): a chip, or typed ("every monday and thursday"). A day is always needed, so one is filled in.
  const [repeat, setRepeat] = useState<Repeat | null>(existing?.repeat ?? typed?.repeat ?? null);
  const [often, setOften] = useState('');
  const oftenOk = !often.trim() || !!repeatFrom(often);
  const pickRepeat = (r: Repeat | null) => {
    setRepeat(r);
    if (!r) return;
    const from = due && isValidYmd(due) && due >= d ? due : d;
    if (!due || r.days?.length || r.day) setDue(firstDue(r, from));
  };
  const typeRepeat = (v: string) => { setOften(v); const hit = repeatFrom(v); if (hit) pickRepeat(hit.repeat); };
  const rhythm = repeat && due && isValidYmd(due) ? anchored(repeat, due) : repeat;
  const upcoming = existing?.repeat && !existing.done ? comingDays(existing, 1, '9999-12-31')[0] : undefined;
  const skip = () => {
    if (!existing || !upcoming) return;
    useStore.getState().patch('tasks', existing.id, { due: upcoming, time: existing.usual ? existing.usual.time : existing.time ?? null, usual: null });
    close();
  };
  // Waiting on someone (v1.61.0): the day is then when to chase them, so one is filled in.
  // One name, and whose move it is: theirs (waiting) or mine (a promise, v1.67.0).
  const [mine, setMine] = useState(!!(existing?.promisedTo ?? typed?.promisedTo));
  const [who, setWho] = useState(existing?.waitingOn ?? existing?.promisedTo ?? typed?.waitingOn ?? typed?.promisedTo ?? '');
  const typeWho = (v: string) => {
    setWho(v);
    if (v.trim() && !due) { setDue(mine ? promiseDay(d) : chaseDay(d)); setDayFromTime(false); }
  };

  // The checklist (v1.61.0). On a task that already exists, ticks and new lines are kept at once, so Cancel can't lose a shop.
  const [items, setItems] = useState<TaskItem[]>(existing?.items ?? []);
  const [line, setLine] = useState('');
  const keep = (next: TaskItem[]) => {
    setItems(next);
    if (existing) useStore.getState().patch('tasks', existing.id, { items: next });
  };
  const addLine = () => {
    if (!line.trim()) return;
    keep(addItems(items, splitItems(line), uid));
    setLine('');
  };

  const dueOk = !due || isValidYmd(due);
  // The box takes "3pm" or "15.30"; what's saved is always "15:00". A time with no day means today, or tomorrow once it's gone.
  const clock = time.trim() ? cleanClock(time) : null;
  const timeOk = !time.trim() || clock !== null;
  const now = new Date();
  // A day filled in by the time is worked out again on every key ("3" is 03:00 until it becomes "3pm"); one they picked stands.
  const [dayFromTime, setDayFromTime] = useState(false);
  const pickTime = (v: string) => {
    setTime(v);
    if (due && (!dayFromTime || repeat)) return; // one that repeats keeps its day
    const min = clockMinutes(cleanClock(v));
    setDue(min === null ? '' : min > now.getHours() * 60 + now.getMinutes() ? d : addDays(d, 1));
    setDayFromTime(min !== null);
  };
  const pickDue = (v: string) => { setDue(v); setDayFromTime(false); };
  const buzzAt = dueOk && clock ? taskMoment({ due, time: clock, done: !!existing?.done }) : null;
  const access = useReminders((s) => s.access);
  const buzzOn = useStore((s) => s.settings.taskReminders !== false);
  const close = () => closeSheet('/tasks');
  // Anything typed or picked that Save hasn't kept yet (checklist lines on an existing task are kept at once).
  const draft = JSON.stringify([title, notes, areaId, goalId, due, time, priority, energy, repeat, often, who, mine, line, existing ? 0 : items]);
  const [opened] = useState(draft);

  const save = () => {
    if (!title.trim() || !dueOk || !timeOk || !oftenOk) return;
    const task: Task = {
      ...(existing ?? { id: uid(), done: false, createdAt: Date.now(), updatedAt: Date.now() }),
      title: title.trim(), notes: notes.trim() || undefined, areaId, goalId, due: due || null, time: due ? clock : null, priority, energy,
      repeat: due ? rhythm : null,
      waitingOn: !mine && who.trim() ? who.trim() : null,
      promisedTo: mine && who.trim() ? who.trim() : null,
      items: line.trim() ? addItems(items, splitItems(line), uid) : items,
      // Snoozed or moved for this round, and only the title or notes changed now: its usual day and time stay remembered.
      usual: existing?.usual && existing.due === due && (existing.time ?? null) === clock && repeatText(rhythm) === repeatText(existing.repeat) ? existing.usual : null,
    };
    upsert('tasks', task);
    close();
  };

  const pickGoal = (id: string | null) => {
    setGoalId(id);
    const g = goals.find((x) => x.id === id);
    if (g?.areaId && !areaId) setAreaId(g.areaId);
  };

  return (
    <Sheet
      title={existing ? 'Edit task' : 'New task'}
      onClose={close}
      unsaved={draft !== opened || (!existing && !!params.title)}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {existing ? <ConfirmBtn label="Delete" confirmLabel={existing.repeat && !existing.done ? 'Tap again: stops it for good' : undefined} onConfirm={() => { remove('tasks', existing.id); close(); }} /> : <View />}
          <Row>
            <Btn kind="quiet" label="Cancel" onPress={close} />
            <Btn label="Save" icon="checkmark" onPress={save} disabled={!title.trim() || !dueOk || !timeOk || !oftenOk} />
          </Row>
        </Row>
      }
    >
      <Field big label="Task" value={title} onChangeText={setTitle} placeholder="What needs doing?" autoFocus={!existing} onSubmitEditing={save} />

      <Prop label={items.length ? `Checklist · ${progressText(items)}` : 'Checklist'}>
        {items.map((x) => (
          <Row key={x.id} style={{ gap: 4 }}>
            <Check done={x.done} label={`Tick ${x.title}`} onPress={() => { (x.done ? tick : tap)(); keep(items.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y))); }} />
            <T v="body" c={x.done ? 'faint' : 'ink'} style={{ flex: 1, textDecorationLine: x.done ? 'line-through' : 'none' }}>{x.title}</T>
            <RemoveX label={`Remove ${x.title}`} onPress={() => keep(items.filter((y) => y.id !== x.id))} />
          </Row>
        ))}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={line} onChangeText={setLine} onSubmitEditing={addLine} submitBehavior="submit" returnKeyType="done" placeholder="Add a line, or “eggs, milk, bread”" accessibilityLabel="Add to the checklist" />
          </View>
          <Btn small kind="ghost" label="Add" onPress={addLine} disabled={!line.trim()} />
        </Row>
      </Prop>

      <Prop label={!who.trim() ? 'Anyone else in this?' : mine ? `You promised ${who.trim()}` : 'Waiting on · the date is when to chase'}>
        <Row wrap>
          <Chip label="Waiting on them" active={!mine} onPress={() => setMine(false)} />
          <Chip label="I promised them" active={mine} onPress={() => setMine(true)} />
        </Row>
        <Field value={who} onChangeText={typeWho} placeholder="Nobody. Or type a name" accessibilityLabel={mine ? 'Promised to' : 'Waiting on'} />
      </Prop>

      <Prop label={!mine && who.trim() ? 'Chase on' : 'Due'}>
        <Row wrap>
          <Chip label="None" active={!due} onPress={() => { pickDue(''); setTime(''); setRepeat(null); setOften(''); }} />
          <Chip label="Today" active={due === d} onPress={() => pickDue(d)} />
          <Chip label="Tomorrow" active={due === addDays(d, 1)} onPress={() => pickDue(addDays(d, 1))} />
          <Chip label="Next week" active={due === addDays(d, 7)} onPress={() => pickDue(addDays(d, 7))} />
        </Row>
        <Field value={due} onChangeText={pickDue} placeholder="or type a date: YYYY-MM-DD" autoCapitalize="none" accessibilityLabel="Due date" />
        {due && dueOk ? <Muted>{dueLabel(due, d).text}</Muted> : null}
        {existing?.moved && existing.moved.n > 1 ? <Muted>{`Pushed back ${existing.moved.n} times so far.`}</Muted> : null}
        {!dueOk ? <T v="small" c="ember">Use the format 2026-12-24.</T> : null}
      </Prop>

      <Prop label="Comes back">
        <Row wrap>
          <Chip label="Once" active={!repeat} onPress={() => { pickRepeat(null); setOften(''); }} />
          {REPEATS.map((x) => <Chip key={x.label} label={x.label} active={!often.trim() && !!rhythm && repeatText(rhythm) === repeatText(anchored(x.r, due && isValidYmd(due) ? due : d))} onPress={() => { setOften(''); pickRepeat(x.r); }} />)}
        </Row>
        <Field value={often} onChangeText={typeRepeat} placeholder="or type it: every monday and thursday" autoCapitalize="none" accessibilityLabel="How often" />
        {!oftenOk ? <T v="small" c="ember">Try “every monday”, “every 2 weeks” or “every month on the 25th”.</T>
          : rhythm ? <Muted>{`${repeatText(rhythm)}. Tick it off and the next one appears.`}</Muted> : null}
        {upcoming ? <Row><Btn small kind="ghost" icon="play-skip-forward-outline" label={`Skip to ${dueLabel(upcoming, d).text.replace('Tomorrow', 'tomorrow')}`} onPress={skip} /></Row> : null}
      </Prop>

      <Prop label="Remind me at">
        <Row wrap>
          <Chip label="No time" active={!time} onPress={() => pickTime('')} />
          {TIMES.map((x) => <Chip key={x} label={x} active={clock === x} onPress={() => pickTime(x)} />)}
        </Row>
        <Field value={time} onChangeText={pickTime} placeholder="or type a time: 3pm, 15:30" autoCapitalize="none" accessibilityLabel="Reminder time" />
        {!timeOk ? <T v="small" c="ember">Try 15:30 or 3pm.</T>
          : !buzzAt ? null
          : buzzAt <= now.getTime() ? <Muted>That time has already gone, so nothing will buzz.</Muted>
          : !remindersSupported ? <Muted>{`Your phone buzzes ${when(due, clock!, d)}, once Buddy has been opened there and synced.`}</Muted>
          : !buzzOn ? <Muted>Task reminders are switched off on this phone (Settings → Reminders).</Muted>
          : access === 'blocked' ? (
            <Row wrap>
              <Muted>Notifications are off for Buddy, so this can’t buzz.</Muted>
              <Btn small kind="ghost" label="Open phone settings" onPress={openPhoneSettings} />
            </Row>
          ) : <Muted>{`This phone buzzes ${when(due, clock!, d)}.`}</Muted>}
      </Prop>

      <Prop label="Life area">
        <Row wrap>
          <Chip label="None" active={!areaId} onPress={() => setAreaId(null)} />
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(a.id)} />)}
        </Row>
      </Prop>

      <Prop label="Priority">
        <Row wrap>
          {([1, 2, 3] as Priority[]).map((p) => (
            <Chip key={p} label={['High', 'Normal', 'Low'][p - 1]} active={priority === p} onPress={() => setPriority(p)} />
          ))}
        </Row>
      </Prop>

      <Prop label="Energy it needs">
        <Row wrap>
          <Chip label="Any" active={!energy} onPress={() => setEnergy(null)} />
          {(['low', 'med', 'high'] as Energy[]).map((e) => (
            <Chip key={e} label={{ low: 'Low — admin', med: 'Medium', high: 'High — deep work' }[e]} active={energy === e} onPress={() => setEnergy(e)} />
          ))}
        </Row>
      </Prop>

      {goals.length ? (
        <Prop label="Moves this goal forward">
          <Row wrap>
            <Chip label="None" active={!goalId} onPress={() => pickGoal(null)} />
            {goals.map((g) => <Chip key={g.id} label={g.title} active={goalId === g.id} onPress={() => pickGoal(g.id)} />)}
          </Row>
        </Prop>
      ) : null}

      <Field big label="Notes" value={notes} onChangeText={setNotes} placeholder="Links, details, next step…" multiline />
    </Sheet>
  );
}

/** "today at 15:00", "Fri at 09:00" */
function when(due: string, clock: string, today: string): string {
  const day = dueLabel(due, today).text;
  return withClock(`${day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : day} at`, clock);
}

function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="label" c="mute">{label}</T>
      {children}
    </View>
  );
}
