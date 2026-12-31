import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Modal, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { BuddyFace } from '@/components/Buddy';
import { Btn, T } from '@/components/ui';
import { lockSupported, unlock } from '@/lib/deviceLock';
import { shouldLock, useLock } from '@/lib/lock';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/**
 * The lock screen (v1.62.0). Drawn over everything, sheets included, when Buddy starts and when it comes back after being
 * away. While Buddy isn't in front it's covered too, so the app switcher shows a blank card, not the journal.
 */
export function LockGate() {
  const on = useStore((s) => lockSupported && !!s.settings.lockOn);
  return on ? <Gate /> : null;
}

/** Mounted only while the lock is switched on. */
function Gate() {
  const t = useTheme();
  // Locked from the first frame on a fresh start; not when the switch was just turned on (that took a face or finger).
  const [locked, setLocked] = useState(() => !useLock.getState().locked && !justTurnedOn());
  const [away, setAway] = useState(false);
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);

  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    const r = await unlock('Unlock Buddy');
    asking.current = false;
    leftAt.current = null;
    setAway(false);
    if (r !== 'no') setLocked(false);
  };

  useEffect(() => { useLock.setState({ locked }); if (locked) Keyboard.dismiss(); }, [locked]);
  useEffect(() => () => useLock.setState({ locked: false }), []);

  // Ask by itself once each time the lock comes up with Buddy in front; after a Cancel it waits for the button.
  useEffect(() => { if (locked && AppState.currentState === 'active') void ask(); }, [locked]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      // The system's own Face ID sheet makes Buddy step back for a moment: that isn't leaving.
      if (asking.current) return;
      if (state === 'active') {
        const after = useStore.getState().settings.lockAfter ?? 0;
        const again = shouldLock(true, leftAt.current, Date.now(), after);
        setAway(false);
        leftAt.current = null;
        if (again) setLocked((was) => { if (was) void ask(); return true; });
        else if (useLock.getState().locked) void ask();
      } else {
        setAway(true);
        if (state === 'background') leftAt.current ??= Date.now();
      }
    });
    return () => sub.remove();
  }, []);

  if (!locked && !away) return null;
  const body = (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.ground, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }]} accessibilityViewIsModal>
      <BuddyFace size={72} />
      {locked ? (
        <>
          <T v="title" accessibilityRole="header">Buddy is locked.</T>
          <T v="small" c="mute">Nothing to see here, nosy.</T>
          <Btn label="Unlock" icon="lock-open-outline" onPress={() => void ask()} />
        </>
      ) : null}
    </View>
  );
  // iPhone: above native sheets too. Android: its own window.
  return Platform.OS === 'ios' ? <FullWindowOverlay>{body}</FullWindowOverlay>
    : <Modal visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>{body}</Modal>;
}

let turnedOnAt = 0;
/** Settings calls this as it switches the lock on, so it doesn't ask twice in a row. */
export const noteTurnedOn = () => { turnedOnAt = Date.now(); };
const justTurnedOn = () => Date.now() - turnedOnAt < 3000;
