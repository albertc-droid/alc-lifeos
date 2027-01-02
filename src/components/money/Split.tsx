// Split a bill (v1.49.0): who's in, who paid, and how (equally, by what each had, or typed amounts). Saving logs only MY
// share as the spend; the others' parts wait until they're marked paid. Also the Money page that lists who owes whom.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Share, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Chip, Field, Muted, RemoveX, Row, Section, Segmented, T } from '@/components/ui';
import { spendCategory } from '@/lib/buddy';
import { fmtDay, pastDayLabel } from '@/lib/dates';
import { success, tick } from '@/lib/haptics';
import { convertLine, fmtPaid, receiptHome } from '@/lib/abroad';
import { fmtMoney, parseAmount, parseWant } from '@/lib/money';
import { addSpend, smooth } from '@/lib/moneyActions';
import { alreadyLogged, draftFrom, type Draft } from '@/lib/receipt';
import { canSnap, keepReceipt, pickReceipt, readReceipt, type Photo } from '@/lib/receiptRead';
import { billLines, byPerson, equalParts, itemParts, makeSplit, openDebts, owedTotal, settled, shareText, sliceLine, splitLine, splitNames, unitFor, type Debt, type SplitItem } from '@/lib/split';
import type { SplitDraft } from '@/lib/splitDraft';
import { selectSpends, selectTrips, today, uid, useStore } from '@/lib/store';
import type { BillLine, Spend } from '@/lib/types';
import { radius, useTheme } from '@/theme';

type Mode = 'equal' | 'items' | 'custom';

