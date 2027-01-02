// Per-weight imports, so only these seven font files ship (the package index pulls in every weight).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_400Regular_Italic } from '@expo-google-fonts/newsreader/400Regular_Italic';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { useFonts } from 'expo-font';
import { EBGaramond_600SemiBold } from '@expo-google-fonts/eb-garamond/600SemiBold';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Appearance, AppState, ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startClock } from '@/lib/clock';
import { configureNotifications } from '@/lib/notifications';
import { startOta } from '@/lib/ota';
import { appleSheet, appleSheets } from '@/components/AppleSheet';
import { CoinRain, EggNote, EggWatcher } from '@/components/Eggs';
import { motionNote } from '@/components/Motion';
import { SimTour } from '@/components/SimTour';
import { Shortcuts } from '@/components/Shortcuts';
import { ReminderNote } from '@/components/ReminderNote';
import { UpdatedNote } from '@/components/UpdatedNote';
import { LockGate } from '@/components/LockGate';
import { registerServiceWorker, setThemeColor } from '@/lib/pwa';
import { fixTelosEscapes, keepRepeats, keepTimeZone, startRepeats, useStore } from '@/lib/store';
import { startReminders, startReminderTaps } from '@/lib/reminderSync';
import { startSync } from '@/lib/sync';
import { startWidgets } from '@/lib/widgets';
import { type, useEvening, useTheme } from '@/theme';

configureNotifications();
startClock();
registerServiceWorker();
startOta();

/** The longest Buddy waits for his fonts before opening without them. */
const FONT_WAIT_MS = 4000;

