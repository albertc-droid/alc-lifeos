import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { create } from 'zustand';

/**
 * Over-the-air updates for the phone apps (v1.11.0): most new versions arrive by themselves, without Sideloadly or a
 * new APK. Served by our own website (Vercel builds them with scripts/build-ota.mjs; no Expo account or service). Like the website: when the app comes back to the front it checks for a new version and
 * downloads it quietly; it switches to it on a later return after 10+ minutes away (never under the user's fingers,
 * never on quick app-hopping), and the "Buddy was updated" note (UpdatedNote) says what changed.
 * Only changes to native parts (a new phone module) still need a new install; the runtime version (fingerprint)
 * keeps those updates away from builds that can't run them.
 */
export const otaSupported = Platform.OS !== 'web' && Updates.isEnabled;

type Status = 'idle' | 'checking' | 'downloading' | 'ready' | 'current' | 'error';
export const useOta = create<{ status: Status; checkedAt: number | null }>(() => ({ status: 'idle', checkedAt: null }));

let started = false;
let busy = false;
/** Switch to a downloaded version only after a real break, so quick app-hopping never blinks or loses your place. */
export const AWAY_BEFORE_SWITCH_MS = 10 * 60 * 1000;
let leftAt: number | null = null;

export async function checkForUpdate(): Promise<void> {
  if (!otaSupported || busy) return;
  busy = true;
  try {
    useOta.setState({ status: 'checking' });
    const r = await Updates.checkForUpdateAsync();
    if (r.isAvailable) {
      useOta.setState({ status: 'downloading' });
      const f = await Updates.fetchUpdateAsync();
      useOta.setState({ status: f.isNew ? 'ready' : 'current', checkedAt: Date.now() });
    } else {
      useOta.setState({ status: 'current', checkedAt: Date.now() });
    }
  } catch {
    useOta.setState({ status: 'error', checkedAt: Date.now() });
  } finally {
    busy = false;
  }
}

/** Apply a downloaded update now (Settings button, or on the next return to the app). */
export const applyUpdate = () => Updates.reloadAsync().catch(() => {});

export function startOta() {
  if (!otaSupported || started) return;
  started = true;
  // The library already checks once on launch; this covers the days the app stays open in the background.
  AppState.addEventListener('change', (s) => {
    if (s !== 'active') { leftAt ??= Date.now(); return; }
    const away = leftAt === null ? 0 : Date.now() - leftAt;
    leftAt = null;
    if (useOta.getState().status === 'ready') {
      if (away >= AWAY_BEFORE_SWITCH_MS) void applyUpdate();
    } else void checkForUpdate();
  });
  void checkForUpdate();
}

/** "Version 1.11.0 · update 3f2a1c, 2 Dec" for Settings. */
export function otaLabel(): string | null {
  if (!otaSupported) return null;
  if (Updates.isEmbeddedLaunch || !Updates.updateId) return 'Running the installed build';
  const when = Updates.createdAt ? Updates.createdAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  return `Update ${Updates.updateId.slice(0, 6)}${when ? `, ${when}` : ''}`;
}
