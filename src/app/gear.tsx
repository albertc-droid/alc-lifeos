import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { HideAmounts, useMoney, useMoneyFmt } from '@/components/Money';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { isValidYmd } from '@/lib/dates';
import { agoText, parseDoneDate } from '@/lib/drift';
import { gearLine, gearState, isIdle, parseGear } from '@/lib/gear';
import { success, tap, tick } from '@/lib/haptics';
import { EVERY, fmtMoney, parseAmount } from '@/lib/money';
import { fmtDate } from '@/lib/renewals';
import { settle } from '@/lib/settle';
import { selectGear, selectHabits, today, uid, useStore } from '@/lib/store';
import type { Gear } from '@/lib/types';
import { radius, useTheme } from '@/theme';

const IDEAS = ['Gym 450k a month', 'Air fryer 1.2jt', 'Running shoes 900k', 'Netflix 120k a month'];

/** Cost per use (v1.72.0): what things have cost so far over how often they were used. Cheap things get cheaper; guilt gets a number. */
export default function GearPage() {
  const all = useStore(useShallow(selectGear));
  const m = useMoney();
  const d = today();
  const [line, setLine] = useState('');
  const p = parseGear(line);
  const live = all.filter((g) => !g.stoppedOn);
  const past = all.filter((g) => g.stoppedOn);
  const add = () => {
    if (!p.name || !p.price) return;
    success(); settle();
    useStore.getState().upsert('gear', { id: uid(), name: p.name, price: p.price, every: p.every, since: d, log: {}, habitId: null, fair: null, stoppedOn: null, createdAt: Date.now(), updatedAt: Date.now() });
    setLine('');
  };
  return (
    <Screen eyebrow="Money" title="Cost per use" back right={<HideAmounts />} sub="Is it worth it? Use it and find out.">
      <Section gap={8}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={line} onChangeText={setLine} onSubmitEditing={add} returnKeyType="done" placeholder="Gym 450k a month" accessibilityLabel="Something you paid for, and its price" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!p.name || !p.price} />
        </Row>
        {line.trim() ? <Muted>{!p.name ? 'Add what it is.' : !p.price ? 'Add what it costs: 1.2jt, or 450k a month.' : `${p.name}, ${fmtMoney(p.price, m.currency)}${p.every ? ` ${EVERY.find((x) => x.every === p.every)?.per ?? ''}` : ', paid once'}. Set when you got it after adding it.`}</Muted>
          : !all.length ? <Row wrap style={{ gap: 8 }}>{IDEAS.map((x) => <Chip key={x} label={x} onPress={() => setLine(x)} />)}</Row> : null}
      </Section>
      {live.map((g) => <GearCard key={g.id} g={g} d={d} />)}
      {!all.length ? <Empty text="Nothing tracked. Start with the thing you feel slightly guilty about." /> : null}
      {live.length ? <Muted>{`You can also tell Buddy: “used the ${live[0].name.toLowerCase()}”.`}</Muted> : null}
      {past.length ? <Section label="Retired" gap={12}>{past.map((g) => <GearCard key={g.id} g={g} d={d} />)}</Section> : null}
    </Screen>
  );
}

