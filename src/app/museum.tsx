import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { BuddyFace } from '@/components/Buddy';
import { Press, Rise } from '@/components/Press';
import { Empty, Muted, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { emptyPlinths, exhibits, PLINTHS, ROOMS, type Exhibit, type Tables } from '@/lib/museum';
import { fmtDate } from '@/lib/renewals';
import { today, useStore } from '@/lib/store';
import { radius, useTheme } from '@/theme';

const KEEP = 'museum';

/** Buddy's museum (v1.81.0): your firsts, records and oddities, each worked out from your own records. */
export default function Museum() {
  const d = today();
  const s = useStore(useShallow((x) => ({ entries: x.entries, tasks: x.tasks, goals: x.goals, reads: x.reads, trips: x.trips, letters: x.letters, experiments: x.experiments, pots: x.pots, habits: x.habits, health: x.health,
    focus: x.focus, journal: x.journal, spends: x.spends, decisions: x.decisions, people: x.people, notes: x.notes, wants: x.wants, prefs: x.prefs })));
  const all = useMemo(() => exhibits(s as Tables, d), [s, d]);
  // What was new when they walked in stays marked for the visit.
  const [before] = useState(() => new Set(useStore.getState().prefs?.[KEEP]?.museumSeen ?? []));
  const ids = all.map((x) => x.id).join();
  useEffect(() => {
    const cur = useStore.getState().prefs?.[KEEP];
    const seen = new Set(cur?.museumSeen ?? []);
    if (all.every((x) => seen.has(x.id))) return;
    useStore.getState().upsert('prefs', { ...(cur ?? { id: KEEP, updatedAt: 0 }), deleted: false, museumSeen: [...new Set([...seen, ...all.map((x) => x.id)])] });
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen eyebrow="Open daily · admission: one honest life" title="Buddy’s museum" back sub={`${all.length} of ${PLINTHS.length} exhibits on show`}>
      <Row style={{ gap: 14 }}>
        <BuddyFace size={56} />
        <T v="quote" c="ink2" style={{ flex: 1, fontSize: 17, lineHeight: 24 }}>{all.length ? '“Welcome. Everything here is original. Please don’t lick the exhibits.”' : '“We’re still unpacking. Live a little and check back.”'}</T>
      </Row>
      {ROOMS.map((room) => {
        const here = all.filter((x) => x.room === room.id);
        const empty = emptyPlinths(all, room.id);
        return (
          <Section key={room.id} label={room.name} gap={10} hint={room.sub}>
            {here.map((x, i) => <Rise key={x.id} delay={Math.min(i, 6) * 40}><Frame x={x} d={d} fresh={!before.has(x.id)} /></Rise>)}
            {empty.map((hint) => <Plinth key={hint} hint={hint} />)}
            {!here.length && !empty.length ? <Empty text="Closed for cleaning." /> : null}
          </Section>
        );
      })}
      <Muted>Tap an exhibit to take the time machine to that day.</Muted>
    </Screen>
  );
}

function Frame({ x, d, fresh }: { x: Exhibit; d: string; fresh: boolean }) {
  const t = useTheme();
  const go = x.on ? () => router.push({ pathname: '/time-machine', params: { date: x.on! } }) : undefined;
  return (
    <Press to={0.98} onPress={go} disabled={!go} accessibilityRole={go ? 'button' : undefined} accessibilityLabel={`${x.title}. ${x.placard}${go ? ' Go to that day.' : ''}`}
      style={{ flexDirection: 'row', gap: 14, padding: 14, borderRadius: radius.l, borderWidth: 1, borderColor: t.line, backgroundColor: t.ground }}>
      <View style={{ width: 56, height: 56, borderRadius: 6, borderWidth: 4, borderColor: '#C9A05A', backgroundColor: t.block, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={x.icon as IconName} size={24} color={t.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="bodyMedium" style={{ flexShrink: 1 }}>{x.title}</T>
          {fresh ? <T v="metaMedium" c="ember">New</T> : null}
        </Row>
        <T v="small" c="ink2">{x.placard}</T>
        {x.on ? <T v="meta" c="mute">{fmtDate(x.on, d)}</T> : null}
      </View>
    </Press>
  );
}

function Plinth({ hint }: { hint: string }) {
  const t = useTheme();
  return (
    <Row style={{ gap: 14, padding: 14, borderRadius: radius.l, borderWidth: 1, borderStyle: 'dashed', borderColor: t.field }}>
      <View style={{ width: 56, height: 56, borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: t.field, alignItems: 'center', justifyContent: 'center' }}><T v="title" c="faint">?</T></View>
      <View style={{ flex: 1, gap: 2 }}><T v="bodyMedium" c="mute">Empty plinth</T><T v="small" c="mute">{hint}</T></View>
    </Row>
  );
}
