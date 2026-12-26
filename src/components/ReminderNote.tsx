import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReminderNote, type ReminderNoteText } from '@/lib/reminderSync';
import { type, useTheme } from '@/theme';
import { Glass } from './Glass';
import { Btn } from './ui';

const native = Platform.OS !== 'web';

/**
 * What a notification's Done or Snooze just did (v1.48.0): the button opens Buddy, so the first thing to see is that it worked,
 * with Undo. Slides in at the top like the "Buddy was updated" note and leaves by itself.
 */
export function ReminderNote() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const note = useReminderNote((s) => s.note);
  const [shown, setShown] = useState<ReminderNoteText | null>(null);
  const y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!note) return;
    setShown(note);
    y.setValue(0);
    Animated.spring(y, { toValue: 1, speed: 14, bounciness: 4, useNativeDriver: native }).start();
    const id = setTimeout(() => hide(), 6000);
    return () => clearTimeout(id);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps
  const hide = () => Animated.timing(y, { toValue: 0, duration: 240, easing: Easing.in(Easing.cubic), useNativeDriver: native }).start(() => { setShown(null); useReminderNote.setState({ note: null }); });

  if (!shown) return null;
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, alignItems: 'center',
      opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>
      <View accessibilityLiveRegion="polite" style={{ maxWidth: 460, width: '100%' }}>
        <Glass radius={18} strong style={{ paddingLeft: 16, paddingRight: 8, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name={shown.icon} size={20} color={t.ember} />
          <View style={{ flex: 1 }}>
            <Text style={[type.smallSemi, { color: t.ink }]} numberOfLines={2}>{shown.title}</Text>
            {shown.sub ? <Text style={[type.small, { color: t.ink2 }]} numberOfLines={2}>{shown.sub}</Text> : null}
          </View>
          {shown.undo ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={() => { shown.undo?.(); hide(); }} />
            : <Btn small kind="quiet" label="OK" onPress={hide} />}
        </Glass>
      </View>
    </Animated.View>
  );
}
