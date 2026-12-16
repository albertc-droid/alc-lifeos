import { NativeTabs } from 'expo-router/native-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardOpen } from '@/lib/keyboard';
import { font, useEvening, useTheme } from '@/theme';
import { BuddyButton } from './Buddy';
import { Glass } from './Glass';
import { openAdd, openBuddy, SearchButton, TABS, talkToBuddy } from './NavBar';

/** SF Symbols for each tab (outline / filled when selected). */
const SF: Record<string, { default: string; selected: string }> = {
  index: { default: 'sun.max', selected: 'sun.max.fill' },
  tasks: { default: 'checkmark.square', selected: 'checkmark.square.fill' },
  goals: { default: 'flag', selected: 'flag.fill' },
  hub: { default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' },
  journal: { default: 'book', selected: 'book.fill' },
};
const MOON = { default: 'moon', selected: 'moon.fill' };

/**
 * iPhone (iOS 26+, v1.18.1): Apple's own tab bar, the one WhatsApp uses, so the selection is real Liquid Glass:
 * press and drag along it and the glass lens bends the icons under it, then settles where you let go.
 * Buddy and the + float above it on the right. Screens keep their own spacing (automatic insets off).
 */
export function AppleTabs() {
  const t = useTheme();
  const evening = useEvening();
  return (
    <>
      <NativeTabs
        tintColor={t.ink}
        iconColor={{ default: t.ink2, selected: t.ink }}
        labelStyle={{ default: { fontFamily: font.sansMedium, fontSize: 10, color: t.ink2 }, selected: { fontFamily: font.sansSemi, fontSize: 10, color: t.ink } }}
      >
        {TABS.map((tab) => (
          <NativeTabs.Trigger key={tab.name} name={tab.name} disableAutomaticContentInsets contentStyle={{ backgroundColor: t.ground }}>
            <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon sf={(tab.name === 'index' && evening ? MOON : SF[tab.name]) as never} />
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
      <FloatingButtons />
    </>
  );
}

/** Search, then Buddy, above the +, floating over the right edge just above Apple's bar. Hidden while typing. */
function FloatingButtons() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  if (keyboardOpen) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: insets.bottom + 78, alignItems: 'center', gap: 12 }}>
      <SearchButton size={48} />
      <BuddyButton onPress={openBuddy} onLongPress={talkToBuddy} size={48} />
      <Pressable onPress={openAdd} accessibilityRole="button" accessibilityLabel="Add something">
        <Glass radius={26} interactive style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={24} color={t.ink} />
        </Glass>
      </Pressable>
    </View>
  );
}
