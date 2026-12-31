// Phones: the system's own Face ID / fingerprint / passcode sheet. Buddy never sees the face, finger or code.
import * as LocalAuthentication from 'expo-local-authentication';
import { afterFail } from './lock';

export const lockSupported = true;
export type Unlock = 'ok' | 'no' | 'open';

export async function canLock(): Promise<boolean> {
  try { return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE; } catch { return false; }
}

export async function unlock(why: string): Promise<Unlock> {
  try {
    // The passcode stays available, so a wet finger or a mask never locks anyone out.
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: why, disableDeviceFallback: false, cancelLabel: 'Cancel' });
    if (r.success) return 'ok';
    return afterFail(r.error) === 'open' ? 'open' : 'no';
  } catch {
    // The check itself broke: keep the lock shut only if the phone really has something to check against.
    return (await canLock()) ? 'no' : 'open';
  }
}
