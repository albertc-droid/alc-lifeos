import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { markDone, unmarkDone } from '@/components/Drift';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, RemoveX, Row, Screen, Section, T } from '@/components/ui';
import { fmtDay } from '@/lib/dates';
import { agoText, averageGap, driftState, dueText, GAPS, gapLabel, parseDoneDate, parseGap, yesterdayOf } from '@/lib/drift';
import { tick } from '@/lib/haptics';
import { today, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/** One drift item (v1.36.0): mark it done (today or another day), its usual gap, its past dates, rename, remove. */
export default function DriftItemPage() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useStore((s) => (id ? s.drift?.[id] : undefined));
  const patch = useStore((s) => s.patch);
  const d = today();
  const [other, setOther] = useState('');
  const [otherErr, setOtherErr] = useState(false);
  const [gapText, setGapText] = useState('');

  if (!item || item.deleted) {
    return <Screen title="Not found" back><Empty text="This isn't tracked any more." /></Screen>;
  }
  const s = driftState(item, d);
  const due = dueText(s);
  const log = [...(item.log ?? [])].sort((a, b) => b.localeCompare(a));
  const avg = averageGap(log);
  const doneOn = (date: string) => { markDone(item, date); setOther(''); setOtherErr(false); };
  const typed = other.trim() ? parseDoneDate(other, d) : null;
  const saveOther = () => {
    const date = parseDoneDate(other, d);
    setOtherErr(!date);
    if (date) doneOn(date);
  };
  const setGap = (days: number | null) => { tick(); patch('drift', item.id, { everyDays: days }); };
  const customGap = parseGap(gapText.match(/^\s*\d+\s*$/) ? `every ${gapText.trim()} days` : gapText);
  const preset = GAPS.some((g) => g.days === (item.everyDays ?? null));

  return (
    <Screen eyebrow="Drift" title={item.name} back
      sub={s.since === null ? 'Not done yet' : `Last done ${agoText(s.since)}, ${fmtDay(log[0])}`}
      right={(
        <View style={{ alignItems: 'flex-end' }}>
          <T v="number" c={s.status === 'overdue' ? 'ember' : 'ink'}>{s.since === null ? '–' : String(s.since)}</T>
          {s.since !== null ? <T v="meta" c="mute">{s.since === 1 ? 'day' : 'days'}</T> : null}
        </View>
      )}>
      {due ? <T v="small" c={s.status === 'overdue' ? 'ember' : 'ink2'}>{due}</T> : null}

      <Section label="Done" gap={10}>
        <Row wrap style={{ gap: 8 }}>
          {log.includes(d)
            ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo today" onPress={() => unmarkDone(item, d)} />
            : <Btn small icon="checkmark" label="Done today" onPress={() => doneOn(d)} />}
          {!log.includes(yesterdayOf(d)) ? <Chip label="Yesterday" onPress={() => doneOn(yesterdayOf(d))} /> : null}
        </Row>
        <Field value={other} onChangeText={(v) => { setOther(v); setOtherErr(false); }} onSubmitEditing={saveOther} returnKeyType="done"
          placeholder="Another day: Monday, 3 Dec, 2 weeks ago…" accessibilityLabel="Done on another day" />
        {otherErr ? <Muted style={{ color: t.ember }}>Couldn't read that day. Try "Monday", "3 Dec" or "2 weeks ago" (not a future day).</Muted>
          : typed ? <Muted>{`Tap return to add ${fmtDay(typed)}.`}</Muted> : null}
      </Section>

      <Section label="Usual gap" gap={8} hint="With a gap, Buddy shows it on Today when it's nearly due or overdue. Without one, it just counts the days.">
        <Row wrap style={{ gap: 8 }}>
          {GAPS.map((g) => <Chip key={String(g.days)} label={g.label} active={(item.everyDays ?? null) === g.days} onPress={() => setGap(g.days)} />)}
          {!preset ? <Chip label={gapLabel(item.everyDays)} active onPress={() => {}} /> : null}
        </Row>
        <Field value={gapText} onChangeText={setGapText} returnKeyType="done"
          onSubmitEditing={() => { if (customGap) { setGap(customGap); setGapText(''); } }}
          placeholder="Or your own: every 10 days, every 4 months…" accessibilityLabel="Your own gap" />
        {gapText.trim() ? <Muted>{customGap ? `Tap return to set: ${gapLabel(customGap).toLowerCase()}.` : 'Try "every 10 days" or "every 4 months".'}</Muted> : null}
        {avg ? <Muted>{`Your actual gap lately: about ${gapLabel(avg).replace(/^Every /, '').toLowerCase()}.`}</Muted> : null}
      </Section>

      <Section label="History" gap={2}>
        {log.length ? log.map((x) => (
          <Row key={x} style={{ minHeight: 44, borderBottomWidth: 1, borderColor: t.lineSoft }}>
            <T v="small" style={{ flex: 1 }}>{fmtDay(x)}{x.slice(0, 4) !== d.slice(0, 4) ? ` ${x.slice(0, 4)}` : ''}</T>
            <RemoveX label={`Remove ${fmtDay(x)}`} onPress={() => unmarkDone(item, x)} />
          </Row>
        )) : <Empty text="No dates yet. Tap Done today the next time you do it, or add a past day above." />}
      </Section>

      <Section label="Name" gap={6}>
        <Field value={item.name} onChangeText={(v) => v.trim() && patch('drift', item.id, { name: v })} accessibilityLabel="Name" placeholder="Name" />
      </Section>

      <View style={{ alignItems: 'flex-start' }}>
        <ConfirmBtn label="Stop tracking" a11y={`Stop tracking ${item.name}`} onConfirm={() => { useStore.getState().remove('drift', item.id); router.back(); }} />
      </View>
    </Screen>
  );
}
