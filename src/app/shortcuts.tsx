import { router } from 'expo-router';
import { Fragment } from 'react';
import { Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { isMac, Kbd, useShortcutsOn } from '@/components/Shortcuts';
import { Btn, Muted } from '@/components/ui';
import { GROUPS, keyLabel, PAGE_KEYS, PAGE_NAMES, SHORTCUTS } from '@/lib/shortcuts';
import { type, useTheme } from '@/theme';

/** The keyboard shortcuts list (v1.28.0): press ? anywhere on the website, or Keyboard shortcuts in the sidebar. */
export default function ShortcutsSheet() {
  const t = useTheme();
  const mac = isMac();
  const on = useShortcutsOn();
  return (
    <Sheet title="Keyboard shortcuts">
      {on ? null : (
        <View style={{ gap: 10 }}>
          <Muted>Shortcuts are switched off on this device, apart from {mac ? '⌘K' : 'Ctrl K'} for quick capture.</Muted>
          <Btn small kind="ghost" icon="settings-outline" label="Turn them on in Settings" onPress={() => router.replace('/settings')} />
        </View>
      )}
      {GROUPS.map((g) => (
        <View key={g} style={{ gap: 2 }} accessibilityRole="list" aria-label={g}>
          <Text accessibilityRole="header" style={[type.label, { color: t.mute, marginBottom: 6 }]}>{g}</Text>
          {SHORTCUTS.filter((s) => s.group === g).map((s, i, all) => (
            <View key={s.action} accessibilityRole="listitem"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 38,
                borderBottomWidth: i < all.length - 1 ? 1 : 0, borderBottomColor: t.line }}>
              <Text style={[type.small, { color: t.ink, flex: 1 }]}>{s.label}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {s.action === 'capture' ? (
                  <Fragment>
                    <Kbd label="C" />
                    <Text style={[type.meta, { color: t.mute }]}>or</Text>
                    <Kbd label={keyLabel('capture', mac)} />
                  </Fragment>
                ) : <Kbd label={keyLabel(s.action, mac)} />}
              </View>
            </View>
          ))}
        </View>
      ))}
      {Object.entries(PAGE_KEYS).map(([path, keys]) => (
        <View key={path} style={{ gap: 2 }} accessibilityRole="list" aria-label={PAGE_NAMES[path]}>
          <Text accessibilityRole="header" style={[type.label, { color: t.mute, marginBottom: 6 }]}>{PAGE_NAMES[path]}</Text>
          {keys.map((k, i) => (
            <View key={k.id} accessibilityRole="listitem"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 38,
                borderBottomWidth: i < keys.length - 1 ? 1 : 0, borderBottomColor: t.line }}>
              <Text style={[type.small, { color: t.ink, flex: 1 }]}>Show {k.label}</Text>
              <Kbd label={k.key.toUpperCase()} />
            </View>
          ))}
        </View>
      ))}
      <Muted>
        Hold {mac ? '⌘' : 'Ctrl'} for a moment to see each key on the part of the screen it opens, then let go and press the key. They work whenever you’re not typing in a box. Going back a page is your browser’s own: {mac ? '⌘[' : 'Alt ←'}.
      </Muted>
    </Sheet>
  );
}
