import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, Text, View } from 'react-native';
import { magnetic, nearestStop } from '@/lib/slider';
import { type, useTheme } from '@/theme';

const THUMB = 30;
const native = Platform.OS !== 'web';

/**
 * A stepped slider that moves smoothly (v1.9.0): the thumb follows the finger with magnetic stops (slower near a
 * stop, faster between two), the picked word changes as you pass halfway, phones give a light tick at each stop,
 * and on release the thumb glides into the nearest stop. Tap the track or a word to glide there.
 * `labels` are the stops left to right; `value` is 1-based.
 */
export function StepSlider({ value, onChange, labels, name, progress }: {
  value: number; onChange: (v: number) => void; labels: string[]; name: string;
  /** Optional 0…1 position, moved frame by frame with the thumb (e.g. for the mood glow) */
  progress?: Animated.Value;
}) {
  const t = useTheme();
  const steps = labels.length - 1;
  const [w, setW] = useState(0);
  const range = Math.max(0, w - THUMB);
  const x = useRef(new Animated.Value(0)).current; // thumb's left edge, px
  const press = useRef(new Animated.Value(0)).current; // 0 → 1 while held
  const dragging = useRef(false);
  const startX = useRef(0);
  const last = useRef(value);
  last.current = value;

  // Raw finger position → stop units (0…steps).
  const unitsAt = (px: number) => (range ? (px - THUMB / 2) / range : 0) * steps;
  const toPx = (u: number) => (u / Math.max(1, steps)) * range;

  const glideTo = (stop: number) => {
    Animated.spring(x, { toValue: toPx(stop), useNativeDriver: native, speed: 16, bounciness: 3 }).start();
    if (progress) Animated.spring(progress, { toValue: stop / Math.max(1, steps), useNativeDriver: native, speed: 16, bounciness: 3 }).start();
  };
  const pick = (stop: number) => {
    const v = stop + 1;
    if (v !== last.current) {
      last.current = v;
      onChange(v);
      Haptics.selectionAsync().catch(() => {});
    }
  };

  // Follow outside changes (a word tapped, a fresh value) when not dragging; jump on first layout.
  const laidOut = useRef(false);
  useEffect(() => {
    if (!range || dragging.current) return;
    if (!laidOut.current) { laidOut.current = true; x.setValue(toPx(value - 1)); progress?.setValue((value - 1) / Math.max(1, steps)); return; }
    glideTo(value - 1);
  }, [value, range]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      dragging.current = true;
      startX.current = e.nativeEvent.locationX;
      const u = unitsAt(startX.current);
      Animated.timing(press, { toValue: 1, duration: 120, useNativeDriver: native }).start();
      // Ease the thumb to the finger instead of jumping.
      Animated.timing(x, { toValue: toPx(magnetic(u, steps)), duration: 140, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
      if (progress) Animated.timing(progress, { toValue: magnetic(u, steps) / Math.max(1, steps), duration: 140, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
      pick(nearestStop(u, steps));
    },
    onPanResponderMove: (_e, g) => {
      const u = unitsAt(startX.current + g.dx);
      const m = magnetic(u, steps);
      x.setValue(toPx(m));
      progress?.setValue(m / Math.max(1, steps));
      pick(nearestStop(u, steps));
    },
    onPanResponderRelease: (_e, g) => {
      dragging.current = false;
      const stop = nearestStop(unitsAt(startX.current + g.dx), steps);
      pick(stop);
      glideTo(stop);
      Animated.timing(press, { toValue: 0, duration: 160, useNativeDriver: native }).start();
    },
    onPanResponderTerminate: () => {
      dragging.current = false;
      glideTo(last.current - 1);
      Animated.timing(press, { toValue: 0, duration: 160, useNativeDriver: native }).start();
    },
  }), [range, steps]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (d: number) => onChange(Math.max(1, Math.min(steps + 1, value + d)));
  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });

  return (
    <View style={{ gap: 10 }}>
      <View
        {...pan.panHandlers}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible accessibilityRole="adjustable" accessibilityLabel={name}
        accessibilityValue={{ min: 1, max: steps + 1, now: value, text: labels[value - 1] }}
        aria-valuemin={1} aria-valuemax={steps + 1} aria-valuenow={value} aria-valuetext={labels[value - 1]}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={[{ height: 44, justifyContent: 'center' }, Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'grab', userSelect: 'none' } as object) : null]}
      >
        <View pointerEvents="none" style={{ height: 30, borderRadius: 15, backgroundColor: t.block, borderWidth: 1, borderColor: t.field, overflow: 'hidden' }}>
          {/* The fill is a full-width bar slid left, so it can ride the same (native-driver) animation as the thumb. */}
          <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: w || 1, left: -(w || 1) + THUMB, backgroundColor: t.ink, opacity: 0.85,
            transform: [{ translateX: x }] }} />
        </View>
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2,
          backgroundColor: t.ground, borderWidth: 2, borderColor: t.ink, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
          transform: [{ translateX: x }, { scale }] }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {labels.map((m, i) => (
          <Pressable key={m} onPress={() => { onChange(i + 1); Haptics.selectionAsync().catch(() => {}); }} accessibilityRole="button" accessibilityLabel={`Feeling ${m}`}
            aria-selected={value === i + 1} hitSlop={6}
            style={{ minWidth: 44, alignItems: i === 0 ? 'flex-start' : i === steps ? 'flex-end' : 'center' }}>
            <Text style={[value === i + 1 ? type.smallSemi : type.small, { color: value === i + 1 ? t.ink : t.faint, fontSize: 12 }]}>{m}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
