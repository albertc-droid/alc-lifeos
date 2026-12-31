import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { isValidYmd } from '@/lib/dates';
import { success, tick } from '@/lib/haptics';
import { canSeal, letterState, openChoices } from '@/lib/letters';
import { fmtDate, parseDueDate } from '@/lib/renewals';
import { selectLetters, today, uid, useStore } from '@/lib/store';
import type { Letter } from '@/lib/types';
import { radius, useTheme } from '@/theme';

/**
 * Letters to future you (v1.61.0): write, pick a day, seal. Until then only the dates show: not the words, not in search,
 * and never to an AI.
 */
export default function Letters() {
  const all = useStore(useShallow(selectLetters));
  const t = useTheme();
  const d = today();
  const [text, setText] = useState('');
  const [when, setWhen] = useState('');
  const choices = openChoices(d);
  const openOn = isValidYmd(when) ? when : parseDueDate(when, d) ?? '';
  const ok = canSeal(text, openOn, d);
  const ready = all.filter((x) => letterState(x, d) === 'ready');
  const sealed = all.filter((x) => letterState(x, d) === 'sealed');
  const opened = all.filter((x) => letterState(x, d) === 'opened').sort((a, b) => b.openedOn!.localeCompare(a.openedOn!));

  const seal = () => {
    if (!ok) return;
    const now = Date.now();
    useStore.getState().upsert('letters', { id: uid(), text: text.trim(), writtenOn: d, openOn, openedOn: null, createdAt: now, updatedAt: now });
    success();
    setText(''); setWhen('');
  };
  const open = (x: Letter) => { success(); useStore.getState().patch('letters', x.id, { openedOn: d }); };
  const remove = (x: Letter) => { tick(); useStore.getState().remove('letters', x.id); };

  const card = (x: Letter, body: React.ReactNode) => (
    <View key={x.id} style={{ backgroundColor: t.block, borderRadius: radius.l, padding: 14, gap: 8 }}>{body}</View>
  );

  return (
    <Screen eyebrow="Time capsule" title="Letters to future you" back sub="Write now, read later. No peeking: that’s the deal.">
      {ready.length ? (
        <Section label="Ready to open" gap={10}>
          {ready.map((x) => card(x, <>
            <T v="bodyMedium">{`From you, ${fmtDate(x.writtenOn, d)}`}</T>
            <Row><Btn small label="Open it" icon="mail-open-outline" onPress={() => open(x)} /></Row>
          </>))}
        </Section>
      ) : null}

      <Section label="Write one" gap={10}>
        <Field big multiline value={text} onChangeText={setText} placeholder="Dear future me… What’s on your mind? What do you hope has changed?" accessibilityLabel="Your letter" />
        <T v="small" c="mute">Open it…</T>
        <Row wrap>
          {choices.map((c) => <Chip key={c.label} label={c.label} active={openOn === c.day} onPress={() => setWhen(c.day)} />)}
        </Row>
        <Field value={when} onChangeText={setWhen} placeholder="or a day: 14 August, in 3 weeks" autoCapitalize="none" accessibilityLabel="Open on" />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>{ok ? `Sealed until ${fmtDate(openOn, d)}. You can’t read it before then.` : text.trim() && when.trim() ? 'Pick a day after today.' : ''}</Muted>
          <Btn label="Seal it" icon="lock-closed-outline" onPress={seal} disabled={!ok} />
        </Row>
      </Section>

      <Section label="Sealed" gap={10}>
        {sealed.map((x) => card(x, <>
          <T v="bodyMedium">{`✉︎ Opens ${fmtDate(x.openOn, d)}`}</T>
          <T v="small" c="mute">{`Written ${fmtDate(x.writtenOn, d)}`}</T>
          <Row><ConfirmBtn label="Throw away" confirmLabel="Tap again: gone unread" onConfirm={() => remove(x)} /></Row>
        </>))}
        {!sealed.length ? <Empty text="Nothing sealed. Future you is waiting by the letterbox." /> : null}
      </Section>

      {opened.length ? (
        <Section label="Opened" gap={10}>
          {opened.map((x) => card(x, <>
            <T v="meta" c="mute">{`Written ${fmtDate(x.writtenOn, d)} · opened ${fmtDate(x.openedOn!, d)}`}</T>
            <T v="body" selectable>{x.text}</T>
            <Row><ConfirmBtn label="Delete" onConfirm={() => remove(x)} /></Row>
          </>))}
        </Section>
      ) : null}
    </Screen>
  );
}
