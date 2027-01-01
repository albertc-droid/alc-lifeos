// A row to tick before it's kept: shared by Brain dump and Snap anything.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { useLook } from '@/components/Buddy';
import { Row, T, Tag, type IconName } from '@/components/ui';
import type { BuddyAction } from '@/lib/buddy';
import { radius, useTheme } from '@/theme';

/** One of Buddy's changes as a row to tick. `warn`: something to check before keeping it. */
export function ActionRow({ action, on, onToggle, warn }: { action: BuddyAction; on: boolean; onToggle: () => void; warn?: string }) {
  const look = useLook(action);
  return <DraftLine icon={look.icon} label={look.label} title={look.title ?? ''} details={look.details} list={look.list} on={on} onToggle={onToggle} warn={warn} />;
}

export function DraftLine({ icon, label, title, details, list, on, onToggle, warn }: { icon: IconName; label: string; title: string; details: string[]; list?: string[]; on: boolean; onToggle: () => void; warn?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onToggle} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`${label}: ${title}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: t.field, borderRadius: radius.l, padding: 12, opacity: pressed ? 0.7 : on ? 1 : 0.5 })}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? t.ink : t.mute} />
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ gap: 6 }}>
          <Ionicons name={icon} size={14} color={t.ember} />
          <T v="label" c="mute">{label}</T>
        </Row>
        {title ? <T v="body">{title}</T> : null}
        {details.length ? <Row wrap style={{ gap: 6 }}>{details.map((x) => <Tag key={x} label={x} />)}</Row> : null}
        {list?.map((x) => <T key={x} v="small" c="ink2">{x}</T>)}
        {warn ? <T v="small" c="ember">{warn}</T> : null}
      </View>
    </Pressable>
  );
}
