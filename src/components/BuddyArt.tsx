// Buddy drawn live, with the same shapes as scripts/make-icons.py so he matches the icon: his other faces (v1.53.0) and
// what he wears (easter eggs, v1.57.0). The plain calm face stays the icon's own picture (assets/buddy-mark.png).
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { WearId } from '@/lib/eggs';
import type { Mood } from '@/lib/mood';

const INK = '#1F1E1C';
const PAPER = '#F6F5F2';
const EMBER = '#E26A45';
const GOLD = '#E5AE3A';
const BRIGHT = '#F6C445';
const LEAF = '#4F9D5B';

/** The wobbly blob: the same formula as the icon's, turned the same 12°. */
export const BODY = `${Array.from({ length: 180 }, (_, i) => {
  const a = (i * 2 * Math.PI) / 180;
  const r = 640 + 70 * Math.sin(3 * a + 0.6) + 40 * Math.cos(5 * a);
  return `${i ? 'L' : 'M'}${(1024 + r * Math.cos(a)).toFixed(0)} ${(1056 + r * 0.92 * Math.sin(a)).toFixed(0)}`;
}).join(' ')} Z`;

export const VIEW = '170.7 170.7 1706.7 1706.7';

const stroke = { stroke: INK, strokeWidth: 60, strokeLinecap: 'round' as const, fill: 'none' };
const EYES = [[800, 836, 190], [1230, 836, 160]] as const;

/** Where the pupils look, -1 to 1 each way. Missing = the icon's own look, up and to the right. */
export interface Look { x: number; y: number }

