import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from 'react-native-svg';
import type { Area } from '@/lib/types';
import { targetOf } from '@/lib/why';
import { useTheme } from '@/theme';
import { Empty } from './ui';

/** Wheel of life: one spoke per area, scored 1–10. Filled shape = now, dashed outline = target. */
export function Wheel({ areas, height = 280 }: { areas: Area[]; height?: number }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  if (!areas.length) return <Empty text="Add life areas in Settings to see your wheel." />;

  const cx = w / 2, cy = height / 2;
  const narrow = w < 460;
  const R = Math.max(40, Math.min(w / 2 - (narrow ? 52 : 72), height / 2 - 28));
  const font = Platform.select({ web: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', default: undefined });
  const n = areas.length;
  const pt = (i: number, r: number) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  };
  const ring = (k: number) => areas.map((_, i) => pt(i, (k / 10) * R).join(',')).join(' ');
  const poly = (v: (a: Area) => number) => areas.map((a, i) => pt(i, (Math.max(0, Math.min(10, v(a))) / 10) * R).join(',')).join(' ');
  const shape = poly((a) => a.score);
  const target = poly(targetOf);

  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityLabel={`Wheel of life, now and target: ${areas.map((a) => `${a.name} ${a.score} of ${targetOf(a)}`).join(', ')}`}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          {[2, 4, 6, 8, 10].map((k) => (
            <Polygon key={k} points={ring(k)} fill="none" stroke={t.line} strokeWidth={1} />
          ))}
          {areas.map((a, i) => {
            const [x, y] = pt(i, R);
            return <Line key={a.id} x1={cx} y1={cy} x2={x} y2={y} stroke={t.line} strokeWidth={1} />;
          })}
          <Polygon points={target} fill="none" stroke={t.ink} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="5,4" strokeLinejoin="round" />
          <Polygon points={shape} fill={t.accent} fillOpacity={0.22} stroke={t.accent} strokeWidth={2.5} strokeLinejoin="round" />
          {areas.map((a, i) => {
            const [x, y] = pt(i, (a.score / 10) * R);
            const [lx, ly] = pt(i, R + 14);
            const cos = Math.cos(-Math.PI / 2 + (i / n) * Math.PI * 2);
            const anchor = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle';
            const first = a.name.split(/[\s&,/]+/)[0] || a.name;
            const label = narrow ? (first.length > 9 ? `${first.slice(0, 8)}…` : first) : a.name.length > 15 ? `${a.name.slice(0, 14)}…` : a.name;
            return (
              <G key={a.id}>
                <Circle cx={x} cy={y} r={5} fill={a.color} stroke={t.bg} strokeWidth={2} />
                {narrow && anchor !== 'middle' ? (
                  // Side labels on phones: name above, now/target below, so long names don't clip.
                  <>
                    <SvgText x={lx} y={ly - 3} fontSize={12} fontWeight="600" fill={t.ink} textAnchor={anchor} fontFamily={font}>{label}</SvgText>
                    <SvgText x={lx} y={ly + 11} fontSize={12} fontWeight="600" fill={t.mute} textAnchor={anchor} fontFamily={font}>{`${a.score}/${targetOf(a)}`}</SvgText>
                  </>
                ) : (
                  <SvgText x={lx} y={ly + 4} fontSize={12} fontWeight="600" fill={t.ink} textAnchor={anchor} fontFamily={font}>
                    {`${label} ${a.score}/${targetOf(a)}`}
                  </SvgText>
                )}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

/** Legend for the wheel: filled = now, dashed = target. */
export function WheelLegend() {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 16, height: 10, borderRadius: 2, backgroundColor: t.accent, opacity: 0.5, borderWidth: 1.5, borderColor: t.accent }} />
        <Text style={{ color: t.mute, fontSize: 13 }}>Now</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 16, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: t.ink, opacity: 0.6 }} />
        <Text style={{ color: t.mute, fontSize: 13 }}>Target</Text>
      </View>
    </View>
  );
}
