import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Glass } from '@/components/Glass';
import { Btn, Empty, Muted, Row, Screen, Section, T } from '@/components/ui';
import { addDays, dayInitial, fmtDay, weekStart } from '@/lib/dates';
import { moodPatterns, weekInsights, type Pattern } from '@/lib/insights';
import { fmtSleep, fmtSteps, weekHealth } from '@/lib/health';
import { isHardFeeling, SLEEP } from '@/lib/journal';
import { MOODS } from '@/lib/labels';
import { selectAreas, selectEntries, selectFocus, useStore } from '@/lib/store';
import { fmtMins, focusTotals } from '@/lib/time';
import { useJournalDay } from '@/lib/useJournalDay';
import { type, useTheme, useWide } from '@/theme';

/** Insights (like Stoic's Trends): mood, writing, feelings, focus and sleep for a week, and 30-day patterns. */
export default function Insights() {
  const t = useTheme();
  const wide = useWide();
  const { day } = useJournalDay();
  const [week, setWeek] = useState(weekStart(day));
  const entries = useStore(useShallow(selectEntries));
  const journalMap = useStore((s) => s.journal);
  const areas = useStore(useShallow(selectAreas));
  const checkIns = useMemo(() => Object.values(journalMap), [journalMap]);
  const w = useMemo(() => weekInsights(entries, checkIns, week), [entries, checkIns, week]);
  const healthMap = useStore((s) => s.health);
  const p = useMemo(() => moodPatterns(entries, checkIns, day, 30, 2, Object.values(healthMap ?? {})), [entries, checkIns, day, healthMap]);
  const hw = useMemo(() => weekHealth(healthMap ?? {}, week), [healthMap, week]);
  const focusRecs = useStore(useShallow(selectFocus));
  const ft = useMemo(() => focusTotals(focusRecs, week), [focusRecs, week]);
  const hasHealthSleep = hw.sleep.some((x) => x != null);
  const maxSteps = Math.max(1000, ...hw.steps.map((x) => x ?? 0));
  const isThisWeek = week === weekStart(day);
  const areaOf = (id: string) => areas.find((a) => a.id === id);
  const daysWritten = w.written.filter(Boolean).length;
  const maxFeeling = Math.max(1, ...w.feelings.map((f) => f[1]));
  const maxFocus = Math.max(1, ...w.focus.map((f) => f[1]));
  const patternLabel = (x: Pattern) => (x.kind === 'focus' ? areaOf(x.key)?.name ?? 'An area' : x.label);

  const patterns = (
    <Section label="Patterns · last 30 days" gap={12}
      hint="Your mood on days with each tag, compared with your average. Tag your mornings and evenings and rate the day to grow this.">
      {p.lifts.length || p.drags.length ? (
        <>
          <T v="smallSemi">What lifts you</T>
          {p.lifts.length ? p.lifts.map((x) => <PatternRow key={x.kind + x.key} label={patternLabel(x)} x={x} />) : <Muted>Nothing stands out yet.</Muted>}
          <T v="smallSemi" style={{ marginTop: 6 }}>What drags you down</T>
          {p.drags.length ? p.drags.map((x) => <PatternRow key={x.kind + x.key} label={patternLabel(x)} x={x} />) : <Muted>Nothing stands out yet.</Muted>}
        </>
      ) : (
        <Empty text={`Not enough to go on yet: ${p.moodDays} ${p.moodDays === 1 ? 'day' : 'days'} with a mood in the last 30. A tag needs at least two rated days to show up here.`} />
      )}
    </Section>
  );

  return (
    <Screen eyebrow="How your weeks go" title="Insights" back aside={wide ? patterns : undefined}>
      <View style={{ alignItems: wide ? 'flex-start' : 'center', marginTop: -6 }}>
        <Glass radius={22} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
          <WeekBtn icon="chevron-back" label="Previous week" onPress={() => setWeek(addDays(week, -7))} />
          <Text style={[type.smallSemi, { color: t.ink, paddingHorizontal: 8 }]}>{fmtDay(week)} – {fmtDay(addDays(week, 6))}</Text>
          <WeekBtn icon="chevron-forward" label="Next week" disabled={isThisWeek} onPress={() => setWeek(addDays(week, 7))} />
        </Glass>
      </View>

      <Section label="Mood" gap={10}>
        <Row style={{ justifyContent: 'space-between' }}>
          {w.days.map((d, i) => {
            const m = w.moods[i];
            return (
              <View key={d} style={{ alignItems: 'center', gap: 6, width: 44 }} accessibilityLabel={`${fmtDay(d)}: ${m ? MOODS[m - 1] : 'no mood'}`}>
                <T v="meta" c="mute">{dayInitial(d)}</T>
                <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: m ? 0 : 1, borderColor: t.field,
                  backgroundColor: m ? t.ink : 'transparent', opacity: m ? 0.2 + 0.16 * m : 1 }} />
                <T v="meta" c={m ? 'ink2' : 'faint'} numberOfLines={1}>{m ? MOODS[m - 1] : '—'}</T>
              </View>
            );
          })}
        </Row>
      </Section>

      <Section label="Writing" gap={6}>
        <T v="number">{daysWritten}<T v="small" c="mute"> of 7 days</T></T>
        <Muted>{w.entries} {w.entries === 1 ? 'entry' : 'entries'} · {w.words} {w.words === 1 ? 'word' : 'words'}</Muted>
      </Section>

      <Section label="Feelings" gap={8}>
        {w.feelings.length ? w.feelings.map(([f, n]) => (
          <Bar key={f} label={f} n={n} max={maxFeeling} color={isHardFeeling(f) ? t.ember : t.ink} />
        )) : <Empty text="Tap how you felt at the start of the evening review." />}
      </Section>

      <Section label="Focus" gap={8}>
        {w.focus.length ? w.focus.map(([id, n]) => {
          const a = areaOf(id);
          return <Bar key={id} label={a?.name ?? 'Removed area'} n={n} max={maxFocus} color={a?.color ?? t.mute} />;
        }) : <Empty text="Tap what today is about at the start of the morning guide." />}
      </Section>

      <Section label="Focus time" gap={8} meta={ft.total ? `${fmtMins(ft.total)} · ${ft.sessions} ${ft.sessions === 1 ? 'session' : 'sessions'}` : undefined}>
        {ft.byArea.length ? ft.byArea.map(([id, m]) => {
          const a = areaOf(id);
          return <Bar key={id} label={a?.name ?? 'No area'} n={m} max={ft.byArea[0][1]} color={a?.color ?? t.mute} text={fmtMins(m)} />;
        }) : <Empty text="Focus sessions (Today → Focus) show here by life area." />}
      </Section>

      <Section label="Sleep" gap={10} hint={hasHealthSleep ? 'Hours asleep, from Apple Health.' : undefined}>
        {hasHealthSleep ? (
          <Row style={{ justifyContent: 'space-between' }}>
            {hw.days.map((d, i) => (
              <View key={d} style={{ alignItems: 'center', gap: 6, width: 44 }} accessibilityLabel={`${d}: ${hw.sleep[i] != null ? fmtSleep(hw.sleep[i]) : 'no data'}`}>
                <T v="meta" c="mute">{dayInitial(d)}</T>
                <View style={{ width: 8, height: 48, borderRadius: 4, backgroundColor: t.lineSoft, justifyContent: 'flex-end', overflow: 'hidden' }}>
                  <View style={{ height: `${Math.min(1, (hw.sleep[i] ?? 0) / 600) * 100}%`, backgroundColor: (hw.sleep[i] ?? 0) >= 420 ? t.ink : t.ember }} />
                </View>
                <T v="meta" c={hw.sleep[i] != null ? 'ink2' : 'faint'} numberOfLines={1}>{hw.sleep[i] != null ? `${(hw.sleep[i]! / 60).toFixed(1)}h` : '—'}</T>
              </View>
            ))}
          </Row>
        ) : w.sleep.some(Boolean) ? (
          <Row style={{ justifyContent: 'space-between' }}>
            {w.days.map((d, i) => (
              <View key={d} style={{ alignItems: 'center', gap: 6, width: 44 }}>
                <T v="meta" c="mute">{dayInitial(d)}</T>
                <View style={{ width: 8, height: 40, borderRadius: 4, backgroundColor: t.lineSoft, justifyContent: 'flex-end', overflow: 'hidden' }}>
                  <View style={{ height: `${((w.sleep[i] ?? 0) / 4) * 100}%`, backgroundColor: t.ink }} />
                </View>
                <T v="meta" c={w.sleep[i] ? 'ink2' : 'faint'} numberOfLines={1}>{w.sleep[i] ? SLEEP[w.sleep[i]! - 1].split(' ')[0] : '—'}</T>
              </View>
            ))}
          </Row>
        ) : <Empty text="Connect Apple Health in Settings, or tap how you slept at the start of the morning guide." />}
      </Section>

      {hw.steps.some((x) => x != null) ? (
        <Section label="Steps" gap={10} hint="From Apple Health.">
          <Row style={{ justifyContent: 'space-between' }}>
            {hw.days.map((d, i) => (
              <View key={d} style={{ alignItems: 'center', gap: 6, width: 44 }} accessibilityLabel={`${d}: ${hw.steps[i] != null ? `${fmtSteps(hw.steps[i])} steps` : 'no data'}`}>
                <T v="meta" c="mute">{dayInitial(d)}</T>
                <View style={{ width: 8, height: 48, borderRadius: 4, backgroundColor: t.lineSoft, justifyContent: 'flex-end', overflow: 'hidden' }}>
                  <View style={{ height: `${((hw.steps[i] ?? 0) / maxSteps) * 100}%`, backgroundColor: t.ink }} />
                </View>
                <T v="meta" c={hw.steps[i] != null ? 'ink2' : 'faint'} numberOfLines={1}>{hw.steps[i] != null ? `${(hw.steps[i]! / 1000).toFixed(1)}k` : '—'}</T>
              </View>
            ))}
          </Row>
        </Section>
      ) : null}

      {!wide ? patterns : null}

      <Row><Btn small kind="ghost" icon="calendar-number-outline" label="Monthly recap" onPress={() => router.push('/recap')} /><Btn small kind="ghost" icon="wallet-outline" label="What makes you spend" onPress={() => router.push('/money-why')} /></Row>
    </Screen>
  );
}

