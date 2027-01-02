// Keeps the phone's screen on while a file is being sent: a phone that goes to sleep stops the upload. The native part
// (expo-keep-awake) is already inside every Expo app, so this needs no new package and no reinstall; if it isn't there,
// nothing happens.
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ activate(tag: string): Promise<unknown>; deactivate(tag: string): Promise<unknown> }>('ExpoKeepAwake');
const TAG = 'buddy-upload';

export function stayAwake(on: boolean, tag = TAG): void {
  try { void (on ? native?.activate(tag) : native?.deactivate(tag))?.catch(() => undefined); } catch { /* the screen may sleep */ }
}
