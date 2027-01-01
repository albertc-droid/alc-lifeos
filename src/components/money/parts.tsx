// The parts of Money that have no twin in the look it was redrawn after (v1.41.0): bills, net worth, the wait list,
// plus the rows and settings the new screens reuse.
import { useState, useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { CatIcon, Sparkline, useMoney, useMoneyFmt } from '@/components/Money';
import {
  Btn, Callout, Chip, Empty, Field, Muted, Progress, RemoveX, Row, Section, T, Toggle,
} from '@/components/ui';
import { addDays, daysBetween, fmtDay } from '@/lib/dates';
import {
  ACCOUNT_KINDS, accountKind, CURRENCIES, dueText, EVERY, fmtMoney, fmtMonth, fmtMonthShort, monthlyCost, monthOf, netWorth, parseAmount, parseDue, parseWant, potPlan,
  potSaved, savedByWaiting, WAITS, wantsReady, wantsWaiting, worthSeries, worthStart,
} from '@/lib/money';
import { addToPot, confirmWorth, decideWant, getMoney, payBillNow, setMoney, setWorthValue, smooth } from '@/lib/moneyActions';
import { selectBills, selectWants, selectWorth, today, uid, useStore } from '@/lib/store';
import type { AccountKind, BillEvery, MoneyCategory, Pot, Want } from '@/lib/types';
import { workRate } from '@/lib/workHours';
import { useTheme } from '@/theme';
import { DISPLAY } from './kit';

export function CurrencyPicker({ bare }: { bare?: boolean }) {
  const m = useMoney();
  const [code, setCode] = useState('');
  const valid = (c: string) => { try { new Intl.NumberFormat(undefined, { style: 'currency', currency: c }); return /^[A-Z]{3}$/.test(c); } catch { return false; } };
  const body = (
    <>
      {!bare ? <T v="bodyMedium">Which currency do you use?</T> : null}
      <Row wrap style={{ gap: 6 }}>
        {CURRENCIES.map((c) => <Chip key={c} label={c} active={m.currency === c} onPress={() => setMoney({ currency: c })} />)}
      </Row>
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={code} onChangeText={(v) => setCode(v.toUpperCase().slice(0, 3))} placeholder="Other code, e.g. VND" accessibilityLabel="Currency code" autoCapitalize="characters" />
        </View>
        <Btn small kind="ghost" label="Use" disabled={!valid(code)} onPress={() => { setMoney({ currency: code }); setCode(''); }} />
      </Row>
    </>
  );
  return bare ? <View style={{ gap: 8 }}>{body}</View> : <Callout icon="cash-outline">{body}</Callout>;
}

export function CategoryRow({ cat, spent, budget, edit }: { cat: MoneyCategory; spent: number; budget: number | null; edit: boolean }) {
  const t = useTheme();
  const [val, setVal] = useState(budget ? String(budget) : '');
  const { f, hidden } = useMoneyFmt();
  const save = () => {
    const n = val.trim() ? parseAmount(val) : null;
    if (val.trim() && n === null) return;
    setMoney({ categories: getMoney().categories.map((c) => (c.id === cat.id ? { ...c, budget: n } : c)) });
  };
  const over = budget !== null && spent > budget;
  return (
    <View style={{ gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.lineSoft }}>
      <Row style={{ gap: 10 }}>
        <CatIcon cat={cat} />
        <T v="body" style={{ flex: 1 }} numberOfLines={1}>{cat.name}</T>
        {edit ? (
          <View style={{ width: 120 }}>
            <Field value={val} onChangeText={setVal} onBlur={save} onSubmitEditing={save} placeholder="Budget" secureTextEntry={hidden} keyboardType="decimal-pad" accessibilityLabel={`Monthly budget for ${cat.name}`} style={{ textAlign: 'right' }} />
          </View>
        ) : (
          <T v="small" c={over ? 'ember' : 'ink2'}>{f(spent)}{budget !== null ? ` / ${f(budget)}` : ''}</T>
        )}
      </Row>
      {!edit && budget !== null ? <View style={{ marginLeft: 42 }}><Progress value={spent / budget} /></View> : null}
    </View>
  );
}

// ---------- Bills ----------

export function BillsTab({ d }: { d: string }) {
  const t = useTheme();
  const bills = useStore(useShallow(selectBills));
  const { f } = useMoneyFmt();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [every, setEvery] = useState<BillEvery>('month');
  const [due, setDue] = useState('');
  const [auto, setAuto] = useState(false);
  const [err, setErr] = useState('');
  const total = bills.reduce((a, x) => a + monthlyCost(x), 0);

  const add = () => {
    const amt = parseAmount(amount);
    const date = parseDue(due || 'today', d);
    if (!name.trim()) return setErr('Give it a name, e.g. Rent or Netflix.');
    if (amt === null) return setErr('Add the amount, e.g. 15.99.');
    if (!date) return setErr('When is it next due? A day like 15, or a date like 3 Jan.');
    smooth();
    useStore.getState().upsert('bills', {
      id: uid(), name: name.trim(), amount: amt, every, due: date, day: Number(date.slice(8, 10)), categoryId: 'bills', auto,
      createdAt: Date.now(), updatedAt: Date.now(),
    });
    setName(''); setAmount(''); setDue(''); setAuto(false); setErr('');
  };

  return (
    <>
      <Section label="Bills & subscriptions" meta={bills.length ? `about ${f(total)} a month` : undefined} gap={2}
        hint={bills.length ? undefined : 'Rent, phone, streaming, gym, insurance… Today warns you 3 days before each one.'}>
        {bills.map((x) => {
          const late = x.due < d;
          return (
            <Row key={x.id} style={{ minHeight: 56, borderBottomWidth: 1, borderColor: t.lineSoft }}>
              <View style={{ flex: 1, gap: 1, paddingVertical: 6 }}>
                <T v="bodyMedium" numberOfLines={1}>{x.name}</T>
                <T v="meta" c={late ? 'ember' : 'mute'}>{f(x.amount)} {EVERY.find((e) => e.every === x.every)?.per} · {dueText(x.due, d, x.auto)}{x.auto ? ' · pays itself' : ''}</T>
              </View>
              {!x.auto && daysBetween(d, x.due) <= 7 ? <Chip label="Paid" onPress={() => payBillNow(x, d)} /> : null}
              <RemoveX label={`Remove ${x.name}`} onPress={() => { smooth(); useStore.getState().remove('bills', x.id); }} />
            </Row>
          );
        })}
        {bills.length > 1 ? <Muted style={{ paddingTop: 8 }}>That's about {f(total * 12)} a year. Anything you'd cancel?</Muted> : null}
      </Section>

      <Section label="Add a bill" gap={10}>
        <Row>
          <View style={{ flex: 2 }}><Field value={name} onChangeText={setName} placeholder="Name, e.g. Netflix" accessibilityLabel="Bill name" /></View>
          <View style={{ flex: 1 }}><Field value={amount} onChangeText={setAmount} placeholder="Amount" keyboardType="decimal-pad" accessibilityLabel="Bill amount" /></View>
        </Row>
        <Row wrap style={{ gap: 6 }}>
          {EVERY.map((e) => <Chip key={e.every} label={e.label} active={every === e.every} onPress={() => setEvery(e.every)} />)}
        </Row>
        <Field value={due} onChangeText={setDue} onSubmitEditing={add} placeholder="Next due: 15, or 3 Jan (empty = today)" accessibilityLabel="Next due" />
        <Row wrap style={{ gap: 8 }}>
          <Chip label="Pays itself (direct debit)" active={auto} accessibilityRole="checkbox" onPress={() => setAuto((v) => !v)} />
        </Row>
        {err ? <Muted style={{ color: t.ember }}>{err}</Muted> : <Muted>Paying a bill logs it as a spend under Bills. One that pays itself is logged by itself on the day.</Muted>}
        <View style={{ alignItems: 'flex-start' }}><Btn label="Add bill" icon="add" onPress={add} disabled={!name.trim() || !amount.trim()} /></View>
      </Section>
    </>
  );
}

// ---------- Pots ----------

export function PotRow({ p, d }: { p: Pot; d: string }) {
  const t = useTheme();
  const { f, hidden } = useMoneyFmt();
  const [amt, setAmt] = useState('');
  const [open, setOpen] = useState(false);
  const saved = potSaved(p);
  const plan = potPlan(p, d);
  const n = parseAmount(amt);
  const move = (sign: 1 | -1) => { if (n === null) return; addToPot(p, sign * n, d); setAmt(''); };
  return (
    <View style={{ gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderColor: t.lineSoft }}>
      <Row>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyMedium">{p.name}</T>
          <T v="small" c="mute">
            {f(saved)}{p.target ? ` of ${f(p.target)}` : ' saved'}
            {plan?.done ? ' · reached!' : plan?.perMonth ? ` · ${f(plan.perMonth)} a month to make ${fmtMonthShort(p.by!)}` : plan?.months === 0 ? ` · ${fmtMonthShort(p.by!)} has passed` : ''}
          </T>
        </View>
        <RemoveX label={`Remove ${p.name}`} onPress={() => { smooth(); useStore.getState().remove('pots', p.id); }} />
      </Row>
      {p.target ? <Progress value={saved / p.target} /> : null}
      <Row>
        <View style={{ flex: 1 }}><Field value={amt} onChangeText={setAmt} onSubmitEditing={() => move(1)} placeholder="Amount" keyboardType="decimal-pad" accessibilityLabel={`Amount for ${p.name}`} /></View>
        <Btn small label="Add" icon="add" disabled={n === null} onPress={() => move(1)} a11y={`Add to ${p.name}`} />
        <Btn small kind="ghost" label="Take out" disabled={n === null} onPress={() => move(-1)} a11y={`Take out of ${p.name}`} />
      </Row>
      {p.log?.length ? (
        <Toggle label="History" meta={`${p.log.length}`} open={open} onToggle={() => setOpen((v) => !v)}>
          {[...p.log].reverse().map((e) => (
            <Row key={e.id} style={{ minHeight: 36 }}>
              <T v="small" c="ink2" style={{ flex: 1 }}>{fmtDay(e.date)}</T>
              <T v="small">{f(e.amount, { sign: true })}</T>
              <RemoveX label={`Remove ${f(e.amount)} on ${fmtDay(e.date)}`} onPress={() => useStore.getState().patch('pots', p.id, { log: p.log.filter((x) => x.id !== e.id) })} />
            </Row>
          ))}
        </Toggle>
      ) : null}
    </View>
  );
}

// ---------- Net worth ----------

export function WorthTab({ d }: { d: string }) {
  const t = useTheme();
  const m = useMoney();
  const worth = useStore(useShallow(selectWorth));
  const month = monthOf(d);
  const current = useStore((s) => s.worth?.[month]);
  const values = current && !current.deleted ? current.values : worthStart(worth, month);
  const checked = !!current && !current.deleted && Object.keys(current.values ?? {}).length > 0;
  const series = worthSeries(worth, m.accounts);
  const total = netWorth(values, m.accounts);
  const prev = series.filter((x) => x.month < month).pop();
  const { f } = useMoneyFmt();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [history, setHistory] = useState(false);

  const addAccount = () => {
    if (!name.trim()) return;
    smooth();
    setMoney({ accounts: [...getMoney().accounts, { id: uid(), name: name.trim(), kind, debt: isDebt(kind) }] });
    setName(''); setKind('bank');
  };

  return (
    <>
      <Section label="Net worth" meta={fmtMonth(month, d)} gap={10}
        hint={m.accounts.length ? 'Once a month, type what each account holds. Last month\'s numbers are filled in for you.' : 'Add your accounts below: bank, savings, investments, crypto, and anything you owe (a card, a loan).'}>
        {m.accounts.length ? (
          <>
            <Row style={{ alignItems: 'baseline' }}>
              <T v="number" style={{ fontFamily: DISPLAY }}>{f(total)}</T>
              {prev ? <T v="small" c={total - prev.total < 0 ? 'ember' : 'mute'}>{Math.abs(total - prev.total) < 0.005 ? 'no change' : f(total - prev.total, { sign: true })} since {fmtMonth(prev.month, d)}</T> : null}
            </Row>
            <Sparkline values={[...series.filter((x) => x.month < month).map((x) => x.total), total]} />
            {m.accounts.map((a) => <AccountRow key={a.id} id={a.id} name={a.name} debt={!!a.debt} month={month} value={values[a.id]} />)}
            {!checked ? (
              <View style={{ alignItems: 'flex-start' }}>
                <Btn small kind="ghost" icon="checkmark" label={prev ? 'Nothing changed, save it' : 'Save this month'} onPress={() => confirmWorth(d)} />
              </View>
            ) : <Muted>Saved for {fmtMonth(month)}.</Muted>}
          </>
        ) : null}
      </Section>

      <Section label="Add an account" gap={10}>
        <Row>
          <View style={{ flex: 1 }}><Field value={name} onChangeText={setName} onSubmitEditing={addAccount} placeholder="e.g. Bank, Savings, Credit card" accessibilityLabel="Account name" /></View>
          <Btn label="Add" icon="add" onPress={addAccount} disabled={!name.trim()} />
        </Row>
        <KindChips value={kind} onPick={setKind} />
        {isDebt(kind) ? <Muted>Money you owe: it counts as minus.</Muted> : null}
      </Section>

      {series.length ? (
        <Toggle label="Month by month" meta={`${series.length}`} open={history} onToggle={() => setHistory((v) => !v)}>
          {[...series].reverse().map((x) => (
            <Row key={x.month} style={{ minHeight: 36, borderBottomWidth: 1, borderColor: t.lineSoft }}>
              <T v="small" c="ink2" style={{ flex: 1 }}>{fmtMonth(x.month, d)}</T>
              <T v="smallMedium">{f(x.total)}</T>
            </Row>
          ))}
        </Toggle>
      ) : null}
    </>
  );
}

/** Money owed counts against net worth. */
const isDebt = (kind: AccountKind) => kind === 'card' || kind === 'loan';

function KindChips({ value, onPick }: { value: AccountKind; onPick: (k: AccountKind) => void }) {
  return (
    <Row wrap style={{ gap: 6 }}>
      {ACCOUNT_KINDS.map((x) => <Chip key={x.kind} label={x.label} active={value === x.kind} onPress={() => onPick(x.kind)} />)}
    </Row>
  );
}

export function AccountRow({ id, name, debt, month, value }: { id: string; name: string; debt: boolean; month: string; value?: number }) {
  const t = useTheme();
  const { hidden } = useMoneyFmt();
  const account = useMoney().accounts.find((a) => a.id === id);
  const kind = account ? accountKind(account) : debt ? 'loan' : 'bank';
  const [typing, setTyping] = useState(false);
  const [val, setVal] = useState(value !== undefined ? String(value) : '');
  useEffect(() => { setVal(value !== undefined ? String(value) : ''); }, [value]);
  const save = () => {
    if (!val.trim()) { if (value !== undefined) setWorthValue(month, id, null); return; }
    const n = val.trim() === '0' ? 0 : parseAmount(val);
    if (n !== null && n !== value) setWorthValue(month, id, n);
  };
  return (
    <View style={{ borderBottomWidth: 1, borderColor: t.lineSoft }}>
    <Row style={{ gap: 10, minHeight: 52 }}>
      <Pressable style={{ flex: 1, gap: 1 }} onPress={() => { smooth(false); setTyping((v) => !v); }} accessibilityRole="button" aria-expanded={typing} accessibilityLabel={`${name}, change its type`}>
        <T v="body" numberOfLines={1}>{name}</T>
        <T v="meta" c="mute">{`${ACCOUNT_KINDS.find((x) => x.kind === kind)?.label}${debt ? ' · owed' : ''} ›`}</T>
      </Pressable>
      <View style={{ width: 140 }}>
        <Field value={val} onChangeText={setVal} onBlur={save} onSubmitEditing={save} placeholder="0" secureTextEntry={hidden} keyboardType="decimal-pad" accessibilityLabel={`${name} this month`} style={{ textAlign: 'right' }} />
      </View>
      <RemoveX label={`Remove account ${name}`} onPress={() => { smooth(); setMoney({ accounts: getMoney().accounts.filter((a) => a.id !== id) }); }} />
    </Row>
    {typing ? (
      <View style={{ paddingBottom: 10 }}>
        <KindChips value={kind} onPick={(k) => { smooth(); setMoney({ accounts: getMoney().accounts.map((a) => (a.id === id ? { ...a, kind: k, debt: isDebt(k) } : a)) }); setTyping(false); }} />
      </View>
    ) : null}
    </View>
  );
}

// ---------- Wait list ----------

export function WaitTab({ d }: { d: string }) {
  const t = useTheme();
  const wants = useStore(useShallow(selectWants));
  const { f } = useMoneyFmt();
  const [text, setText] = useState('');
  const [wait, setWait] = useState(30);
  const [past, setPast] = useState(false);
  const ready = wantsReady(wants, d);
  const waiting = wantsWaiting(wants, d);
  const decided = wants.filter((w) => w.decision).sort((a, b) => (b.decidedOn ?? '').localeCompare(a.decidedOn ?? ''));
  const saved = savedByWaiting(wants);
  const p = parseWant(text);

  const add = () => {
    if (!p.name) return;
    smooth();
    useStore.getState().upsert('wants', { id: uid(), name: p.name, price: p.price, addedOn: d, until: addDays(d, wait), createdAt: Date.now(), updatedAt: Date.now() });
    setText('');
  };

  return (
    <>
      <Section label="Wait list" gap={10} meta={saved > 0 ? `${f(saved)} saved by waiting` : undefined}
        hint="Want to buy something? Park it here first. When the wait is over, Today asks if you still want it.">
        <Row>
          <View style={{ flex: 1 }}><Field value={text} onChangeText={setText} onSubmitEditing={add} placeholder="e.g. Headphones 250" accessibilityLabel="Something you want to buy" /></View>
          <Btn label="Park it" icon="hourglass-outline" onPress={add} disabled={!p.name} />
        </Row>
        <Row wrap style={{ gap: 6 }}>
          <Muted>Wait</Muted>
          {WAITS.map((w) => <Chip key={w.days} label={w.label} active={wait === w.days} onPress={() => setWait(w.days)} />)}
        </Row>
      </Section>

      {ready.length ? (
        <Section label="Still want it?" gap={12}>
          {ready.map((w) => <WantRow key={w.id} w={w} d={d} ready />)}
        </Section>
      ) : null}

      <Section label="Cooling off" gap={2}>
        {waiting.length ? waiting.map((w) => <WantRow key={w.id} w={w} d={d} />) : <Empty text="Nothing waiting." />}
      </Section>

      {decided.length ? (
        <Toggle label="Decided" meta={`${decided.length}`} open={past} onToggle={() => setPast((v) => !v)}>
          {decided.map((w) => (
            <Row key={w.id} style={{ minHeight: 40, borderBottomWidth: 1, borderColor: t.lineSoft }}>
              <T v="small" style={{ flex: 1 }} numberOfLines={1}>{w.name}{w.price ? ` · ${f(w.price)}` : ''}</T>
              <T v="meta" c="mute">{w.decision === 'bought' ? 'bought' : 'let go'}{w.decidedOn ? ` · ${fmtDay(w.decidedOn)}` : ''}</T>
              <RemoveX label={`Remove ${w.name}`} onPress={() => useStore.getState().remove('wants', w.id)} />
            </Row>
          ))}
        </Toggle>
      ) : null}
    </>
  );
}

function WantRow({ w, d, ready }: { w: Want; d: string; ready?: boolean }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const left = daysBetween(d, w.until);
  return (
    <View style={{ gap: 8, paddingVertical: 6, borderBottomWidth: ready ? 0 : 1, borderColor: t.lineSoft }}>
      <Row>
        <View style={{ flex: 1, gap: 1 }}>
          <T v="bodyMedium" numberOfLines={1}>{w.name}{w.price ? ` · ${f(w.price)}` : ''}</T>
          <T v="meta" c="mute">{ready ? `Parked ${daysBetween(w.addedOn, d)} days ago` : `${left} ${left === 1 ? 'day' : 'days'} to go · ask again ${fmtDay(w.until)}`}</T>
        </View>
        {!ready ? <RemoveX label={`Remove ${w.name}`} onPress={() => { smooth(); useStore.getState().remove('wants', w.id); }} /> : null}
      </Row>
      {ready ? (
        <Row wrap style={{ gap: 6 }}>
          <Chip label="Bought it" onPress={() => decideWant(w, 'bought', d)} />
          <Chip label="Don't want it" onPress={() => decideWant(w, 'skipped', d)} />
          <Chip label="Wait a week" onPress={() => decideWant(w, 'later', d)} />
        </Row>
      ) : null}
    </View>
  );
}

// ---------- settings ----------

/** Price in hours (v1.72.0): what an hour of their work is worth. Empty boxes fall back to the last salary logged and 40 hours. */
function WorkHours() {
  const m = useMoney();
  const [pay, setPay] = useState(m.work?.pay ? String(m.work.pay) : '');
  const [hours, setHours] = useState(m.work?.hours ? String(m.work.hours) : '');
  const keep = (changes: { pay?: number | null; hours?: number | null }) => setMoney({ work: { ...getMoney().work, ...changes } });
  const rate = workRate({ work: { pay: pay.trim() ? parseAmount(pay) : null, hours: Number(hours) || null } }, 0);
  return (
    <Section label="Price in hours" gap={8} hint="Can I afford it? also says how long you’d work for it. Leave these empty to use the last salary you logged and a 40-hour week. Never sent to an AI.">
      <Row>
        <View style={{ flex: 2 }}><Field value={pay} onChangeText={(v) => { setPay(v); keep({ pay: v.trim() ? parseAmount(v) : null }); }} placeholder="Pay a month: 12jt" keyboardType="numbers-and-punctuation" accessibilityLabel="Your pay a month" /></View>
        <View style={{ flex: 1 }}><Field value={hours} onChangeText={(v) => { setHours(v); const n = Number(v.replace(',', '.')); keep({ hours: n > 0 && n <= 120 ? n : null }); }} placeholder="40 h a week" keyboardType="decimal-pad" accessibilityLabel="Hours you work a week" /></View>
      </Row>
      {rate ? <Muted>{`An hour of your work is about ${fmtMoney(Math.round(rate.rate), m.currency)}.`}</Muted> : null}
    </Section>
  );
}

export function MoneySettingsToggle({ start = false }: { start?: boolean }) {
  const t = useTheme();
  const m = useMoney();
  const [open, setOpen] = useState(start);
  const [cat, setCat] = useState('');
  const addCat = () => {
    const n = cat.trim();
    if (!n) return;
    setMoney({ categories: [...getMoney().categories, { id: uid(), name: n, icon: 'pricetag-outline' }] });
    setCat('');
  };
  return (
    <Toggle label="Money settings" meta={m.currency ?? 'no currency'} open={open} onToggle={() => setOpen((v) => !v)}>
      <View style={{ gap: 18, paddingTop: 6 }}>
        <Section label="Currency" gap={8}><CurrencyPicker bare /></Section>
        <Section label="Buddy" gap={8} hint="Buddy reads totals, budgets, bills, pots, net worth and the wait list (never notes) to nudge you and mention money in the morning briefing.">
          <Row><Chip label="Buddy can see my money" active={m.buddy !== false} accessibilityRole="checkbox" onPress={() => setMoney({ buddy: m.buddy === false })} /></Row>
        </Section>
        <WorkHours />
        <Section label="Categories" gap={2}>
          {m.categories.map((c) => (
            <Row key={c.id} style={{ minHeight: 44, borderBottomWidth: 1, borderColor: t.lineSoft }}>
              <CatIcon cat={c} />
              <T v="body" style={{ flex: 1 }}>{c.name}</T>
              {c.id !== 'other' ? <RemoveX label={`Remove category ${c.name}`} onPress={() => setMoney({ categories: getMoney().categories.filter((x) => x.id !== c.id) })} /> : null}
            </Row>
          ))}
          <Row style={{ paddingTop: 8 }}>
            <View style={{ flex: 1 }}><Field value={cat} onChangeText={setCat} onSubmitEditing={addCat} placeholder="New category, e.g. Kids" accessibilityLabel="New category" /></View>
            <Btn small kind="ghost" label="Add" icon="add" onPress={addCat} disabled={!cat.trim()} />
          </Row>
          <Muted style={{ paddingTop: 6 }}>Spends in a removed category count under Other.</Muted>
        </Section>
      </View>
    </Toggle>
  );
}
