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

// ---------- the system's own sheet ----------
// Face ID and the fingerprint sheet make the app "step back" for a moment, and the news can arrive just after the sheet
// has closed. None of that is the person leaving, so it's ignored while a check is up and briefly after.
const SETTLE_MS = 800;
let busy = false;
let doneAt = -Infinity;
export function checkStarted() { busy = true; }
export function checkEnded(now: number) { busy = false; doneAt = now; }
export const checkBusy = () => busy;
export const checkShowing = (now: number) => busy || now - doneAt < SETTLE_MS;

// ---------- the lock screen ----------
export interface Gate {
  locked: boolean;
  /** Not in front: covered, so the app switcher shows nothing */
  away: boolean;
  /** When the person left (ms); null = they haven't */
  leftAt: number | null;
  /** Face ID should come up by itself the next time Buddy is in front. Only once per arrival, never after a Cancel. */
  owed: boolean;
}

export const startGate = (locked: boolean): Gate => ({ locked, away: false, leftAt: null, owed: locked });

/** The phone said Buddy is 'active', 'inactive' or 'background'. `checking`: the system's sheet is (or was just) up. */
export function appMoved(g: Gate, state: string, now: number, afterMins: number, checking: boolean): Gate {
  if (state === 'active') {
    const again = shouldLock(true, g.leftAt, now, afterMins);
    return { locked: g.locked || again, away: false, leftAt: null, owed: g.owed || (again && !g.locked) };
  }
  if (checking) return g;
  if (state !== 'background') return { ...g, away: true };
  return { ...g, away: true, leftAt: g.leftAt ?? now, owed: g.owed || g.locked };
}

/** Face ID is being asked: it isn't owed any more. */
export const asked = (g: Gate): Gate => ({ ...g, owed: false });

/** What came back. Anything but a clear yes (or nothing to check against) leaves the lock as it was, with its button. */
export const answered = (g: Gate, result: 'ok' | 'no' | 'open'): Gate => (result === 'no' ? g : startGate(false));

/** Whether the lock screen is up, so nothing behind it (the mic) starts by itself. */
export const useLock = create<{ locked: boolean }>(() => ({ locked: false }));
