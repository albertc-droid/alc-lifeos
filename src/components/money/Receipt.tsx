// Snap a receipt (v1.46.0), inside the Log a spend sheet: a photo, a moment of reading, then the spend filled in to check.
// Nothing is logged until they tap Log it, and a photo that can't be read still leaves a form to fill in by hand.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, LayoutAnimation, Platform, Switch, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoney } from '@/components/Money';
import { Btn, Chip, Field, Muted, Row, T } from '@/components/ui';
import { addDays, pastDayLabel } from '@/lib/dates';
import { parseDoneDate } from '@/lib/drift';
import { tick } from '@/lib/haptics';
import { fmtMoney, parseAmount } from '@/lib/money';
import { addSpend } from '@/lib/moneyActions';
import { alreadyLogged, draftFrom, type Draft } from '@/lib/receipt';
import { fmtPaid, receiptHome } from '@/lib/abroad';
import { setSplitDraft } from '@/lib/splitDraft';
import { canSnap, keepReceipt, pickReceipt, readReceipt, type Photo } from '@/lib/receiptRead';
import { selectSpends, selectTrips, today, useStore } from '@/lib/store';
import { radius, useTheme } from '@/theme';

const smooth = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

type Step = { at: 'start'; msg?: string } | { at: 'reading'; photo: Photo } | { at: 'check'; photo: Photo; draft: Draft; msg?: string; by?: string };

