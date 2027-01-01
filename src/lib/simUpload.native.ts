// Only in the simulator checks' builds (iPhone: ios-sim-check.yml, Android: android-check.yml): a real upload through the
// phone's own part to a pretend Google on the same computer (scripts/pretend-google.mjs). The check leaves Buddy, then closes him, and looks whether the bytes
// keep coming; when Buddy is opened again he must find out by himself that it all arrived.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { handover } from './handover';
import { stage } from './filePick.native';
import { phone } from './phoneUpload';
import { simBytes } from './simBytes';

const KEY = 'sim-upload';
// 10.0.2.2 is the computer the Android emulator runs on.
const URL = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:8199/up`;
const MB = 1024 * 1024;
const SIZE = 60 * MB + 123;

export async function simUpload(what: 'start' | 'carry on'): Promise<void> {
  if (process.env.EXPO_PUBLIC_SIM_CHECK !== '1') return;
  const say = (text: string) => console.log(`sim-upload: ${text}`);
  try {
    if ((await AsyncStorage.getItem(KEY)) !== (what === 'start' ? null : 'going')) return;
    if (!phone) { say('FAILED, the phone\'s part is missing'); return; }
    const file = new File(Paths.document, 'files-up', 'sim.bin'); // where stage() puts it
    if (what === 'start') {
      // Each step is said out loud: a run on GitHub once stopped before the upload without a word (2027-01-01).
      say('making the file');
      const picked = new File(Paths.cache, 'picked.bin');
      picked.writeSync(simBytes(SIZE)); // not write(): that waits in Expo's shared line
      // Both ways a picked file gets into Buddy's folder: copied, and (the picker's spare copy) moved.
      const p = { name: 'picked.bin', size: SIZE, mime: '', src: picked.uri };
      const copy = new File((await stage(p, 'simcopy', 'bin'))!);
      if (copy.size !== SIZE || !picked.exists) { say('FAILED, the copy went wrong'); return; }
      copy.delete();
      await stage({ ...p, temp: true }, 'sim', 'bin');
      if (file.size !== SIZE || picked.exists) { say('FAILED, the move went wrong'); return; }
      await AsyncStorage.setItem(KEY, 'going');
      say('file made, asking the phone what it is busy with');
    }
    say(`${what}, the phone is busy with ${(await phone.running()).length}`);
    const id = await handover(phone).send({ id: 'sim', url: URL, file: file.uri, mime: 'application/octet-stream', total: SIZE }, what === 'start');
    await AsyncStorage.setItem(KEY, 'done');
    say(`FINISHED as ${id}`);
  } catch (e) {
    say(`FAILED, ${e instanceof Error ? `${e.name} ${e.message}` : String(e)}`);
  }
}
