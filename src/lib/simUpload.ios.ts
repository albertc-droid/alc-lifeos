// Only in the iPhone simulator check's build: a real upload through the iPhone's own part (v1.69.0) to a pretend Google
// on the same Mac (scripts/pretend-google.mjs). The check leaves Buddy, then closes him, and looks whether the bytes
// keep coming; when Buddy is opened again he must find out by himself that it all arrived.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { handover } from './handover';
import { phone } from './phoneUpload';
import { simBytes } from './simBytes';

const KEY = 'sim-upload';
const URL = 'http://localhost:8199/up';
const MB = 1024 * 1024;
const SIZE = 60 * MB + 123;

export async function simUpload(what: 'start' | 'carry on'): Promise<void> {
  if (process.env.EXPO_PUBLIC_SIM_CHECK !== '1') return;
  const say = (text: string) => console.log(`sim-upload: ${text}`);
  try {
    if ((await AsyncStorage.getItem(KEY)) !== (what === 'start' ? null : 'going')) return;
    if (!phone) { say('FAILED, the iPhone part is missing'); return; }
    const file = new File(Paths.document, 'sim-upload.bin');
    if (what === 'start') {
      // Each step is said out loud: a run on GitHub once stopped before the upload without a word (2027-01-01).
      say('making the file');
      file.write(simBytes(SIZE));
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
