// Snap a receipt (v1.46.0): from what was read on the photo to a spend to confirm. Pure, so Node can test it; the camera and the
// server call are in receiptRead.ts, the form in components/money/Receipt.tsx.
import { addDays, daysBetween, isValidYmd } from './dates.ts';
import { spendCategory } from './buddy.ts';
import { matchCategory, parseAmount } from './money.ts';
import type { MoneyCategory, Spend } from './types.ts';

/** What the server read. Every field but `receipt` can be empty: an unreadable total stays empty rather than guessed. */
export interface ReceiptRead { receipt: boolean; shop: string; total: string; currency: string; date: string; what: string; category: string; /** v1.49.0: each line, for splitting by who had what */ items?: { name: string; price: string }[]; /** v1.54.0: tax, service, discount and fee lines, as printed */ charges?: { name: string; amount: string }[] }

/** Money without small change in daily use: ",00" and ".00" at the end are decoration, every other mark groups thousands. */
const WHOLE = new Set(['IDR', 'JPY', 'KRW', 'VND']);

/** "Rp 85.000,00" → 85000 for rupiah, "12.50" → 12.5 for dollars. The same print means different money in each. */
export function receiptAmount(total: string, currency: string | null | undefined): number | null {
  const s = total.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  if (!/\d/.test(s)) return null;
  if (currency && WHOLE.has(currency)) {
    const n = Number(s.replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''));
    return n > 0 && isFinite(n) ? n : null;
  }
  return parseAmount(s);
}

/** "INDOMARET" → "Indomaret"; "KFC", "Kopi Kenangan" and "McDonald's" stay. */
export const shopName = (s: string) => s.replace(/\s+/g, ' ').trim().split(' ')
  .map((w) => (w.length > 3 && w === w.toUpperCase() && /^[\p{L}'’.-]+$/u.test(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');

export interface Draft {
  amount: number | null; note: string; categoryId: string;
  date: string;
  /** The day came from the receipt, not from today */
  dated: boolean;
  /** The receipt's own currency, when it isn't theirs: the amount isn't converted */
  foreign: string | null;
  /** The receipt's lines with readable prices (v1.49.0), when the server sent any */
  items?: { name: string; price: number }[];
  /** Tax, service, discount and fee lines (v1.54.0): a discount is negative */
  charges?: { name: string; amount: number }[];
}

const OFF = /disc|disk|promo|voucher|potongan|cashback/i;
/** Lines a reader may send along that aren't charges. */
const NOT_CHARGE = /^\s*(sub.?total|grand.?total|total(?!\s*(disc|disk|promo))|tunai|cash(?!back)|kembali|change|qris|debit|bayar|dibayar|paid|lunas)/i;

/** The receipt's tax, service and discount lines with their amounts as numbers. */
export function chargeLines(charges: { name: string; amount: string }[], currency: string | null | undefined): { name: string; amount: number }[] {
  return charges.flatMap((x) => {
    const n = receiptAmount(x.amount, currency);
    if (n === null || NOT_CHARGE.test(x.name)) return [];
    const minus = OFF.test(x.name) || /^\s*\(|[-−]\s*(rp\.?\s*|[$€£¥]\s*)?\d/i.test(x.amount);
    return [{ name: x.name, amount: minus ? -n : n }];
  });
}

/** The spend to confirm. A day in the future, or over a year old, was misread: it becomes today. */
export function draftFrom(r: ReceiptRead, cats: MoneyCategory[], currency: string | null | undefined, today: string): Draft {
  const age = isValidYmd(r.date) && addDays(r.date, 0) === r.date ? daysBetween(r.date, today) : -1;
  const dated = age >= 0 && age <= 366;
  const note = shopName(r.shop) || (r.what ? r.what[0].toUpperCase() + r.what.slice(1) : '');
  const picked = r.category ? matchCategory(r.category, cats)?.id ?? null : null;
  const items = (r.items ?? []).flatMap((x) => {
    const price = receiptAmount(x.price, r.currency || currency);
    return price === null ? [] : [{ name: x.name, price }];
  });
  const charges = chargeLines(r.charges ?? [], r.currency || currency);
  return {
    ...(items.length ? { items } : {}),
    ...(charges.length ? { charges } : {}),
    amount: receiptAmount(r.total, r.currency || currency), note, categoryId: spendCategory(picked, `${r.shop} ${r.what}`, cats),
    date: dated ? r.date : today, dated, foreign: r.currency && currency && r.currency !== currency ? r.currency : null,
  };
}

/** A spend they may have logged already: the same amount, on the day or the one next to it. */
export const alreadyLogged = (spends: Spend[], amount: number | null, date: string): Spend | null =>
  (amount === null ? null : spends.find((s) => !s.deleted && Math.abs(s.amount - amount) < 0.005 && Math.abs(daysBetween(s.date, date)) <= 1) ?? null);

export type ReaderName = 'groq' | 'cloudflare' | 'gemini' | 'openrouter' | 'claude';
/**
 * Who may read the photo, in the order of Settings → Buddy → Buddy's AI: free services first and Claude last, unless they chose
 * Claude first. The local model isn't asked (its usual models can't see). Empty = their settings keep everything on their computer.
 */
export function readers(b: { provider?: string; free?: boolean; backups?: string[]; gemini?: boolean; localFallback?: boolean }): ReaderName[] {
  const all: ReaderName[] = ['groq', 'cloudflare', 'openrouter'];
  const free = b.free === false ? [] : all.filter((p) => (Array.isArray(b.backups) ? b.backups : all).includes(p));
  // Gemini reads photos only (v1.55.0), with its own switch (v1.57.1); "Free services" off still turns it off.
  if (b.free !== false && b.gemini !== false) free.splice(free.includes('openrouter') ? free.indexOf('openrouter') : free.length, 0, 'gemini');
  if (b.provider === 'claude') return ['claude', ...free];
  return b.provider === 'local' && b.localFallback === false ? free : [...free, 'claude'];
}

export const READER_NAMES: Record<ReaderName, string> = { groq: 'Groq', cloudflare: 'Cloudflare', gemini: 'Gemini', openrouter: 'OpenRouter', claude: 'Claude' };

export const RECEIPT_ERRORS: Record<string, string> = {
  setup: 'Reading receipts needs sync set up first (Settings → Sync).',
  signed_out: 'Sign in under Settings → Sync first, so Buddy can reach your server.',
  private: 'Your settings keep everything on your own computer, and your local model can’t see pictures. Switch on the free services in Settings → Buddy to read receipts, or fill it in below.',
  no_key: 'None of the services that can read pictures has a key on your server.',
  used_up: 'The free picture reading is used up for now. Fill it in below, or try later.',
  unavailable: 'Nothing could read the photo just now. Fill it in below, or try again.',
  too_big: 'That photo is too big to read.',
  bad_request: 'That photo couldn’t be read. Try taking it again.',
  not_deployed: 'Receipt reading isn’t switched on on your server yet.',
  offline: 'No connection right now. Fill it in below, or try again later.',
  not_receipt: 'That doesn’t look like a receipt. Try again with the whole receipt in the photo, or fill it in below.',
};

/** "Indomaret 2026-12-26.jpg", for the copy kept in Files. */
export const receiptFileName = (note: string, date: string) => `${(note || 'Receipt').replace(/[/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)} ${date}.jpg`;
