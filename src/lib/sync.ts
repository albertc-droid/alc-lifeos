// Two-way sync with Supabase: one generic `items` table, last-writer-wins per record.
//   push: every local record changed since `pushedAt`
//   pull: every server row whose `synced_at` is past our cursor (server clock, so device clock skew can't hide rows)
import { AppState } from 'react-native';
import { create } from 'zustand';
import { flushFileUploads } from './fileStore';
import { flushUploads } from './media';
import { supabase } from './supabase.ts';
import { useStore } from './store.ts';
import { COLLECTIONS, type Coll, type Entities } from './types.ts';

type Status = 'off' | 'signed-out' | 'idle' | 'syncing' | 'error';

export const useSyncStatus = create<{ status: Status; error: string | null; lastSync: number | null; email: string | null }>(
  () => ({ status: supabase ? 'signed-out' : 'off', error: null, lastSync: null, email: null }),
);

let running: Promise<void> | null = null;
let queued = false;

export function syncNow(): Promise<void> {
  if (running) { queued = true; return running; }
  running = doSync().finally(() => {
    running = null;
    if (queued) { queued = false; void syncNow(); }
  });
  return running;
}

async function doSync() {
  if (!supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { useSyncStatus.setState({ status: 'signed-out', email: null }); return; }
  useSyncStatus.setState({ status: 'syncing', email: session.user.email ?? null });

  try {
    const store = useStore.getState();
    const cutoff = Date.now();
    const since = store.settings.pushedAt;

    // Push collection by collection, so one the server doesn't accept yet (a new type whose migration hasn't
    // been run: check-constraint error 23514) can't block the rest. Its rows stay unpushed and go next time.
    const blocked: Coll[] = [];
    for (const c of COLLECTIONS) {
      const rows = Object.values(store[c] as Record<string, Entities[Coll]>)
        .filter((r) => r.updatedAt > since)
        .map((r) => ({
          user_id: session.user.id, collection: c, id: r.id, data: r, updated_at: r.updatedAt, deleted: !!r.deleted,
        }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase.from('items').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,collection,id' });
        if (error?.code === '23514') { blocked.push(c); break; }
        if (error) throw error;
      }
    }

    // An older version skips record types it doesn't know but still moves its place forward, so after an update with a new type
    // everything is fetched once more (v1.45.0). The newer edit still wins, so nothing here is overwritten.
    let cursor = store.settings.pulledColls === COLLECTIONS.length ? store.settings.pulledAt : null;
    for (;;) {
      let q = supabase.from('items').select('collection,data,synced_at').order('synced_at', { ascending: true }).limit(1000);
      if (cursor) q = q.gt('synced_at', cursor);
      const { data, error } = await q;
      if (error) throw error;
      if (!data?.length) break;
      useStore.getState().mergeRemote(data as { collection: Coll; data: Entities[Coll] }[]);
      cursor = data[data.length - 1].synced_at as string;
      if (data.length < 1000) break;
    }

    // Don't move the push cursor past rows the server refused, or they'd never be sent.
    useStore.getState().setSettings({ pushedAt: blocked.length ? since : cutoff, pulledAt: cursor, pulledColls: COLLECTIONS.length });
    if (blocked.length) {
      useSyncStatus.setState({
        status: 'error', lastSync: Date.now(),
        error: `Synced, except ${blocked.join(', ')}: the database needs an update first (run the latest file in supabase/migrations in Supabase → SQL Editor). They're safe on this device meanwhile.`,
      });
    } else {
      useSyncStatus.setState({ status: 'idle', error: null, lastSync: Date.now() });
    }
    // Photos and voice notes added offline or signed out go up now.
    void flushUploads();
    void flushFileUploads();
  } catch (e) {
    useSyncStatus.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

/** Call once from the root layout: syncs on start, on foreground, and a few seconds after edits. */
export function startSync(): () => void {
  if (!supabase) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => void syncNow(), 3000); };

  void syncNow();
  const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN') void syncNow();
    if (event === 'SIGNED_OUT') useSyncStatus.setState({ status: 'signed-out', email: null });
  });
  const appSub = AppState.addEventListener('change', (s) => { if (s === 'active') void syncNow(); });
  // Web / home-screen app: catch up as soon as the connection comes back.
  const online = () => void syncNow();
  const win = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
  win?.addEventListener('online', online);
  const unsubStore = useStore.subscribe((s, prev) => {
    if (COLLECTIONS.some((c) => s[c] !== prev[c])) soon();
  });

  return () => {
    if (timer) clearTimeout(timer);
    authSub.subscription.unsubscribe();
    appSub.remove();
    win?.removeEventListener('online', online);
    unsubStore();
  };
}

// ---------- email + password sign-in ----------
// Supabase's free tier no longer lets new projects edit auth emails (so no 6-digit codes without custom SMTP),
// so LifeOS uses email + password with "Confirm email" turned off — no email is ever sent.
async function afterSignIn() {
  // Force a full push + pull for this account.
  useStore.getState().setSettings({ pushedAt: 0, pulledAt: null });
  await syncNow();
}

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Sync is not configured');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await afterSignIn();
}

export async function createAccount(email: string, password: string) {
  if (!supabase) throw new Error('Sync is not configured');
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  if (!data.session) {
    throw new Error('Account created, but Supabase wants the email confirmed first. Turn off “Confirm email” in Authentication → Sign In / Providers → Email, then sign in.');
  }
  await afterSignIn();
}

export async function signOut() {
  await supabase?.auth.signOut();
  useStore.getState().setSettings({ pushedAt: 0, pulledAt: null });
}
