import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { NavBar, openCapture, TABS } from '@/components/NavBar';
import { useTheme, useWide } from '@/theme';

export default function TabsLayout() {
  const t = useTheme();
  const wide = useWide();

  // ⌘K / Ctrl+K opens quick capture on the web.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCapture(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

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
