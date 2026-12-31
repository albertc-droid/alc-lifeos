import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Modal, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { BuddyFace } from '@/components/Buddy';
import { motionNote } from '@/components/Motion';
import { Btn, T } from '@/components/ui';
import { lockSupported, unlock, type Unlock } from '@/lib/deviceLock';
import { answered, appMoved, asked, checkBusy, checkEnded, checkShowing, checkStarted, startGate, useLock, type Gate } from '@/lib/lock';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/** The iPhone simulator check runs with the lock on, so the new native part is really opened before it reaches a phone. */
const SIM = process.env.EXPO_PUBLIC_SIM_CHECK === '1';

/** Every Face ID / fingerprint check goes through here, so the lock screen knows the system's sheet is up. */
export async function checkOwner(why: string): Promise<Unlock> {
  checkStarted();
  try { return await unlock(why); } finally { checkEnded(Date.now()); }
}

/**
 * The lock screen (v1.62.0). Drawn over everything, sheets included, when Buddy starts and when it comes back after being
 * away. While Buddy isn't in front it's covered too, so the app switcher shows a blank card, not the journal.
 */
export function LockGate() {
  const on = useStore((s) => lockSupported && (SIM || !!s.settings.lockOn));
  // The simulator's Face ID never answers, so there the cover goes after 20 s and the pictures show the screens behind it.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!SIM) return;
    const id = setTimeout(() => setSeen(true), 20_000);
    return () => clearTimeout(id);
  }, []);
  return on && !seen ? <Cover /> : null;
}

/** Mounted only while the lock is switched on. */
function Cover() {
  const t = useTheme();
  // Locked from the first frame on a fresh start; not when the switch was just turned on (that took a face or finger).
  const [first] = useState(() => startGate(!justTurnedOn()));
  const gate = useRef<Gate>(first);
  const [shown, setShown] = useState(first);
  const set = (next: Gate) => {
    gate.current = next;
    useLock.setState({ locked: next.locked });
    setShown(next);
  };

  const ask = async () => {
    if (checkBusy()) return;
    set(asked(gate.current));
    const r = await checkOwner('Unlock Buddy');
    if (SIM) motionNote(`lock check: ${r}`);
    set(answered(gate.current, r));
  };
  const askIfOwed = () => { if (gate.current.locked && gate.current.owed && AppState.currentState === 'active') void ask(); };

  useEffect(() => {
    useLock.setState({ locked: gate.current.locked });
    askIfOwed();
    const sub = AppState.addEventListener('change', (state) => {
      const after = useStore.getState().settings.lockAfter ?? 0;
      set(appMoved(gate.current, state, Date.now(), after, checkShowing(Date.now())));
      askIfOwed();
    });
    return () => { sub.remove(); useLock.setState({ locked: false }); };
  }, []);

  // No keyboard over the lock screen. A screen that opens behind it (a tapped reminder's task) can ask for one, and its
  // word suggestions would give away what's written there (seen in the simulator check, v1.65.0).
  useEffect(() => {
    if (!shown.locked) return;
    Keyboard.dismiss();
    const subs = (['keyboardWillShow', 'keyboardDidShow'] as const).map((e) => Keyboard.addListener(e, () => Keyboard.dismiss()));
    return () => subs.forEach((s) => s.remove());
  }, [shown.locked]);

  if (!shown.locked && !shown.away) return null;
  const body = (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: t.ground, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }]} accessibilityViewIsModal>
      <BuddyFace size={72} />
      {shown.locked ? (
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
