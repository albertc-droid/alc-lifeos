// Reads the words on a payment screen (v1.53.0): an iPhone Shortcut takes a screenshot, reads its text on the phone and
// sends it to the "pay" function. Only the amount, who was paid, the day and a category are kept. Pure, so Node can test it.
//
// The rule that matters: when it isn't sure which number was paid, it logs nothing and says so. A missing spend is easy to
// add; a wrong one quietly spoils the budget.

export type PayRead =
  | { ok: true; amount: number; currency: string | null; note: string; date: string; category: string }
  | { ok: false; why: 'empty' | 'no_amount' | 'unsure' | 'not_paid' | 'incoming' };

export const WHY: Record<Exclude<PayRead, { ok: true }>['why'], string> = {
  empty: 'I couldn’t read any words on that screen. Nothing logged.',
  no_amount: 'I couldn’t find an amount on that screen. Nothing logged.',
  unsure: 'That screen has several amounts and I can’t tell which you paid. Nothing logged.',
  not_paid: 'That payment doesn’t look finished (pending or failed). Nothing logged.',
  incoming: 'That looks like money coming in, not a payment. Nothing logged.',
};

const INCOMING = /\b(you(?:'ve| have)? received|received from|money received|payment received from|incoming transfer|uang masuk|transfer masuk|diterima dari|kamu menerima|anda menerima|dana masuk)\b/i;
const NOT_PAID = /\b(failed|gagal|declined|ditolak|cancell?ed|dibatalkan|pending|menunggu pembayaran|belum dibayar|waiting for payment|awaiting payment|bayar sebelum|pay before|expired|kedaluwarsa)\b/i;

/** Numbers next to these words are never what was paid. */
const NEVER = /\b(balance|saldo|limit|sisa|points?|poin|cashback|rewards?|save[ds]?|saving|hemat|discount|diskon|potongan|voucher|promo|kembali(?:an)?|change due|available|tersedia|earned|you get|dapat)\b/i;
const TOTAL = /\b(grand total|total (?:bayar|pembayaran|payment|paid|amount|belanja|tagihan|transaksi)|amount paid|you paid|jumlah (?:bayar|dibayar)|total dibayar)\b/i;
const PLAIN_TOTAL = /(?<!sub[\s-]?)\btotal\b/i;
const LABEL = /\b(amount|nominal|jumlah|payment|pembayaran|transfer(?: amount)?|paid|dibayar|bayar|charged|purchase|transaksi)\b/i;
const SIDE = /\b(sub[\s-]?total|fee|biaya|admin|tax|pajak|ppn|pb1|service charge|tip|ongkir|delivery|shipping|price|harga)\b/i;

const CURRENCY: [RegExp, string][] = [
  [/^(rp|idr)/i, 'IDR'], [/^(us\$|usd)/i, 'USD'], [/^(sgd|s\$)/i, 'SGD'], [/^(aud|a\$)/i, 'AUD'], [/^(€|eur)/i, 'EUR'], [/^(£|gbp)/i, 'GBP'],
  [/^(฿|thb)/i, 'THB'], [/^(¥|jpy)/i, 'JPY'], [/^\$/, '$'],
];
const MONEY = /(rp\.?|idr|us\$|usd|sgd|s\$|aud|a\$|eur|gbp|thb|jpy|[$€£฿¥])\s?[-−–]?\s?(\d[\d.,]*)(?:\s?(rb|ribu|jt|juta|k)\b)?/gi;
/** A bare number is only trusted on a line that says what it is ("Total 45.000"). Grouped thousands or a decimal part. */
const BARE = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+[.,]\d{2})(?![\d.,])/g;

/** "45.000" → 45000, "1,250.50" → 1250.5, "45.000,00" → 45000. The same reading as the app's parseAmount. */
export function number(s: string, suffix = ''): number | null {
  const t = s.replace(/[.,]+$/, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let n = Number(t);
  if (last >= 0) {
    const tail = t.slice(last + 1);
    const head = t.slice(0, last).replace(/[.,]/g, '');
    const both = t.includes('.') && t.includes(',');
    const repeated = (t.match(/[.,]/g) ?? []).length > 1;
    n = both || (!repeated && tail.length !== 3) ? Number(`${head || '0'}.${tail}`) : Number(`${head}${tail}`);
  }
  const mult = /^(rb|ribu|k)$/i.test(suffix) ? 1000 : /^(jt|juta)$/i.test(suffix) ? 1_000_000 : 1;
  return Number.isFinite(n) && n > 0 && n * mult < 1e11 ? Math.round(n * mult * 100) / 100 : null;
}

interface Found { value: number; currency: string | null; rank: number }

/** How much to trust a number, from the words on its line (or on the line above, when it stands alone). */
function rankOf(label: string): number {
  if (NEVER.test(label)) return -1;
  if (TOTAL.test(label)) return 4;
  if (PLAIN_TOTAL.test(label)) return 3;
  if (SIDE.test(label)) return 0;
  if (LABEL.test(label)) return 2;
  return 1;
}

function amounts(lines: string[]): Found[] {
  const out: Found[] = [];
  lines.forEach((line, i) => {
    const words = line.replace(MONEY, ' ').replace(BARE, ' ').replace(/[^\p{L}]+/gu, ' ').trim();
    // An amount alone on its line takes the label above it.
    const label = words ? line : `${lines[i - 1] ?? ''} ${line}`;
    const rank = rankOf(label);
    if (rank < 0) return;
    const taken: [number, number][] = [];
    for (const m of line.matchAll(MONEY)) {
      const value = number(m[2], m[3]);
      if (value === null) continue;
      taken.push([m.index!, m.index! + m[0].length]);
      out.push({ value, currency: CURRENCY.find(([re]) => re.test(m[1]))?.[1] ?? null, rank });
    }
    if (rank < 2) return;
    for (const m of line.matchAll(BARE)) {
      if (taken.some(([a, b]) => m.index! >= a && m.index! < b)) continue;
      const value = number(m[1]);
      if (value !== null) out.push({ value, currency: null, rank });
    }
  });
  return out;
}

const PAYEE = /^(?:paid to|payment to|pay to|transfer to|sent to|to|ke|kepada|pembayaran ke|bayar ke|merchant(?: name)?|nama merchant|nama toko|penerima|recipient|store|toko|at)\b\s*[:\-–]?\s*(.*)$/i;
const NOT_A_NAME = /^(details?|detail|method|metode|rincian|summary|info(?:rmation)?|success(?:ful)?|berhasil|selesai|done|share|bagikan|close|tutup|payment|pembayaran|transaksi|transaction|receipt|struk)$/i;

/** A name fit to keep: no account numbers, not shouting, not too long. */
export function tidyName(raw: string): string {
  let t = raw
    .replace(/[*•xX]{3,}\s?\d*/g, ' ')
    .replace(/\b\d[\d\s-]{4,}\d\b/g, ' ')
    .replace(/[|:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  if (t && t === t.toUpperCase()) t = t.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
  return /\p{L}{2,}/u.test(t) && !NOT_A_NAME.test(t) && !new RegExp(MONEY.source, 'i').test(t) ? t : '';
}

function payee(lines: string[]): string {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(PAYEE);
    if (!m) continue;
    const name = tidyName(m[1]) || tidyName(lines[i + 1] ?? '');
    if (name) return name;
  }
  return '';
}

const CATEGORY: [string, RegExp][] = [
  ['transport', /\b(grab(?!food)|gojek|goride|gocar|uber|taxi|taksi|bluebird|toll|tol|flazz|e-?toll|parkir|parking|pertamina|shell|bensin|fuel|mrt|krl|kereta|transjakarta|airasia|garuda|citilink|lion air)\b/i],
  ['groceries', /\b(indomaret|alfamart|alfamidi|supermarket|hypermart|superindo|transmart|ranch market|grocer(?:y|ies)|7[- ]?eleven|lawson|family ?mart|pasar)\b/i],
  ['bills', /\b(pln|listrik|electricity|pdam|water bill|internet|indihome|biznet|wifi|telkomsel|xl|indosat|smartfren|pulsa|paket data|bpjs|netflix|spotify|youtube|icloud|insurance|asuransi)\b/i],
  ['health', /\b(apotek|apotik|pharmacy|kimia farma|century|guardian|watsons|clinic|klinik|hospital|rumah sakit|rs|dokter|doctor|dentist|gym|fitness)\b/i],
  ['food', /\b(gofood|grabfood|shopeefood|kopi|coffee|cafe|café|kafe|resto|restaurant|restoran|warung|bakery|bakso|ayam|nasi|mie|sushi|pizza|burger|kfc|mcd|mcdonald'?s|starbucks|janji jiwa|kenangan|fore|chatime|boba|food|makan)\b/i],
  ['fun', /\b(cinema|xxi|cgv|cinepolis|tiket|ticket|steam|playstation|nintendo|karaoke|concert)\b/i],
  ['shopping', /\b(tokopedia|shopee|lazada|blibli|bukalapak|tiktok shop|uniqlo|zara|h&m|ikea|ace hardware|informa|gramedia|miniso|mall|store|shop)\b/i],
];
export const categoryFor = (words: string): string => CATEGORY.find(([, re]) => re.test(words))?.[0] ?? 'other';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'ma?[yi]', 'jun', 'jul', 'a(?:ug|gu)', 'sep', 'o[ck]t', 'nov', 'de[cs]'];
const pad = (n: number) => String(n).padStart(2, '0');

/** The day printed on the screen, when it is recent and not in the future; otherwise today. */
export function screenDate(text: string, today: string): string {
  const fits = (y: number, m: number, d: number) => {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    const age = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${iso}T12:00:00Z`)) / 86_400_000;
    return age >= 0 && age <= 45 ? iso : null;
  };
  const worded = text.match(/\b(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(20\d\d)\b/);
  if (worded) {
    const m = MONTHS.findIndex((x) => new RegExp(`^${x}`, 'i').test(worded[2])) + 1;
    const d = m ? fits(Number(worded[3]), m, Number(worded[1])) : null;
    if (d) return d;
  }
  const slashed = text.match(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d)\b/);
  if (slashed) {
    const d = fits(Number(slashed[3]), Number(slashed[2]), Number(slashed[1]));
    if (d) return d;
  }
  return today;
}

export function readPayment(text: string, today: string): PayRead {
  const lines = text.slice(0, 6000).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!lines.length) return { ok: false, why: 'empty' };
  const all = lines.join('\n');
  if (NOT_PAID.test(all)) return { ok: false, why: 'not_paid' };
  if (INCOMING.test(all)) return { ok: false, why: 'incoming' };
  const found = amounts(lines).filter((f) => f.rank > 0);
  if (!found.length) return { ok: false, why: 'no_amount' };
  const best = Math.max(...found.map((f) => f.rank));
  const top = found.filter((f) => f.rank === best);
  const values = [...new Set(top.map((f) => f.value))];
  // Several "total" lines: the biggest is what left the account. Otherwise two different numbers means don't guess.
  if (values.length > 1 && best < 3) return { ok: false, why: 'unsure' };
  const amount = Math.max(...values);
  const note = payee(lines);
  return {
    ok: true,
    amount,
    currency: top.find((f) => f.value === amount && f.currency)?.currency ?? found.find((f) => f.currency)?.currency ?? null,
    note,
    date: screenDate(all, today),
    category: categoryFor(note || all),
  };
}
