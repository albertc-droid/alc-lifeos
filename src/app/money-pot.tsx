// One pocket (add to it, take out, history), or a new one.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PotRow } from '@/components/money/parts';
import { closeSheet, Sheet } from '@/components/Sheet';
import { Btn, Field, Muted, Row } from '@/components/ui';
import { parseAmount, parseMonth } from '@/lib/money';
import { smooth } from '@/lib/moneyActions';
import { today, uid, useStore } from '@/lib/store';

export default function PotSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const pot = useStore((s) => (id ? s.pots?.[id] : undefined));
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [by, setBy] = useState('');
  const [err, setErr] = useState('');
  const close = () => closeSheet();
  const add = () => {
    if (!name.trim()) return;
    const tg = target.trim() ? parseAmount(target) : null;
    const month = by.trim() ? parseMonth(by) : null;
    if (target.trim() && tg === null) return setErr('Couldn\'t read the target amount.');
    if (by.trim() && !month) return setErr('Couldn\'t read the month. Try "Jun 2027".');
    smooth();
    useStore.getState().upsert('pots', { id: uid(), name: name.trim(), target: tg, by: month, log: [], createdAt: Date.now(), updatedAt: Date.now() });
    close();
  };

  if (id) {
    return (
      <Sheet title="Pocket" onClose={close}>
        {pot && !pot.deleted ? <PotRow p={pot} d={today()} /> : <Muted>This pocket is gone.</Muted>}
      </Sheet>
    );
  }
  return (
    <Sheet title="New pocket" onClose={close} unsaved={!!(name.trim() || target.trim() || by.trim())}>
      <Field value={name} onChangeText={setName} placeholder="Name, e.g. Emergency fund" accessibilityLabel="Pocket name" autoFocus big />
      <Row>
        <View style={{ flex: 1 }}><Field value={target} onChangeText={setTarget} placeholder="Target (optional)" keyboardType="decimal-pad" accessibilityLabel="Pocket target" /></View>
        <View style={{ flex: 1 }}><Field value={by} onChangeText={setBy} onSubmitEditing={add} placeholder="By, e.g. Jun 2027" accessibilityLabel="Reach it by" /></View>
      </Row>
      {err ? <Muted>{err}</Muted> : null}
      <Btn label="Add pocket" icon="add" onPress={add} disabled={!name.trim()} />
    </Sheet>
  );
}
