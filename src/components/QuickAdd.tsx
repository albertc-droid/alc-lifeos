import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { dueLabel } from '@/lib/dates';
import { parseQuickAdd } from '@/lib/quickAdd';
import { selectAreas, today, useStore } from '@/lib/store';
import type { Task } from '@/lib/types';
import { useTheme } from '@/theme';
import { Btn, Field, Row } from './ui';

/** Natural-language task capture with a live preview of what it understood. */
export function QuickAdd({ defaults, placeholder }: { defaults?: Partial<Task>; placeholder?: string }) {
  const t = useTheme();
  const [text, setText] = useState('');
  const areas = useStore(useShallow(selectAreas));
  const quickAdd = useStore((s) => s.quickAdd);
  const d = today();

  const preview = useMemo(() => {
    if (!text.trim()) return null;
    const p = parseQuickAdd(text, areas, d);
    const bits: string[] = [];
    const area = areas.find((a) => a.id === (p.areaId ?? defaults?.areaId));
    if (area) bits.push(area.name);
    const due = p.due ?? defaults?.due;
    if (due) bits.push(dueLabel(due, d).text);
    if (p.priority === 1) bits.push('High priority');
    return bits.length ? `→ ${bits.join(' · ')}` : null;
  }, [text, areas, d, defaults]);

  const submit = () => {
    if (quickAdd(text, defaults)) setText('');
  };

  return (
    <View style={{ gap: 6 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            returnKeyType="done"
            submitBehavior="submit"
            placeholder={placeholder ?? 'Add a task — try “Call mom fri #rel !1”'}
            accessibilityLabel="Quick add task"
          />
        </View>
        <Btn label="Add" icon="add" onPress={submit} disabled={!text.trim()} />
      </Row>
      {preview ? <Text style={{ color: t.mute, fontSize: 13 }}>{preview}</Text> : null}
    </View>
  );
}
