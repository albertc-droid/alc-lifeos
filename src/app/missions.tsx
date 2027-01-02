import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { MissionCard } from '@/components/Missions';
import { BuddyFace } from '@/components/Buddy';
import { Empty, Muted, Progress, Row, Screen, Section, T } from '@/components/ui';
import { daysBetween, fmtDay } from '@/lib/dates';
import { doneMissions, LASTS_DAYS, missionLog, missionNow, nextEnvelope, RANKS, rankOf } from '@/lib/missions';
import { today, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

/** Field missions (v1.81.0): the one that's open, your rank, and everything you've pulled off. */
export default function Missions() {
  const t = useTheme();
  const d = today();
  const log = missionLog(useStore(useShallow((s) => s.prefs)));
  const done = doneMissions(log);
  const n = done.length;
  const rank = rankOf(n);
  const from = [...RANKS].reverse().find((r) => n >= r.at)!.at;
  const next = nextEnvelope(log);
  const missed = log.filter((x) => x.m.key !== 'none' && x.m.state === 'open' && daysBetween(x.on, d) >= LASTS_DAYS).length;
  return (
    <Screen eyebrow="Top secret" title="Field missions" back sub="Small things to do out there, mostly from your own life.">
      <Row style={{ gap: 16 }}>
        <BuddyFace size={64} />
        <View style={{ flex: 1, gap: 6 }}>
          <T v="title">{`Agent rank: ${rank.name}`}</T>
          {rank.next ? <><Progress value={(n - from) / (n - from + rank.next.left)} /><Muted>{`${rank.next.left} more to ${rank.next.name}.${rank.next.dressed ? ' He dresses up for it.' : ''}`}</Muted></> : <Muted>The top. Buddy salutes you.</Muted>}
        </View>
      </Row>
      <MissionCard d={d} here />
      {!missionNow(log, d) && next ? <Muted>{`The next envelope comes on ${fmtDay(next)}.`}</Muted> : null}
      <Section label="Accomplished" meta={n ? String(n) : undefined} gap={0}>
        {done.map((x) => (
          <View key={x.id} style={{ paddingVertical: 10, gap: 2, borderBottomWidth: 1, borderBottomColor: t.lineSoft }}>
            <T v="bodyMedium">{x.m.name}</T>
            <T v="small" c="ink2">{x.m.brief}</T>
            <T v="meta" c="mute">{fmtDay(x.m.doneOn ?? x.on)}</T>
          </View>
        ))}
        {!n ? <Empty text="Nothing yet. Every agent started with an empty folder." /> : null}
        {missed ? <Muted style={{ marginTop: 10 }}>{`${missed} self-destructed. We don’t talk about those.`}</Muted> : null}
      </Section>
    </Screen>
  );
}
