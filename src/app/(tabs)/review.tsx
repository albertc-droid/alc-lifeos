import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Share, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Gaps } from '@/components/Gaps';
import { Glass } from '@/components/Glass';
import { Btn, Callout, Empty, Field, Muted, RemoveX, Row, Screen, Section, T, Tag } from '@/components/ui';
import { Wheel, WheelLegend } from '@/components/Wheel';
import { askCoach, COACH_PROMPT, weekSummary } from '@/lib/coach';
import { addDays, fmtDay, weekStart } from '@/lib/dates';
import { MOODS } from '@/lib/labels';
import { weekStats } from '@/lib/stats';
import { selectAreas, selectFriction, selectGoals, selectHabits, selectTasks, today, useStore } from '@/lib/store';
import type { Area } from '@/lib/types';
import { clampScore, frictionInWeek, targetOf } from '@/lib/why';
import { type, useTheme, useWide } from '@/theme';

export default function Review() {
  const t = useTheme();
  const wide = useWide();
  const d = today();
  const [week, setWeek] = useState(weekStart(d));
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const goals = useStore(useShallow(selectGoals));
  const journalMap = useStore((s) => s.journal);
  const review = useStore((s) => s.reviews[week]);
  const frictionAll = useStore(useShallow(selectFriction));
  const { patchReview, remove } = useStore.getState();
  const friction = frictionInWeek(frictionAll, week);
  const areaOf = (id?: string | null) => areas.find((a) => a.id === id);
  const [coaching, setCoaching] = useState(false);
  const [coachErr, setCoachErr] = useState<string | null>(null);

  const journal = Object.values(journalMap).filter((j) => !j.deleted);
  const st = weekStats({ tasks, habits, journal, goals }, week, d);
  const isThisWeek = week === weekStart(d);
  const recent = journal.filter((j) => j.mood || j.win).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

  const getCoach = async () => {
    setCoaching(true); setCoachErr(null);
    try {
      const text = await askCoach(weekSummary(useStore.getState(), week));
      patchReview(week, { coach: text });
    } catch (e) {
      setCoachErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCoaching(false);
    }
  };

  const shareSummary = () =>
    Share.share({ message: `${COACH_PROMPT}\n\n${weekSummary(useStore.getState(), week)}` }).catch(() => {});

  const tiles = [
    { label: 'Tasks done', value: String(st.tasksDone) },
    { label: 'Habits', value: st.habitRate === null ? '—' : `${Math.round(st.habitRate * 100)}%` },
    { label: 'Avg mood', value: st.avgMood === null ? '—' : MOODS[Math.round(st.avgMood) - 1] },
    { label: 'Goal steps', value: String(st.stepsDone) },
  ];

  const wheel = (
    <Section label="Wheel of life" gap={10}
      hint="Now: how each area feels, 1–10. Target: where you want it. Rescore weekly; watch the gap close.">
      <Gaps showWhenNone />
      <Wheel areas={areas} height={wide ? 240 : 260} />
      <WheelLegend />
      <View style={{ marginTop: 4 }}>
        <Row style={{ paddingBottom: 4 }}>
          <View style={{ flex: 1 }} />
          <T v="meta" c="mute" style={{ width: 112, textAlign: 'center' }}>Now</T>
          <T v="meta" c="mute" style={{ width: 112, textAlign: 'center' }}>Target</T>
        </Row>
        {areas.map((a) => <AreaScores key={a.id} area={a} />)}
      </View>
    </Section>
  );

  return (
    <Screen eyebrow="Sunday ritual · 20 minutes" title="Weekly review" aside={wide ? wheel : undefined}>
      <View style={{ alignItems: wide ? 'flex-start' : 'center', marginTop: -6 }}>
        <Glass radius={22} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
          <WeekBtn icon="chevron-back" label="Previous week" onPress={() => setWeek(addDays(week, -7))} />
          <Text style={[type.smallSemi, { color: t.ink, paddingHorizontal: 8 }]} accessibilityLiveRegion="polite">
            {fmtDay(week)} – {fmtDay(addDays(week, 6))}
          </Text>
          <WeekBtn icon="chevron-forward" label="Next week" disabled={isThisWeek} onPress={() => setWeek(addDays(week, 7))} />
        </Glass>
      </View>

      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.line }}>
        {tiles.map((x, i) => (
          <View key={x.label} style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingLeft: i ? 12 : 0, borderLeftWidth: i ? 1 : 0, borderColor: t.line, gap: 2 }}>
            <T v="number" numberOfLines={1}>{x.value}</T>
            <T v="meta" c="mute" numberOfLines={1}>{x.label}</T>
          </View>
        ))}
      </View>

      <Section label="Friction log" meta={friction.length ? `${friction.length} this week · look for repeats` : undefined}>
        {friction.length ? friction.map((f, i) => {
          const a = areaOf(f.areaId);
          return (
            <Row key={f.id} style={{ minHeight: 52, borderBottomWidth: i < friction.length - 1 ? 1 : 0, borderColor: t.lineSoft }}>
              <View style={{ flex: 1, gap: 5, paddingVertical: 8 }}>
                <T v="body" style={{ fontSize: 15 }}>{f.text}</T>
                <Row style={{ gap: 6 }}>
                  <Tag label={fmtDay(f.date)} />
                  {a ? <Tag label={a.name} color={a.color} /> : null}
                </Row>
              </View>
              <RemoveX label={`Remove friction: ${f.text}`} onPress={() => remove('friction', f.id)} />
            </Row>
          );
        }) : <Empty text="Nothing logged this week. Use “Something bugged me” on Today, or the + button: one line, no essay." />}
      </Section>

      <Section label="Reflect" hint="Honest beats impressive." gap={14}>
        <Field label="What went well?" multiline value={review?.wins ?? ''} onChangeText={(v) => patchReview(week, { wins: v })} placeholder="Wins, big and small" />
        <Field label="What got in the way?" multiline value={review?.friction ?? ''} onChangeText={(v) => patchReview(week, { friction: v })} placeholder="Patterns, not excuses" />
        <Field label="Next week’s focus" multiline value={review?.focus ?? ''} onChangeText={(v) => patchReview(week, { focus: v })} placeholder="The one or two things that matter most" />
      </Section>

      <Section label="Coach’s read" gap={10}>
        {review?.coach ? (
          <Callout icon="chatbubble-ellipses-outline" iconColor={t.mute}>
            <T v="quote" style={{ fontSize: 17, lineHeight: 26 }} selectable>{review.coach}</T>
          </Callout>
        ) : <Muted>Claude reads this week’s numbers and your notes, then gives you a straight take.</Muted>}
        {coachErr ? <T v="small" c="ember">{coachErr}</T> : null}
        <Row wrap>
          <Btn label={review?.coach ? 'Ask again' : 'Get my coach’s read'} icon="sparkles-outline" onPress={getCoach} disabled={coaching} />
          <Btn kind="ghost" label="Share to Claude app" icon="share-outline" onPress={shareSummary} />
          {coaching ? <ActivityIndicator color={t.mute} /> : null}
        </Row>
      </Section>

      {!wide ? wheel : null}

      <Section label="Journal" meta="Recent check-ins">
        {recent.length ? recent.map((j, i) => (
          <View key={j.id} style={{ borderBottomColor: t.lineSoft, borderBottomWidth: i < recent.length - 1 ? 1 : 0, paddingVertical: 10, gap: 2 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="smallSemi">{fmtDay(j.date)}</T>
              <T v="meta" c="mute">{j.mood ? MOODS[j.mood - 1] : ''}</T>
            </Row>
            {j.win ? <Muted>Win: {j.win}</Muted> : null}
            {j.grateful ? <Muted>Grateful: {j.grateful}</Muted> : null}
          </View>
        )) : <Empty text="Your daily check-ins from Today collect here." />}
      </Section>
    </Screen>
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

function AreaScores({ area: a }: { area: Area }) {
  const t = useTheme();
  const patch = useStore((s) => s.patch);
  return (
    <Row style={{ minHeight: 48, borderTopWidth: 1, borderColor: t.lineSoft, gap: 0 }}>
      <T v="smallMedium" style={{ flex: 1 }} numberOfLines={1}>{a.name}</T>
      <ScoreStepper label="now" name={a.name} value={a.score} onChange={(v) => patch('areas', a.id, { score: v })} />
      <ScoreStepper label="target" name={a.name} value={targetOf(a)} onChange={(v) => patch('areas', a.id, { target: v })} />
    </Row>
  );
}

function ScoreStepper({ label, name, value, onChange }: { label: string; name: string; value: number; onChange: (v: number) => void }) {
  return (
    <Row style={{ gap: 2, width: 112, justifyContent: 'center' }}>
      <Stepper icon="remove" label={`Lower ${name} ${label}`} onPress={() => onChange(clampScore(value - 1))} />
      <T v="number" style={{ fontSize: 20, lineHeight: 24, width: 28, textAlign: 'center' }} accessibilityLabel={`${name} ${label} ${value}`}>{value}</T>
      <Stepper icon="add" label={`Raise ${name} ${label}`} onPress={() => onChange(clampScore(value + 1))} />
    </Row>
  );
}

function Stepper({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : 'transparent' })}>
      <Ionicons name={icon} size={16} color={t.mute} />
    </Pressable>
  );
}
