import assert from 'node:assert/strict';
import test from 'node:test';
import { number, readPayment, screenDate, tidyName } from '../supabase/functions/pay/parse.ts';

const today = '2026-12-27';
const read = (...lines: string[]) => readPayment(lines.join('\n'), today);

test('an e-wallet QR payment: total, shop, category', () => {
  assert.deepEqual(
    read('09:41', 'Payment successful', 'Rp45.000', 'Paid to', 'KOPI KENANGAN SENAYAN', '27 Dec 2026, 09:40', 'Ref 8837261554421'),
    { ok: true, amount: 45000, currency: 'IDR', note: 'Kopi Kenangan Senayan', date: '2026-12-27', category: 'food' },
  );
});

test('a bank transfer screen in Indonesian: the total, not the balance, fee or account number', () => {
  const r = read('Transfer Berhasil', '26 Des 2026', 'Penerima', 'BUDI SANTOSO 1234567890', 'Nominal', 'Rp 250.000', 'Biaya Admin', 'Rp 2.500', 'Total', 'Rp 252.500', 'Saldo', 'Rp 9.000.000');
  assert.deepEqual(r, { ok: true, amount: 252500, currency: 'IDR', note: 'Budi Santoso', date: '2026-12-26', category: 'other' });
});

test('a shop receipt screen: total beats subtotal, discount and cashback', () => {
  const r = read('Indomaret', 'Subtotal 80.000', 'Diskon Rp5.000', 'Total Belanja 75.000', 'Cashback Rp7.500');
  assert.equal(r.ok && r.amount, 75000);
  assert.equal(r.ok && r.category, 'groceries');
});

test('logs nothing when it cannot be sure', () => {
  assert.deepEqual(read('Rp45.000', 'Rp120.000'), { ok: false, why: 'unsure' });
  assert.deepEqual(read('Saldo Rp5.000.000'), { ok: false, why: 'no_amount' });
  assert.deepEqual(read('Hello there', '09:41'), { ok: false, why: 'no_amount' });
  assert.deepEqual(read(''), { ok: false, why: 'empty' });
  assert.deepEqual(read('Menunggu pembayaran', 'Total Rp90.000'), { ok: false, why: 'not_paid' });
  assert.deepEqual(read('Transaction failed', 'Total Rp90.000'), { ok: false, why: 'not_paid' });
  assert.deepEqual(read('You received', 'Rp500.000', 'from Sam'), { ok: false, why: 'incoming' });
});

test('foreign currency is named, and the day is only taken when it is recent', () => {
  const r = read('Apple Pay', 'US$12.50', 'at Blue Bottle Coffee');
  assert.equal(r.ok && r.currency, 'USD');
  assert.equal(r.ok && r.amount, 12.5);
  assert.equal(r.ok && r.note, 'Blue Bottle Coffee');
  assert.equal(screenDate('Valid until 3 Mar 2027', today), today);
  assert.equal(screenDate('25/12/2026 13:00', today), '2026-12-25');
  assert.equal(screenDate('1 Jan 2020', today), today);
});

test('reads numbers as they are written, and keeps no account numbers in names', () => {
  assert.equal(number('45.000'), 45000);
  assert.equal(number('45.000,00'), 45000);
  assert.equal(number('1,250.50'), 1250.5);
  assert.equal(number('85', 'rb'), 85000);
  assert.equal(tidyName('WARUNG BU SRI 0812 3456 7890'), 'Warung Bu Sri');
  assert.equal(tidyName('**** 4411'), '');
  assert.equal(tidyName('Details'), '');
});
