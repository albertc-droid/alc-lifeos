// The ring of little tick marks: each slice is a rounded track filled with ticks, with an icon badge at its start.
// Used for budgets (the coloured ticks are what's spent) and for where the money went (all coloured).
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { tick } from '@/lib/haptics';
import type { IconName } from '../ui';
import { useInk } from './kit';

export interface Slice { id: string; size: number; used: number; color: string; icon: IconName; label: string }

const SIZE = 300;
const C = SIZE / 2;
const R = 124;
const BAND = 30;
const at = (deg: number, r: number) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)] as const;
const arc = (from: number, to: number) => {
  const [x1, y1] = at(from, R);
  const [x2, y2] = at(to, R);
  return `M ${x1} ${y1} A ${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};

/** Angles for each slice: shares of the circle, none too thin to hold its badge. */
export function sliceAngles(sizes: number[]): { from: number; to: number }[] {
  const total = sizes.reduce((a, x) => a + x, 0) || 1;
  const min = Math.min(30, 360 / Math.max(1, sizes.length));
  const raw = sizes.map((x) => Math.max(min, (x / total) * 360));
  const over = raw.reduce((a, x) => a + x, 0) - 360;
  const room = raw.reduce((a, x) => a + (x - min), 0) || 1;
  let from = 0;
  return raw.map((x) => {
    const span = x - (over * (x - min)) / room;
    const seg = { from, to: from + span };
    from += span;
    return seg;
  });
}

export function TickRing({ slices, picked, onPick, children }: {
  slices: Slice[]; picked?: string | null; onPick?: (id: string | null) => void; children: ReactNode;
}) {
  const k = useInk();
  const angles = sliceAngles(slices.map((x) => x.size));
  // The rounded ends reach past the arc by half the band, so leave that much air between slices.
  const half = ((BAND / 2) / R) * (180 / Math.PI);
  return (
    <View style={{ width: SIZE, height: SIZE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={SIZE} height={SIZE} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Circle cx={C} cy={C} r={R} fill="none" stroke={k.soft} strokeWidth={BAND + 18} />
        {slices.map((s, i) => {
          const from = angles[i].from + half + 2;
          const to = Math.max(from + 0.1, angles[i].to - half - 2);
          const n = Math.max(1, Math.floor((to - from) / 4.6));
          const lit = s.used <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, s.used) * n));
          return [
            <Path key={s.id} d={arc(from, to)} fill="none" stroke={k.track} strokeWidth={BAND} strokeLinecap="round" opacity={picked && picked !== s.id ? 0.5 : 1} />,
            ...Array.from({ length: n }, (_, j) => {
              const a = n === 1 ? (from + to) / 2 : from + ((j + 0.5) / n) * (to - from);
              const [x1, y1] = at(a, R - 9);
              const [x2, y2] = at(a, R + 9);
              return <Line key={`${s.id}${j}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={j < lit ? s.color : k.tick} strokeWidth={2.5} strokeLinecap="round" opacity={picked && picked !== s.id ? 0.35 : 1} />;
            }),
          ];
        })}
      </Svg>
      <View style={{ width: SIZE - 100, height: SIZE - 100, borderRadius: SIZE, backgroundColor: k.bg, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12 }}>
        {children}
      </View>
      {slices.map((s, i) => {
        const [x, y] = at(angles[i].from + half + 2, R);
        return (
          <Pressable key={s.id} onPress={() => { tick(); onPick?.(picked === s.id ? null : s.id); }} accessibilityRole="button" accessibilityLabel={s.label} aria-selected={picked === s.id} hitSlop={6}
            style={{ position: 'absolute', left: x - 18, top: y - 18, width: 36, height: 36, borderRadius: 18, backgroundColor: s.color, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: k.bg }}>
            <Ionicons name={s.icon} size={16} color="#FFFFFF" />
          </Pressable>
        );
      })}
    </View>
  );
}
