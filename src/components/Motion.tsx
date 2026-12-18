import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Buddy's iPhone animations on Core Animation (v1.37.0, modules/buddy-motion).
 *
 * A layer that comes in and goes away on iOS's own animation engine, which plays the whole move in the system's
 * render server at the screen's full rate, like iOS Spotlight and the keyboard, so nothing busy in the app can hold a
 * frame up. JavaScript only says open or close.
 *
 * Only on an iPhone build that has the module in it (an older install has none, so `nativeMotion` is false there and
 * the screen uses its Reanimated animation instead).
 */
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<{ note?: (text: string) => void }>('BuddyMotion') : null;
export const nativeMotion = !!native;

/** Writes a line to the phone's log (seen by the iPhone simulator check). Does nothing elsewhere. */
export function motionNote(text: string) {
  if (Platform.OS !== 'ios') return;
  // Also through JavaScript's own log, so the check can tell "module missing" from "native log not shown".
  console.log(`[BuddyMotion-js] ${text} (module ${native ? 'found' : 'missing'})`);
  try { native?.note?.(text); } catch (e) { console.log(`[BuddyMotion-js] note failed: ${String(e)}`); }
}

export type MotionProps = {
  /** true: come in; false: go away (fires onSettled when done). */
  open: boolean;
  /** "veil": fades (180 ms in, 240 ms out). "card": drops in on a spring with a small bounce, lifts away when closing. */
  kind: 'veil' | 'card';
  /** Wait (at most 300 ms) for the keyboard to say it's coming before opening, so the two start together. */
  waitForKeyboard?: boolean;
  onSettled?: (e: { nativeEvent: { open: boolean } }) => void;
  /** Size and place only: no opacity, transform, border or shadow, which React Native would put back on the layer. */
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'box-none' | 'none' | 'auto' | 'box-only';
  children?: ReactNode;
};

let View: ComponentType<MotionProps> | null = null;

/** The native layer. Loaded the first time it's drawn, and only where `nativeMotion` is true. */
export function MotionLayer(props: MotionProps) {
  if (!View) View = requireNativeView<MotionProps>('BuddyMotion');
  const Native = View;
  return <Native {...props} />;
}
