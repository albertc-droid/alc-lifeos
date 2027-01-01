import { router } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type, useTheme, useWide } from '@/theme';
import { appleSheets, AppleSheetFrame } from './AppleSheet';
import { Glass } from './Glass';
import { RemoveX, T } from './ui';

export const closeSheet = (fallback: '/' | '/tasks' | '/time' = '/') => (router.canGoBack() ? router.back() : router.replace(fallback));

/**
 * Glass sheet over a dimmed page (route presented as a transparent modal).
 * Phones: bottom sheet. Wide screens: centred dialog.
 * iPhone (v1.65.0 two, v1.68.0 all): Apple's own sheet instead; the route's options come from `sheetOptions` in the root
 * layout. So a sheet is always a route, never drawn inside a React Native Modal.
 * `unsaved`: a pull down springs back rather than losing what was typed.
 */
export function Sheet({ title, children, footer, unsaved, onClose = () => closeSheet() }: {
  title: string; children: ReactNode; footer?: ReactNode; onClose?: () => void; unsaved?: boolean;
}) {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();

  // Escape closes the sheet on the web (keyboard users, desktop). Listens once: leaving a text box on the same press can
  // redraw the sheet, and a listener swapped at that moment missed the key (v1.68.2).
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') shut.current(); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  if (appleSheets) {
    return (
      <AppleSheetFrame hold={unsaved}>
        <View collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 22, paddingRight: 10, paddingTop: 18, paddingBottom: 4 }}>
          <T v="title" style={[type.title, { flex: 1 }]} accessibilityRole="header">{title}</T>
          <RemoveX label="Close" onPress={onClose} />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 22, paddingTop: 12, gap: 18 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingHorizontal: 22, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1, borderTopColor: t.line }}>{footer}</View> : null}
      </AppleSheetFrame>
    );
  }

  return (
    // 'padding' on Android too: with edge-to-edge (RN 0.8x) the window no longer resizes for the keyboard,
    // so without it the sheet sat behind the keyboard (seen on a real phone, 2026-11-30).
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <View style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end', alignItems: 'center', padding: wide ? 24 : 8, paddingBottom: wide ? 24 : Math.max(insets.bottom, 8) }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.backdrop }} />
        <Glass strong radius={28} style={{ width: '100%', maxWidth: 560, maxHeight: wide ? '86%' : '92%', overflow: 'hidden' }}>
          <View accessibilityViewIsModal style={{ flexShrink: 1 }}>
            {!wide ? <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: t.field, marginTop: 8 }} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 22, paddingRight: 10, paddingTop: wide ? 16 : 8 }}>
              <T v="title" style={[type.title, { flex: 1 }]} accessibilityRole="header">{title}</T>
              <RemoveX label="Close" onPress={onClose} />
            </View>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 22, paddingTop: 12, gap: 18 }} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
            {footer ? <View style={{ paddingHorizontal: 22, paddingTop: 12, paddingBottom: 18, borderTopWidth: 1, borderTopColor: t.line }}>{footer}</View> : null}
          </View>
        </Glass>
      </View>
    </KeyboardAvoidingView>
  );
}
