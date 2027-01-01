// Two-week experiments (v1.72.0): the daily yes or no, the row of days, and the before and during numbers.
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useMoneyFmt } from '@/components/Money';
import { Btn, Row, Section, T } from '@/components/ui';
import { addDays, dayInitial, fmtDay, pastDayLabel } from '@/lib/dates';
import { compare, dayOf, lastDay, liveExperiments, metricValue, phaseOf, unanswered, type Metric } from '@/lib/experiment';
import { success, tap, tick } from '@/lib/haptics';
import { settle } from '@/lib/settle';
import { selectExperiments, useStore } from '@/lib/store';
import type { Experiment } from '@/lib/types';
import { radius, useTheme } from '@/theme';

/** yes, no, or back to not answered. */
export function answer(e: Experiment, date: string, v: 'yes' | 'no' | null) {
  const cur = useStore.getState().experiments[e.id];
  if (!cur) return;
  const checks = { ...cur.checks };
  if (v) checks[date] = v; else delete checks[date];
  (v === 'yes' ? tap : tick)();
  useStore.getState().patch('experiments', e.id, { checks });
}

/** "Did you stick to it?" for one day. */
export function AskDay({ e, date, d }: { e: Experiment; date: string; d: string }) {
  const v = e.checks?.[date];
  return (
    <Row wrap>
      <T v="small" c="ink2" style={{ flexGrow: 1 }}>{date === d ? 'Did you stick to it today?' : `And ${pastDayLabel(date, d).toLowerCase() === 'yesterday' ? 'yesterday' : `on ${fmtDay(date)}`}?`}</T>
      <Btn small kind={v === 'yes' ? 'primary' : 'ghost'} label="Yes" a11y={`Yes, ${pastDayLabel(date, d)}`} icon="checkmark" onPress={() => answer(e, date, v === 'yes' ? null : 'yes')} />
      <Btn small kind={v === 'no' ? 'primary' : 'ghost'} label="No" a11y={`No, ${pastDayLabel(date, d)}`} onPress={() => answer(e, date, v === 'no' ? null : 'no')} />
    </Row>
  );
}

/** Every day as a dot: filled = stuck to it, ring = didn't, faint = not answered or still to come. Tap a past day to change it. */
export function Dots({ e, d }: { e: Experiment; d: string }) {
  const t = useTheme();
  const days = Array.from({ length: e.days }, (_, i) => addDays(e.start, i)).filter((x) => x <= lastDay(e));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
      {days.map((x) => {
        const v = e.checks?.[x];
        const later = x > d;
        return (
          <Pressable key={x} disabled={later} accessibilityRole="button" accessibilityLabel={`${fmtDay(x)}: ${v === 'yes' ? 'stuck to it' : v === 'no' ? 'didn’t' : later ? 'to come' : 'not answered'}`}
            onPress={() => answer(e, x, v === 'yes' ? 'no' : v === 'no' ? null : 'yes')}
            style={({ pressed }) => ({ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', gap: 3, opacity: later ? 0.45 : pressed ? 0.6 : 1 })}>
            <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: v === 'yes' ? t.ink : 'transparent', borderWidth: v === 'no' ? 2 : 1, borderStyle: v ? 'solid' : 'dashed', borderColor: v === 'no' ? t.ember : v ? t.ink : t.box }} />
            <T v="meta" c={x === d ? 'ember' : 'mute'}>{dayInitial(x)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function useCompare(e: Experiment, d: string): Metric[] {
  const data = useStore(useShallow((s) => ({ journal: s.journal, health: s.health, spends: s.spends })));
  return compare(e, { journal: data.journal, health: data.health ?? {}, spends: Object.values(data.spends ?? {}) }, d);
}

/** Before against during, a row for each thing there's enough of. */
export function Compared({ ms }: { ms: Metric[] }) {
  const t = useTheme();
  const { f } = useMoneyFmt();
  const seen = ms.filter((m) => m.result !== 'thin');
  const thin = ms.filter((m) => m.result === 'thin' && m.before.days + m.during.days > 0);
  return (
    <View style={{ gap: 14 }}>
      {seen.map((m) => {
        const most = Math.max(m.before.avg, m.during.avg, 1e-9);
        return (
          <View key={m.id} style={{ gap: 5 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="smallMedium">{m.label}</T>
              <T v="small" c={m.better === true ? 'ink' : m.better === false ? 'ember' : 'mute'}>{m.result === 'same' ? 'about the same' : m.result === 'up' ? '↑ up' : '↓ down'}</T>
            </Row>
            {([['Before', m.before], ['During', m.during]] as const).map(([label, s], i) => (
              <Row key={label} style={{ gap: 10 }}>
                <T v="meta" c="mute" style={{ width: 46 }}>{label}</T>
                <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.field, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(2, (s.avg / most) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: i ? t.ember : t.ink2 }} />
                </View>
                <T v="meta" c="ink2" style={{ minWidth: 74, textAlign: 'right' }}>{metricValue(m.id, s.avg, f)}</T>
              </Row>
            ))}
          </View>
        );
      })}
      {thin.length ? <T v="meta" c="mute">{`Not enough days yet for ${thin.map((m) => m.label.toLowerCase()).join(', ')}.`}</T> : null}
    </View>
  );
}

/** Today: the question for each running experiment, or that one is ready for its verdict. */
export function ExperimentCard({ d }: { d: string }) {
  const t = useTheme();
  const live = liveExperiments(useStore(useShallow(selectExperiments)), d).filter((e) => phaseOf(e, d) !== 'ahead').slice(0, 2);
  if (!live.length) return null;
  const open = (e: Experiment) => router.push({ pathname: '/experiments', params: { id: e.id } });
  return (
    <Section label="Experiment" gap={10} right={<Btn small kind="quiet" icon="flask-outline" label="Open" a11y="Open your experiments" onPress={() => open(live[0])} />}>
      {live.map((e) => {
        const over = phaseOf(e, d) === 'over';
        const missed = unanswered(e, d).filter((x) => x < d).at(-1);
        return (
          <View key={e.id} style={{ backgroundColor: t.block, borderRadius: radius.l, padding: 14, gap: 10 }}>
            <View>
              <T v="bodyMedium">{e.name}</T>
              <T v="small" c="mute">{over ? 'Finished. Time for a verdict.' : `Day ${dayOf(e, d)} of ${e.days}`}</T>
            </View>
            {over ? <Row><Btn small label="See what changed" icon="arrow-forward" onPress={() => open(e)} /></Row> : <AskDay e={e} date={d} d={d} />}
            {!over && missed && missed >= addDays(d, -2) ? <AskDay e={e} date={missed} d={d} /> : null}
          </View>
        );
      })}
    </Section>
  );
}

export function decideExperiment(e: Experiment, pick: 'keep' | 'drop' | 'unsure', d: string) {
  settle(); success();
  useStore.getState().patch('experiments', e.id, { verdict: { pick, on: d } });
}
