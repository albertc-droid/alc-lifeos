// Files in Google Drive (v1.47.0): whether this account has Drive connected, connecting and disconnecting (through the
// "drive" Edge Function), and the short-lived key for talking to Google. Remembered on the device for offline use.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { Linking, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DriveError, driveClient, UPLOAD_GEN } from './drive';
import { supabase } from './supabase';

interface DriveState {
  /** Whose answer this is, so another account on the same device starts fresh */
  userId: string | null;
  /** The server has Google's details; false = don't offer it */
  configured: boolean;
  connected: boolean;
  email: string | null;
  needsReconnect: boolean;
  used: number | null;
  limit: number | null;
  checkedAt: number;
  /** Deleted records whose Drive file is already in Drive's bin */
  binned: Record<string, true>;
}

const empty: DriveState = { userId: null, configured: false, connected: false, email: null, needsReconnect: false, used: null, limit: null, checkedAt: 0, binned: {} };

export const useDrive = create<DriveState>()(
  persist((): DriveState => empty, { name: 'lifeos-drive-v1', storage: createJSONStorage(() => AsyncStorage) }),
);

let key: { userId: string; token: string; until: number } | null = null;

async function userId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

async function ask<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new DriveError('offline');
  const { data, error } = await supabase.functions.invoke('drive', { body: { action, app: UPLOAD_GEN, ...extra } });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null) as { error?: string; message?: string } | null;
    if (body?.error === 'reconnect') { useDrive.setState({ needsReconnect: true }); throw new DriveError('reconnect'); }
    if (body?.error === 'not_connected') { useDrive.setState({ connected: false }); throw new DriveError('not_connected'); }
    throw new DriveError('other', body?.message || undefined);
  }
  throw new DriveError('offline');
}

/** A key for Google, good for about an hour. */
export async function driveToken(): Promise<string> {
  const u = await userId();
  if (!u) throw new DriveError('not_connected', 'Sign in under Settings to open your files.');
  if (key && key.userId === u && key.until > Date.now()) return key.token;
  const t = await ask<{ access_token: string; expires_in: number }>('token');
  key = { userId: u, token: t.access_token, until: Date.now() + Math.max(60, t.expires_in - 120) * 1000 };
  useDrive.setState({ needsReconnect: false });
  return key.token;
}

export const drive = driveClient(driveToken);

/**
 * Whether Drive is connected, asked again when the last answer is older than `maxAge`. When the server can't be
 * reached the last answer stands.
 */
export async function driveNow(maxAge = 60_000): Promise<DriveState> {
  const u = await userId();
  if (!u) return { ...useDrive.getState(), connected: false, configured: false };
  if (useDrive.getState().userId !== u) { key = null; useDrive.setState({ ...empty, userId: u }); }
  if (Date.now() - useDrive.getState().checkedAt < maxAge) return useDrive.getState();
  try {
    const s = await ask<{ configured: boolean; connected: boolean; email: string | null }>('status');
    if (!s.connected) key = null;
    useDrive.setState({ configured: !!s.configured, connected: !!s.connected, email: s.email ?? null, checkedAt: Date.now(), ...(s.connected ? {} : { needsReconnect: false, used: null, limit: null }) });
  } catch { /* offline, or the function isn't there: keep what's known */ }
  return useDrive.getState();
}

/** Ask again now, and read how full the Google account is. */
export async function refreshDrive(): Promise<void> {
  const s = await driveNow(0);
  if (!s.connected) return;
  try {
    const space = await drive.space();
    useDrive.setState({ ...space, needsReconnect: false });
  } catch { /* the meter just stays as it was */ }
}

/** Send the user to Google's sign-in page. Returns a sentence when it can't. */
export async function connectDrive(): Promise<string | null> {
  try {
    const { url } = await ask<{ url: string }>('connect', { from: Platform.OS === 'web' ? 'web' : 'phone' });
    key = null;
    // The website leaves and comes back (a new tab would be blocked after the wait); phones use the browser.
    if (Platform.OS === 'web') window.location.assign(url);
    else await Linking.openURL(url);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Couldn\'t start Google\'s sign-in.';
  }
}

export async function disconnectDrive(): Promise<string | null> {
  try {
    await ask('disconnect');
    key = null;
    useDrive.setState({ connected: false, email: null, needsReconnect: false, used: null, limit: null });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Couldn\'t disconnect. Try again.';
  }
}