function Bar({ label, n, max, color, text }: { label: string; n: number; max: number; color: string; text?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLabel={`${label}: ${text ?? n}`}>
      <T v="small" style={{ width: 120 }} numberOfLines={1}>{label}</T>
      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.lineSoft, overflow: 'hidden' }}>
        <View style={{ width: `${(n / max) * 100}%`, height: '100%', backgroundColor: color, borderRadius: 4 }} />
      </View>
      <T v="meta" c="mute" style={{ width: text ? 52 : 20, textAlign: 'right' }}>{text ?? n}</T>
    </View>
  );
}

function PatternRow({ label, x }: { label: string; x: Pattern }) {
  const what = x.kind === 'feeling' ? `Days you felt ${label.toLowerCase()}` : x.kind === 'focus' ? `Days about ${label}` : `Days after ${label.toLowerCase()}`;
  return (
    <View style={{ gap: 2 }}>
      <T v="body">{what}</T>
      <T v="small" c="mute">Mood {x.delta > 0 ? `${x.delta} above` : `${Math.abs(x.delta)} below`} your average · {x.days} days</T>
    </View>
  );
}

function WeekBtn({ icon, label, onPress, disabled }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} aria-disabled={!!disabled}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1, backgroundColor: pressed ? t.selected : 'transparent' })}>
      <Ionicons name={icon} size={16} color={t.ink} />
    </Pressable>
  );
}
