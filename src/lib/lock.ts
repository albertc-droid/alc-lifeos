// The app lock (v1.62.0): Buddy asks for Face ID, a fingerprint or the phone's passcode. Phones only; the switch is this
// device's own. The rules are pure, so Node can test them.
import { create } from 'zustand';

/** How long Buddy can be away before it asks again. */
export const LOCK_AFTER = [
  { mins: 0, label: 'Straight away' },
  { mins: 1, label: 'After 1 minute' },
  { mins: 5, label: 'After 5 minutes' },
] as const;

/** Coming back: lock again? `leftAt` null = it never left. A clock that went backwards locks, to be safe. */
export function shouldLock(on: boolean, leftAt: number | null, now: number, afterMins: number): boolean {
  if (!on || leftAt === null) return false;
  const away = now - leftAt;
  return away < 0 || away >= afterMins * 60_000;
}

/**
 * What a failed try means. `open`: the phone has nothing to check against (no passcode, no face or finger), so Buddy lets
 * them in rather than locking them out of their own app for good. `stay`: still locked, try again.
 */
export const afterFail = (error: string): 'open' | 'stay' =>
  error === 'not_enrolled' || error === 'passcode_not_set' || error === 'not_available' ? 'open' : 'stay';

/** Whether the lock screen is up, so nothing behind it (the mic) starts by itself. */
export const useLock = create<{ locked: boolean }>(() => ({ locked: false }));
