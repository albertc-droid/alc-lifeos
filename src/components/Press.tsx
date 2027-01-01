import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { isStill } from '@/lib/still';

const native = Platform.OS !== 'web';
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that gives under the finger (v1.68.0): it dips at once and springs back when let go, like the controls in
 * Apple's and Claude's apps. `style` takes the same forms as Pressable's. `to`: how far it dips (wide things less).
 */
export function Press({ to = 0.96, style, onPressIn, onPressOut, children, ...rest }: Omit<PressableProps, 'style' | 'children'> & {
  to?: number; style?: StyleProp<ViewStyle> | ((s: { pressed: boolean }) => StyleProp<ViewStyle>); children?: ReactNode;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  const [pressed, setPressed] = useState(false);
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        if (!isStill()) Animated.spring(scale, { toValue: to, speed: 60, bounciness: 0, useNativeDriver: native }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        Animated.spring(scale, { toValue: 1, speed: 22, bounciness: 9, useNativeDriver: native }).start();
        onPressOut?.(e);
      }}
      style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Comes in by rising a little as it fades in, once, when it first appears. `off`: just there, for what was there before. */
export function Rise({ children, off, delay = 0, from = 10, style }: {
  children: ReactNode; off?: boolean; delay?: number; from?: number; style?: StyleProp<ViewStyle>;
}) {
  const [move] = useState(() => !off && !isStill());
  const [v] = useState(() => new Animated.Value(move ? 0 : 1));
  useEffect(() => {
    if (!move) return;
    const a = Animated.timing(v, { toValue: 1, duration: 260, delay, easing: (x) => 1 - (1 - x) ** 3, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [move, v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** A value that follows `on` between 0 and 1: no movement the first time, then `pop` (a springy arrival) or a quick fade. */
export function useOnOff(on: boolean, pop = false) {
  const [v] = useState(() => new Animated.Value(on ? 1 : 0));
  const last = useRef(on);
  useEffect(() => {
    if (last.current === on) return;
    last.current = on;
    if (isStill()) { v.setValue(on ? 1 : 0); return; }
    if (on && pop) Animated.spring(v, { toValue: 1, speed: 24, bounciness: 14, useNativeDriver: native }).start();
    else Animated.timing(v, { toValue: on ? 1 : 0, duration: 130, useNativeDriver: native }).start();
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
