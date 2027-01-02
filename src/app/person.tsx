import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Avatar, logCatchUp } from '@/components/People';
import { GrowInput } from '@/components/Buddy';
import { Btn, Callout, Chip, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, T, TaskRow } from '@/components/ui';
import { between } from '@/lib/waiting';
import { useShallow } from 'zustand/react/shallow';
import { fmtDay } from '@/lib/dates';
import { BIRTHDAY_AHEAD, birthdayTask, BOXES, CADENCES, editEntry, entries, latest, onceText, removeEntry, setOnce, sortedJots, fmtAgo, fmtBirthday, KINDS, lastCatchUp, nextBirthday, parseBirthday, RELATIONS } from '@/lib/people';
import { tick } from '@/lib/haptics';
import { fmtDate } from '@/lib/renewals';
import { selectTasks, sortTasks, today, uid, useStore } from '@/lib/store';
import type { BoxKey, Jot, Person } from '@/lib/types';
import { radius, type, useTheme } from '@/theme';

const noOutline = { outlineStyle: 'none' } as unknown as object;

/**
 * The line at the top of a box: what's typed is added with today's date on Return, Add, or on leaving the box or the page, so
 * nothing typed is lost.
 */
function AddLine({ placeholder, label, onAdd }: { placeholder: string; label: string; onAdd: (text: string) => void }) {
  const t = useTheme();
  const [text, setText] = useState('');
  const draft = useRef('');
  const save = useRef(onAdd);
  save.current = onAdd;
  const commit = () => {
    const v = draft.current.trim();
    if (!v) return;
    draft.current = '';
    setText('');
    save.current(v);
  };
  useEffect(() => () => { const v = draft.current.trim(); draft.current = ''; if (v) save.current(v); }, []);
  // A growing box on the website would take Return as a new line; Shift+Return still does that.
  const webReturn = Platform.OS !== 'web' ? undefined : (e: { nativeEvent: { key: string }; preventDefault(): void }) => {
    const k = e.nativeEvent as { key: string; shiftKey?: boolean };
    if (k.key === 'Enter' && !k.shiftKey) { e.preventDefault(); commit(); }
  };
  return (
    <Row style={{ gap: 8, alignItems: 'flex-end' }}>
      <View style={{ flex: 1 }}>
        <GrowInput value={text} onChangeText={(v) => { draft.current = v; setText(v); }} onSubmitEditing={commit} onBlur={commit} submitBehavior="submit" returnKeyType="done" onKeyPress={webReturn}
          placeholder={placeholder} placeholderTextColor={t.faint} accessibilityLabel={label} min={44} max={220} border={1}
          style={[type.body, { color: t.ink, borderWidth: 1, borderColor: t.field, borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: t.ground, textAlignVertical: 'top' }, noOutline]} />
      </View>
      {text.trim() ? <Btn label="Add" icon="add" onPress={commit} /> : null}
    </Row>
  );
}

/** One saved entry: its date, the words (edit them in place) and a cross. */
function EntryRow({ entry, today: d, what, onEdit, onRemove }: { entry: Jot; today: string; what: string; onEdit: (text: string) => void; onRemove: () => void }) {
  const t = useTheme();
  const when = entry.date ? fmtDate(entry.date, d) : 'Earlier';
  return (
    <Row style={{ alignItems: 'flex-start', borderBottomWidth: 1, borderColor: t.lineSoft }}>
      <View style={{ flex: 1, gap: 2, paddingVertical: 6 }}>
        <T v="meta" c="mute">{when}</T>
        <GrowInput value={entry.text} onChangeText={onEdit} min={22} max={220} accessibilityLabel={`Edit ${what} from ${when}`} style={[type.body, { color: t.ink, padding: 0 }, noOutline]} />
      </View>
      <RemoveX label={`Remove ${what} from ${when}`} onPress={onRemove} />
    </Row>
  );
}

