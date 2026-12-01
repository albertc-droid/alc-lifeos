import { useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '@/theme';

const native = Platform.OS !== 'web';

/** Three moods of light: cool slate (rough), soft sand (okay), warm ember (great). */
const TONES = {
  light: { cool: '#7C9CC0', mid: '#D9C3A5', warm: '#F08A5D' },
  dark: { cool: '#4E6E95', mid: '#8C7558', warm: '#E26A45' },
};

/**
 * A living, mood-reactive glow behind the daily check-in (v1.10.0): soft light that drifts slowly and shifts from
 * cool to warm as the mood slider moves. `progress` (0 = Rough … 1 = Great) is driven by the slider itself, so the
 * colour follows the finger frame by frame; everything animates opacity and transform only (native driver on phones).
 * `bloom` gives a short swell, used on the finish card. Drift stops when Reduce Motion is on.
 */
export function MoodGlow({ progress, bloom }: { progress: Animated.Value; bloom?: boolean }) {
  const t = useTheme();
  const tone = t.dark ? TONES.dark : TONES.light;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drift = useRef(new Animated.Value(0)).current;
  const swell = useRef(new Animated.Value(1)).current;
  const [still, setStill] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (still) { drift.setValue(0.5); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(drift, { toValue: 0, duration: 9000, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [still, drift]);

  useEffect(() => {
    if (!bloom) return;
    swell.setValue(0.85);
    Animated.spring(swell, { toValue: 1.08, speed: 4, bounciness: 6, useNativeDriver: native }).start();
  }, [bloom, swell]);

  const d = Math.max(size.w, size.h) * 1.05; // each light's diameter
  const blob = (color: string, opacity: Animated.AnimatedInterpolation<number>, dx: [number, number], dy: [number, number], top: number) => (
    <Animated.View pointerEvents="none" style={{
      position: 'absolute', width: d, height: d, left: (size.w - d) / 2, top: size.h * top - d / 2, opacity,
      transform: [
        { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: dx }) },
        { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: dy }) },
        { scale: swell },
      ],
    }}>
      <Light color={color} size={d} strength={t.dark ? 0.5 : 0.42} />
    </Animated.View>
  );

  const w = size.w;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {d ? (
        <>
          {blob(tone.cool, progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.15, 0], extrapolate: 'clamp' }), [-0.12 * w, 0.08 * w], [-20, 25], 0.42)}
          {blob(tone.mid, progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 0.9, 0.3], extrapolate: 'clamp' }), [0.1 * w, -0.1 * w], [15, -20], 0.5)}
          {blob(tone.warm, progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.2, 1], extrapolate: 'clamp' }), [-0.06 * w, 0.12 * w], [25, -15], 0.46)}
        </>
      ) : null}
    </View>
  );
}

/** One soft light: a circle whose colour fades to nothing at the edge. */
function Light({ color, size, strength }: { color: string; size: number; strength: number }) {
  const id = `glow${useId().replace(/[^a-zA-Z0-9]/g, '')}`; // unique per light, also on the web where ids share one page
  const r = size / 2;
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={strength} />
          <Stop offset="0.45" stopColor={color} stopOpacity={strength * 0.45} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={r} cy={r} r={r} fill={`url(#${id})`} />
    </Svg>
  );
}
