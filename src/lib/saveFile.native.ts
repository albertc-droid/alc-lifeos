// Phones: the file is written first, then handed over. iPhone: the share sheet ("Save to Files", AirDrop, mail).
// Android: pick a folder and it's saved there.
import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

export type Saved = 'saved' | 'cancelled';

export async function saveFile(name: string, mime: string, text: string): Promise<Saved> {
  if (Platform.OS === 'android') {
    let folder: Directory;
    try { folder = await Directory.pickDirectoryAsync(); } catch { return 'cancelled'; }
    await folder.createFile(name, mime).write(text);
    return 'saved';
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  const done = await Share.share({ url: file.uri });
  return done.action === Share.dismissedAction ? 'cancelled' : 'saved';
}