/** One person (v1.16.0): little notes, catch-ups, the details (each a dated list since v1.60.0), rhythm, birthday, relation. */
export default function PersonPage() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore((s) => (id ? s.people?.[id] : undefined));
  const patch = useStore((s) => s.patch);
  const d = today();
  const [note, setNote] = useState('');
  const [allLog, setAllLog] = useState(false);
  const [bday, setBday] = useState(fmtBirthday(p?.birthday));
  const [bdayErr, setBdayErr] = useState(false);
  useEffect(() => { setBday(fmtBirthday(p?.birthday)); }, [p?.birthday]);

  if (!p || p.deleted) {
    return <Screen title="Not found" back><Empty text="This person isn't here any more." /></Screen>;
  }
  const nb = nextBirthday(p.birthday, d);
  const saveBday = () => {
    if (!bday.trim()) { setBdayErr(false); if (p.birthday) patch('people', p.id, { birthday: null }); return; }
    const b = parseBirthday(bday);
    setBdayErr(!b);
    if (b && b !== p.birthday) patch('people', p.id, { birthday: b });
  };
  // Read the person afresh each time: a box can be saved as you leave the page, after this render.
  const change = (fn: (cur: Person) => Partial<Person>) => {
    const cur = useStore.getState().people?.[p.id];
    if (cur && !cur.deleted) patch('people', p.id, fn(cur));
  };
  const add = (text: string, about?: BoxKey) => change((c) => ({ jots: [...(c.jots ?? []), { id: uid(), date: d, text, ...(about ? { about } : {}) }] }));
  const log = [...(p.log ?? [])].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Screen eyebrow={[p.relation ?? 'Person', latest(p, 'job')].filter(Boolean).join(' · ')} title={p.name} back sub={`Last catch-up ${fmtAgo(lastCatchUp(p), d)}`}
      right={<Avatar person={p} size={44} />}>
      {nb && nb.inDays <= BIRTHDAY_AHEAD * 2 ? <BirthdaySoon p={p} date={nb.date} inDays={nb.inDays} d={d} /> : null}

      <Section label="Little notes" gap={8} hint="Anything small: their coffee order, the dog's name, what they're worried about.">
        <AddLine placeholder="Add a little note" label={`Add a note about ${p.name}`} onAdd={(text) => add(text)} />
        {sortedJots(p).map((j) => <EntryRow key={j.id} entry={j} today={d} what="note" onEdit={(v) => change((c) => editEntry(c, j.id, v))} onRemove={() => change((c) => removeEntry(c, j.id))} />)}
      </Section>

      <Between name={p.name} />

      <Section label="Catch-ups" gap={8}>
        <Row wrap style={{ gap: 8 }}>
          {KINDS.map((k) => <Chip key={k.kind} label={k.label} onPress={() => { logCatchUp(p, k.kind, d, note); setNote(''); }} />)}
        </Row>
        <Field value={note} onChangeText={setNote} placeholder="What did you talk about? (optional, before you tap)" accessibilityLabel="Catch-up note" />
        {log.length ? (allLog ? log : log.slice(0, 5)).map((c) => (
          <Row key={c.id} style={{ minHeight: 44, borderBottomWidth: 1, borderColor: t.lineSoft }}>
            <View style={{ flex: 1, gap: 2, paddingVertical: 6 }}>
              <T v="meta" c="mute">{KINDS.find((k) => k.kind === c.kind)?.label ?? 'Talked'} · {fmtDate(c.date, d)}</T>
              {c.note ? <T v="body">{c.note}</T> : null}
            </View>
            <RemoveX label={`Remove catch-up on ${fmtDay(c.date)}`} onPress={() => patch('people', p.id, { log: (p.log ?? []).filter((x) => x.id !== c.id) })} />
          </Row>
        )) : <Empty text="No catch-ups logged yet." />}
        {log.length > 5 ? <Btn small kind="quiet" label={allLog ? 'Show fewer' : `Show all ${log.length}`} onPress={() => setAllLog(!allLog)} /> : null}
      </Section>

      <Section label="The details" gap={18}>
        {BOXES.map((box) => (
          <View key={box.key} style={{ gap: 6 }}>
            <T v="smallMedium" c="mute">{box.label}</T>
            {box.once ? (
              <GrowInput value={onceText(p, box.key)} onChangeText={(v) => change((c) => setOnce(c, box.key, v))} placeholder={box.hint} placeholderTextColor={t.faint} accessibilityLabel={`${box.label}: ${p.name}`}
                min={44} max={220} border={1} style={[type.body, { color: t.ink, borderWidth: 1, borderColor: t.field, borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: t.ground, textAlignVertical: 'top' }, noOutline]} />
            ) : (<>
            <AddLine placeholder={entries(p, box.key).length ? 'Add more' : box.hint} label={`${box.label}: ${p.name}`} onAdd={(text) => add(text, box.key)} />
            {entries(p, box.key).map((e) => <EntryRow key={e.id} entry={e} today={d} what={box.label} onEdit={(v) => change((c) => editEntry(c, e.id, v))} onRemove={() => change((c) => removeEntry(c, e.id))} />)}
            </>)}
          </View>
        ))}
      </Section>

      <Section label="Keep in touch" gap={8}>
        <Row wrap style={{ gap: 8 }}>
          {CADENCES.map((c) => <Chip key={String(c.days)} label={c.label} active={(p.cadenceDays ?? null) === c.days} onPress={() => patch('people', p.id, { cadenceDays: c.days })} />)}
        </Row>
      </Section>

      <Section label="Birthday" gap={6}>
        <Field value={bday} onChangeText={setBday} onBlur={saveBday} onSubmitEditing={saveBday} returnKeyType="done" placeholder="e.g. 14 Mar or 14 Mar 1990" accessibilityLabel="Birthday" />
        {bdayErr ? <Muted style={{ color: t.ember }}>Couldn't read that date. Try "14 Mar" or "14 Mar 1990".</Muted>
          : nb ? <Muted>{nb.inDays === 0 ? 'Today!' : `In ${nb.inDays} ${nb.inDays === 1 ? 'day' : 'days'}, ${fmtDay(nb.date)}`}{nb.turns ? ` · turns ${nb.turns}` : ''}</Muted> : null}
      </Section>

      <Section label="Relation" gap={8}>
        <Row wrap style={{ gap: 8 }}>
          {RELATIONS.map((r) => <Chip key={r} label={r} active={p.relation === r} onPress={() => patch('people', p.id, { relation: p.relation === r ? null : r })} />)}
        </Row>
        <Field value={p.name} onChangeText={(v) => v.trim() && patch('people', p.id, { name: v })} accessibilityLabel="Name" placeholder="Name" />
      </Section>

      <View style={{ alignItems: 'flex-start' }}>
        <ConfirmBtn label={`Remove ${p.name}`} a11y={`Remove ${p.name}`} onConfirm={() => { useStore.getState().remove('people', p.id); router.back(); }} />
      </View>
    </Screen>
  );
}