export default function RootLayout() {
  const t = useTheme();
  const hydrated = useStore((s) => s.hydrated);
  const [fontsLoaded, fontError] = useFonts({
    Newsreader_400Regular, Newsreader_400Regular_Italic, Newsreader_500Medium,
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
    EBGaramond_600SemiBold,
  });
  // Fonts normally take a blink. If they never answer, Buddy opens in the phone's own font instead of spinning for ever
  // (v1.65.0, after the simulator check was found stuck on the spinner).
  const [enough, setEnough] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setEnough(true), FONT_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  // Simulator check only: open anyway if the saved data never loads, so there are pictures; the check fails on this line.
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_SIM_CHECK !== '1' || hydrated) return;
    const id = setTimeout(() => { motionNote('DATA NEVER LOADED, opened without it'); useStore.setState({ hydrated: true }); }, 20_000);
    return () => clearTimeout(id);
  }, [hydrated]);
  const ready = hydrated && (fontsLoaded || !!fontError || enough);
  const path = usePathname();
  // Pop-ups: Apple's own sheets on the iPhone, glass ones elsewhere. The + menu keeps growing out of its button.
  const popup = appleSheets ? appleSheet(t) : sheet;
  const popupHalf = appleSheets ? appleSheet(t, [0.6, 1]) : sheet;

  // iPhone only: a line in the phone's log for each page, so the simulator check can see where Buddy is.
  useEffect(() => motionNote(`${ready ? 'ready' : 'loading'} at ${path} (data ${hydrated ? 'in' : 'waiting'}, fonts ${fontsLoaded ? 'in' : fontError ? 'failed' : 'waiting'})`),
    [ready, path, hydrated, fontsLoaded, fontError]);

  useEffect(() => {
    if (!hydrated) return;
    fixTelosEscapes();
    startWidgets();
    startRepeats();
    keepTimeZone();
    startReminders();
    const back = AppState.addEventListener('change', (st) => { if (st === 'active') { keepRepeats(); keepTimeZone(); } }); // a new day, a new country
    const stop = startSync();
    return () => { back.remove(); stop?.(); };
  }, [hydrated]);

  // A tapped reminder opens its task or page (v1.44.0); once the screens are up, so a tap that started Buddy works too.
  useEffect(() => (ready ? startReminderTaps() : undefined), [ready]);

  // iPhone: what iOS draws itself (the clock, its tab bar, the keyboard) follows Buddy's light or dark too, also when
  // evening mode darkens Buddy on a phone that is still set to light.
  const evening = useEvening();
  const appearance = useStore((s) => s.settings.appearance ?? 'system');
  useEffect(() => {
    if (Platform.OS === 'ios') Appearance.setColorScheme(evening ? 'dark' : appearance === 'system' ? 'unspecified' : appearance);
  }, [evening, appearance]);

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
        <Stack screenOptions={{
          headerShown: false, contentStyle: { backgroundColor: t.ground },
          // iPhone: the clock's colour comes from the page (iOS ignores <StatusBar> there; seen in the simulator, v1.68.0).
          ...(Platform.OS === 'ios' ? { statusBarStyle: t.dark ? 'light' as const : 'dark' as const } : null),
        }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="review" />
          <Stack.Screen name="entry" />
          <Stack.Screen name="insights" />
          <Stack.Screen name="recap" />
          <Stack.Screen name="interview" />
          <Stack.Screen name="reset" />
          <Stack.Screen name="people" />
          <Stack.Screen name="person" />
          <Stack.Screen name="drift" />
          <Stack.Screen name="drift-item" />
          <Stack.Screen name="renewals" />
          <Stack.Screen name="asset" />
          <Stack.Screen name="files" />
          <Stack.Screen name="file" />
          <Stack.Screen name="decisions" />
          <Stack.Screen name="decision" />
          <Stack.Screen name="memory" />
          <Stack.Screen name="wardrobe" />
          <Stack.Screen name="oauth/consent" />
          <Stack.Screen name="money" />
          <Stack.Screen name="money-analytics" />
          <Stack.Screen name="money-liquid" />
          <Stack.Screen name="money-asset" />
          <Stack.Screen name="money-card" />
          <Stack.Screen name="money-why" />
          <Stack.Screen name="trips" />
          <Stack.Screen name="trip" />
          <Stack.Screen name="letters" />
          <Stack.Screen name="experiments" />
          <Stack.Screen name="gear" />
          <Stack.Screen name="routines" />
          <Stack.Screen name="routine" />
          <Stack.Screen name="missions" />
          <Stack.Screen name="bets" />
          <Stack.Screen name="museum" />
          <Stack.Screen name="time-machine" />
          <Stack.Screen name="routine-run" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="graveyard" />
          <Stack.Screen name="time" />
          <Stack.Screen name="plan" />
          <Stack.Screen name="habits" />
          <Stack.Screen name="notes" />
          <Stack.Screen name="note" />
          <Stack.Screen name="read" />
          <Stack.Screen name="focus" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="checkin" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="task" options={popup} />
          <Stack.Screen name="capture" options={popup} />
          <Stack.Screen name="note-options" options={popup} />
          <Stack.Screen name="add" options={sheet} />
          <Stack.Screen name="buddy" options={popup} />
          <Stack.Screen name="block" options={popup} />
          <Stack.Screen name="spend" options={popup} />
          <Stack.Screen name="split" options={popup} />
          <Stack.Screen name="spare" options={popupHalf} />
          <Stack.Screen name="dump" options={popup} />
          <Stack.Screen name="snap" options={popup} />
          <Stack.Screen name="funeral" options={popup} />
          <Stack.Screen name="money-pot" options={popup} />
          <Stack.Screen name="money-budget" options={popup} />
          <Stack.Screen name="shortcuts" options={popup} />
          <Stack.Screen name="search" options={searchSheet} />
        </Stack>
      ) : null}
      {ready ? <UpdatedNote /> : null}
      {ready ? <ReminderNote /> : null}
      {ready ? <EggWatcher /> : null}
      {ready ? <EggNote /> : null}
      {ready ? <CoinRain /> : null}
      {ready ? <Shortcuts /> : null}
      {ready ? <LockGate /> : null}
      {ready && process.env.EXPO_PUBLIC_SIM_CHECK === '1' ? <SimTour /> : null}
      {ready ? null : (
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
/** Search draws its own fade (page first, then the card), so the screen itself doesn't fade on top of it (v1.34.1). */
const searchSheet = { ...sheet, animation: 'none' as const };

/**
 * If a screen ever throws, show a way out instead of a blank page (Expo Router renders this in place of the layout).
 * On the web a full reload also picks up the newest version.
 */
export function ErrorBoundary({ retry }: { error: Error; retry: () => Promise<void> }) {
  const t = useTheme();
  const reload = () => {
    if (Platform.OS === 'web' && typeof location !== 'undefined') location.reload();
    else void retry();
  };
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: t.ground }}>
      <Text style={[type.title, { color: t.ink, textAlign: 'center' }]}>Something went wrong.</Text>
      <Text style={[type.small, { color: t.mute, textAlign: 'center' }]}>Your data is safe. Reloading usually fixes it.</Text>
      <Pressable onPress={reload} accessibilityRole="button" accessibilityLabel="Reload"
        style={{ backgroundColor: t.ink, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 12 }}>
        <Text style={[type.bodyMedium, { color: t.onInk }]}>Reload</Text>
      </Pressable>
    </View>
  );
}
