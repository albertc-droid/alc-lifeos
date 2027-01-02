// Money hub actions (v1.17.0): every change goes through the normal store (upsert / patch), so it syncs.
import * as Haptics from 'expo-haptics';
import { LayoutAnimation, Platform } from 'react-native';
import { addDays } from './dates';
import { addToLog, driftForSpend } from './drift';
import { spendCategory } from './buddy';
import { equalParts, makeSplit, splitSaid } from './split';
import { convertLine, needsRate, paidThere } from './abroad';
import { MONEY_ID, moneyOrDefault, monthOf, parseSpend, typedIncome, payBill, settleAutoBills, worthStart } from './money';
import { selectBills, selectWorth, uid, useStore } from './store';
import type { Bill, MoneySettings, Pot, Spend, Want } from './types';

const native = Platform.OS !== 'web';
/** A soft re-layout and a light tick on phones, like the rest of Buddy. */
export function smooth(tick = true) {
  if (native) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
  if (tick) Haptics.selectionAsync().catch(() => {});
}

export const getMoney = () => moneyOrDefault(useStore.getState().money?.[MONEY_ID]);

export function setMoney(changes: Partial<MoneySettings>) {
  useStore.getState().upsert('money', { ...getMoney(), ...changes, id: MONEY_ID });
}

/**
 * Log a spend from one line ("12.50 lunch #food"); `categoryId` is the picked chip, a #tag wins. Null if no amount.
 * A spend that is a drift item ("70k haircut") resets that item too (v1.39.0); `driftName` says which.
 * Money in ("+8jt salary", "50k refund") goes to its own list and comes back as `income` (v1.43.0).
 */
export function logSpendText(line: string, today: string, categoryId?: string | null, bare?: string | null): { spend: Spend; driftName: string | null; income?: boolean } | null {
  const m = getMoney();
  // On a trip (v1.80.0): "1200 yen ramen" is turned into money from home first.
  const there = convertLine(line, Object.values(useStore.getState().trips ?? {}), today, m.currency, bare);
  if (needsRate(line, there, m.currency)) return null;
  const text = there.text;
  const came = typedIncome(text);
  // "300k dinner split with Sam" (v1.48.0): only my share is logged.
  const shared = splitSaid(text);
  const p = parseSpend(shared ? shared.rest : came ?? text, m.categories, today);
  if (p.amount === null) return null;
  if (shared) {
    const part = makeSplit(p.amount, shared.names, equalParts(p.amount, shared.names.length + 1, m.currency), shared.by);
    return addSpend({ amount: part.amount, split: part.split, categoryId: p.categoryId ?? categoryId ?? spendCategory(null, p.note, m.categories), note: p.note, date: p.date, abroad: paidThere(there, p.amount) });
  }
  if (came !== null) {
    const x = { id: uid(), amount: p.amount, note: p.note || undefined, date: p.date, createdAt: Date.now(), updatedAt: Date.now() };
    smooth();
    useStore.getState().upsert('incomes', x);
    return { spend: { ...x, categoryId: 'other' }, driftName: null, income: true };
  }
  return addSpend({ amount: p.amount, categoryId: p.categoryId ?? categoryId ?? 'other', note: p.note, date: p.date, abroad: paidThere(there, p.amount) });
}

/** Save a spend (typed, or from a receipt since v1.46.0) and reset the drift item it clearly is. `undo` takes back both. */
export function addSpend({ abroad, ...x }: Pick<Spend, 'amount' | 'categoryId' | 'note' | 'date' | 'split' | 'abroad'>): { spend: Spend; driftName: string | null; undo: () => void } {
  const s: Spend = { ...x, ...(abroad ? { abroad } : {}), id: uid(), createdAt: Date.now(), updatedAt: Date.now() };
  smooth();
  const st = useStore.getState();
  st.upsert('spends', s);
  const d = s.note ? driftForSpend(s.note, Object.values(st.drift ?? {})) : null;
  const before = d?.log ?? [];
  const resets = !!d && !before.includes(s.date);
  if (resets) st.patch('drift', d.id, { log: addToLog(d.log, s.date) });
  return {
    spend: s, driftName: d?.name ?? null,
    undo: () => { smooth(); st.remove('spends', s.id); if (resets) st.patch('drift', d.id, { log: before }); },
  };
}

export function payBillNow(bill: Bill, today: string) {
  const { spend, due } = payBill(bill, today);
  smooth();
  useStore.getState().upsert('spends', spend);
  useStore.getState().patch('bills', bill.id, { due });
}

/** Bills that pay themselves: log every passed due date as a spend and move them on. Safe on two devices (fixed ids). */
export function runAutoBills(today: string) {
  const st = useStore.getState();
  for (const r of settleAutoBills(selectBills(st), today)) {
    for (const s of r.spends) if (!st.spends?.[s.id]) st.upsert('spends', s);
    st.patch('bills', r.bill.id, { due: r.due });
  }
}

export function decideWant(w: Want, decision: 'bought' | 'skipped' | 'later', today: string) {
  const st = useStore.getState();
  smooth();
  if (decision === 'later') { st.patch('wants', w.id, { until: addDays(today, 7) }); return; }
  st.patch('wants', w.id, { decision, decidedOn: today });
  if (decision === 'bought' && w.price) {
    st.upsert('spends', { id: `want-${w.id}`, amount: w.price, categoryId: 'shopping', note: w.name, date: today, wantId: w.id, createdAt: Date.now(), updatedAt: Date.now() });
  }
}

export function addToPot(p: Pot, amount: number, today: string) {
  smooth();
  useStore.getState().patch('pots', p.id, { log: [...(p.log ?? []), { id: uid(), date: today, amount }] });
}

/** Set one account's value for a month's net-worth check-in (starts from last month's numbers). */
export function setWorthValue(month: string, accountId: string, value: number | null) {
  const st = useStore.getState();
  const cur = st.worth?.[month];
  const values = cur && !cur.deleted ? { ...cur.values } : worthStart(selectWorth(st), month);
  if (value === null) delete values[accountId]; else values[accountId] = value;
  st.upsert('worth', { id: month, month, values, updatedAt: Date.now() });
}

/** Save this month's check-in as it stands (carrying last month's numbers over), e.g. "Nothing changed". */
export function confirmWorth(today: string) {
  const st = useStore.getState();
  const month = monthOf(today);
  smooth();
  st.upsert('worth', { id: month, month, values: worthStart(selectWorth(st), month), updatedAt: Date.now() });
}

export function toggleNoSpend(date: string) {
  const st = useStore.getState();
  smooth();
  st.patchJournal(date, { noSpend: !st.journalFor(date).noSpend });
}
