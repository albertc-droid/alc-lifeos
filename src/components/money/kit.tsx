// Money's own look (v1.41.0), redrawn after the screens the user showed: white, a black pill button
// over a five-icon bar, soft cards. Only Money uses it; the rest of Buddy keeps its own look.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, Text, View, type StyleProp, type TextStyle, type ViewStyle, KeyboardAvoidingView, Platform, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tick } from '@/lib/haptics';
import { useKeyboardOpen } from '@/lib/keyboard';
import { font, useTheme } from '@/theme';
import { BuddyButton } from '../Buddy';
import { openBuddy, talkToBuddy } from '../NavBar';
import type { IconName } from '../ui';

export function useInk() {
  const t = useTheme();
  return t.dark
    ? { dark: true, bg: t.ground, card: '#1A1A1D', soft: '#222226', line: '#2C2C31', ink: '#F3F4F7', grey: '#7D818A', sub: '#A3A7AF', pill: '#F3F4F7', onPill: '#0E0F13', track: '#232327', tick: '#44454B',
      green: '#7FA98A', brown: '#B89A74', rust: '#D4806A' }
    : { dark: false, bg: '#FFFFFF', card: '#FFFFFF', soft: '#F1F2F5', line: '#ECEDF0', ink: '#141A29', grey: '#9BA0AA', sub: '#6C707A', pill: '#08080A', onPill: '#FFFFFF', track: '#E6E7E9', tick: '#C9CBCF',
      green: '#3E5A43', brown: '#836849', rust: '#A0503E' };
}

/** The deep card colours of the pockets and category badges; white text reads on all of them. */
export const DEEP = ['#2C4230', '#7B6346', '#9C5440', '#3F4F6B', '#6B4E66', '#35615F', '#8A7433', '#55565C'];

// Titles and big amounts are EB Garamond (v1.42.1, the user's pick); everything small is Buddy's Inter, which Garamond
// is too fine to replace.
const WEIGHT = { 400: font.sans, 500: font.sansMedium, 600: font.sansSemi, 700: font.sansBold } as const;
export const DISPLAY = 'EBGaramond_600SemiBold';
const BIG = 20;

export function M({ s = 15, w = 500, c, style, children, lines, label, header }: {
  s?: number; w?: keyof typeof WEIGHT; c?: string; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number; label?: string; header?: boolean;
}) {
  const k = useInk();
  return (
    <Text numberOfLines={lines} adjustsFontSizeToFit={lines === 1 && s > 30} accessibilityLabel={label} accessibilityRole={header ? 'header' : undefined}
      maxFontSizeMultiplier={1.3}
      style={[{ fontFamily: s >= BIG ? DISPLAY : WEIGHT[w], fontSize: s, lineHeight: Math.round(s * (s >= BIG ? 1.3 : 1.25)), color: c ?? k.ink, letterSpacing: s > 24 ? -s / 60 : 0 }, style]}>
      {children}
    </Text>
  );
}

export const shadow = (dark: boolean): ViewStyle => ({ shadowColor: '#101828', shadowOpacity: dark ? 0 : 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: dark ? 0 : 3 });

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const k = useInk();
  return <View style={[{ backgroundColor: k.card, borderRadius: 24, borderWidth: 1, borderColor: k.line, padding: 18 }, shadow(k.dark), style]}>{children}</View>;
}

export function Circle({ icon, label, onPress, size = 40, filled }: { icon: IconName; label: string; onPress: () => void; size?: number; filled?: boolean }) {
  const k = useInk();
  return (
    <Pressable onPress={() => { tick(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? k.pill : k.soft, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={Math.round(size / 2)} color={filled ? k.onPill : k.ink} />
    </Pressable>
  );
}

/** The black pill: "+ Add Transaction". */
export function Pill({ label, onPress, icon = 'add' }: { label: string; onPress: () => void; icon?: IconName }) {
  const k = useInk();
  return (
    <Pressable onPress={() => { tick(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 24, borderRadius: 25, backgroundColor: k.pill, transform: [{ scale: pressed ? 0.96 : 1 }] }, shadow(k.dark)]}>
      <Ionicons name={icon} size={19} color={k.onPill} />
      <M s={15} w={600} c={k.onPill}>{label}</M>
    </Pressable>
  );
}

/** A small white chip: icon, grey name, bold value. */
export function InfoChip({ icon, label, value, onPress }: { icon: IconName; label: string; value: string; onPress?: () => void }) {
  const k = useInk();
  return (
    <Pressable onPress={onPress ? () => { tick(); onPress(); } : undefined} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label} ${value}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 16, borderRadius: 16, backgroundColor: k.card, borderWidth: 1, borderColor: k.line, opacity: pressed ? 0.6 : 1 }, shadow(k.dark)]}>
      <Ionicons name={icon} size={16} color={k.ink} />
      <M s={13} c={k.sub}>{label}</M>
      <M s={13} w={700}>{value}</M>
    </Pressable>
  );
}