/** `auto`: opened from search or a link to snap one, so the camera opens by itself on phones. */
export function Receipt({ auto, onBusy }: { auto?: boolean; onBusy: (busy: boolean) => void }) {
  const t = useTheme();
  const m = useMoney();
  const [step, set] = useState<Step>({ at: 'start' });
  const [done, setDone] = useState<{ text: string; undo: () => void } | null>(null);
  // A photo cancelled or replaced while it's being read: its answer is dropped.
  const run = useRef(0);
  const go = (s: Step) => { smooth(); set(s); onBusy(s.at !== 'start'); };

  const snap = async (from: 'camera' | 'library') => {
    const mine = ++run.current;
    try {
      const photo = await pickReceipt(from);
      if (mine !== run.current || photo === null) return;
      if (photo === 'denied') { go({ at: 'start', msg: 'Buddy isn’t allowed to use the camera. Turn it on in the phone’s Settings → Buddy → Camera, or choose a photo.' }); return; }
      setDone(null);
      go({ at: 'reading', photo });
      const empty = draftFrom({ receipt: false, shop: '', total: '', currency: '', date: '', what: '', category: '' }, m.categories, m.currency, today());
      try {
        const { read, by } = await readReceipt(photo);
        if (mine === run.current) go({ at: 'check', photo, draft: receiptHome(draftFrom(read, m.categories, m.currency, today()), selectTrips(useStore.getState()), today(), m.currency), by });
      } catch (e) {
        if (mine === run.current) go({ at: 'check', photo, draft: empty, msg: e instanceof Error ? e.message : 'Couldn’t read it.' });
      }
    } catch {
      if (mine === run.current) go({ at: 'start', msg: 'That photo couldn’t be opened. Try another one.' });
    }
  };
  const cancel = () => { run.current++; go({ at: 'start' }); };

  // Once the sheet has settled: iPhones refuse to open the camera while a sheet is still on its way in.
  useEffect(() => {
    if (!auto || !canSnap) return;
    const id = setTimeout(() => void snap('camera'), 700);
    return () => clearTimeout(id);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { run.current++; }, []);

  if (step.at === 'start') {
    return (
      <View style={{ gap: 8 }}>
        <Row wrap style={{ gap: 8 }}>
          {canSnap ? <Btn small kind="ghost" icon="camera-outline" label="Snap a receipt" onPress={() => void snap('camera')} /> : null}
          <Btn small kind={canSnap ? 'quiet' : 'ghost'} icon="image-outline" label={canSnap ? 'Choose a photo' : 'Read a receipt photo'} onPress={() => void snap('library')} />
        </Row>
        {step.msg ? <Muted style={{ color: t.ember }}>{step.msg}</Muted> : null}
        {done ? (
          <Row style={{ gap: 6 }}>
            <Ionicons name="checkmark-circle" size={16} color={t.ember} />
            <Muted style={{ flex: 1 }}>{done.text}</Muted>
            <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={() => { done.undo(); setDone(null); }} />
          </Row>
        ) : null}
      </View>
    );
  }
  if (step.at === 'reading') {
    return (
      <Row style={{ gap: 14 }}>
        <Thumb photo={step.photo} />
        <View style={{ flex: 1, gap: 8 }} accessibilityLiveRegion="polite">
          <Row style={{ gap: 8 }}><ActivityIndicator color={t.mute} /><T v="bodyMedium">Reading your receipt…</T></Row>
          <View style={{ alignItems: 'flex-start' }}><Btn small kind="quiet" label="Cancel" onPress={cancel} /></View>
        </View>
      </Row>
    );
  }
  return (
    <Check key={step.photo.uri} {...step} onAgain={() => void snap(canSnap ? 'camera' : 'library')} onCancel={cancel}
      onLogged={(text, undo) => { go({ at: 'start' }); setDone({ text, undo }); }} />
  );
}

function Thumb({ photo }: { photo: Photo }) {
  const t = useTheme();
  return <Image source={{ uri: photo.uri }} accessibilityLabel="Your receipt" resizeMode="cover"
    style={{ width: 72, height: 96, borderRadius: radius.m, backgroundColor: t.block }} />;
}

function Check({ photo, draft, msg, by, onAgain, onCancel, onLogged }: {
  photo: Photo; draft: Draft; msg?: string; by?: string; onAgain: () => void; onCancel: () => void; onLogged: (text: string, undo: () => void) => void;
}) {
  const t = useTheme();
  const m = useMoney();
  const d = today();
  const spends = useStore(useShallow(selectSpends));
  const keep = useStore((s) => !!s.settings.keepReceipts);
  const was = draft.was ?? null;
  const [amount, setAmount] = useState(draft.amount === null ? '' : String(draft.amount));
  const [note, setNote] = useState(draft.note);
  const [cat, setCat] = useState(draft.categoryId);
  const [date, setDate] = useState(draft.date);
  const [day, setDay] = useState('');
  const n = parseAmount(amount);
  const typed = day.trim() ? parseDoneDate(day, d) : null;
  const when = typed ?? date;
  const twin = alreadyLogged(spends, n, when);
  const ready = n !== null && (!day.trim() || typed !== null);
  const days = [...new Set([draft.date, d, addDays(d, -1)])];

  const log = () => {
    if (!ready) return;
    const r = addSpend({ amount: n, categoryId: cat, note: note.trim(), date: when, abroad: was && n === draft.amount ? was : null });
    if (keep) void keepReceipt(photo, note.trim(), when).catch(() => false);
    onLogged(`Logged ${fmtMoney(n, m.currency)}${note.trim() ? ` · ${note.trim()}` : ''}${when !== d ? ` · ${pastDayLabel(when, d)}` : ''}${r.driftName ? ` · ${r.driftName} reset in Drift` : ''}`, r.undo);
  };

  const split = () => {
    if (!ready) return;
    setSplitDraft({ total: n, note: note.trim(), categoryId: cat, date: when, items: draft.items ?? [], charges: draft.charges });
    if (keep) void keepReceipt(photo, note.trim(), when).catch(() => false);
    router.replace('/split');
  };

  return (
    <View style={{ gap: 14 }}>
      <Row style={{ gap: 14, alignItems: 'flex-start' }}>
        <Thumb photo={photo} />
        <View style={{ flex: 1, gap: 8 }}>
          <Field value={amount} onChangeText={setAmount} placeholder="Amount" keyboardType="decimal-pad" accessibilityLabel="Amount on the receipt" autoFocus={draft.amount === null} />
          <Field value={note} onChangeText={setNote} placeholder="Where, or what for" accessibilityLabel="Shop or note" />
        </View>
      </Row>
      {msg ? <Muted style={{ color: t.ember }}>{msg}</Muted>
        : draft.amount === null ? <Muted style={{ color: t.ember }}>The total wasn’t readable. Type it in.</Muted>
        : <Muted>{`Check the amount: ${n === null ? '–' : fmtMoney(n, m.currency)}.${by ? ` Read by ${by}.` : ''}`}</Muted>}
      {was ? <Muted>{`${fmtPaid(was)} on the receipt, converted at your trip’s rate.`}</Muted>
        : draft.foreign ? <Muted style={{ color: t.ember }}>{`This receipt is in ${draft.foreign}. The amount isn’t converted, so change it to ${m.currency}.`}</Muted> : null}
      {draft.items?.length ? <Muted>{`${draft.items.length} ${draft.items.length === 1 ? 'item' : 'items'} read. Tap Split it to share them out.`}</Muted> : null}
      {twin ? <Muted style={{ color: t.ember }}>{`You already logged ${fmtMoney(twin.amount, m.currency)}${twin.note ? ` for ${twin.note}` : ''} (${pastDayLabel(twin.date, d).toLowerCase()}). Is this the same one?`}</Muted> : null}

      <View style={{ gap: 8 }}>
        <T v="label" c="mute">Day</T>
        <Row wrap style={{ gap: 6 }}>
          {days.map((x) => <Chip key={x} label={pastDayLabel(x, d)} active={!typed && date === x} onPress={() => { tick(); setDay(''); setDate(x); }} />)}
        </Row>
        <Field value={day} onChangeText={setDay} placeholder="or type a day: 3 Dec, monday" accessibilityLabel="Day of the spend" />
        {day.trim() ? <Muted>{typed ? pastDayLabel(typed, d) : 'Try “3 Dec”, “monday” or “yesterday”.'}</Muted> : null}
      </View>

      <View style={{ gap: 8 }}>
        <T v="label" c="mute">Category</T>
        <Row wrap style={{ gap: 6 }}>
          {m.categories.map((c) => <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => { tick(); setCat(c.id); }} />)}
        </Row>
      </View>

      <Row style={{ justifyContent: 'space-between' }}>
        <Muted style={{ flex: 1 }}>Keep the photo in Files → Receipts</Muted>
        <Switch value={keep} onValueChange={(v) => useStore.getState().setSettings({ keepReceipts: v })} accessibilityLabel="Keep the photo in Files" />
      </Row>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Row>
          <Btn small kind="quiet" label="Cancel" onPress={onCancel} />
          <Btn small kind="quiet" icon="refresh" label="Another photo" onPress={onAgain} />
        </Row>
        <Row>
          <Btn small kind="ghost" label="Split it" icon="people-outline" onPress={split} disabled={!ready} />
          <Btn label="Log it" icon="checkmark" onPress={log} disabled={!ready} />
        </Row>
      </Row>
    </View>
  );
}
