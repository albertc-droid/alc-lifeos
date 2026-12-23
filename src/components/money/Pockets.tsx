// Pockets (Buddy's savings pots): deep coloured cards stacked into a white pocket with a notch.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoneyFmt } from '@/components/Money';
import { tick } from '@/lib/haptics';
import { potSaved } from '@/lib/money';
import { selectPots, useStore } from '@/lib/store';
import type { IconName } from '../ui';
import { DEEP, M, shadow, useInk } from './kit';

const ICONS: IconName[] = ['wallet', 'airplane', 'trending-up', 'gift', 'home', 'shield-checkmark', 'car', 'heart'];
const PEEK = 60;
const FRONT = 190;

export function Pockets() {
  const k = useInk();
  const pots = useStore(useShallow(selectPots));
  const { f } = useMoneyFmt();
  const [width, setWidth] = useState(0);
  const total = pots.reduce((a, p) => a + potSaved(p), 0);
  const notch = 48;
  const w = width;
  const shape = `M0 24 Q0 0 24 0 H${w * 0.34} C${w * 0.42} 0 ${w * 0.4} ${notch} ${w / 2} ${notch} C${w * 0.6} ${notch} ${w * 0.58} 0 ${w * 0.66} 0 H${w - 24} Q${w} 0 ${w} 24 V${FRONT - 30} Q${w} ${FRONT} ${w - 30} ${FRONT} H30 Q0 ${FRONT} 0 ${FRONT - 30} Z`;
  return (
    <View style={{ gap: 24 }}>
      <M s={32} w={700} header style={{ textAlign: 'center' }}>Pockets</M>
      <View style={[{ borderRadius: 30, backgroundColor: k.card, borderWidth: 1, borderColor: k.line }, shadow(k.dark)]}>
        <View style={{ paddingHorizontal: 14, paddingTop: 14 }}>
          {pots.map((p, i) => (
            <Pressable key={p.id} onPress={() => { tick(); router.push({ pathname: '/money-pot', params: { id: p.id } }); }} accessibilityRole="button" accessibilityLabel={`${p.name}, ${f(potSaved(p))}`}
              style={({ pressed }) => ({ height: PEEK + 34, marginBottom: -34, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: DEEP[i % DEEP.length], paddingHorizontal: 20, opacity: pressed ? 0.85 : 1 })}>
              <View style={{ height: PEEK, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Ionicons name={ICONS[i % ICONS.length]} size={18} color="#FFFFFF" />
                <M s={15} w={700} c="#FFFFFF" lines={1} style={{ flex: 1 }}>{p.name}</M>
                <M s={14} w={700} c="#FFFFFF">{f(potSaved(p))}</M>
              </View>
            </Pressable>
          ))}
          {pots.length ? <View style={{ height: 34 }} /> : null}
        </View>
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: FRONT, marginTop: -44, marginHorizontal: -1 }}>
          {w > 0 ? (
            <Svg width={w} height={FRONT} style={{ position: 'absolute', top: 0, left: 0 }}>
              <Path d={shape} fill={k.card} stroke={k.line} strokeWidth={1} />
            </Svg>
          ) : null}
          <View style={{ padding: 24, paddingTop: 20, flex: 1, justifyContent: 'space-between' }}>
            <View style={{ alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 12, backgroundColor: k.soft }}>
              <M s={13} w={700}>{`${pots.length} ${pots.length === 1 ? 'pocket' : 'pockets'}`}</M>
            </View>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <M s={14} c={k.sub}>Total balance</M>
                <View style={{ transform: [{ scale: 0.7 }] }}><HideAmounts /></View>
              </View>
              <M s={36} w={700} lines={1}>{f(total)}</M>
            </View>
          </View>
        </View>
      </View>
      {!pots.length ? <M s={14} c={k.sub} style={{ textAlign: 'center' }}>Make a pocket for an emergency fund, a trip, a new laptop.</M> : null}
    </View>
  );
}
