import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '@/components/Glass';
import { closeSheet } from '@/components/Sheet';
import { isMac, Kbd, keyLabel, useShortcutsOn } from '@/components/Shortcuts';
import type { IconName } from '@/components/ui';
import { tick } from '@/lib/haptics';
import { PLUS_MAIN, PLUS_ROWS, plusHref, type PlusItem } from '@/lib/plusMenu';
import { today } from '@/lib/store';
import { font, radius, useTheme, useWide } from '@/theme';

const native = Platform.OS !== 'web';

/** A computer with a mouse (not a phone browser), where the keyboard hints make sense. */
const hasMouse = () => Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;

/**
 * The + menu (v1.29.0, after Slack's, from the user's screenshot): a floating glass card just above the tab bar,
 * grown out of the + on the right. Four rows (icon tile, bold name, a grey line under it) open the full pages;
 * the wide pill at the bottom opens quick capture, the one-line card the + opened on its own before.
 * Backdrop tap, Escape (web) and Android's Back close it. ⌘K / C and the widget still open quick capture directly.
 */
export default function AddMenu() {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const keys = useShortcutsOn() && hasMouse();
  const mac = isMac();
  const show = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (!live) return;
      setStill(v);
      if (v) show.setValue(1);
      else Animated.spring(show, { toValue: 1, useNativeDriver: native, speed: 20, bounciness: 5 }).start();
    }).catch(() => show.setValue(1));
    return () => { live = false; };
  }, [show]);

  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (still) { closeSheet(); return; }
    Animated.timing(show, { toValue: 0, duration: 120, useNativeDriver: native }).start(() => closeSheet());
  };

  const pick = (item: PlusItem) => {
    if (leaving.current) return;
    leaving.current = true;
    tick();
    // Swap the menu for what was picked, so Back from it leads to the page underneath, not to the menu.
    router.replace(plusHref(item.id, today()) as Href);
  };

  // Escape closes it on the website, like the other sheets.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const card = {
    opacity: show,
    transform: [
      { translateY: show.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
      { scale: show.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
    ],
    // Grows out of the + (bottom right) on phones; from its middle on a wide screen.
    transformOrigin: wide ? 'center' : 'bottom right',
  } as object;

  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: show }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={{ flex: 1, backgroundColor: t.backdrop }} />
      </Animated.View>
      <View pointerEvents="box-none" style={{
        flex: 1, justifyContent: wide ? 'center' : 'flex-end', alignItems: wide ? 'center' : 'flex-end',
        paddingHorizontal: 12, paddingTop: insets.top + 12,
        // Just above the tab bar (the bar is 62 tall and sits 8 above the safe area), like Slack's.
        paddingBottom: wide ? 24 : Math.max(insets.bottom, 12) + 8 + 62 + 12,
      }}>
        <Animated.View style={[{ width: '100%', maxWidth: 420 }, card]}>
          <Glass strong radius={28} style={{ padding: 10 }}>
            <View accessibilityViewIsModal accessibilityRole="menu" accessibilityLabel="Add something" style={{ gap: 2 }}>
              {PLUS_ROWS.map((item) => (
                <Pressable key={item.id} onPress={() => pick(item)} accessibilityRole="menuitem" accessibilityLabel={item.title} accessibilityHint={item.sub}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                    flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 18,
                    backgroundColor: pressed || hovered ? t.selected : 'transparent', transform: [{ scale: pressed ? 0.985 : 1 }],
                  })}>
                  <View style={{ width: 46, height: 46, borderRadius: radius.l + 2, alignItems: 'center', justifyContent: 'center', backgroundColor: t.selected }}>
                    <Ionicons name={item.icon as IconName} size={22} color={t.ink} />
                  </View>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.sansSemi, fontSize: 17, lineHeight: 22, color: t.ink }}>{item.title}</Text>
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.sans, fontSize: 14, lineHeight: 19, color: t.mute }}>{item.sub}</Text>
                  </View>
                  {keys && item.shortcut ? <Kbd small label={keyLabel(item.shortcut, mac)} /> : null}
                </Pressable>
              ))}
              <Pressable onPress={() => pick(PLUS_MAIN)} accessibilityRole="menuitem" accessibilityLabel={PLUS_MAIN.title} accessibilityHint={PLUS_MAIN.sub}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                  marginTop: 8, height: 54, borderRadius: radius.pill, borderWidth: 1, borderColor: t.dark ? 'rgba(255,255,255,0.14)' : t.field,
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
                  backgroundColor: pressed || hovered ? t.selected : 'transparent', transform: [{ scale: pressed ? 0.98 : 1 }],
                })}>
                <Ionicons name={PLUS_MAIN.icon as IconName} size={20} color={t.ink} />
                <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.sansSemi, fontSize: 17, lineHeight: 22, color: t.ink }}>{PLUS_MAIN.title}</Text>
                {keys ? <View style={{ position: 'absolute', right: 16 }}><Kbd small label={keyLabel('capture', mac)} /></View> : null}
              </Pressable>
            </View>
          </Glass>
        </Animated.View>
      </View>
    </View>
  );
}
