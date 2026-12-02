import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { AppState, Platform, View } from 'react-native';
import { nativeGlass } from '@/components/Glass';
import { AppleTabs } from '@/components/AppleTabs';
import { NavBar, openCapture, TABS } from '@/components/NavBar';
import { dayPart, needsPopup } from '@/lib/checkin';
import { today, useStore } from '@/lib/store';
import { useTheme, useWide } from '@/theme';

export default function TabsLayout() {
  const t = useTheme();
  const wide = useWide();
  useCheckinPopup();
  // iPhone on iOS 26+: Apple's own tab bar (real Liquid Glass, like WhatsApp), unless switched off in Settings.
  const apple = useStore((st) => nativeGlass && !wide && (st.settings.tabBar ?? 'apple') === 'apple');

  // ⌘K / Ctrl+K opens quick capture on the web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCapture(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  if (apple) return <View style={{ flex: 1, backgroundColor: t.ground }}><AppleTabs /></View>;

  return (
    <Tabs
      tabBar={(p) => <NavBar {...p} />}
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        sceneStyle: { backgroundColor: t.ground },
      }}
    >
      {TABS.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />)}
    </Tabs>
  );
}

/** Parts of the day already popped up in this session (so leaving the card some other way doesn't bring it straight back). */
const shown = new Set<string>();

/**
 * Daily pop-up check-in: the first time the app is open (or comes back to the front) each morning and each evening,
 * open /checkin. Waits a moment after start so a sync can bring in a check-in already done on another device.
 */
function useCheckinPopup() {
  // Only on start and on coming back to the front: never mid-use, e.g. when the evening starts while typing.
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_SIM_CHECK === '1') return; // simulator screenshots (.github/workflows/ios-sim-check.yml)
    const check = () => {
      const st = useStore.getState();
      const d = today();
      const part = dayPart(new Date().getHours(), st.settings.eveningFrom);
      const key = `${d}:${part}`;
      if (shown.has(key) || !needsPopup(st.journal[d], part, st.settings.checkinPopup)) return;
      shown.add(key);
      router.push('/checkin');
    };
    const first = setTimeout(check, 1500);
    let again: ReturnType<typeof setTimeout> | undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { clearTimeout(again); again = setTimeout(check, 1000); }
    });
    return () => { clearTimeout(first); clearTimeout(again); sub.remove(); };
  }, []);
}
