import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

/**
 * Liquid Glass for controls that float over content (tab bar, capture button, week switcher, sheets).
 * - iOS 26+: real Liquid Glass (expo-glass-effect, works in Expo Go).
 * - Web: backdrop-filter blur + translucent fill + light border + inner highlight.
 * - Android, and Reduce Transparency anywhere: a near-solid surface with the same border and shadow.
 *   (expo-blur on Android needs a BlurTargetView wrapping the content behind the glass; see design.md.)
 */
export function Glass({ children, style, radius = 22, strong, interactive }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; strong?: boolean; interactive?: boolean;
}) {
  const t = useTheme();
  const reduce = useReduceTransparency();
  const shape: ViewStyle = { borderRadius: radius };
  const shadow: ViewStyle = {
    shadowColor: t.glass.shadow, shadowOpacity: 1, shadowRadius: 20, shadowOffset: { width: 0, height: 8 },
  };

  if (reduce || (Platform.OS !== 'web' && !nativeGlass)) {
    return (
      <View style={[shape, shadow, { backgroundColor: t.glass.solid, borderWidth: 1, borderColor: t.glass.edge, elevation: 6 }, style]}>
        {children}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    const blur = strong ? 'blur(28px) saturate(1.8)' : 'blur(22px) saturate(1.8)';
    const web = {
      backgroundColor: strong ? t.glass.fillStrong : t.glass.fill,
      backdropFilter: blur,
      WebkitBackdropFilter: blur,
      borderWidth: 1,
      borderColor: t.glass.border,
      boxShadow: `0 10px 30px ${t.glass.shadow}, inset 0 1px 0 ${t.glass.highlight}, 0 0 0 0.5px ${t.glass.edge}`,
    } as ViewStyle;
    return <View style={[shape, web, style]}>{children}</View>;
  }

  return (
    <GlassView
      glassEffectStyle="regular"
      colorScheme={t.dark ? 'dark' : 'light'}
      tintColor={strong ? t.glass.fillStrong : t.glass.tint}
      isInteractive={interactive}
      style={[shape, style]}
    >
      {children}
    </GlassView>
  );
}

/** iOS 26+ with Liquid Glass (false on Android, web and older iPhones). */
export const nativeGlass = Platform.OS === 'ios' && safeGlassCheck();

function safeGlassCheck() {
  try { return isGlassEffectAPIAvailable(); } catch { return false; }
}

/** iOS "Reduce Transparency" → solid surfaces. */
export function useReduceTransparency() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    AccessibilityInfo.isReduceTransparencyEnabled().then((v) => live && setOn(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => { live = false; sub.remove(); };
  }, []);
  return on;
}
