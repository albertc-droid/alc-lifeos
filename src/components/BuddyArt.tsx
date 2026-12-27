// Buddy's other faces (v1.53.0), drawn with the same shapes as scripts/make-icons.py so they match the icon. The calm face
// stays the icon's own picture (assets/buddy-mark.png).
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { Mood } from '@/lib/mood';

const INK = '#1F1E1C';
const PAPER = '#F6F5F2';
const EMBER = '#E26A45';

/** The wobbly blob: the same formula as the icon's, turned the same 12°. */
const BODY = `${Array.from({ length: 180 }, (_, i) => {
  const a = (i * 2 * Math.PI) / 180;
  const r = 640 + 70 * Math.sin(3 * a + 0.6) + 40 * Math.cos(5 * a);
  return `${i ? 'L' : 'M'}${(1024 + r * Math.cos(a)).toFixed(0)} ${(1056 + r * 0.92 * Math.sin(a)).toFixed(0)}`;
}).join(' ')} Z`;

const stroke = { stroke: INK, strokeWidth: 60, strokeLinecap: 'round' as const, fill: 'none' };
const EYES = [[800, 836, 190], [1230, 836, 160]] as const;

export function BuddyArt({ mood, size }: { mood: Exclude<Mood, 'calm'>; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="170.7 170.7 1706.7 1706.7">
      <G rotation={12} origin="1024, 1024"><Path d={BODY} fill={EMBER} /></G>
      {mood === 'sleepy' ? (
        <>
          <Path d="M650 850 Q800 960 950 850" {...stroke} />
          <Path d="M1100 850 Q1230 945 1360 850" {...stroke} />
          <Circle cx={1030} cy={1220} r={60} fill={INK} />
          <Path d="M1450 420 H1620 L1450 590 H1620" {...stroke} stroke={EMBER} />
          <Path d="M1680 230 H1800 L1680 350 H1800" {...stroke} stroke={EMBER} strokeWidth={46} />
        </>
      ) : null}
      {mood === 'smug' ? (
        <>
          {EYES.map(([x, y, r]) => (
            <G key={x}>
              {/* Half-lidded: only the lower half of the eye, under a flat lid. */}
              <Path d={`M${x - r} ${y} A${r} ${r} 0 0 0 ${x + r} ${y} Z`} fill={PAPER} />
              <Path d={`M${x + r * 0.05} ${y} a${r * 0.4} ${r * 0.4} 0 0 0 ${r * 0.8} 0 Z`} fill={INK} />
              <Path d={`M${x - r} ${y} H${x + r}`} {...stroke} strokeWidth={44} />
            </G>
          ))}
          <Path d="M890 1225 Q1040 1300 1200 1150" {...stroke} />
        </>
      ) : null}
      {mood === 'cheery' ? (
        <>
          <Path d="M650 890 Q800 660 950 890" {...stroke} />
          <Path d="M1100 890 Q1230 690 1360 890" {...stroke} />
          <Path d="M860 1130 H1200 C1200 1400 860 1400 860 1130 Z" fill={INK} />
          <Path d="M945 1290 Q1030 1230 1115 1290 Q1030 1370 945 1290 Z" fill={PAPER} />
        </>
      ) : null}
    </Svg>
  );
}
