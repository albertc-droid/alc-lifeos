// Field missions (v1.81.0): the envelope on Today, the open mission, and what finishing one does.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Press, Rise } from '@/components/Press';
import { Btn, Muted, Row, T } from '@/components/ui';
import { findEgg, isFound, wear } from '@/lib/eggStore';
import { success, tap, tick } from '@/lib/haptics';
import { doneMissions, earnedBy, MISSION, missionLog, missionNow, noticed, pickMission, PRAISE, rankOf, type Logged, type MissionData } from '@/lib/missions';
import { hash } from '@/lib/seed';
import { settle } from '@/lib/settle';
import { isStill } from '@/lib/still';
import { today, useStore, type LifeState } from '@/lib/store';
import type { Mission } from '@/lib/types';
import { radius, useTheme } from '@/theme';

const missionData = (s: LifeState): MissionData => ({
  people: Object.values(s.people ?? {}), tasks: Object.values(s.tasks), reads: Object.values(s.reads ?? {}), sparks: Object.values(s.sparks), wants: Object.values(s.wants ?? {}),
  drift: Object.values(s.drift ?? {}), notes: Object.values(s.notes ?? {}), goals: Object.values(s.goals), letters: Object.values(s.letters ?? {}),
  experiments: Object.values(s.experiments ?? {}), decisions: Object.values(s.decisions ?? {}), facts: Object.values(s.facts ?? {}), gear: Object.values(s.gear ?? {}),
});
const save = (day: string, mission: Mission) => useStore.getState().upsert('prefs', { id: `${MISSION}${day}`, updatedAt: 0, mission });

/** Break the seal: today's mission is picked and written down, so every device has the same one. */
export function openEnvelope(day: string) {
  const s = useStore.getState();
  const { from: _, ...idea } = pickMission(missionData(s), missionLog(s.prefs), day);
  settle(); success();
  save(day, { ...idea, state: 'open', at: Date.now() });
}
export function leaveShut(day: string) {
  tick(); settle();
  save(day, { key: 'none', name: '', brief: '', state: 'passed', at: Date.now() });
}
/** One swap per envelope. */
export function swapMission(x: Logged) {
  const s = useStore.getState();
  const { from: _, ...idea } = pickMission(missionData(s), missionLog(s.prefs), x.on, [x.m.key]);
  tap(); settle();
  save(x.on, { go: null, ref: null, ...idea, state: 'open', swapped: true, at: x.m.at });
}
export function finishMission(x: Logged) {
  settle(); success();
  save(x.on, { ...x.m, state: 'done', doneOn: today() });
  for (const id of earnedBy(doneMissions(missionLog(useStore.getState().prefs)).length)) if (!isFound(id)) { findEgg(id); wear(id); }
}
export const reopenMission = (x: Logged) => { tick(); settle(); save(x.on, { ...x.m, state: 'open', doneOn: null }); };

/** The envelope, with its wax seal. It gives a little shake when it arrives. */
function Envelope({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (isStill()) return;
    const a = Animated.sequence([Animated.delay(500), Animated.timing(v, { toValue: 1, duration: 620, useNativeDriver: Platform.OS !== 'web' })]);
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <Press to={0.97} onPress={onPress} accessibilityRole="button" accessibilityLabel="Open the sealed envelope">
      <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: ['0deg', '-1.6deg', '1.6deg', '-1deg', '1deg', '0deg'] }) }] }}>
        <View style={{ height: 132, borderRadius: radius.l, backgroundColor: t.dark ? '#3A3226' : '#EFE3CB', overflow: 'hidden', alignItems: 'center' }}>
          {/* The flap: a turned square, half of it out of sight above. */}
          <View style={{ position: 'absolute', top: -150, width: 212, height: 212, transform: [{ scaleX: 1.9 }, { rotate: '45deg' }], backgroundColor: t.dark ? '#463C2D' : '#E6D7B9', borderWidth: 1, borderColor: t.dark ? '#5A4E3B' : '#D6C49F' }} />
          <View style={{ position: 'absolute', top: 54, width: 46, height: 46, borderRadius: 23, backgroundColor: '#B4472B', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#9A3A22' }}>
            <Ionicons name="finger-print" size={22} color="#F6E7D8" />
          </View>
          <View style={{ position: 'absolute', bottom: 8 }}><T v="meta" style={{ color: t.dark ? '#D9C9A8' : '#7A6640', letterSpacing: 2 }}>FOR YOUR EYES ONLY</T></View>
        </View>
      </Animated.View>
    </Press>
  );
}

