import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { dueLabel } from '@/lib/dates';
import { parseQuickAdd } from '@/lib/quickAdd';
import { quickAddOptions, selectAreas, today, useStore } from '@/lib/store';
import { repeatText } from '@/lib/repeat';
import { withClock } from '@/lib/timeWords';
import type { Task } from '@/lib/types';
import { type, useTheme } from '@/theme';
import { Btn, Field, Row } from './ui';

/** What the quick-add parser understood, e.g. "→ Money · Tomorrow · High priority". */
export function useQuickPreview(text: string, defaults?: Partial<Task>) {
  const areas = useStore(useShallow(selectAreas));
  const d = today();
  return useMemo(() => {
    if (!text.trim()) return null;
    const p = parseQuickAdd(text, areas, d, quickAddOptions(useStore.getState().settings, defaults?.due));
    const bits: string[] = [];
    const area = areas.find((a) => a.id === (p.areaId ?? defaults?.areaId));
    if (area) bits.push(area.name);
    const due = p.due ?? defaults?.due;
    if (due) bits.push(withClock(dueLabel(due, d).text, p.time));
    if (p.repeat) bits.push(repeatText(p.repeat));
    if (p.priority === 1) bits.push('High priority');
    return bits.length ? `→ ${bits.join(' · ')}` : null;
  }, [text, areas, d, defaults]);
}

/**
 * Natural-language task capture with a live preview.
 * `inline`: a Notion-style "+ Add a task" line at the end of a list (Enter to add).
 */
export function QuickAdd({ defaults, placeholder, inline, autoFocus, onAdded }: {
  defaults?: Partial<Task>; placeholder?: string; inline?: boolean; autoFocus?: boolean; onAdded?: () => void;
}) {
  const t = useTheme();
  const [text, setText] = useState('');
  const quickAdd = useStore((s) => s.quickAdd);
  const preview = useQuickPreview(text, defaults);

  const submit = () => {
    if (quickAdd(text, defaults)) { setText(''); onAdded?.(); }
  };

  const field = (
    <Field
      look={inline ? 'bare' : 'box'}
      value={text}
      onChangeText={setText}
      onSubmitEditing={submit}
      returnKeyType="done"
      submitBehavior="submit"
      autoFocus={autoFocus}
      placeholder={placeholder ?? 'Add a task — try “Call mom fri #rel !1”'}
      accessibilityLabel="Quick add task"
    />
  );

  return (
    <View style={{ gap: 2 }}>
      {inline ? (
        <Row style={{ gap: 14 }}>
          <Ionicons name="add" size={18} color={t.faint} style={{ width: 18 }} />
          <View style={{ flex: 1 }}>{field}</View>
          {text.trim() ? <Btn small kind="ghost" label="Add" onPress={submit} /> : null}
        </Row>
      ) : (
        <Row>
          <View style={{ flex: 1 }}>{field}</View>
          <Btn label="Add" icon="add" onPress={submit} disabled={!text.trim()} />
        </Row>
      )}
      {preview ? <Text style={[type.meta, { color: t.mute, marginLeft: inline ? 32 : 0, marginTop: 2 }]}>{preview}</Text> : null}
    </View>
  );
}
