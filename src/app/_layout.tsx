// Per-weight imports, so only these seven font files ship (the package index pulls in every weight).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_400Regular_Italic } from '@expo-google-fonts/newsreader/400Regular_Italic';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startClock } from '@/lib/clock';
import { configureNotifications } from '@/lib/notifications';
import { registerServiceWorker, setThemeColor } from '@/lib/pwa';
import { useStore } from '@/lib/store';
import { startSync } from '@/lib/sync';
import { useTheme } from '@/theme';

configureNotifications();
startClock();
registerServiceWorker();

export default function RootLayout() {
  const t = useTheme();
  const hydrated = useStore((s) => s.hydrated);
  const [fontsLoaded, fontError] = useFonts({
    Newsreader_400Regular, Newsreader_400Regular_Italic, Newsreader_500Medium,
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  const ready = hydrated && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (!hydrated) return;
    return startSync();
  }, [hydrated]);

  // Keep the page behind the app (overscroll, sheet backdrops) on the active ground colour.
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.body.style.backgroundColor = t.ground;
      document.documentElement.style.colorScheme = t.dark ? 'dark' : 'light';
      setThemeColor(t.ground);
    }
  }, [t]);

  return (
    <SafeAreaProvider>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      {ready ? (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.ground } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="review" />
          <Stack.Screen name="entry" />
          <Stack.Screen name="task" options={sheet} />
          <Stack.Screen name="capture" options={sheet} />
        </Stack>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.ground }}>
          <ActivityIndicator color={t.mute} />
        </View>
      )}
    </SafeAreaProvider>
  );
}

const sheet = {
  presentation: 'transparentModal' as const,
  animation: 'fade' as const,
  contentStyle: { backgroundColor: 'transparent' },
};
