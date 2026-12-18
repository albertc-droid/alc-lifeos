import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { patchDate, renewNow, undoRenew } from '@/components/Renewals';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, T } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { fmtDate, KINDS, kindOf, nearest, newDate, nextDue, parseDueDate, parseRepeat, renewalState, renewedOn, REPEATS, repeatLabel, statusText, warnLabel, warnOf, WARNS } from '@/lib/renewals';
import { today, uid, useStore } from '@/lib/store';
import type { Asset, RenewalDate } from '@/lib/types';
import { useTheme } from '@/theme';

/** One date of a thing: when, how often, how early it shows, Renewed (with Undo), its history. */
function DateBlock({ asset, date, d }: { asset: Asset; date: RenewalDate; d: string }) {
  const t = useTheme();
  const [dueText, setDueText] = useState('');
  const [err, setErr] = useState(false);
  const [newDue, setNewDue] = useState('');
  const s = renewalState(date, asset.kind, d);
  const typed = dueText.trim() ? parseDueDate(dueText, d) : null;
  const saveDue = () => {
    const v = parseDueDate(dueText, d);
    setErr(!v);
    if (v) { tick(); patchDate(asset, date.id, (r) => ({ ...r, due: v })); setDueText(''); }
  };
  const next = nextDue(date, d);
  const typedNew = newDue.trim() ? parseDueDate(newDue, d) : null;
  const done = renewedOn(date, d);
  const set = (changes: Partial<RenewalDate>) => { tick(); patchDate(asset, date.id, (r) => ({ ...r, ...changes })); };
  const removeDate = () => { tick(); useStore.getState().patch('assets', asset.id, { dates: asset.dates.filter((x) => x.id !== date.id) }); };

  return (
    <Section label={date.label} right={<RemoveX label={`Remove the date ${date.label}`} onPress={removeDate} />} gap={10}>
      <T v="bodyMedium" c={s.status === 'late' ? 'ember' : 'ink'}>{`${statusText(date, asset.kind, d)} · ${fmtDate(date.due, d)}`}</T>

      <Row wrap style={{ gap: 8 }}>
        {done
          ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo renewal" onPress={() => undoRenew(asset, date, d)} />
          : next
            ? <Btn small icon="checkmark" label="Renewed today" a11y={`Renewed today: next ${fmtDate(next, d)}`} onPress={() => renewNow(asset, date, d)} />
            : null}
      </Row>
      {!done && next ? <Muted>{`Renewed today moves it to ${fmtDate(next, d)}.`}</Muted> : null}
      {!done && !next ? (
        <>
          <Field value={newDue} onChangeText={setNewDue} returnKeyType="done"
            onSubmitEditing={() => { if (typedNew) { renewNow(asset, date, d, typedNew); setNewDue(''); } }}
            placeholder="Renewed? The new date: May 2036, 3 Mar 2027…" accessibilityLabel="Renewed: the new date" />
          {newDue.trim() ? <Muted>{typedNew ? `Tap return: renewed today, next ${fmtDate(typedNew, d)}.` : 'Try "May 2036" or "3 Mar 2027".'}</Muted> : null}
        </>
      ) : null}

      <Field value={dueText} onChangeText={(v) => { setDueText(v); setErr(false); }} onSubmitEditing={saveDue} returnKeyType="done"
        placeholder="Change the date: 3 March, May 2029, in 6 months…" accessibilityLabel={`Change the date for ${date.label}`} />
      {err ? <Muted style={{ color: t.ember }}>Couldn't read that date. Try "3 March", "May 2029" or "3/3/2027".</Muted>
        : typed ? <Muted>{`Tap return to set ${fmtDate(typed, d)}.`}</Muted> : null}

      <T v="label" c="mute">How often</T>
      <Row wrap style={{ gap: 8 }}>
        {REPEATS.map((r) => <Chip key={String(r.months)} label={r.label} active={(date.everyMonths ?? null) === r.months} onPress={() => set({ everyMonths: r.months })} />)}
        {date.everyMonths && !REPEATS.some((r) => r.months === date.everyMonths) ? <Chip label={repeatLabel(date.everyMonths)} active onPress={() => {}} /> : null}
      </Row>

      <T v="label" c="mute">Shows on Today</T>
      <Row wrap style={{ gap: 8 }}>
        {WARNS.map((w) => <Chip key={w.days} label={w.label} active={warnOf(date, asset.kind) === w.days} onPress={() => set({ warnDays: w.days })} />)}
      </Row>

      <Field value={date.label} onChangeText={(v) => v.trim() && set({ label: v })} accessibilityLabel="What this date is" placeholder="Insurance, road tax, expires…" />

      {(date.log ?? []).length ? (
        <View style={{ gap: 2 }}>
          {(date.log ?? []).map((x) => (
            <T key={x.on} v="small" c="mute">{`Renewed ${fmtDate(x.on, d)} (was due ${fmtDate(x.was, d)})`}</T>
          ))}
        </View>
      ) : null}
    </Section>
  );
}

