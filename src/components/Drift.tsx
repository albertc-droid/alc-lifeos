import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { LayoutAnimation, Platform, Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { addToLog, agoText, bigNumber, driftState, dueDrift, dueText, gapLabel, type DriftState } from '@/lib/drift';
import { tap, tick } from '@/lib/haptics';
import { selectDrift, uid, useStore } from '@/lib/store';
import type { Drift } from '@/lib/types';
import { useTheme } from '@/theme';
import { Btn, Section, T } from './ui';

const native = Platform.OS !== 'web';
/** A soft re-layout, so a row that moves after "Done" glides to its new place instead of jumping. */
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity')); };

/** Mark it done on a day (today by default): a light tap on phones, the row glides to its new place. */
export function markDone(item: Drift, date: string) {
  smooth();
  tap();
  useStore.getState().patch('drift', item.id, { log: addToLog(item.log, date) });
}

/** Take one date back out of its history (Undo, or a mistake in the list). */
export function unmarkDone(item: Drift, date: string) {
  smooth();
  tick();
  useStore.getState().patch('drift', item.id, { log: (item.log ?? []).filter((x) => x !== date) });
}

/** Start tracking something new; returns its id. */
export function addDrift(name: string, everyDays: number | null, doneOn?: string | null): string {
  const id = uid();
  smooth();
  tap();
  useStore.getState().upsert('drift', { id, name, everyDays, log: doneOn ? [doneOn] : [], areaId: null, createdAt: Date.now(), updatedAt: Date.now() });
  return id;
}

/** The colour of the number: ember when overdue, ink when due soon, quieter otherwise. */
function tone(s: DriftState): 'ember' | 'ink' | 'ink2' | 'mute' {
  if (s.status === 'overdue') return 'ember';
  if (s.status === 'soon') return 'ink';
  if (s.status === 'never') return 'mute';
  return 'ink2';
}

/**
 * One row: the days since in large numbers, the name, "last done 7 weeks ago · every 6 weeks", where it stands,
 * and a Done button (Undo once it's been marked done today).
 */
export function DriftRow({ item, d, last, compact }: { item: Drift; d: string; last?: boolean; compact?: boolean }) {
  const t = useTheme();
  const s = driftState(item, d);
  const doneToday = (item.log ?? []).includes(d);
  const due = dueText(s);
  const meta = [s.since === null ? 'Not done yet' : `Last done ${agoText(s.since)}`, item.everyDays ? gapLabel(item.everyDays).toLowerCase() : null]
    .filter(Boolean).join(' · ');
  const days = s.since === null ? '' : s.since === 1 ? 'day' : 'days';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: compact ? 52 : 62, borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft }}>
      <Pressable onPress={() => router.push({ pathname: '/drift-item', params: { id: item.id } })} accessibilityRole="button"
        accessibilityLabel={`${item.name}. ${meta}${due ? `. ${due}` : ''}. Open`}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
        <View style={{ width: compact ? 44 : 52, alignItems: 'center' }}>
          <T v="number" c={tone(s)} style={{ fontSize: compact ? 22 : 26, lineHeight: compact ? 26 : 30 }}>{bigNumber(s)}</T>
          {days ? <T v="meta" c="mute">{days}</T> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="bodyMedium" numberOfLines={1}>{item.name}</T>
          <T v="small" c="mute" numberOfLines={1}>{meta}</T>
          {due ? <T v="small" c={s.status === 'overdue' ? 'ember' : s.status === 'soon' ? 'ink2' : 'mute'} numberOfLines={1}>{due}</T> : null}
        </View>
      </Pressable>
      {doneToday
        ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" a11y={`Undo done today for ${item.name}`} onPress={() => unmarkDone(item, d)} />
        : <Btn small kind="ghost" icon="checkmark" label="Done" a11y={`Mark ${item.name} done today`} onPress={() => markDone(item, d)} />}
    </View>
  );
}

/**
 * Today's "Due again" card (v1.36.0): only things past or near their usual gap, at most three, each with one-tap Done.
 * Nothing due (or nothing tracked): no card at all, so it never nags.
 */
export function DriftCard({ d }: { d: string }) {
  const t = useTheme();
  const items = useStore(useShallow(selectDrift));
  const due = dueDrift(items, d, 3);
  // Keep a row on screen for the day it was marked done, so Undo stays in reach.
  const doneToday = items.filter((x) => (x.log ?? []).includes(d) && !due.includes(x) && x.everyDays);
  const rows = [...due, ...doneToday].slice(0, 4);
  if (!due.length && !doneToday.length) return null;
  return (
    <Section label="Due again" right={<Btn small kind="quiet" label="Drift" icon="hourglass-outline" a11y="Open Drift" onPress={() => router.push('/drift')} />} gap={0}>
      {rows.map((x, i) => <DriftRow key={x.id} item={x} d={d} compact last={i === rows.length - 1} />)}
      {!due.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 6 }}>
          <Ionicons name="checkmark-circle" size={14} color={t.ember} />
          <T v="small" c="mute">All caught up.</T>
        </View>
      ) : null}
    </Section>
  );
}
