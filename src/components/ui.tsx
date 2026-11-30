import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dueLabel } from '@/lib/dates';
import type { Area, Goal, Task } from '@/lib/types';
import { radius, useTheme } from '@/theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Scrollable screen with a deep-green header band. */
export function Screen({ title, sub, right, children }: { title: string; sub?: string; right?: ReactNode; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <View style={[s.band, { backgroundColor: t.brand, paddingTop: insets.top + 20 }]}>
        <View style={s.bandInner}>
          <View style={{ flex: 1 }}>
            <Text style={[s.h1, { color: t.brandInk }]}>{title}</Text>
            {sub ? <Text style={[s.sub, { color: t.brandMute }]}>{sub}</Text> : null}
          </View>
          {right}
        </View>
      </View>
      <View style={s.body}>{children}</View>
    </ScrollView>
  );
}

export function Card({ title, hint, children, style, right }: { title?: string; hint?: string; children: ReactNode; style?: StyleProp<ViewStyle>; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={[s.card, { backgroundColor: t.card, borderColor: t.line }, style]}>
      {title ? (
        <View style={s.cardHead}>
          <View style={{ flex: 1 }}>
            <Text style={[s.h2, { color: t.ink }]}>{title}</Text>
            {hint ? <Text style={[s.hint, { color: t.mute }]}>{hint}</Text> : null}
          </View>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Btn({ label, onPress, kind = 'primary', icon, small, disabled }: {
  label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; icon?: IconName; small?: boolean; disabled?: boolean;
}) {
  const t = useTheme();
  const bg = kind === 'primary' ? t.accent : 'transparent';
  const fg = kind === 'primary' ? t.accentInk : kind === 'danger' ? t.late : t.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn, small && s.btnSmall,
        { backgroundColor: bg, borderColor: kind === 'primary' ? bg : t.line, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[s.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** A button that asks for a second tap — Alert dialogs don't work on web. */
export function ConfirmBtn({ label, confirmLabel = 'Tap again to delete', onConfirm }: { label: string; confirmLabel?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <Btn
      small kind="danger" icon="trash-outline"
      label={armed ? confirmLabel : label}
      onPress={() => {
        if (armed) onConfirm();
        else { setArmed(true); setTimeout(() => setArmed(false), 3000); }
      }}
    />
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const t = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={[s.label, { color: t.mute }]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={t.mute}
        {...rest}
        style={[s.input, { color: t.ink, backgroundColor: t.input, borderColor: t.line }, rest.multiline && { minHeight: 88, textAlignVertical: 'top', paddingTop: 12 }, style as StyleProp<TextStyle>]}
      />
    </View>
  );
}

export function Chip({ label, active, onPress, color, count }: { label: string; active?: boolean; onPress: () => void; color?: string; count?: number }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[s.chip, { borderColor: active ? t.ink : t.line, backgroundColor: active ? t.ink : 'transparent' }]}
    >
      {color ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
      <Text style={[s.chipText, { color: active ? t.bg : t.ink }]}>{label}</Text>
      {count !== undefined ? <Text style={[s.chipText, { color: active ? t.bg : t.mute }]}>{count}</Text> : null}
    </Pressable>
  );
}

export function Row({ children, style, wrap }: { children: ReactNode; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

export function Check({ done, onPress, label, color }: { done: boolean; onPress: () => void; label: string; color?: string }) {
  const t = useTheme();
  const c = color ?? t.good;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={label} style={s.checkHit}>
      <View style={[s.check, { borderColor: done ? c : t.mute, backgroundColor: done ? c : 'transparent' }]}>
        {done ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
      </View>
    </Pressable>
  );
}

export function Progress({ value, color }: { value: number; color?: string }) {
  const t = useTheme();
  return (
    <View style={[s.track, { backgroundColor: t.line }]}>
      <View style={[s.fill, { width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, backgroundColor: color ?? t.accent }]} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const t = useTheme();
  return <Text style={[s.empty, { color: t.mute }]}>{text}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const t = useTheme();
  return <Text style={[{ color: t.mute, fontSize: 14 }, style]}>{children}</Text>;
}

export function AreaTag({ area }: { area?: Area }) {
  const t = useTheme();
  if (!area) return null;
  return (
    <Row style={{ gap: 5 }}>
      <View style={[s.dot, { backgroundColor: area.color }]} />
      <Text style={[s.meta, { color: t.mute }]} numberOfLines={1}>{area.name}</Text>
    </Row>
  );
}

/** 1–5 scale used for mood and energy. */
export function Scale({ value, onChange, labels }: { value?: number; onChange: (v: number) => void; labels: string[] }) {
  const t = useTheme();
  return (
    <Row style={{ gap: 6 }}>
      {labels.map((l, i) => {
        const v = i + 1;
        const on = value === v;
        return (
          <Pressable
            key={l} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={[s.scale, { borderColor: on ? t.accent : t.line, backgroundColor: on ? t.accent : 'transparent' }]}
          >
            <Text style={[s.scaleText, { color: on ? t.accentInk : t.ink }]} numberOfLines={1}>{l}</Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

export function TaskRow({ task, area, goal, today, onToggle }: { task: Task; area?: Area; goal?: Goal; today: string; onToggle: () => void }) {
  const t = useTheme();
  const due = task.due ? dueLabel(task.due, today) : null;
  return (
    <View style={[s.taskRow, { borderBottomColor: t.line }]}>
      <Check done={task.done} onPress={onToggle} label={`Mark ${task.title} ${task.done ? 'not done' : 'done'}`} color={area?.color} />
      <Pressable style={{ flex: 1, paddingVertical: 10 }} onPress={() => router.push({ pathname: '/task', params: { id: task.id } })}>
        <Text style={[s.taskTitle, { color: task.done ? t.mute : t.ink, textDecorationLine: task.done ? 'line-through' : 'none' }]}>
          {task.title}
        </Text>
        <Row wrap style={{ gap: 10, marginTop: 3 }}>
          {due ? <Text style={[s.meta, { color: due.late ? t.late : t.mute, fontWeight: due.late ? '600' : '400' }]}>{due.text}</Text> : null}
          <AreaTag area={area} />
          {task.priority === 1 ? <Text style={[s.meta, { color: t.accent, fontWeight: '700' }]}>High</Text> : null}
          {goal ? <Text style={[s.meta, { color: t.mute }]} numberOfLines={1}>↳ {goal.title}</Text> : null}
        </Row>
      </Pressable>
    </View>
  );
}

export const s = StyleSheet.create({
  band: { paddingHorizontal: 20, paddingBottom: 22 },
  bandInner: { maxWidth: 1080, width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  h1: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5, lineHeight: 36 },
  sub: { fontSize: 15, marginTop: 6, lineHeight: 21 },
  body: { maxWidth: 1080, width: '100%', alignSelf: 'center', padding: 16, gap: 16 },
  card: { borderRadius: radius.l, borderWidth: 1, padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  h2: { fontSize: 18, fontWeight: '700' },
  hint: { fontSize: 13, marginTop: 2 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { minHeight: 46, borderWidth: 1, borderRadius: radius.s, paddingHorizontal: 12, fontSize: 16 },
  btn: { minHeight: 46, paddingHorizontal: 16, borderRadius: radius.s, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnSmall: { minHeight: 38, paddingHorizontal: 12 },
  btnText: { fontSize: 15, fontWeight: '700' },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: 14, fontWeight: '600' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  checkHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  empty: { fontSize: 15, paddingVertical: 8, lineHeight: 21 },
  meta: { fontSize: 13 },
  scale: { flex: 1, minHeight: 40, borderRadius: radius.s, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  scaleText: { fontSize: 13, fontWeight: '600' },
  taskRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
  taskTitle: { fontSize: 16, fontWeight: '500' },
});
