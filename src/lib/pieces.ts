// Sending one file to Google Drive in pieces (v1.64.0), so an interrupted upload carries on where it stopped and a phone
// never holds a whole video in memory. Google's "resumable upload": each piece is a PUT with a Content-Range; Google
// answers 308 with how much it has, and 200 with the file's id after the last one. Pure (fetch and the clock are handed
// in), so Node can test it. Choosing the file and remembering the upload address are fileStore.ts's job.
import { DriveError, driveCodeOf, type DriveCode } from './drive.ts';

const MB = 1024 * 1024;
/** Google only takes pieces in multiples of this (all but the last). */
const UNIT = 256 * 1024;
export const FIRST_PIECE = 4 * MB;
export const MIN_PIECE = 1 * MB;
export const MAX_PIECE = 8 * MB;
/** Waits between tries when a piece doesn't get through; after the last one the upload pauses. */
export const WAITS = [1000, 2000, 4000, 8000, 15_000, 15_000];
/** One piece may take this long before it counts as stuck. */
const PIECE_MS = 4 * 60_000;

export interface PieceSource {
  size: number;
  /** The bytes from `from` up to (not including) `to` */
  read(from: number, to: number): Promise<BodyInit>;
  close?(): void;
}

/** How much Google has, from its Range header ("bytes=0-4194303" → 4194304); none = nothing yet. */
export function hasUpTo(range: string | null): number {
  const m = /^bytes=0-(\d+)$/.exec((range ?? '').trim());
  return m ? Number(m[1]) + 1 : 0;
}

/** Quick pieces get bigger, slow ones smaller, always a multiple Google takes. */
export function nextPiece(size: number, tookMs: number): number {
  const next = tookMs < 4000 ? size * 2 : tookMs > 20_000 ? size / 2 : size;
  return Math.max(MIN_PIECE, Math.min(MAX_PIECE, Math.floor(next / UNIT) * UNIT));
}

/** What a refusal from the upload address means; `busy` = try again in a moment. */
export function refusal(status: number, body: string): DriveCode | 'busy' {
  if (status === 404 || status === 410) return 'expired';
  if (status >= 500 || status === 429 || status === 408 || (status === 403 && /rateLimit/i.test(body))) return 'busy';
  return driveCodeOf(status, body);
}

/** The file's Drive id from Google's last answer. */
export function idIn(body: string): string | null {
  try { return (JSON.parse(body) as { id?: string }).id || null; } catch { return null; }
}

export interface SendOptions {
  /** The upload address from Google */
  url: string;
  mime: string;
  source: PieceSource;
  /** The address was used before: ask first how much Google already has */
  resume?: boolean;
  /** Called with how much Google has; `fresh` = a piece just got through (not only an answer about earlier ones) */
  onSent?: (sent: number, fresh: boolean) => void;
  /** True = give up quietly (the file was deleted meanwhile) */
  stopped?: () => boolean;
  fetcher?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

/**
 * Send it, riding out dropped connections and Google's hiccups. Returns the file's Drive id. Throws a DriveError:
 * `offline` (paused, try later from the same address), `expired` (the address is no longer good: start a new one),
 * `blind` (this browser can't see how much arrived), `stopped`, or a real refusal.
 */
export async function sendInPieces(o: SendOptions): Promise<string> {
  const { url, source, mime } = o;
  const send = o.fetcher ?? fetch;
  const wait = o.wait ?? ((ms: number) => new Promise<void>((r) => { setTimeout(r, ms); }));
  const now = o.now ?? Date.now;
  const total = source.size;
  let at = 0;
  let piece = FIRST_PIECE;
  let ask = !!o.resume;
  let misses = 0;
  let blind = 0;

  const missed = async (code: 'offline' | 'other') => {
    if (misses >= WAITS.length) throw new DriveError(code);
    await wait(WAITS[misses++]);
    ask = true;
  };

  for (;;) {
    if (o.stopped?.()) throw new DriveError('stopped');
    const asking = ask;
    const to = Math.min(at + piece, total);
    let body: BodyInit | undefined;
    if (!asking) {
      try { body = await source.read(at, to); } catch { throw new DriveError('unreadable'); }
    }
    const began = now();
    let res: { status: number; range: string | null; body: string } | null = null;
    const cut = new AbortController();
    const timer = setTimeout(() => cut.abort(), PIECE_MS);
    try {
      const r = await send(url, {
        method: 'PUT', signal: cut.signal, body,
        headers: { 'content-type': mime, 'Content-Range': asking ? `bytes */${total}` : `bytes ${at}-${to - 1}/${total}` },
      });
      res = { status: r.status, range: r.headers.get('range'), body: await r.text() };
    } catch { /* no connection, or stuck: res stays null */ } finally { clearTimeout(timer); }

    if (!res) {
      piece = nextPiece(piece, Infinity);
      await missed('offline');
      continue;
    }
    if (res.status === 200 || res.status === 201) {
      const id = idIn(res.body);
      if (!id) throw new DriveError('other');
      o.onSent?.(total, true);
      return id;
    }
    if (res.status === 308) {
      const has = Math.min(hasUpTo(res.range), total);
      const fresh = !asking && has > at;
      ask = false;
      if (!asking) {
        if (!has && ++blind >= 2) throw new DriveError('blind');
        if (fresh) { misses = 0; blind = 0; piece = nextPiece(piece, now() - began); } else if (has) await missed('other');
      }
      at = has;
      if (has) o.onSent?.(at, fresh);
      // Everything is there but Google isn't done with it: ask again in a moment.
      if (at >= total) await missed('other');
      continue;
    }
    const why = refusal(res.status, res.body);
    if (why !== 'busy') throw new DriveError(why);
    await missed('other');
  }
}