export function BuddyArt({ mood, size, outfit, golden, look }: { mood: Mood; size: number; outfit?: WearId | null; golden?: boolean; look?: Look | null }) {
  // Watching a finger: eyes wide open whatever the mood. A nightcap comes with a sleepy face.
  const face: Mood = look ? 'calm' : outfit === 'nightcap' ? 'sleepy' : mood;
  return (
    <Svg width={size} height={size} viewBox={VIEW}>
      <G rotation={12} origin="1024, 1024"><Path d={BODY} fill={golden ? GOLD : EMBER} /></G>
      {golden ? [[520, 760], [1540, 1240], [760, 1480]].map(([x, y]) => (
        <Path key={x} d={`M${x} ${y - 80} L${x + 20} ${y - 20} L${x + 80} ${y} L${x + 20} ${y + 20} L${x} ${y + 80} L${x - 20} ${y + 20} L${x - 80} ${y} L${x - 20} ${y - 20} Z`} fill={PAPER} />
      )) : null}
      {face === 'calm' ? (
        <>
          {EYES.map(([x, y, r]) => (
            <G key={x}>
              <Circle cx={x} cy={y} r={r} fill={PAPER} />
              <Circle cx={x + r * (look ? look.x * 0.5 : 0.3)} cy={y + r * (look ? look.y * 0.5 : -0.3)} r={r * 0.45} fill={INK} />
            </G>
          ))}
          <Path d="M1142.8 1226.7 A120 75 0 0 1 917.2 1226.7" {...stroke} />
        </>
      ) : null}
      {face === 'sleepy' ? (
        <>
          <Path d="M650 850 Q800 960 950 850" {...stroke} />
          <Path d="M1100 850 Q1230 945 1360 850" {...stroke} />
          <Circle cx={1030} cy={1220} r={60} fill={INK} />
          {outfit ? null : (
            <>
              <Path d="M1450 420 H1620 L1450 590 H1620" {...stroke} stroke={EMBER} />
              <Path d="M1680 230 H1800 L1680 350 H1800" {...stroke} stroke={EMBER} strokeWidth={46} />
            </>
          )}
        </>
      ) : null}
      {face === 'smug' ? (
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
      {face === 'cheery' ? (
        <>
          <Path d="M650 890 Q800 660 950 890" {...stroke} />
          <Path d="M1100 890 Q1230 690 1360 890" {...stroke} />
          <Path d="M860 1130 H1200 C1200 1400 860 1400 860 1130 Z" fill={INK} />
          <Path d="M945 1290 Q1030 1230 1115 1290 Q1030 1370 945 1290 Z" fill={PAPER} />
        </>
      ) : null}
      {outfit ? <Outfit id={outfit} /> : null}
    </Svg>
  );
}

const LEAVES = [[470, 760, -10], [520, 630, 20], [620, 520, 40], [750, 440, 62], [890, 400, 80]] as const;

function Outfit({ id }: { id: WearId }) {
  switch (id) {
    case 'party': return (
      <G>
        <Path d="M1080 215 L1300 570 Q1070 500 840 540 Z" fill="#3B82F6" />
        <Path d="M1005 335 L1165 350 M935 445 L1230 460" stroke={BRIGHT} strokeWidth={46} strokeLinecap="round" />
        <Circle cx={1080} cy={240} r={66} fill={BRIGHT} />
      </G>
    );
    case 'crown': return (
      <G>
        <Path d="M740 540 L710 250 L890 390 L1030 190 L1170 390 L1350 260 L1310 540 Q1025 460 740 540 Z" fill={BRIGHT} stroke={INK} strokeWidth={30} strokeLinejoin="round" />
        <Circle cx={880} cy={462} r={34} fill="#3B82F6" />
        <Circle cx={1030} cy={445} r={44} fill="#C0392B" />
        <Circle cx={1180} cy={462} r={34} fill="#3B82F6" />
      </G>
    );
    case 'wizard': return (
      <G>
        <Path d="M760 520 Q900 430 1010 185 Q1110 230 1090 330 Q1150 450 1300 540 Q1030 470 760 520 Z" fill="#6D4AC9" />
        <Path d="M620 560 Q1030 400 1440 590" stroke="#6D4AC9" strokeWidth={90} strokeLinecap="round" fill="none" />
        <Circle cx={960} cy={400} r={30} fill={BRIGHT} />
        <Circle cx={1090} cy={470} r={22} fill={BRIGHT} />
        <Circle cx={1010} cy={290} r={18} fill={BRIGHT} />
      </G>
    );
    case 'halo': return <Ellipse cx={1030} cy={300} rx={330} ry={90} stroke={BRIGHT} strokeWidth={70} fill="none" />;
    case 'nightcap': return (
      <G>
        <Path d="M690 580 Q780 240 1130 260 Q1520 290 1650 760 Q1480 520 1350 570 Q1030 440 690 580 Z" fill="#3B5B9A" />
        <Path d="M680 590 Q1030 430 1370 585" stroke={PAPER} strokeWidth={90} strokeLinecap="round" fill="none" />
        <Circle cx={1650} cy={780} r={90} fill={PAPER} />
      </G>
    );
    case 'wreath': return (
      <G>
        {LEAVES.map(([x, y, a]) => (
          <G key={x}>
            <Ellipse cx={x} cy={y} rx={56} ry={125} fill={LEAF} transform={`rotate(${a} ${x} ${y})`} />
            <Ellipse cx={2048 - x} cy={y} rx={56} ry={125} fill={LEAF} transform={`rotate(${-a} ${2048 - x} ${y})`} />
          </G>
        ))}
      </G>
    );
    case 'shades': return (
      <G>
        <Path d="M960 790 Q1020 740 1080 790" {...stroke} />
        <Path d="M600 790 L470 740 M1420 790 L1570 740" {...stroke} />
        <Rect x={590} y={700} width={400} height={270} rx={110} fill={INK} />
        <Rect x={1060} y={705} width={360} height={260} rx={105} fill={INK} />
        <Path d="M680 790 L760 750 M1140 790 L1215 752" stroke={PAPER} strokeWidth={34} strokeLinecap="round" />
      </G>
    );
    case 'mustache': return (
      <Path d="M1030 1060 C940 975 830 1085 710 1000 C740 1185 940 1190 1030 1105 C1120 1190 1320 1185 1350 1000 C1230 1085 1120 975 1030 1060 Z" fill={INK} />
    );
    case 'cut': return (
      <G>
        <Path d="M600 650 C590 420 850 320 1060 350 C1150 180 1450 210 1560 330 C1430 320 1400 370 1420 410 C1520 470 1540 570 1500 660 C1390 500 1180 470 1020 500 C860 525 710 540 600 650 Z" fill="#4A2F22" />
        <Path d="M760 460 Q980 370 1180 400" stroke="#8A6248" strokeWidth={34} strokeLinecap="round" fill="none" />
        <Path d="M1650 520 L1670 580 L1730 600 L1670 620 L1650 680 L1630 620 L1570 600 L1630 580 Z" fill={BRIGHT} />
      </G>
    );
    case 'explorer': return (
      <G>
        <Path d="M480 590 Q1030 400 1580 620 Q1500 690 1390 660 Q1030 530 680 640 Q560 670 480 590 Z" fill="#B08A4F" />
        <Path d="M730 560 Q740 240 1030 230 Q1330 240 1340 570 Q1030 460 730 560 Z" fill="#C9A566" />
        <Path d="M735 530 Q1030 430 1338 540" stroke="#6B4A22" strokeWidth={56} fill="none" />
        <Path d="M1030 240 V330" stroke="#B08A4F" strokeWidth={30} strokeLinecap="round" />
      </G>
    );
    case 'detective': return (
      <G>
        <Path d="M700 560 Q720 250 1040 240 Q1340 250 1370 575 Q1030 450 700 560 Z" fill="#8C7A5B" />
        <Path d="M820 300 L930 480 M1040 240 V455 M1260 310 L1160 475" stroke="#6E5D42" strokeWidth={28} strokeLinecap="round" />
        <Path d="M560 640 Q600 520 760 530 Q700 580 690 650 Q620 690 560 640 Z M1510 660 Q1470 530 1320 545 Q1375 590 1385 665 Q1460 705 1510 660 Z" fill="#6E5D42" />
        <Circle cx={1040} cy={232} r={40} fill="#6E5D42" />
        <Circle cx={1230} cy={836} r={205} stroke={GOLD} strokeWidth={40} fill="none" />
        <Path d="M1400 960 L1560 1180" stroke={GOLD} strokeWidth={46} strokeLinecap="round" />
      </G>
    );
    case 'captain': return (
      <G>
        <Path d="M640 470 Q650 240 1030 220 Q1420 240 1430 480 Q1230 410 1030 410 Q830 410 640 470 Z" fill={PAPER} stroke={INK} strokeWidth={26} strokeLinejoin="round" />
        <Path d="M690 540 Q1030 380 1380 550 L1390 460 Q1030 330 680 455 Z" fill="#22406B" />
        <Path d="M700 570 Q1030 430 1370 580 Q1320 640 1030 560 Q780 620 700 570 Z" fill={INK} />
        <Circle cx={1030} cy={430} r={46} fill={BRIGHT} />
      </G>
    );
    case 'astro': return (
      <G>
        <Circle cx={1030} cy={900} r={600} stroke={PAPER} strokeWidth={80} fill="#9CC9E6" fillOpacity={0.22} />
        <Circle cx={1030} cy={900} r={648} stroke="#9AA3AD" strokeWidth={26} fill="none" />
        <Path d="M640 620 Q720 470 880 410" stroke={PAPER} strokeWidth={56} strokeLinecap="round" fill="none" />
        <Rect x={380} y={830} width={90} height={190} rx={40} fill="#9AA3AD" />
        <Rect x={1590} y={830} width={90} height={190} rx={40} fill="#9AA3AD" />
      </G>
    );
    case 'cone': return (
      <G>
        <Path d="M430 420 L760 1450 Q1030 1540 1310 1450 L1640 420 Q1030 180 430 420 Z" fill={PAPER} fillOpacity={0.38} stroke="#9AA3AD" strokeWidth={30} strokeLinejoin="round" />
        <Path d="M430 420 Q1030 660 1640 420" stroke="#9AA3AD" strokeWidth={30} fill="none" />
        <Path d="M760 1450 Q1030 1540 1310 1450" stroke="#3B82F6" strokeWidth={70} strokeLinecap="round" fill="none" />
      </G>
    );
    // Payday, ticklish, googly eyes and the coin are things that happen, not things he wears.
    default: return null;
  }
}