function GearCard({ g, d }: { g: Gear; d: string }) {
  const t = useTheme();
  const m = useMoney();
  const { f } = useMoneyFmt();
  const habitMap = useStore((s) => s.habits);
  const habits = useStore(useShallow(selectHabits));
  const st = gearState(g, habitMap, d);
  const [open, setOpen] = useState(false);
  const [since, setSince] = useState('');
  const [fair, setFair] = useState(g.fair ? String(g.fair) : '');
  const [price, setPrice] = useState(String(g.price));
  const usedToday = g.log?.[d] ?? 0;
  const patch = (changes: Partial<Gear>) => useStore.getState().patch('gear', g.id, changes);
  const use = (n: number) => {
    (n > 0 ? tap : tick)();
    const cur = useStore.getState().gear[g.id];
    const log = { ...cur.log };
    const next = (log[d] ?? 0) + n;
    if (next > 0) log[d] = next; else delete log[d];
    patch({ log });
  };
  const day = since.trim() ? (isValidYmd(since.trim()) ? since.trim() : parseDoneDate(since, d)) : null;
  const fairN = fair.trim() ? parseAmount(fair) : null;
  const priceN = parseAmount(price);
  const per = EVERY.find((x) => x.every === g.every)?.per;
  const line = gearLine(g, st, f);
  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 12, opacity: g.stoppedOn ? 0.75 : 1 }}>
      <Row style={{ alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyMedium">{g.name}</T>
          <Row style={{ alignItems: 'baseline', gap: 6 }} wrap>
            <T v="number">{st.per === null ? f(st.paid) : f(st.per)}</T>
            <T v="small" c="mute">{st.per === null ? 'and counting' : 'per use so far'}</T>
          </Row>
          <T v="small" c="mute">{[`${f(st.paid)} paid${g.every ? ` (${f(g.price)} ${per})` : ''}`, `${st.uses} ${st.uses === 1 ? 'use' : 'uses'}`, st.lastUsed ? `last ${agoText(st.idle)}` : null].filter(Boolean).join(' · ')}</T>
        </View>
        {g.stoppedOn ? null : usedToday ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" a11y={`Undo a use of ${g.name}`} onPress={() => use(-1)} /> : null}
      </Row>
      {g.stoppedOn ? <Muted>{`Retired ${fmtDate(g.stoppedOn, d)}.`}</Muted> : <T v="small" c={isIdle(g, st) ? 'ember' : 'ink2'}>{line}</T>}
      {g.stoppedOn ? (
        <Row wrap>
          <Btn small kind="ghost" label="Bring it back" icon="refresh" onPress={() => { settle(); tick(); patch({ stoppedOn: null }); }} />
          <ConfirmBtn label="Delete" onConfirm={() => { settle(); useStore.getState().remove('gear', g.id); }} />
        </Row>
      ) : (
        <>
          <Row><Btn small label={usedToday ? 'Used it again' : 'Used it today'} a11y={`Used ${g.name}`} icon="add" onPress={() => use(1)} /></Row>
          <Toggle label="Details" open={open} onToggle={() => setOpen((v) => !v)}>
            <View style={{ gap: 14 }}>
              <View style={{ gap: 6 }}>
                <Field label={`Got it ${fmtDate(g.since, d)}. Another day?`} value={since} onChangeText={setSince} placeholder="3 Dec, or 2026-06-01" autoCapitalize="none" />
                {since.trim() ? (day && day <= d ? <Row><Btn small kind="ghost" label={`Set to ${fmtDate(day, d)}`} onPress={() => { tick(); settle(); patch({ since: day }); setSince(''); }} /></Row> : <Muted>Try “3 Dec” or 2026-06-01.</Muted>) : null}
              </View>
              <Field label={g.every ? `Price ${per}` : 'Price'} value={price} keyboardType="numbers-and-punctuation"
                onChangeText={(v) => { setPrice(v); const n = parseAmount(v); if (n) patch({ price: n }); }} />
              {!priceN ? <Muted>That price isn’t readable, so the old one stays.</Muted> : null}
              <View style={{ gap: 6 }}>
                <Field label="What would one go cost elsewhere?" value={fair} keyboardType="numbers-and-punctuation" placeholder="A day pass: 75k"
                  onChangeText={(v) => { setFair(v); patch({ fair: v.trim() ? parseAmount(v) : null }); }} />
                {fairN && st.toGo !== null ? <Muted>{st.toGo ? `Pays for itself after ${st.toGo} more.` : `Cheaper than ${fmtMoney(fairN, m.currency)} a go already.`}</Muted> : null}
              </View>
              {habits.length ? (
                <View style={{ gap: 6 }}>
                  <T v="smallMedium" c="mute">Count a habit’s ticks as uses</T>
                  <Row wrap style={{ gap: 6 }}>
                    <Chip label="None" active={!g.habitId} onPress={() => { tick(); patch({ habitId: null }); }} />
                    {habits.map((h) => <Chip key={h.id} label={h.name} active={g.habitId === h.id} onPress={() => { tick(); patch({ habitId: h.id }); }} />)}
                  </Row>
                </View>
              ) : null}
              <Row wrap>
                <Btn small kind="ghost" label={g.every ? 'I cancelled it' : 'I don’t have it any more'} icon="archive-outline" onPress={() => { settle(); tick(); patch({ stoppedOn: d }); }} />
                <ConfirmBtn label="Delete" onConfirm={() => { settle(); useStore.getState().remove('gear', g.id); }} />
              </Row>
            </View>
          </Toggle>
        </>
      )}
    </View>
  );
}