/** Today: an envelope every few days, then the mission until it's done or has self-destructed. Nothing on the days between. */
export function MissionCard({ d, here }: { d: string; /** On the log page itself */ here?: boolean }) {
  const t = useTheme();
  const prefs = useStore(useShallow((s) => s.prefs));
  const log = missionLog(prefs);
  const now = missionNow(log, d);
  const open = now?.show === 'open' ? now.x : null;
  // Done without tapping anything: they called, ticked the promise, wrote the letter.
  const seen = useStore((s) => (open ? noticed(open, missionData(s)) : false));
  const done = useRef<string | null>(null);
  useEffect(() => { if (open && seen && done.current !== open.id) { done.current = open.id; finishMission(open); } }, [open, seen]);
  const fresh = log[0]?.m.state === 'done' && log[0].m.doneOn === d ? log[0] : null;

  if (fresh && !open) return <Stamped x={fresh} here={here} />;
  if (!now) return null;
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label" c="mute" accessibilityRole="header">Field mission</T>
        {here ? null : <Btn small kind="quiet" label="Log" icon="folder-outline" a11y="Mission log" onPress={() => router.push('/missions')} />}
      </Row>
      {now.show === 'envelope' ? (
        <>
          <Envelope onPress={() => openEnvelope(d)} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted>An envelope slid under the door.</Muted>
            <Btn small kind="quiet" label="Not today" a11y="Leave the envelope shut" onPress={() => leaveShut(d)} />
          </Row>
        </>
      ) : (
        <Rise key={now.x.m.key} style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 10 }}>
          <T v="title" accessibilityRole="header">{now.x.m.name}</T>
          <T v="body">{now.x.m.brief}</T>
          <Muted>{now.daysLeft === 1 ? 'Self-destructs tonight.' : `Self-destructs in ${now.daysLeft} days.`}</Muted>
          <Row wrap>
            <Btn small label="Mission done" icon="checkmark" onPress={() => finishMission(now.x)} />
            {now.x.m.go ? <Btn small kind="ghost" label={now.x.m.go.label} icon="arrow-forward" onPress={() => router.push(now.x.m.go!.path as Href)} /> : null}
            {!now.x.m.swapped ? <Btn small kind="quiet" label="Swap it" icon="shuffle-outline" a11y="Swap this mission for another" onPress={() => swapMission(now.x)} /> : null}
          </Row>
        </Rise>
      )}
    </View>
  );
}

function Stamped({ x, here }: { x: Logged; here?: boolean }) {
  const t = useTheme();
  const n = doneMissions(missionLog(useStore.getState().prefs)).length;
  const rank = rankOf(n);
  return (
    <Rise style={{ backgroundColor: t.block, borderRadius: radius.xl, padding: 18, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T v="title">{x.m.name}</T>
          <T v="small" c="ink2">{PRAISE[hash(x.id) % PRAISE.length]}</T>
        </View>
        <View style={{ borderWidth: 2, borderColor: t.ember, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, transform: [{ rotate: '8deg' }] }}><T v="smallSemi" c="ember">DONE</T></View>
      </Row>
      <Muted>{rank.next ? `${n} done. ${rank.next.left} more to ${rank.next.name}.` : `${n} done. There is no higher rank. We checked.`}</Muted>
      <Row>
        {here ? null : <Btn small kind="quiet" label="Log" icon="folder-outline" a11y="Mission log" onPress={() => router.push('/missions')} />}
        <Btn small kind="quiet" label="Undo" icon="arrow-undo-outline" a11y="Not done after all" onPress={() => reopenMission(x)} />
      </Row>
    </Rise>
  );
}
