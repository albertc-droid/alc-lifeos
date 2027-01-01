import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Chip, ConfirmBtn, Field, Muted, Row, T } from '@/components/ui';
import { fmtDay, isValidYmd } from '@/lib/dates';
import { selectAreas, today, useStore } from '@/lib/store';
import { BLOCK_LENGTHS, clampDay, DAY_END, fmtMins, fmtRange, fmtTime, parseLength, parseTime } from '@/lib/time';
import { addBlock, removeBlock } from '@/lib/timeActions';

/** Create or edit a time block in a sheet. Params: id (edit), or date + start (minutes) for a new one. */
export default function BlockEditor() {
  const params = useLocalSearchParams<{ id?: string; date?: string; start?: string; title?: string }>();
  const existing = useStore((s) => (params.id ? s.blocks[params.id] : undefined));
  const areas = useStore(useShallow(selectAreas));
  const date = existing?.date ?? (params.date && isValidYmd(params.date) ? params.date : today());
  const [title, setTitle] = useState(existing?.title ?? params.title ?? '');
  const [timeText, setTimeText] = useState(fmtTime(existing?.start ?? (Number(params.start) || 9 * 60)));
  const [mins, setMins] = useState(existing?.mins ?? 60);
  const [lenText, setLenText] = useState('');
  const [areaId, setAreaId] = useState<string | null>(existing?.areaId ?? null);
  const [focus, setFocus] = useState(existing?.focus ?? false);
  const start = parseTime(timeText);
  const ok = !!title.trim() && start !== null && start + mins <= DAY_END;
  const close = () => closeSheet('/time');
  const draft = JSON.stringify([title, timeText, mins, lenText, areaId, focus]);
  const [opened] = useState(draft);

  const nudge = (by: number) => { if (start !== null) setTimeText(fmtTime(clampDay(start + by, mins))); };
  const save = () => {
    if (!ok) return;
    addBlock({ ...(existing ?? {}), id: existing?.id, date, start: start!, mins, title: title.trim(), areaId, focus, ref: existing && existing.title === title.trim() ? existing.ref : undefined });
    close();
  };

  return (
    <Sheet title={existing ? 'Edit block' : 'New block'} onClose={close} unsaved={draft !== opened}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {existing ? <ConfirmBtn label="Delete" onConfirm={() => { removeBlock(existing.id); close(); }} /> : <View />}
          <Row>
            <Btn kind="quiet" label="Cancel" onPress={close} />
            <Btn label="Save" icon="checkmark" onPress={save} disabled={!ok} />
          </Row>
        </Row>
      }>
      <Field autoFocus={!existing} value={title} onChangeText={setTitle} placeholder="What, e.g. Deep work on the report" accessibilityLabel="Block title" returnKeyType="done" onSubmitEditing={save} />
      <View style={{ gap: 6 }}>
        <T v="smallMedium" c="mute">Starts · {fmtDay(date)}</T>
        <Row style={{ gap: 6 }}>
          <Btn small kind="ghost" label="−15" a11y="15 minutes earlier" onPress={() => nudge(-15)} />
          <View style={{ width: 96 }}>
            <Field value={timeText} onChangeText={setTimeText} accessibilityLabel="Start time" placeholder="09:00" style={{ textAlign: 'center' }} />
          </View>
          <Btn small kind="ghost" label="+15" a11y="15 minutes later" onPress={() => nudge(15)} />
        </Row>
        {start === null ? <Muted>Type a time like 9:30, 14:00 or 2pm.</Muted> : <Muted>{fmtRange(start, mins)}</Muted>}
      </View>
      <View style={{ gap: 6 }}>
        <T v="smallMedium" c="mute">How long</T>
        <Row wrap style={{ gap: 6 }}>
          {[15, ...BLOCK_LENGTHS].map((m) => <Chip key={m} label={fmtMins(m)} active={mins === m && !lenText} onPress={() => { setMins(m); setLenText(''); }} />)}
          <View style={{ width: 96 }}>
            <Field value={lenText} onChangeText={(v) => { setLenText(v); const n = parseLength(v) ?? (/^\d+$/.test(v.trim()) ? Number(v) : null); if (n && n >= 5 && n <= 720) setMins(n); }}
              placeholder="Other" accessibilityLabel="Length, e.g. 45m or 3h" style={{ minHeight: 38, textAlign: 'center' }} />
          </View>
        </Row>
      </View>
      <View style={{ gap: 6 }}>
        <T v="smallMedium" c="mute">Life area</T>
        <Row wrap style={{ gap: 6 }}>
          {areas.map((a) => <Chip key={a.id} label={a.name} color={a.color} active={areaId === a.id} onPress={() => setAreaId(areaId === a.id ? null : a.id)} />)}
        </Row>
      </View>
      <Row wrap style={{ gap: 8 }}>
        <Chip label="Focus block" accessibilityRole="checkbox" active={focus} onPress={() => setFocus((v) => !v)} />
        {existing && date === today() ? (
          <Btn small kind="ghost" icon="flash-outline" label="Start focus now"
            onPress={() => { router.dismiss(); router.push({ pathname: '/focus', params: { blockId: existing.id, mins: String(Math.min(90, existing.mins)) } }); }} />
        ) : null}
      </Row>
    </Sheet>
  );
}