/** The share sheet; a browser without one gets the text copied. Says which happened. */
async function send(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    const nav = Platform.OS === 'web' ? (globalThis as { navigator?: { share?: unknown; clipboard?: { writeText: (x: string) => Promise<void> } } }).navigator : undefined;
    if (Platform.OS !== 'web' || nav?.share) { await Share.share({ message: text }); return 'shared'; }
    await nav!.clipboard!.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

function SendButton({ text, label = 'Share', small }: { text: () => string; label?: string; small?: boolean }) {
  const [said, setSaid] = useState('');
  return <Btn small={small} kind="ghost" icon="share-outline" label={said || label}
    onPress={() => void send(text()).then((r) => setSaid(r === 'copied' ? 'Copied' : r === 'failed' ? 'Couldn’t share' : ''))} />;
}

/** Mark a debt paid; returns how to take that back. */
function setPaid(d: Debt, on: string | null) {
  const s = useStore.getState();
  const sp = s.spends?.[d.spendId];
  if (sp?.split) s.patch('spends', sp.id, { split: settled(sp.split, d, on) });
}

// ---------- tax, service and discounts ----------

/** How the total is made up: the food, each line on top or off, then the total. */
function BillBreakdown({ total, lines, currency }: { total: number; lines: BillLine[]; currency?: string | null }) {
  const { f } = useMoneyFmt();
  if (!lines.length) return null;
  const signed = (n: number) => (n < 0 ? `−${f(-n)}` : f(n));
  const unit = unitFor(total, currency);
  const food = Math.round(lines.reduce((a, l) => a - (l.included ? 0 : l.amount), total) / unit) * unit;
  const unlisted = lines.find((l) => l.name.startsWith('Unlisted'));
  const row = (name: string, value: string, strong?: boolean) => (
    <Row key={name} style={{ gap: 10, alignItems: 'flex-start' }}>
      <T v={strong ? 'bodyMedium' : 'body'} c={strong ? 'ink' : 'mute'} style={{ flex: 1 }}>{name}</T>
      <T v={strong ? 'bodyMedium' : 'body'} c={strong ? 'ink' : 'mute'}>{value}</T>
    </Row>
  );
  return (
    <View style={{ gap: 4 }}>
      {row('Food and drinks', f(food))}
      {lines.map((l) => row(l.included ? `${l.name} (in the prices)` : l.name, signed(l.amount)))}
      {row('Total', f(total), true)}
      {unlisted ? <Muted>{`${f(Math.abs(unlisted.amount))} isn’t on any line Buddy read. Check the receipt.`}</Muted> : null}
    </View>
  );
}

// ---------- one split, saved ----------

export function SplitView({ spend, onEdit }: { spend: Spend; onEdit: () => void }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const currency = useMoney().currency;
  const split = spend.split!;
  const d = today();
  const real = (n: number) => fmtMoney(n, currency);
  const lines = split.lines ?? [];
  const apart = (part: number) => sliceLine(part, split.total, lines, f, currency);
  const rows: { name: string; amount: number; paid: boolean; debt: Debt }[] = split.by
    ? [{ name: `You owe ${split.by}`, amount: spend.amount, paid: !!split.settledOn, debt: { spendId: spend.id, name: split.by, amount: spend.amount, note: '', date: spend.date, mine: true } }]
    : split.shares.map((x, index) => ({ name: x.name, amount: x.amount, paid: !!x.paidOn, debt: { spendId: spend.id, name: x.name, amount: x.amount, note: '', date: spend.date, mine: false, index } }));
  const remove = () => {
    smooth();
    useStore.getState().patch('spends', spend.id, { amount: split.total, split: null });
    router.back();
  };
  return (
    <View style={{ gap: 14 }}>
      <View>
        <T v="title">{f(split.total)}</T>
        <Muted>{`${spend.note || 'Bill'} · ${fmtDay(spend.date)}${split.by ? ` · ${split.by} paid` : ''}`}</Muted>
      </View>
      <BillBreakdown total={split.total} lines={lines} currency={currency} />
      <View style={{ gap: 4 }}>
        {rows.map((r, i) => (
          <View key={`${r.name}-${i}`}>
            <Row style={{ gap: 10, minHeight: 40 }}>
              <Ionicons name={r.paid ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={r.paid ? t.ember : t.mute} />
              <T v="body" style={{ flex: 1 }} c={r.paid ? 'mute' : 'ink'}>{r.name}</T>
              <T v="bodyMedium" c={r.paid ? 'mute' : 'ink'}>{f(r.amount)}</T>
              <Chip label={r.paid ? 'Paid ✓' : 'Mark paid'} active={r.paid} accessibilityRole="checkbox" onPress={() => { success(); smooth(false); setPaid(r.debt, r.paid ? null : d); }} />
            </Row>
            {apart(r.amount) ? <Muted style={{ paddingLeft: 28 }}>{apart(r.amount)}</Muted> : null}
          </View>
        ))}
        {!split.by ? <Muted>{`Your share: ${f(spend.amount)} (that’s what Money counts).`}</Muted> : <Muted>Your share is already in Money, so paying back logs nothing new.</Muted>}
        {!split.by && apart(spend.amount) ? <Muted>{apart(spend.amount)}</Muted> : null}
      </View>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Row>
          <Btn small kind="quiet" icon="create-outline" label="Edit" onPress={onEdit} />
          <Btn small kind="quiet" icon="close-outline" label="Remove split" onPress={remove} />
        </Row>
        <SendButton text={() => shareText(spend.amount, split, spend.note ?? '', fmtDay(spend.date), real, currency)} />
      </Row>
    </View>
  );
}

// ---------- the receipt's photo ----------

/** Snap or choose a receipt and have it read. `auto`: the camera opens by itself (phones). */
function PhotoBill({ auto, photo, onRead }: { auto?: boolean; photo?: Photo | null; onRead: (read: Draft, photo: Photo) => void }) {
  const t = useTheme();
  const m = useMoney();
  const [reading, setReading] = useState(false);
  const [msg, setMsg] = useState('');
  // A photo cancelled or replaced while it's being read: its answer is dropped.
  const run = useRef(0);

  const snap = async (from: 'camera' | 'library') => {
    const mine = ++run.current;
    try {
      const got = await pickReceipt(from);
      if (mine !== run.current || got === null) return;
      if (got === 'denied') { setMsg('Buddy isn’t allowed to use the camera. Turn it on in the phone’s Settings → Buddy → Camera, or choose a photo.'); return; }
      setMsg('');
      setReading(true);
      try {
        const { read } = await readReceipt(got);
        if (mine === run.current) onRead(draftFrom(read, m.categories, m.currency, today()), got);
      } catch (e) {
        if (mine === run.current) setMsg(e instanceof Error ? e.message : 'Couldn’t read it.');
      }
    } catch {
      if (mine === run.current) setMsg('That photo couldn’t be opened. Try another one.');
    }
    if (mine === run.current) setReading(false);
  };

  // Once the sheet has settled: iPhones refuse to open the camera while a sheet is still on its way in.
  useEffect(() => {
    if (!auto || !canSnap) return;
    const id = setTimeout(() => void snap('camera'), 700);
    return () => clearTimeout(id);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { run.current++; }, []);

  if (reading) {
    return (
      <Row style={{ gap: 8 }}>
        <ActivityIndicator color={t.mute} />
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite"><T v="bodyMedium">Reading your receipt…</T></View>
        <Btn small kind="quiet" label="Cancel" onPress={() => { run.current++; setReading(false); }} />
      </Row>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ gap: 10 }}>
        {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel="Your receipt" resizeMode="cover" style={{ width: 40, height: 52, borderRadius: radius.s, backgroundColor: t.block }} /> : null}
        <Row wrap style={{ gap: 8, flex: 1 }}>
          {canSnap ? <Btn small kind="ghost" icon="camera-outline" label={photo ? 'Snap again' : 'Snap the receipt'} onPress={() => void snap('camera')} /> : null}
          <Btn small kind={canSnap ? 'quiet' : 'ghost'} icon="image-outline" label={canSnap ? 'Choose a photo' : 'Use a receipt photo'} onPress={() => void snap('library')} />
        </Row>
      </Row>
      {msg ? <Muted style={{ color: t.ember }}>{msg}</Muted> : null}
    </View>
  );
}

// ---------- making or changing one ----------

interface Line extends SplitItem { id: string }

/** `spend`: an existing one to split or re-split. `draft`: from a receipt. `snap`: open the camera. `onSaved` gets the spend's id. */
/** `onDirty`: told whether there's work here that would be lost by closing (a read receipt, names, items). */
export function SplitEditor({ spend, draft, snap, onSaved, onDirty }: { spend?: Spend; draft?: SplitDraft | null; snap?: boolean; onSaved: (id: string) => void; onDirty?: (dirty: boolean) => void }) {
  const t = useTheme();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const d = today();
  const was = spend?.split ?? null;
  const spends = useStore(useShallow(selectSpends));
  const people = useStore((s) => s.people);
  const trips = useStore(useShallow(selectTrips));

  const [total, setTotal] = useState(String(was?.total ?? spend?.amount ?? draft?.total ?? ''));
  const [note, setNote] = useState(spend?.note ?? draft?.note ?? '');
  const [others, setOthers] = useState<string[]>(was?.shares.map((x) => x.name) ?? []);
  const [name, setName] = useState('');
  const [payer, setPayer] = useState<string | null>(was?.by ?? null);
  const [mode, setMode] = useState<Mode>(() => {
    if (draft?.items.length) return 'items';
    if (!was) return 'equal';
    const even = equalParts(was.total, was.shares.length + 1, m.currency);
    return was.shares.every((x, i) => x.amount === even[i + 1]) ? 'equal' : 'custom';
  });
  const [custom, setCustom] = useState<Record<string, string>>(() => Object.fromEntries((was?.shares ?? []).map((x) => [x.name, String(x.amount)])));
  const [items, setItems] = useState<Line[]>(() => (draft?.items ?? []).map((x) => ({ ...x, id: uid(), who: [] })));
  const [item, setItem] = useState('');
  const [charges, setCharges] = useState<BillLine[]>(() => draft?.charges ?? []);
  // A receipt read right here (v1.50.0).
  const [shot, setShot] = useState<{ read: Draft; photo: Photo } | null>(null);
  const keep = useStore((s) => !!s.settings.keepReceipts);

  const work = JSON.stringify([total, note, others, payer, mode, custom, items.map((x) => [x.name, x.price, x.who])]);
  const [opened] = useState(work);
  const dirty = work !== opened || !!shot || !!draft;
  useEffect(() => onDirty?.(dirty), [dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  const fill = (raw: Draft, photo: Photo) => {
    const read = receiptHome(raw, trips, d, m.currency);
    smooth();
    setShot({ read, photo });
    setTotal(read.amount === null ? '' : String(read.amount));
    if (!note.trim()) setNote(read.note);
    setItems((read.items ?? []).map((x) => ({ ...x, id: uid(), who: [] })));
    setCustom({});
    setCharges(read.charges ?? []);
    setMode(read.items?.length ? 'items' : 'equal');
  };

  const suggestions = useMemo(() => {
    const known = [...splitNames(spends), ...Object.values(people ?? {}).filter((p) => !p.deleted).map((p) => p.name)];
    return known.filter((n, i) => known.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i && !others.some((o) => o.toLowerCase() === n.toLowerCase())).slice(0, 8);
  }, [spends, people, others]);

  const addName = (raw: string) => {
    const n = raw.trim().slice(0, 40);
    setName('');
    if (!n || /^(me|i)$/i.test(n) || others.some((o) => o.toLowerCase() === n.toLowerCase()) || others.length >= 19) return;
    tick();
    smooth(false);
    setOthers([...others, n]);
  };
  const dropName = (i: number) => {
    smooth();
    if (payer === others[i]) setPayer(null);
    setOthers(others.filter((_, k) => k !== i));
    // People are numbered in `who` (0 = me), so the ones after move down.
    setItems(items.map((x) => ({ ...x, who: x.who.filter((w) => w !== i + 1).map((w) => (w > i + 1 ? w - 1 : w)) })));
  };
  const addItem = () => {
    const p = parseWant(item);
    if (p.price === null) return;
    tick();
    smooth(false);
    setItems([...items, { id: uid(), name: p.name || `Item ${items.length + 1}`, price: p.price, who: [] }]);
    setItem('');
  };

  const itemsSum = items.reduce((a, x) => a + x.price, 0);
  // With no total typed yet, the items are the bill.
  // "1200 yen" on a trip counts as money from home.
  const bill = parseAmount(convertLine(total, trips, d, m.currency).text) ?? (mode === 'items' && !total.trim() && itemsSum > 0 ? Math.round(itemsSum * 100) / 100 : null);
  const n = others.length + 1;
  const typed = others.map((o) => parseAmount(custom[o] ?? '') ?? 0);
  const assigned = typed.reduce((a, b) => a + b, 0);
  const parts = bill === null ? null
    : mode === 'equal' ? equalParts(bill, n, m.currency)
    : mode === 'items' ? itemParts(bill, items, n, m.currency)
    : [Math.round((bill - assigned) * 100) / 100, ...typed];
  const over = !!parts && parts[0] < -0.005;
  const ready = !!bill && others.length > 0 && !!parts && !over && (mode !== 'items' || items.length > 0);
  const extra = bill !== null && itemsSum > 0 ? Math.round((bill - itemsSum) * 100) / 100 : 0;
  const everyone = ['Me', ...others];
  // Only against a real total: with none typed, the items are the bill and there's nothing to explain. A saved split being
  // edited keeps its lines while its total stays the same.
  const lines = bill === null || !total.trim() ? []
    : itemsSum > 0 || charges.length ? billLines(bill, itemsSum, charges, m.currency)
    : was?.total === bill ? was.lines ?? [] : [];
  const when = shot?.read.date ?? draft?.date ?? d;
  // A new spend that looks like one already logged would be counted twice.
  const twin = !spend && shot ? alreadyLogged(spends, bill, when) : null;
  // Tax and service rarely reach a quarter of the bill: a bigger gap means a line was probably missed.
  const short = mode === 'items' && bill !== null && itemsSum > 0 && itemsSum < bill * 0.75;

  const save = () => {
    if (!ready || !parts || bill === null) return;
    const made = makeSplit(bill, others, parts, payer, lines);
    // Who had already paid stays paid, as long as their part didn't change.
    made.split.shares = made.split.shares.map((x) => ({ ...x, paidOn: was?.shares.find((o) => o.name === x.name && o.amount === x.amount)?.paidOn ?? null }));
    if (was?.by && was.by === payer && spend?.amount === made.amount) made.split.settledOn = was.settledOn;
    success();
    const categoryId = spend?.categoryId ?? spendCategory(shot?.read.categoryId ?? draft?.categoryId ?? null, note, m.categories);
    if (keep && shot) void keepReceipt(shot.photo, note.trim(), when).catch(() => false);
    if (spend) {
      useStore.getState().patch('spends', spend.id, { amount: made.amount, note: note.trim() || undefined, split: made.split });
      onSaved(spend.id);
    } else {
      onSaved(addSpend({ amount: made.amount, categoryId, note: note.trim(), date: when, split: made.split }).spend.id);
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <PhotoBill auto={snap} photo={shot?.photo} onRead={fill} />
      {shot ? (
        <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
          <Muted>{shot.read.amount === null ? 'The total wasn’t readable. Type it in, so tax and service are counted.'
            : items.length ? `Read ${items.length} ${items.length === 1 ? 'item' : 'items'}${when !== d ? ` from ${pastDayLabel(when, d).toLowerCase()}` : ''}. Check them against the receipt.`
            : 'Read the total, but not the items. Split it equally, or add them under By item.'}</Muted>
          {shot.read.was ? <Muted>{`${fmtPaid(shot.read.was)} on the receipt, converted at your trip’s rate.`}</Muted> : null}
          {shot.read.foreign ? <Muted style={{ color: t.ember }}>{`This receipt is in ${shot.read.foreign}. Amounts aren’t converted, so change them to ${m.currency}.`}</Muted> : null}
          {twin ? <Muted style={{ color: t.ember }}>{`You already logged ${fmtMoney(twin.amount, m.currency)}${twin.note ? ` for ${twin.note}` : ''}. To split that one, open it in Money → History → Split.`}</Muted> : null}
        </View>
      ) : null}
      <Row style={{ gap: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 2 }}><Field value={total} onChangeText={setTotal} placeholder="Total bill" keyboardType="decimal-pad" accessibilityLabel="Total bill" autoFocus={!total && !items.length && !snap} /></View>
        <View style={{ flex: 3 }}><Field value={note} onChangeText={setNote} placeholder="What for" accessibilityLabel="What the bill was for" /></View>
      </Row>

      <View style={{ gap: 8 }}>
        <T v="label" c="mute">With</T>
        {others.length ? (
          <Row wrap style={{ gap: 6 }}>
            {others.map((o, i) => <Chip key={o} label={`${o}  ✕`} active onPress={() => dropName(i)} />)}
          </Row>
        ) : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} onSubmitEditing={() => addName(name)} submitBehavior="submit" returnKeyType="done" placeholder="Name, then Add" accessibilityLabel="Add a person" />
          </View>
          <Btn small kind="ghost" icon="person-add-outline" label="Add" onPress={() => addName(name)} disabled={!name.trim()} />
        </Row>
        {suggestions.length ? <Row wrap style={{ gap: 6 }}>{suggestions.map((s) => <Chip key={s} label={`+ ${s}`} onPress={() => addName(s)} />)}</Row> : null}
      </View>

      {others.length ? (
        <>
          <View style={{ gap: 8 }}>
            <T v="label" c="mute">Who paid</T>
            <Row wrap style={{ gap: 6 }}>
              <Chip label="Me" active={!payer} onPress={() => { tick(); setPayer(null); }} />
              {others.map((o) => <Chip key={o} label={o} active={payer === o} onPress={() => { tick(); setPayer(o); }} />)}
            </Row>
          </View>

          <Segmented<Mode> label="How to split" value={mode} onChange={(v) => { smooth(false); setMode(v); }}
            options={[{ value: 'equal', label: 'Equally' }, { value: 'items', label: 'By item' }, { value: 'custom', label: 'Amounts' }]} />

          {mode === 'items' ? (
            <View style={{ gap: 12 }}>
              {items.map((x, i) => (
                <View key={x.id} style={{ gap: 6, borderBottomWidth: 1, borderColor: t.line, paddingBottom: 10 }}>
                  <Row style={{ gap: 8 }}>
                    <T v="bodyMedium" style={{ flex: 1 }}>{x.name}</T>
                    <T v="body">{f(x.price)}</T>
                    <RemoveX label={`Remove ${x.name}`} onPress={() => { smooth(); setItems(items.filter((y) => y.id !== x.id)); }} />
                  </Row>
                  <Row wrap style={{ gap: 6 }}>
                    {everyone.map((p, k) => {
                      const on = x.who.includes(k);
                      return <Chip key={p} label={p} active={on} accessibilityRole="checkbox"
                        onPress={() => { tick(); setItems(items.map((y, j) => (j === i ? { ...y, who: on ? y.who.filter((w) => w !== k) : [...y.who, k] } : y))); }} />;
                    })}
                  </Row>
                </View>
              ))}
              <Row>
                <View style={{ flex: 1 }}><Field value={item} onChangeText={setItem} onSubmitEditing={addItem} submitBehavior="submit" returnKeyType="done" placeholder="Fried rice 45k" accessibilityLabel="Add an item and its price" /></View>
                <Btn small kind="ghost" icon="add" label="Add" onPress={addItem} disabled={parseWant(item).price === null} />
              </Row>
              {short ? <Muted style={{ color: t.ember }}>{`The items add up to only ${f(itemsSum)}. One may be missing: check the receipt.`}</Muted> : null}
              <Muted>
                {!items.length ? 'Add what was ordered, then tap who had it.'
                  : `Tap who had each one. Nobody tapped means shared by all.${extra || lines.length ? ' Tax, service and discounts are shared in proportion.' : ''}`}
              </Muted>
            </View>
          ) : null}

          {bill !== null ? <BillBreakdown total={bill} lines={lines} currency={m.currency} /> : null}

          {parts ? (
            <View style={{ gap: 6 }}>
              {everyone.map((p, k) => {
                const apart = over || bill === null ? '' : sliceLine(parts[k], bill, lines, f, m.currency);
                return (
                  <View key={p}>
                    <Row style={{ gap: 10, minHeight: 36 }}>
                      <T v="body" style={{ flex: 1 }}>{p}</T>
                      {mode === 'custom' && k > 0 ? (
                        <View style={{ width: 140 }}><Field value={custom[p] ?? ''} onChangeText={(v) => setCustom({ ...custom, [p]: v })} placeholder="0" keyboardType="decimal-pad" accessibilityLabel={`${p}'s part`} /></View>
                      ) : <T v="bodyMedium" c={k === 0 && over ? 'ember' : 'ink'}>{f(parts[k])}</T>}
                    </Row>
                    {apart ? <Muted>{apart}</Muted> : null}
                  </View>
                );
              })}
              {over ? <Muted style={{ color: t.ember }}>{`That’s ${f(-parts[0])} more than the bill.`}</Muted>
                : mode === 'custom' ? <Muted>Type the others’ parts. Yours is what’s left.</Muted> : null}
            </View>
          ) : <Muted>Type the total.</Muted>}
        </>
      ) : (
        <View style={{ gap: 4 }}>
          {items.map((x) => (
            <Row key={x.id} style={{ gap: 8 }}>
              <T v="body" style={{ flex: 1 }}>{x.name}</T>
              <T v="body">{f(x.price)}</T>
            </Row>
          ))}
          {bill !== null ? <BillBreakdown total={bill} lines={lines} currency={m.currency} /> : null}
          <Muted>{items.length ? 'Now add who you’re with, then tap who had what.' : 'Add who you’re splitting with.'}</Muted>
        </View>
      )}

      <View style={{ alignItems: 'flex-end' }}>
        <Btn label={spend ? 'Save split' : parts && ready ? `Log my share · ${f(parts[0])}` : 'Log my share'} icon="checkmark" onPress={save} disabled={!ready} />
      </View>
    </View>
  );
}

// ---------- Money → Split bills ----------

export function SplitsTab({ d }: { d: string }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const currency = useMoney().currency;
  const spends = useStore(useShallow(selectSpends));
  const [undo, setUndo] = useState<{ text: string; debts: Debt[] } | null>(null);
  const debts = openDebts(spends);
  const people = byPerson(debts);
  const all = spends.filter((s) => s.split).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const owed = owedTotal(debts);
  const owe = owedTotal(debts, true);
  const paid = (list: Debt[], text: string) => { success(); smooth(false); list.forEach((x) => setPaid(x, d)); setUndo({ text, debts: list }); };
  const real = (n: number) => fmtMoney(n, currency);

  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 8 }}>
        <Btn icon="add" label="Split a bill" onPress={() => router.push('/split')} />
        {canSnap ? <Btn kind="ghost" icon="camera-outline" label="Snap a receipt to split" onPress={() => router.push({ pathname: '/split', params: { receipt: '1' } })} /> : null}
      </View>
      {debts.length ? (
        <View>
          <T v="title">{f(owed)}</T>
          <Muted>{`owed to you${owe ? ` · you owe ${f(owe)}` : ''}`}</Muted>
        </View>
      ) : <Muted>{all.length ? 'Everyone’s square.' : 'Split a dinner, a trip or a bill: Money logs only your share and remembers who owes what. Or just tell Buddy “split 300k dinner with Sam and Leo”.'}</Muted>}

      {undo ? (
        <Row style={{ gap: 6 }}>
          <Ionicons name="checkmark-circle" size={16} color={t.ember} />
          <Muted style={{ flex: 1 }}>{undo.text}</Muted>
          <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={() => { undo.debts.forEach((x) => setPaid(x, null)); setUndo(null); }} />
        </Row>
      ) : null}

      {people.map((g) => (
        <View key={`${g.mine}-${g.name}`} style={{ gap: 8, borderBottomWidth: 1, borderColor: t.line, paddingBottom: 14 }}>
          <Row style={{ gap: 8 }}>
            <T v="bodyMedium" style={{ flex: 1 }}>{g.mine ? `You owe ${g.name}` : `${g.name} owes you`}</T>
            <T v="bodyMedium" c={g.mine ? 'ember' : 'ink'}>{f(g.total)}</T>
          </Row>
          {g.debts.map((x) => (
            <Pressable key={`${x.spendId}-${x.index ?? ''}`} accessibilityRole="button" accessibilityLabel={`Open the split for ${x.note || 'bill'}`}
              onPress={() => router.push({ pathname: '/split', params: { id: x.spendId } })}>
              <Muted>{`${x.note || 'Bill'} · ${fmtDay(x.date)} · ${f(x.amount)}  ›`}</Muted>
            </Pressable>
          ))}
          <Row wrap style={{ gap: 6 }}>
            <Btn small kind="ghost" icon="checkmark" label={g.mine ? 'I paid it' : 'Paid'} a11y={g.mine ? `I paid ${g.name} back` : `${g.name} paid`}
              onPress={() => paid(g.debts, g.mine ? `Paid ${g.name} back` : `${g.name} is square`)} />
            {!g.mine ? <SendButton small label="Remind" text={() => [`Hi ${g.name}, a little reminder:`, ...g.debts.map((x) => `${x.note || 'Bill'} (${fmtDay(x.date)}): ${real(x.amount)}`), ...(g.debts.length > 1 ? [`Total: ${real(g.total)}`] : [])].join('\n')} /> : null}
          </Row>
        </View>
      ))}

      {all.length ? (
        <Section label="All splits" gap={10}>
          {all.slice(0, 30).map((s) => (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`${s.note || 'Bill'}, ${f(s.split!.total)}`} onPress={() => router.push({ pathname: '/split', params: { id: s.id } })}>
              <T v="body">{`${s.note || 'Bill'} · ${f(s.split!.total)}`}</T>
              <Muted>{`${fmtDay(s.date)} · ${splitLine(s.amount, s.split!, f)}`}</Muted>
            </Pressable>
          ))}
        </Section>
      ) : null}
    </View>
  );
}
