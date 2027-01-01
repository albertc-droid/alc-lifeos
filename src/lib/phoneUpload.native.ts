// The phone's own background uploads: the iPhone's (v1.69.0, modules/buddy-upload) and Android's (v1.74.0,
// modules/buddy-send), which take the same calls. Null in an app installed before that part was added; files then go in
// pieces while Buddy is open, as before.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { Phone, PhoneEnd, PhoneJob, PhoneSent } from './handover';

interface Native {
  running(): Promise<PhoneSent[]>;
  send(job: PhoneJob): Promise<void>;
  cancel(id: string): Promise<void>;
  /** iPhone only: Android lets Buddy finish handing over by itself */
  holdOn?(on: boolean): Promise<void>;
  addListener(name: 'onSent', fn: (e: PhoneSent) => void): unknown;
  addListener(name: 'onEnd', fn: (e: PhoneEnd) => void): unknown;
}

const native = requireOptionalNativeModule<Native>(Platform.OS === 'ios' ? 'BuddyUpload' : 'BuddySend');

export const phone: Phone | null = native && {
  running: () => native.running(),
  send: (job) => native.send(job),
  cancel: (id) => native.cancel(id),
  holdOn: (on) => { void native.holdOn?.(on).catch(() => undefined); },
  onSent: (fn) => { native.addListener('onSent', fn); },
  onEnd: (fn) => { native.addListener('onEnd', fn); },
};
