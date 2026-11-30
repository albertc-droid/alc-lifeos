import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { configureNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { startSync } from '@/lib/sync';
import { useTheme } from '@/theme';

configureNotifications();

export default function RootLayout() {
  const t = useTheme();
  const hydrated = useStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated) return;
    return startSync();
  }, [hydrated]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {hydrated ? (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: t.brand },
            headerTintColor: t.brandInk,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: t.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="task" options={{ presentation: 'modal', title: 'Task' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.brand }}>
          <ActivityIndicator color={t.brandInk} />
        </View>
      )}
    </SafeAreaProvider>
  );
}
