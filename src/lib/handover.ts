// Handing an upload to the phone itself (iPhone v1.69.0, Android v1.72.0), so it carries on while Buddy is in the background, the phone is
// locked, or iOS has closed him (modules/buddy-upload). Pure: the phone's part, fetch and the clock are handed in, so
// Node can test it.
//
// The one rule here: Google is asked how much it has, the phone's word is never the last one. Buddy may not have been
// running when an upload ended, so "the phone isn't sending it" means "ask Google": all there, or carry on from byte n.
import { DriveError } from './drive.ts';
import { hasUpTo, idIn, refusal } from './pieces.ts';

export interface PhoneJob { id: string; url: string; file: string; mime: string; from: number; total: number }
export interface PhoneSent { id: string; sent: number; total: number }
/** status 0 = it never got an answer (stopped, or given up on) */
export interface PhoneEnd { id: string; status: number; body: string }

/** What the phone can do for us (phoneUpload.native.ts); null on the website. */
export interface Phone {
  running(): Promise<PhoneSent[]>;
  send(job: PhoneJob): Promise<void>;
  cancel(id: string): Promise<void>;
  /** More time (about half a minute) to finish handing over when Buddy is left */
  holdOn(on: boolean): void;
  onSent(fn: (e: PhoneSent) => void): void;
  onEnd(fn: (e: PhoneEnd) => void): void;
}

/** Thrown when the phone can't or won't: send it in pieces from Buddy instead. */
export class PhoneGaveUp extends Error {}

/** How often a handed-over file may end without anything new at Google before Buddy sends it himself. */
const TRIES = 3;
/** Events can get lost while Buddy sleeps, so look at the phone's list this often too. */
const LOOK_MS = 5000;

export interface FollowOptions {
  onSent?: (sent: number) => void;
  /** True = the file was deleted meanwhile */
  stopped?: () => boolean;
}

/** How much of a file Google has: everything (its id), or the byte to go on from. */
export async function askGoogle(url: string, total: number, fetcher: typeof fetch = fetch): Promise<{ id: string } | { has: number }> {
  let res: { status: number; range: string | null; body: string };
  try {
    const r = await fetcher(url, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } });
    res = { status: r.status, range: r.headers.get('range'), body: await r.text() };
  } catch {
    throw new DriveError('offline');
  }
  if (res.status === 200 || res.status === 201) {
    const id = idIn(res.body);
    if (!id) throw new DriveError('other');
    return { id };
  }
  if (res.status === 308) return { has: Math.min(hasUpTo(res.range), total) };
  const why = refusal(res.status, res.body);
  if (why === 'busy') throw new PhoneGaveUp();
  throw new DriveError(why);
}

export function handover(phone: Phone, fetcher: typeof fetch = fetch, lookMs = LOOK_MS) {
  /** Ended uploads nobody has asked about yet */
  const ended = new Map<string, PhoneEnd>();
  const waiting = new Map<string, { sent(n: number): void; look(): void }>();
  phone.onSent((e) => waiting.get(e.id)?.sent(e.sent));
  phone.onEnd((e) => { ended.set(e.id, e); waiting.get(e.id)?.look(); });

  /**
   * Make sure the phone is sending this file. Returns its Drive id if Google turns out to have it already, else null.
   * `fresh` = a new address, so there is nothing to ask Google yet. `worth` may say no to going on from that byte.
   */
  async function start(job: Omit<PhoneJob, 'from'>, fresh: boolean, worth: (from: number) => boolean = () => true): Promise<{ id: string } | { from: number }> {
    const now = (await phone.running()).find((x) => x.id === job.id);
    if (now) return { from: now.sent };
    let from = 0;
    if (!fresh) {
      const there = await askGoogle(job.url, job.total, fetcher);
      if ('id' in there) return there;
      from = there.has;
      // All of it is there, but Google is still putting it away: Buddy's own way knows how to wait for that.
      if (from >= job.total) throw new PhoneGaveUp();
    }
    if (!worth(from)) throw new PhoneGaveUp();
    ended.delete(job.id);
    try { await phone.send({ ...job, from }); } catch { throw new PhoneGaveUp(); }
    return { from };
  }

  /** Wait until the phone is done with it; null = it isn't sending it and we missed why. */
  function follow(id: string, o: FollowOptions): Promise<PhoneEnd | null> {
    return new Promise((resolve, reject) => {
      let over = false;
      const finish = (act: () => void) => {
        if (over) return;
        over = true;
        clearInterval(timer);
        waiting.delete(id);
        act();
      };
      const look = async () => {
        if (o.stopped?.()) {
          finish(() => undefined);
          await phone.cancel(id).catch(() => undefined);
          ended.delete(id);
          reject(new DriveError('stopped'));
          return;
        }
        const list = ended.has(id) ? [] : await phone.running().catch(() => null);
        const end = ended.get(id);
        if (end) { ended.delete(id); finish(() => resolve(end)); return; }
        if (!list) return;
        const now = list.find((x) => x.id === id);
        if (now) { if (!over) o.onSent?.(now.sent); } else finish(() => resolve(null));
      };
      const timer = setInterval(() => void look(), lookMs);
      waiting.set(id, { sent: (n) => o.onSent?.(n), look: () => void look() });
      void look();
    });
  }

  /** Send one file to the end. Throws a DriveError, or PhoneGaveUp when Buddy should do it himself. */
  async function send(job: Omit<PhoneJob, 'from'>, fresh: boolean, o: FollowOptions = {}): Promise<string> {
    let best = -1;
    let tries = 0;
    for (;;) {
      const s = await start(job, fresh, (from) => {
        if (from > best) { best = from; tries = 0; }
        return ++tries <= TRIES;
      });
      fresh = false;
      if ('id' in s) return s.id;
      o.onSent?.(s.from);
      const end = await follow(job.id, o);
      if (!end || !end.status || end.status === 308 || end.status === 400) continue; // ask Google where it is
      if (end.status === 200 || end.status === 201) {
        const id = idIn(end.body);
        if (id) return id;
        continue;
      }
      const why = refusal(end.status, end.body);
      if (why !== 'busy') throw new DriveError(why);
    }
  }

  return { start, send };
}
