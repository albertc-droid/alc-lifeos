import { tick } from '@/lib/haptics';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '@/lib/store';
import type { Area } from '@/lib/types';
import { targetOf } from '@/lib/why';
import { radius, type, useTheme } from '@/theme';
import { Btn, Row, T } from './ui';

/**
 * Wheel-of-life scoring as cards, one life area at a time (like the journal guides): "How does it feel right now?"
 * and "Where do you want it?" as 1–10 tap bars. Every tap is saved at once, so the wheel above updates live.
 * `step` is the open area's index; Finish (or Done) calls onClose.
 */
export function ScoreCards({ areas, step, onStep, onClose }: {
  areas: Area[]; step: number; onStep: (i: number) => void; onClose: () => void;
}) {
  const t = useTheme();
  const patch = useStore((s) => s.patch);
  const n = areas.length;
  const i = Math.min(step, n - 1);
  const a = areas[i];
  if (!a) return null;
  const now = a.score;
  const target = targetOf(a);
  const gap = target - now;
  const last = i === n - 1;

  return (
    <View style={[scoreCard(t), { gap: 18, paddingTop: 16 }]}>
      <View style={{ gap: 8 }}>
        <T v="meta" c="mute">{i + 1} of {n}</T>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {areas.map((x, j) => (
            <View key={x.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: j <= i ? t.ink : t.field }} />
          ))}
        </View>
      </View>

      <Row style={{ gap: 10 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: a.color }} />
        <T v="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={2}>{a.name}</T>
      </Row>

      <ScoreBar question="How does it feel right now?" value={now} tone="now" name={`${a.name} now`}
        onChange={(v) => patch('areas', a.id, { score: v })} />
      <ScoreBar question="Where do you want it?" value={target} tone="target" name={`${a.name} target`}
        onChange={(v) => patch('areas', a.id, { target: v })} />

      <Text style={[type.small, { color: gap > 0 ? t.ink2 : t.mute }]} accessibilityLiveRegion="polite">
        {gap > 0 ? `${gap} to go${gap >= 3 ? ': one of your bigger gaps.' : '.'}` : 'At or above where you want it.'}
      </Text>

      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 4 }}>
          {i > 0 ? <Btn small kind="quiet" icon="arrow-back" label="Back" a11y="Previous area" onPress={() => onStep(i - 1)} /> : null}
          {!last ? <Btn small kind="quiet" label="Done" a11y="Stop scoring" onPress={onClose} /> : null}
        </Row>
        <Btn small icon={last ? 'checkmark' : 'arrow-forward'} label={last ? 'Finish' : 'Next'} a11y={last ? 'Finish scoring' : 'Next area'}
          onPress={() => (last ? onClose() : onStep(i + 1))} />
      </Row>
    </View>
  );
}

/** A 1–10 bar: tap a cell to set the value; cells up to it fill (ember for "now", ink for "target", as on the wheel). */
function ScoreBar({ question, value, tone, name, onChange }: {
  question: string; value: number; tone: 'now' | 'target'; name: string; onChange: (v: number) => void;
}) {
  const t = useTheme();
  const fill = tone === 'now' ? t.ember : t.ink;
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <T v="body" c="ink2" style={{ flex: 1 }}>{question}</T>
        <Text style={[type.number, { fontSize: 28, lineHeight: 32, color: tone === 'now' ? t.ember : t.ink }]}
          accessibilityElementsHidden importantForAccessibility="no">{value}</Text>
      </Row>
      <View accessibilityRole="radiogroup" accessibilityLabel={name} style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from({ length: 10 }, (_, k) => {
          const v = k + 1;
          const on = v <= value;
          const picked = v === value;
          return (
            <Pressable key={v} onPress={() => { if (!picked) tick(); onChange(v); }} accessibilityRole="radio" aria-checked={picked}
              accessibilityLabel={`${name} ${v} of 10`} hitSlop={{ top: 6, bottom: 6 }}
              style={({ pressed }) => ({
                flex: 1, minWidth: 0, height: 40, borderRadius: k === 0 ? 10 : k === 9 ? 10 : 5,
                alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? fill : pressed ? t.selected : t.ground,
                opacity: on && !picked ? 0.55 : 1,
                borderWidth: on ? 0 : 1, borderColor: t.field,
              })}>
              <Text style={[picked ? type.smallSemi : type.small, { fontSize: 13, color: on ? (tone === 'now' ? '#FFFFFF' : t.onInk) : t.mute }]}>{v}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const scoreCard = (t: ReturnType<typeof useTheme>) => ({
  backgroundColor: t.block, borderRadius: radius.xl, padding: 18, borderWidth: t.dark ? 1 : 0, borderColor: t.line,
});
