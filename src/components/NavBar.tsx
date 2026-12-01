import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, Pressable, Text, View } from 'react-native';
import { font, type, useEvening, useTheme, useWide } from '@/theme';
import { useKeyboardOpen } from '@/lib/keyboard';
import { APP_VERSION } from '@/lib/version';
import { BuddyButton, BuddyFace } from './Buddy';
import { Glass } from './Glass';
import type { IconName } from './ui';

export const TABS: { name: string; title: string; icon: IconName; active: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'sunny-outline', active: 'sunny' },
  { name: 'tasks', title: 'Tasks', icon: 'checkbox-outline', active: 'checkbox' },
  { name: 'goals', title: 'Goals', icon: 'flag-outline', active: 'flag' },
  { name: 'habits', title: 'Habits', icon: 'repeat-outline', active: 'repeat' },
  { name: 'journal', title: 'Journal', icon: 'book-outline', active: 'book' },
];

export const openCapture = () => router.push('/capture');
export const openBuddy = () => router.push('/buddy');

/** Custom nav: floating glass bar + capture button on phones, glass sidebar on wide screens. Same on iOS, Android, web. */
export function NavBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const t = useTheme();
  const wide = useWide();
  const evening = useEvening();
  const keyboardOpen = useKeyboardOpen();

  const press = (key: string, focused: boolean) => {
    const e = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (!focused && !e.defaultPrevented) navigateToTab(key);
  };
  const iconFor = (name: string, focused: boolean) => {
    const tab = TABS.find((x) => x.name === name)!;
    if (name === 'index' && evening) return focused ? 'moon' : 'moon-outline';
    return focused ? tab.active : tab.icon;
  };

  if (wide) {
    return (
      <View style={{ paddingTop: insets.top + 20, paddingLeft: insets.left + 20, paddingBottom: 20, backgroundColor: t.ground }}>
        <Glass radius={22} style={{ width: 232, paddingVertical: 14, paddingHorizontal: 10, gap: 2 }}>
          <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 14 }}>
            {/* Tapping Buddy opens the chat. */}
            <Pressable onPress={openBuddy} accessibilityRole="button" accessibilityLabel="Talk to Buddy" hitSlop={6}>
              <BuddyFace size={32} />
            </Pressable>
            <Text style={[type.bodyMedium, { fontFamily: font.sansSemi, fontSize: 15, color: t.ink }]}>Buddy: a LifeOS</Text>
          </View>
          <View accessibilityRole="tablist" style={{ gap: 2 }}>
            {state.routes.map((r, i) => {
              const focused = i === state.index;
              const tab = TABS.find((x) => x.name === r.name);
              if (!tab) return null;
              return (
                <Pressable key={r.key} onPress={() => press(r.key, focused)} accessibilityRole="tab" aria-selected={focused}
                  accessibilityLabel={tab.title}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
                    (focused || pressed || hovered) && { backgroundColor: t.selected },
                  ]}>
                  <Ionicons name={iconFor(r.name, focused)} size={18} color={focused ? t.ink : t.ink2} />
                  <Text style={[focused ? type.smallSemi : type.small, { color: focused ? t.ink : t.ink2 }]}>{tab.title}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ height: 1, backgroundColor: t.selected, marginVertical: 10, marginHorizontal: 8 }} />
          <Pressable onPress={openBuddy} accessibilityRole="button" accessibilityLabel="Ask Buddy"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <View style={{ width: 18, alignItems: 'center' }}><BuddyFace size={22} /></View>
            <Text style={[type.small, { color: t.ink2 }]}>Ask Buddy</Text>
          </Pressable>
          <Pressable onPress={openCapture} accessibilityRole="button" accessibilityLabel="Quick capture"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="add" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Quick capture</Text>
            {Platform.OS === 'web' ? <Text style={[type.meta, { color: t.faint, marginLeft: 'auto' }]}>{isMac() ? '⌘K' : 'Ctrl K'}</Text> : null}
          </Pressable>
          <Pressable onPress={() => router.push('/people')} accessibilityRole="button" accessibilityLabel="People"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="people-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>People</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/money')} accessibilityRole="button" accessibilityLabel="Money"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="wallet-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Money</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings"
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 10 },
              (pressed || hovered) && { backgroundColor: t.selected },
            ]}>
            <Ionicons name="settings-outline" size={18} color={t.ink2} />
            <Text style={[type.small, { color: t.ink2 }]}>Settings</Text>
          </Pressable>
          <Text style={[type.meta, { color: t.faint, paddingHorizontal: 10, paddingTop: 8 }]}>Buddy: a LifeOS v{APP_VERSION}</Text>
        </Glass>
      </View>
    );
  }

  // Phones: step aside while typing (the bar would otherwise ride on top of the keyboard and cover the page).
  if (keyboardOpen) return null;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {/* Soft fade so content doesn't collide with the floating bar. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 130, ...fade(`linear-gradient(to bottom, ${t.ground}00, ${t.ground}${t.dark ? 'D9' : 'B3'})`) }} />
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
        <Glass radius={31} style={{ height: 62, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 2, flexShrink: 1 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 2 }}>
            {state.routes.map((r, i) => {
              const focused = i === state.index;
              const tab = TABS.find((x) => x.name === r.name);
              if (!tab) return null;
              return (
                <Pressable key={r.key} onPress={() => press(r.key, focused)} accessibilityRole="tab" aria-selected={focused}
                  accessibilityLabel={tab.title}
                  style={{ width: 56, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: focused ? t.selected : 'transparent' }}>
                  <Ionicons name={iconFor(r.name, focused)} size={20} color={focused ? t.ink : t.ink2} />
                  <Text style={[focused ? type.navActive : type.nav, { color: focused ? t.ink : t.ink2 }]}>{tab.title}</Text>
                </Pressable>
              );
            })}
          </View>
        </Glass>
        {/* Buddy floats above the + (a column, so both stay inside the bar's touch area on Android). */}
        <View pointerEvents="box-none" style={{ alignItems: 'center', gap: 12 }}>
          <BuddyButton onPress={openBuddy} />
          <Pressable onPress={openCapture} accessibilityRole="button" accessibilityLabel="Quick capture">
            <Glass radius={31} interactive style={{ width: 62, height: 62, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="add" size={26} color={t.ink} />
            </Glass>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** Gradient fill: backgroundImage on web, experimental_backgroundImage on native (RN 0.76+). */
const fade = (g: string) => (Platform.OS === 'web' ? { backgroundImage: g } : { experimental_backgroundImage: g }) as object;

function isMac() {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
}