/** Their birthday is close (v1.80.0): the gift ideas saved all year, each one tap from being a task in time for it. */
function BirthdaySoon({ p, date, inDays, d }: { p: Person; date: string; inDays: number; d: string }) {
  const tasks = useStore(useShallow(selectTasks));
  const ideas = entries(p, 'gifts').filter((e) => e.text.trim()).slice(0, 4);
  const has = (title: string) => tasks.some((x) => x.title === title && (!x.due || x.due >= d || !x.done));
  const plan = (gift?: string) => {
    const x = birthdayTask(p.name, date, d, gift);
    tick();
    useStore.getState().upsert('tasks', { id: uid(), title: x.title, due: x.due, priority: 2, done: false, createdAt: Date.now(), updatedAt: Date.now() });
  };
  const row = (gift?: string) => {
    const title = birthdayTask(p.name, date, d, gift).title;
    return has(title) ? <Muted key={gift ?? ''}>{`✓ On your list: ${title}`}</Muted>
      : <Btn key={gift ?? ''} small kind="ghost" icon={gift ? 'gift-outline' : 'calendar-outline'} label={gift ? gift.replace(/\s+/g, ' ').slice(0, 40) : 'Plan something'} a11y={`Add a task: ${title}`} onPress={() => plan(gift)} />;
  };
  return (
    <Callout icon="gift-outline">
      <T v="bodyMedium">{inDays === 0 ? `It’s ${p.name}’s birthday today.` : inDays === 1 ? 'Birthday tomorrow.' : `Birthday in ${inDays} days.`}</T>
      <T v="small" c="ink2">{inDays === 0 ? 'Go on, call them.' : ideas.length ? 'Your gift ideas. Tap one to make it a task in time.' : 'No gift ideas saved yet. Add them under The details whenever they drop a hint.'}</T>
      <View style={{ alignItems: 'flex-start', gap: 6, marginTop: 4 }}>
        {inDays ? ideas.map((e) => row(e.text.trim())) : null}
        {inDays ? row() : null}
      </View>
    </Callout>
  );
}

/** Promises and waiting-on between you and them (v1.67.0); nothing shows when there's nothing open. */
function Between({ name }: { name: string }) {
  const tasks = useStore(useShallow(selectTasks));
  const d = today();
  const { promised, waiting } = between(tasks, name);
  const rows = sortTasks([...promised, ...waiting]);
  if (!rows.length) return null;
  return (
    <Section label="Between you two" gap={0}>
      {rows.map((x, i) => <TaskRow key={x.id} task={x} today={d} last={i === rows.length - 1} onToggle={() => useStore.getState().toggleTask(x.id)} />)}
    </Section>
  );
}