/** One thing (v1.38.0): its dates, what kind it is, private notes, rename, remove. */
export default function AssetPage() {
  const { id, everyMonths } = useLocalSearchParams<{ id: string; everyMonths?: string }>();
  const asset = useStore((s) => (id ? s.assets?.[id] : undefined));
  const patch = useStore((s) => s.patch);
  const d = today();
  const [label, setLabel] = useState('');
  const [when, setWhen] = useState('');
  const [err, setErr] = useState(false);

  if (!asset || asset.deleted) {
    return <Screen title="Not found" back><Empty text="This isn't kept any more." /></Screen>;
  }
  const k = kindOf(asset.kind);
  const first = nearest(asset);
  const typed = when.trim() ? parseDueDate(when, d) : null;
  const repeat = parseRepeat(`${label} ${when}`) ?? (everyMonths ? Number(everyMonths) || null : null);
  const addDate = () => {
    const due = parseDueDate(when.replace(/\b(every|each|yearly|annually|monthly|quarterly)\b.*$/i, '').trim() || when, d);
    setErr(!due);
    if (!due) return;
    tick();
    patch('assets', asset.id, { dates: [...(asset.dates ?? []), newDate(uid(), asset.kind, due, { label: label.trim() || null, everyMonths: repeat })] });
    setLabel(''); setWhen('');
  };

  return (
    <Screen eyebrow={`Renewals · ${k.label}`} title={asset.name} back
      sub={first ? `${statusText(first, asset.kind, d)} · ${fmtDate(first.due, d)}` : 'No date yet'}>
      {(asset.dates ?? []).map((x) => <DateBlock key={x.id} asset={asset} date={x} d={d} />)}

      <Section label={asset.dates?.length ? 'Add another date' : 'Its date'} gap={8}
        hint={asset.dates?.length ? undefined : `When does it next renew or expire? ${k.date === 'Expires' ? 'A passport or licence usually' : 'Most of these'} come round on the same day each time.`}>
        <Field value={label} onChangeText={setLabel} placeholder={`What it is: ${k.date === 'Expires' ? 'Expires' : 'Insurance, road tax, service…'}`} accessibilityLabel="What the date is" />
        <Field value={when} onChangeText={(v) => { setWhen(v); setErr(false); }} onSubmitEditing={addDate} returnKeyType="done"
          placeholder="When: 3 March, May 2029, 10/1/2027…" accessibilityLabel="When it renews or expires" />
        {err ? <Muted>Couldn't read that date. Try "3 March", "May 2029" or "3/3/2027".</Muted>
          : typed ? <Muted>{`${label.trim() || k.date} ${fmtDate(typed, d)} · ${repeatLabel(repeat).toLowerCase()}.${repeat ? '' : ' Add "every year" if it comes round again.'}`}</Muted> : null}
        <View style={{ alignItems: 'flex-start' }}>
          <Btn small icon="add" label="Add date" onPress={addDate} disabled={!when.trim()} />
        </View>
      </Section>

      <Section label="Kind" gap={8}>
        <Row wrap style={{ gap: 8 }}>
          {KINDS.map((x) => <Chip key={x.kind} label={x.label} active={asset.kind === x.kind} onPress={() => { tick(); patch('assets', asset.id, { kind: x.kind }); }} />)}
        </Row>
        <Muted>{`${k.label}s show on Today ${warnLabel(k.warn).toLowerCase()} unless a date says otherwise.`}</Muted>
      </Section>

      <Section label="Name" gap={6}>
        <Field value={asset.name} onChangeText={(v) => v.trim() && patch('assets', asset.id, { name: v })} accessibilityLabel="Name" placeholder="Name" />
      </Section>

      <Section label="Notes" gap={6} hint="Policy number, who to call, where the papers are. Kept private: never sent to Buddy's AI.">
        <Field value={asset.notes ?? ''} onChangeText={(v) => patch('assets', asset.id, { notes: v })} multiline accessibilityLabel="Notes" placeholder="Notes" />
      </Section>

      <View style={{ alignItems: 'flex-start' }}>
        <ConfirmBtn label="Remove" a11y={`Remove ${asset.name}`} onConfirm={() => { useStore.getState().remove('assets', asset.id); router.back(); }} />
      </View>
    </Screen>
  );
}
