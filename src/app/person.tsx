import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Avatar, logCatchUp } from '@/components/People';
import { GrowInput } from '@/components/Buddy';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, T } from '@/components/ui';
import { fmtDay } from '@/lib/dates';
import { CADENCES, DETAILS, sortedJots, fmtAgo, fmtBirthday, KINDS, lastCatchUp, nextBirthday, parseBirthday, RELATIONS } from '@/lib/people';
import { today, uid, useStore } from '@/lib/store';
import { radius, type, useTheme } from '@/theme';

const noOutline = { outlineStyle: 'none' } as unknown as object;

/** One person (v1.16.0): log a catch-up, keep-in-touch rhythm, birthday, notes, relation, history. Saves as you go. */
export default function PersonPage() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useStore((s) => (id ? s.people?.[id] : undefined));
  const patch = useStore((s) => s.patch);
  const d = today();
  const [note, setNote] = useState('');
  const [jot, setJot] = useState('');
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
  const addJot = () => {
    const text = jot.trim();
    if (!text) return;
    patch('people', p.id, { jots: [...(p.jots ?? []), { id: uid(), date: d, text }] });
    setJot('');
  };
  const log = [...(p.log ?? [])].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Screen eyebrow={[p.relation ?? 'Person', p.job?.trim()].filter(Boolean).join(' · ')} title={p.name} back sub={`Last catch-up ${fmtAgo(lastCatchUp(p), d)}`}
      right={<Avatar person={p} size={44} />}>
      <Section label="Little notes" gap={8} hint="Anything small: their coffee order, the dog's name, what they're worried about.">
        <Row style={{ gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field value={jot} onChangeText={setJot} onSubmitEditing={addJot} submitBehavior="submit" returnKeyType="done" placeholder="Add a little note" accessibilityLabel={`Add a note about ${p.name}`} />
          </View>
          <Btn label="Add" icon="add" onPress={addJot} disabled={!jot.trim()} />
        </Row>
        {sortedJots(p).map((j) => (
          <Row key={j.id} style={{ alignItems: 'flex-start', borderBottomWidth: 1, borderColor: t.lineSoft }}>
            <View style={{ flex: 1, gap: 2, paddingVertical: 6 }}>
              <T v="meta" c="mute">{fmtDay(j.date)}</T>
              <GrowInput value={j.text} onChangeText={(v) => patch('people', p.id, { jots: (p.jots ?? []).map((x) => (x.id === j.id ? { ...x, text: v } : x)) })}
                min={22} max={220} accessibilityLabel={`Note from ${fmtDay(j.date)}`} style={[type.body, { color: t.ink, padding: 0 }, noOutline]} />
            </View>
            <RemoveX label={`Remove note from ${fmtDay(j.date)}`} onPress={() => patch('people', p.id, { jots: (p.jots ?? []).filter((x) => x.id !== j.id) })} />
          </Row>
        ))}
      </Section>

      <Section label="Log a catch-up" gap={10}>
        <Row wrap style={{ gap: 8 }}>
          {KINDS.map((k) => <Chip key={k.kind} label={k.label} onPress={() => { logCatchUp(p, k.kind, d, note); setNote(''); }} />)}
        </Row>
        <Field value={note} onChangeText={setNote} placeholder="What did you talk about? (optional, before you tap)" accessibilityLabel="Catch-up note" />
      </Section>

      <Section label="The details" gap={12}>
        <Field label="What they do" value={p.job ?? ''} onChangeText={(v) => patch('people', p.id, { job: v })} placeholder="Job, studies, what keeps them busy" accessibilityLabel={`What ${p.name} does`} />
        {DETAILS.map((x) => (
          <View key={x.key} style={{ gap: 6 }}>
            <T v="smallMedium" c="mute">{x.label}</T>
            <GrowInput value={p[x.key] ?? ''} onChangeText={(v) => patch('people', p.id, { [x.key]: v })} placeholder={x.hint} placeholderTextColor={t.faint} accessibilityLabel={`${x.label}: ${p.name}`}
              min={44} max={220} border={1} style={[type.body, { color: t.ink, borderWidth: 1, borderColor: t.field, borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: t.ground, textAlignVertical: 'top' }, noOutline]} />
          </View>
        ))}
        <Field label="Anything else" multiline value={p.notes ?? ''} onChangeText={(v) => patch('people', p.id, { notes: v })} placeholder="Longer notes" accessibilityLabel={`Notes about ${p.name}`} />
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

      <Section label="History" gap={2}>
        {log.length ? log.map((c) => (
          <Row key={c.id} style={{ minHeight: 44, borderBottomWidth: 1, borderColor: t.lineSoft }}>
            <View style={{ flex: 1, gap: 2, paddingVertical: 6 }}>
              <T v="smallMedium">{KINDS.find((k) => k.kind === c.kind)?.label ?? 'Talked'} · {fmtDay(c.date)}</T>
              {c.note ? <T v="small" c="ink2">{c.note}</T> : null}
            </View>
            <RemoveX label={`Remove catch-up on ${fmtDay(c.date)}`} onPress={() => patch('people', p.id, { log: (p.log ?? []).filter((x) => x.id !== c.id) })} />
          </Row>
        )) : <Empty text="No catch-ups logged yet." />}
      </Section>

      <View style={{ alignItems: 'flex-start' }}>
        <ConfirmBtn label={`Remove ${p.name}`} a11y={`Remove ${p.name}`} onConfirm={() => { useStore.getState().remove('people', p.id); router.back(); }} />
      </View>
    </Screen>
  );
}
