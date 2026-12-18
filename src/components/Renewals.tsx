import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { LayoutAnimation, Platform, Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { comingUp, fmtDate, kindOf, newDate, renewalState, renewed, renewedOn, repeatLabel, statusText, unrenewed, type RenewalStatus } from '@/lib/renewals';
import { tap, tick } from '@/lib/haptics';
import { selectAssets, uid, useStore } from '@/lib/store';
import type { Asset, AssetKind, RenewalDate } from '@/lib/types';
import { useTheme } from '@/theme';
import { Btn, Section, T } from './ui';

const native = Platform.OS !== 'web';
/** A soft re-layout, so a row that moves after "Renewed" glides to its new place instead of jumping. */
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity')); };

/** Change one date of a thing. */
export function patchDate(asset: Asset, dateId: string, fn: (r: RenewalDate) => RenewalDate) {
  useStore.getState().patch('assets', asset.id, { dates: (asset.dates ?? []).map((x) => (x.id === dateId ? fn(x) : x)) });
}

/** Renewed today (or on `on`): the date moves one repeat on, or to the date given. */
export function renewNow(asset: Asset, date: RenewalDate, on: string, due?: string | null) {
  smooth();
  tap();
  patchDate(asset, date.id, (r) => renewed(r, on, due));
}

/** Take a renewal made on `on` back. */
export function undoRenew(asset: Asset, date: RenewalDate, on: string) {
  smooth();
  tick();
  patchDate(asset, date.id, (r) => unrenewed(r, on));
}

/** A new thing with its first date; returns its id. */
export function addAsset(name: string, kind: AssetKind, first?: { due: string; label?: string | null; everyMonths?: number | null } | null): string {
  const id = uid();
  smooth();
  tap();
  useStore.getState().upsert('assets', {
    id, name, kind, notes: '', createdAt: Date.now(), updatedAt: Date.now(),
    dates: first ? [newDate(uid(), kind, first.due, { label: first.label, everyMonths: first.everyMonths })] : [],
  });
  return id;
}

/** The colour of the "when" line: ember once passed, ink inside the warning window, quieter otherwise. */
const tone = (s: RenewalStatus): 'ember' | 'ink' | 'mute' => (s === 'late' ? 'ember' : s === 'soon' ? 'ink' : 'mute');

/**
 * One date: the thing's icon, "Yaris Cross · Insurance", "Renews in 3 weeks · 10 Jan · every year", and Renewed (one tap,
 * when it repeats and is close) or Undo (the day it was renewed). The row opens the thing's page.
 */
export function RenewalRow({ asset, date, d, last, compact }: { asset: Asset; date: RenewalDate; d: string; last?: boolean; compact?: boolean }) {
  const t = useTheme();
  const s = renewalState(date, asset.kind, d);
  const k = kindOf(asset.kind);
  const done = renewedOn(date, d);
  const line = [statusText(date, asset.kind, d), fmtDate(date.due, d), date.everyMonths ? repeatLabel(date.everyMonths).toLowerCase() : null].filter(Boolean).join(' · ');
  const title = asset.dates.length > 1 || date.label !== k.date ? `${asset.name} · ${date.label}` : asset.name;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: compact ? 52 : 60, borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft }}>
      <Pressable onPress={() => router.push({ pathname: '/asset', params: { id: asset.id } })} accessibilityRole="button"
        accessibilityLabel={`${title}. ${line}. Open`}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: t.block }}>
          <Ionicons name={k.icon as never} size={18} color={s.status === 'ok' ? t.ink2 : t.ember} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyMedium" numberOfLines={1}>{title}</T>
          <T v="small" c={tone(s.status)} numberOfLines={1}>{line}</T>
        </View>
      </Pressable>
      {done
        ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" a11y={`Undo renewing ${title}`} onPress={() => undoRenew(asset, date, d)} />
        : date.everyMonths && s.status !== 'ok'
          ? <Btn small kind="ghost" icon="checkmark" label="Renewed" a11y={`Mark ${title} renewed today`} onPress={() => renewNow(asset, date, d)} />
          : null}
    </View>
  );
}

/**
 * Today's "Renewals" card (v1.38.0): only dates that have passed or are inside their warning window, at most three. Nothing
 * close: no card at all, so it never nags.
 */
export function RenewalsCard({ d }: { d: string }) {
  const t = useTheme();
  const assets = useStore(useShallow(selectAssets));
  const close = comingUp(assets, d, 3);
  // Keep a date on screen the day it was renewed, so Undo stays in reach.
  const doneToday = assets.flatMap((asset) => (asset.dates ?? []).filter((date) => renewedOn(date, d)).map((date) => ({ asset, date })))
    .filter((x) => !close.some((c) => c.date.id === x.date.id));
  const rows = [...close, ...doneToday].slice(0, 4);
  if (!rows.length) return null;
  return (
    <Section label="Renewals" right={<Btn small kind="quiet" label="All" icon="shield-checkmark-outline" a11y="Open Renewals" onPress={() => router.push('/renewals')} />} gap={0}>
      {rows.map((x, i) => <RenewalRow key={x.date.id} asset={x.asset} date={x.date} d={d} compact last={i === rows.length - 1} />)}
      {!close.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6 }}>
          <Ionicons name="checkmark-circle" size={14} color={t.ember} />
          <T v="small" c="mute">Nothing else coming up.</T>
        </View>
      ) : null}
    </Section>
  );
}
