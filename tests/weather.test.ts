import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CATEGORIES, fmtMoney, type MoneyData } from '../src/lib/money.ts';
import { moneyWeather, weatherAsk, weatherHeadline, weatherTip } from '../src/lib/weather.ts';

const today = '2026-12-10';
const rp = (n: number) => fmtMoney(n, 'IDR');
const at = (date: string) => new Date(`${date}T12:00:00`).getTime();
const spend = (id: string, amount: number, date: string) => ({ id, amount, date, categoryId: 'food', createdAt: at(date), updatedAt: at(date) });
const bill = (id: string, name: string, amount: number, due: string) => ({ id, name, amount, due, every: 'month' as const, createdAt: 1, updatedAt: 1 });
const data = (balance: number, more: Partial<MoneyData> = {}): MoneyData => ({
  money: { id: 'main', updatedAt: 0, currency: 'IDR', categories: DEFAULT_CATEGORIES, accounts: [{ id: 'bca', name: 'BCA', kind: 'bank' }] },
  spends: [], bills: [], pots: [], wants: [], journal: {},
  worth: [{ id: '2026-12', month: '2026-12', values: { bca: balance }, updatedAt: at('2026-12-09') }],
  ...more,
});
// A week and more of 100k days, logged before the check-in, so they set the pace without moving the balance.
const pace = ['01', '02', '03', '04', '05', '06', '07', '08'].map((d) => spend(`s${d}`, 125_000, `2026-12-${d}`));
const paid = ['I am paid on the 25th'];

test('sunny: it lasts to payday, bills on their days', () => {
  const w = moneyWeather(data(5_000_000, { spends: pace, bills: [bill('r', 'Rent', 1_000_000, '2026-12-15')] }), today, paid);
  assert.equal(w.sky, 'sunny');
  assert.equal(w.payday, '2026-12-25');
  assert.equal(w.until, '2026-12-24');
  assert.equal(w.days.length, 15);
  assert.equal(w.perDay, 100_000);
  assert.equal(w.days.at(-1)!.balance, 5_000_000 - 1_000_000 - 14 * 100_000);
  assert.deepEqual(w.days[5].bills, [{ name: 'Rent', amount: 1_000_000 }]);
  assert.match(weatherHeadline(w, rp), /^Clear skies: you reach payday \(Fri 25 Dec\) with about Rp2\.600\.000/);
});

test('cloudy under a week’s spending, storm under nothing', () => {
  const cloudy = moneyWeather(data(1_900_000, { spends: pace }), today, paid);
  assert.equal(cloudy.sky, 'cloudy');
  assert.equal(cloudy.low.balance, 500_000);
  assert.equal(cloudy.safePerDay, Math.floor(1_900_000 / 14));
  const storm = moneyWeather(data(900_000, { spends: pace }), today, paid);
  assert.equal(storm.sky, 'storm');
  assert.equal(storm.tight, '2026-12-20');
  assert.match(weatherHeadline(storm, rp), /run short on Sun 20 Dec/);
});

test('says what it doesn’t know', () => {
  const none = moneyWeather({ ...data(0), worth: [] }, today);
  assert.equal(none.sky, 'unknown');
  assert.match(weatherTip(none, rp), /Monthly check-in/);
  const fresh = moneyWeather(data(3_000_000, { bills: [bill('p', 'Phone', 200_000, '2026-12-01')] }), today);
  assert.equal(fresh.days.length, 31);
  assert.equal(fresh.days[0].balance, 2_800_000); // overdue counts today
  assert.match(weatherTip(fresh, rp), /only counts bills.*paid on the 25th/s);
});

test('hears the question', () => {
  for (const q of ['Will I make it to payday?', 'money weather', 'Buddy, can I last until my next salary?', 'aman sampai gajian gak?', "what's my money forecast"]) assert.equal(weatherAsk(q), true, q);
  for (const q of ['spent 20k on a weather app', 'will it rain today?', 'can I make it to the party?', 'money weather is a fun idea, save a note']) assert.equal(weatherAsk(q), false, q);
});
