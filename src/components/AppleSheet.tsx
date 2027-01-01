import { useNavigation, useRoute } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, Platform, View, type KeyboardEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { holdKeyboardBar } from '@/lib/keyboard';
import { keyboardRoom } from '@/lib/sheetRoom';
import type { Theme } from '@/theme';

/**
 * Apple's own sheets on the iPhone (v1.65.0). iOS slides the sheet up, lets it follow the finger and closes it with a
 * flick, all in the system, so nothing busy in the app can hold a frame up. Android, iPad and the website keep the
 * glass sheets (transparent modals that fade in).
 *
 * A screen that uses it needs both: `appleSheet(t)` as its options in the root layout, and `<AppleSheetFrame>` around
 * what it draws (`<Sheet>` does that).
 */
export const appleSheets = Platform.OS === 'ios' && !Platform.isPad;

/** `heights`: where it can rest, as parts of the full height. A short one without typing can start lower and be pulled up. */
export const appleSheet = (t: Theme, heights: number[] = [1]) => ({
  presentation: 'formSheet' as const,
  sheetAllowedDetents: heights,
  sheetGrabberVisible: true,
  // Solid, not see-through: search's clear glass card was hard to read over a page (v1.33.1).
  contentStyle: { backgroundColor: t.glass.solid },
});

/**
 * Fills the sheet and keeps its bottom row above the keyboard and the home bar.
 *
 * - One plain View around everything, never flattened, starting with an empty one. react-native-screens looks down the
 *   first views for a scroll view and stretches it over the whole sheet, under the header and footer; the empty view is
 *   where its search ends. (The header can't be: a zIndex moves it behind the scroll view in iOS's order.)
 * - The keyboard's height is the room needed, because the sheet always reaches the bottom of the screen.
 *   (KeyboardAvoidingView can't tell how far down the screen a sheet starts, so it leaves too little.)
 * - `hold`: something typed isn't saved yet, so a pull down springs back instead of throwing it away.
 */
export function AppleSheetFrame({ children, hold = false }: { children: ReactNode; hold?: boolean }) {
  const insets = useSafeAreaInsets();
  const nav = useNavigation();
  // Opened by a link with nothing under it (a widget, a reminder on a closed app): iOS shows it as a full page instead.
  // Asked by route, not by position: while a screen is just being pushed, the navigator still answers with the page before.
  const route = useRoute();
  const [page] = useState(() => nav.getState()?.routes[0]?.key === route.key);
  const [room, setRoom] = useState(0);

  useEffect(() => {
    const move = (e: KeyboardEvent) => {
      Keyboard.scheduleLayoutAnimation(e); // the same curve and time as the keyboard itself
      setRoom(keyboardRoom(e.endCoordinates.screenY, Dimensions.get('screen').height));
    };
    const show = Keyboard.addListener('keyboardWillChangeFrame', move);
    const hide = Keyboard.addListener('keyboardWillHide', (e) => { Keyboard.scheduleLayoutAnimation(e); setRoom(0); });
    // The floating buttons under the sheet stay put: taking them apart as the keyboard comes would cost frames (v1.35.8).
    const release = holdKeyboardBar();
    return () => { show.remove(); hide.remove(); release(); };
  }, []);

  useEffect(() => { nav.setOptions({ gestureEnabled: !hold } as object); }, [nav, hold]);

  return (
    <View collapsable={false} style={{ flex: 1, paddingTop: page ? insets.top : 0, paddingBottom: room || Math.max(insets.bottom - 8, 0) }}>
      <View collapsable={false} style={{ height: 0 }} />
      {page ? null : <StatusBar style="light" />}
      {children}
    </View>
  );
}
