// The iPhone's own background uploads (v1.69.0, modules/buddy-upload). Null in an app installed before that part was
// added; files then go in pieces while Buddy is open, as before.
import { requireOptionalNativeModule } from 'expo';
import type { Phone, PhoneEnd, PhoneJob, PhoneSent } from './handover';

interface Native {
  running(): Promise<PhoneSent[]>;
  send(job: PhoneJob): Promise<void>;
  cancel(id: string): Promise<void>;
  holdOn(on: boolean): Promise<void>;
  addListener(name: 'onSent', fn: (e: PhoneSent) => void): unknown;
  addListener(name: 'onEnd', fn: (e: PhoneEnd) => void): unknown;
}

const native = requireOptionalNativeModule<Native>('BuddyUpload');

export const phone: Phone | null = native && {
  running: () => native.running(),
  send: (job) => native.send(job),
  cancel: (id) => native.cancel(id),
  holdOn: (on) => { void native.holdOn(on).catch(() => undefined); },
  onSent: (fn) => { native.addListener('onSent', fn); },
  onEnd: (fn) => { native.addListener('onEnd', fn); },
};
