import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RELEASE } from '@/lib/release';
import { useReminderNote } from '@/lib/reminderSync';
import { useStore } from '@/lib/store';
import { APP_VERSION } from '@/lib/version';
import { type, useTheme } from '@/theme';
import { Glass } from './Glass';

const native = Platform.OS !== 'web';

/**
 * "Buddy was updated" (v1.11.0): after the app opens in a newer version than this device last saw (an over-the-air
 * update, a new install, or a website update), a small glass note slides in at the top with the one-line release
 * note, then slides away after a few seconds. Tap to close. Nothing on a first install.
 */
export function UpdatedNote() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const last = useStore((s) => s.settings.lastSeenVersion);
  const setSettings = useStore((s) => s.setSettings);
  const [show, setShow] = useState(false);
  const other = useReminderNote((s) => !!s.note); // what a notification's button just did takes this spot (v1.48.0)
  const y = useRef(new Animated.Value(0)).current; // 0 hidden → 1 shown

  useEffect(() => {
    if (last === APP_VERSION) return;
    if (last) setShow(true); // first install: just remember the version
    setSettings({ lastSeenVersion: APP_VERSION });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hide = () => Animated.timing(y, { toValue: 0, duration: 260, easing: Easing.in(Easing.cubic), useNativeDriver: native }).start(() => setShow(false));
  useEffect(() => {
    if (!show) return;
    Animated.spring(y, { toValue: 1, speed: 12, bounciness: 4, useNativeDriver: native, delay: 600 }).start();
    const id = setTimeout(hide, 6500);
    return () => clearTimeout(id);
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show || other) return null;
  const note = RELEASE.version === APP_VERSION ? RELEASE.note : null;
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, alignItems: 'center',
      opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
      <Pressable onPress={hide} accessibilityRole="button" accessibilityLabel={`Buddy was updated to version ${APP_VERSION}. ${note ?? ''} Tap to close.`}
        accessibilityLiveRegion="polite" style={{ maxWidth: 460, width: '100%' }}>
        <Glass radius={18} strong style={{ paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="sparkles-outline" size={18} color={t.ember} />
          <View style={{ flex: 1 }}>
            <Text style={[type.smallSemi, { color: t.ink }]}>Buddy was updated to {APP_VERSION}</Text>
            {note ? <Text style={[type.small, { color: t.ink2 }]} numberOfLines={2}>{note}</Text> : null}
          </View>
          <Ionicons name="close" size={16} color={t.mute} />
        </Glass>
      </Pressable>
    </Animated.View>
  );
}