export type MoneyTab = 'home' | 'pockets' | 'budgets' | 'history' | 'settings';
const NAV: { tab: MoneyTab; icon: IconName; label: string }[] = [
  { tab: 'home', icon: 'home', label: 'Money home' },
  { tab: 'pockets', icon: 'wallet', label: 'Pockets' },
  { tab: 'budgets', icon: 'pie-chart', label: 'Budgets' },
  { tab: 'history', icon: 'time', label: 'History' },
  { tab: 'settings', icon: 'settings', label: 'Money settings' },
];

export function BottomNav({ tab, onTab }: { tab: MoneyTab; onTab: (t: MoneyTab) => void }) {
  const k = useInk();
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: 'row', width: '100%', maxWidth: 440, padding: 5, borderRadius: 36, backgroundColor: k.card, borderWidth: 1, borderColor: k.line }, shadow(k.dark)]}>
      {NAV.map((n) => (
        <Pressable key={n.tab} onPress={() => { if (tab !== n.tab) tick(); onTab(n.tab); }} accessibilityRole="tab" aria-selected={tab === n.tab} accessibilityLabel={n.label}
          style={{ flex: 1, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === n.tab ? k.soft : 'transparent' }}>
          <Ionicons name={n.icon} size={23} color={k.ink} />
        </Pressable>
      ))}
    </View>
  );
}

export const goBack = (fallback: Href = '/money') => (router.canGoBack() ? router.back() : router.replace(fallback));

/**
 * A Money screen: full white page that scrolls, with whatever floats at the bottom (pill, bar) and Buddy (v1.43.1):
 * beside the pill, or in the bottom right corner. The bottom steps aside while the keyboard is up.
 */
/** What a screen can ask of its page. */
export type PageHandle = { toTop: () => void };

export function Page({ children, action, footer, top, center, pad = 20, side, handle }: {
  handle?: Ref<PageHandle>; children: ReactNode; action?: ReactNode; footer?: ReactNode; top?: ReactNode; center?: boolean; pad?: number; side?: ReactNode;
}) {
  const k = useInk();
  const insets = useSafeAreaInsets();
  const typing = useKeyboardOpen();
  // The page keeps its own scroll ref: one handed in after the first render is never filled in on the website.
  const scroller = useRef<ScrollViewInstance>(null);
  useImperativeHandle(handle, () => ({ toTop: () => scroller.current?.scrollTo({ y: 0, animated: true }) }), []);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: k.bg }} behavior={Platform.OS === 'android' ? 'padding' : undefined}>
      <ScrollView ref={scroller} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 12, paddingHorizontal: pad, paddingBottom: (footer ? 170 : 100) + insets.bottom }}>
        <View style={{ flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', gap: 20, justifyContent: center ? 'center' : 'flex-start' }}>
          {top}
          {children}
        </View>
      </ScrollView>
      {side}
      {!typing ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom, 10) + 6, alignItems: 'center', gap: 16 }}>
          {/* Buddy is always within reach: tap to chat, hold to talk. */}
          <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', maxWidth: 440, justifyContent: action ? 'center' : 'flex-end' }}>
            {action}
            <BuddyButton onPress={openBuddy} onLongPress={talkToBuddy} />
          </View>
          {footer}
        </View>
      ) : null}
      {insets.top > 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: k.bg }} /> : null}
    </KeyboardAvoidingView>
  );
}

/** Title bar of a pushed Money screen: back or close in a soft circle, title in the middle. */
export function TopBar({ title, close, right }: { title?: string; close?: boolean; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
      <View style={{ width: 44 }}><Circle icon={close ? 'close' : 'chevron-back'} label={close ? 'Close' : 'Back'} onPress={() => goBack()} /></View>
      <View style={{ flex: 1, alignItems: 'center' }}>{title ? <M s={17} w={700} header lines={1}>{title}</M> : null}</View>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}
