import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { create } from 'zustand';
import { pickFiles, pickPhotos, type Picked } from '@/lib/filePick';
import { addFiles, useFileError, useFileUploads, useSending } from '@/lib/fileStore';
import { countIn, fileLine, fmtSize, KIND_INFO, kindOfFile, sentText } from '@/lib/files';
import { fmtDay } from '@/lib/dates';
import { useStore } from '@/lib/store';
import type { FileItem, ID } from '@/lib/types';
import { useTheme } from '@/theme';
import { T } from './ui';

/** What the last upload did, for the line on the Files page (memory only). */
export const useUploadNote = create<{ busy: boolean; note: string | null }>(() => ({ busy: false, note: null }));

const list = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);

/**
 * Add files to a folder (null = the top) from the file picker, the photo library, the camera, or files dropped on the
 * website. On the website the picker has to open straight from the tap, so this asks for nothing before it.
 */
export async function uploadInto(parent: ID | null, from: 'file' | 'library' | 'camera' | Picked[]): Promise<void> {
  let picked: Picked[];
  try {
    if (Array.isArray(from)) picked = from;
    else if (from === 'file') picked = await pickFiles();
    else {
      // Seen once the library closes: long videos, and ones still in iCloud, take a moment to arrive.
      if (from === 'library') useUploadNote.setState({ busy: true, note: 'Getting them from your library…' });
      const r = await pickPhotos(from, !!useFileUploads.getState().originals);
      useUploadNote.setState({ busy: false, note: null });
      if (r === 'denied') { useUploadNote.setState({ note: 'Buddy needs the camera to scan. You can allow it in the phone\'s Settings → Buddy.' }); return; }
      picked = r;
    }
  } catch {
    useUploadNote.setState({ busy: false, note: from === 'library' ? 'Buddy couldn\'t get that from your library. Check the connection and free space, then try again.' : 'The picker didn\'t open. Try again.' });
    return;
  }
  if (!picked.length) return;
  useUploadNote.setState({ busy: true, note: picked.length === 1 ? `Adding ${picked[0].name}…` : `Adding ${picked.length} files…` });
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  // Closing the tab would lose what isn't up yet: let the browser ask first.
  const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
  if (web) window.addEventListener('beforeunload', ask);
  const r = await addFiles(picked, parent).finally(() => { if (web) window.removeEventListener('beforeunload', ask); });
  const parts: string[] = [];
  if (r.signedOut) parts.push('Sign in under Settings first: your files go to your own private storage.');
  if (r.added.length) parts.push(r.added.length === 1 ? `Added ${r.added[0].name}.` : `Added ${r.added.length} files.`);
  if (r.tooBig.length) parts.push(`${list(r.tooBig)} ${r.tooBig.length === 1 ? 'is' : 'are'} over ${r.maxMB} MB, the most Buddy takes, so ${r.tooBig.length === 1 ? 'it wasn\'t' : 'they weren\'t'} added.${r.maxMB <= 50 ? ' With Google Drive connected (under Storage) it takes up to 500 MB.' : ''}`);
  if (r.dropped) parts.push(`${r.dropped} more ${r.dropped === 1 ? 'was' : 'were'} left out: add up to 20 at a time.`);
  if (r.failed.length) parts.push(`${list(r.failed)} didn't upload. ${useFileError.getState().error ?? 'Check the connection and try again.'}`);
  useUploadNote.setState({ busy: false, note: parts.join(' ') || null });
}

/** The file going up now: its name, how far it is, and a bar that glides. Nothing when nothing is being sent. */
export function UploadBar() {
  const t = useTheme();
  const now = useSending((s) => s.now);
  const share = now?.sent != null && now.total ? Math.min(1, now.sent / now.total) : 0;
  const [width, setWidth] = useState(0);
  const at = useRef(new Animated.Value(0)).current;
  const id = now?.id;
  useEffect(() => { at.setValue(0); }, [id, at]);
  useEffect(() => {
    Animated.timing(at, { toValue: share, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [share, id, at]);
  if (!now) return null;
  const words = now.sent == null ? fmtSize(now.total) : sentText(now.sent, now.total);
  return (
    <View style={{ gap: 6 }}>
      <T v="small" c="ink2" numberOfLines={1}>{`Sending ${now.name}`}</T>
      {now.sent != null ? (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="progressbar" accessibilityLabel={`Sending ${now.name}`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}
          style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: t.line }}>
          <Animated.View style={{ height: 6, borderRadius: 3, width: '100%', backgroundColor: t.ink,
            transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-(width || 4000), 0] }) }] }} />
        </View>
      ) : null}
      <T v="small" c="mute">{words}</T>
    </View>
  );
}

/** A file's icon in a soft tile of its colour. */
export function FileIcon({ f, size = 40 }: { f: FileItem; size?: number }) {
  const t = useTheme();
  const k = f.kind === 'folder' ? { icon: 'folder-outline', color: '#A16207' } : KIND_INFO[kindOfFile(f)];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3.4, alignItems: 'center', justifyContent: 'center', backgroundColor: `${k.color}${t.dark ? '33' : '1A'}` }}>
      <Ionicons name={k.icon as never} size={size * 0.48} color={k.color} />
    </View>
  );
}

/** One file or folder in a list. A folder opens inside Files; a file opens its own page. */
export function FileRow({ f, last, where }: { f: FileItem; last?: boolean; where?: string }) {
  const t = useTheme();
  const all = useStore((s) => s.files);
  const folder = f.kind === 'folder';
  const pct = useSending((s) => (s.now?.id === f.id && s.now.sent != null && s.now.total ? Math.min(99, Math.floor((s.now.sent / s.now.total) * 100)) : null));
  const waiting = useFileUploads((s) => !!s.pending[f.id]);
  const sending = useSending((s) => s.now?.id === f.id);
  const going = pct != null ? `Uploading ${pct}%` : waiting && !sending ? 'Waiting to upload' : undefined;
  const c = folder ? countIn(Object.values(all ?? {}), f.id) : null;
  const meta = folder
    ? (c!.files ? `${c!.files} ${c!.files === 1 ? 'file' : 'files'} · ${fmtSize(c!.bytes)}` : 'Empty')
    : fileLine(f, fmtDay(new Date(f.createdAt).toISOString().slice(0, 10)), going);
  return (
    <Pressable
      onPress={() => router.push(folder ? { pathname: '/files', params: { folder: f.id } } : { pathname: '/file', params: { id: f.id } })}
      accessibilityRole="button" accessibilityLabel={`${folder ? 'Folder' : 'File'} ${f.name}. ${meta}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft, opacity: pressed ? 0.6 : 1 })}>
      <FileIcon f={f} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="bodyMedium" numberOfLines={1}>{f.name}</T>
        <T v="small" c={f.uploaded === false ? 'ink2' : 'mute'} numberOfLines={1}>{where ? `${where} · ${meta}` : meta}</T>
      </View>
      <Ionicons name="chevron-forward" size={16} color={t.faint} />
    </Pressable>
  );
}
