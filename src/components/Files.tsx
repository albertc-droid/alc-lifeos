import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { create } from 'zustand';
import { pickFiles, pickPhotos, type Picked } from '@/lib/filePick';
import { addFiles, useFileError } from '@/lib/fileStore';
import { countIn, fileLine, fmtSize, KIND_INFO, kindOfFile } from '@/lib/files';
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
      const r = await pickPhotos(from);
      if (r === 'denied') { useUploadNote.setState({ note: 'Buddy needs the camera to scan. You can allow it in the phone\'s Settings → Buddy.' }); return; }
      picked = r;
    }
  } catch {
    useUploadNote.setState({ note: 'The picker didn\'t open. Try again.' });
    return;
  }
  if (!picked.length) return;
  useUploadNote.setState({ busy: true, note: picked.length === 1 ? `Adding ${picked[0].name}…` : `Adding ${picked.length} files…` });
  const r = await addFiles(picked, parent);
  const parts: string[] = [];
  if (r.signedOut) parts.push('Sign in under Settings first: your files go to your own private storage.');
  if (r.added.length) parts.push(r.added.length === 1 ? `Added ${r.added[0].name}.` : `Added ${r.added.length} files.`);
  if (r.tooBig.length) parts.push(`${list(r.tooBig)} ${r.tooBig.length === 1 ? 'is' : 'are'} over ${r.maxMB} MB, the most Buddy takes, so ${r.tooBig.length === 1 ? 'it wasn\'t' : 'they weren\'t'} added.`);
  if (r.dropped) parts.push(`${r.dropped} more ${r.dropped === 1 ? 'was' : 'were'} left out: add up to 20 at a time.`);
  if (r.failed.length) parts.push(`${list(r.failed)} didn't upload. ${useFileError.getState().error ?? 'Check the connection and try again.'}`);
  useUploadNote.setState({ busy: false, note: parts.join(' ') || null });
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
  const c = folder ? countIn(Object.values(all ?? {}), f.id) : null;
  const meta = folder
    ? (c!.files ? `${c!.files} ${c!.files === 1 ? 'file' : 'files'} · ${fmtSize(c!.bytes)}` : 'Empty')
    : fileLine(f, fmtDay(new Date(f.createdAt).toISOString().slice(0, 10)));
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
