import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Share, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Card, Muted, Row, Screen, Field, Empty } from '@/components/ui';
import { Gaps } from '@/components/Gaps';
import { Wheel, WheelLegend } from '@/components/Wheel';
import { askCoach, COACH_PROMPT, weekSummary } from '@/lib/coach';
import { addDays, fmtDay, weekStart } from '@/lib/dates';
import { MOODS } from '@/lib/labels';
import { weekStats } from '@/lib/stats';
import { selectAreas, selectFriction, selectGoals, selectHabits, selectTasks, today, useStore } from '@/lib/store';
import { clampScore, frictionInWeek, targetOf } from '@/lib/why';
import { useTheme } from '@/theme';

export default function Review() {
  const t = useTheme();
  const d = today();
  const [week, setWeek] = useState(weekStart(d));
  const areas = useStore(useShallow(selectAreas));
  const tasks = useStore(useShallow(selectTasks));
  const habits = useStore(useShallow(selectHabits));
  const goals = useStore(useShallow(selectGoals));
  const journalMap = useStore((s) => s.journal);
  const review = useStore((s) => s.reviews[week]);
  const frictionAll = useStore(useShallow(selectFriction));
  const { patchReview, patch, remove } = useStore.getState();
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
    { label: 'Habit consistency', value: st.habitRate === null ? '—' : `${Math.round(st.habitRate * 100)}%` },
    { label: 'Average mood', value: st.avgMood === null ? '—' : MOODS[Math.round(st.avgMood) - 1] },
    { label: 'Goal steps done', value: String(st.stepsDone) },
  ];

  return (
    <Screen title="Weekly review" sub="Twenty minutes on Sunday that steer the next seven days.">
      <Row style={{ justifyContent: 'space-between' }}>
        <Btn small kind="ghost" icon="chevron-back" label="Prev" onPress={() => setWeek(addDays(week, -7))} />
        <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>{fmtDay(week)} – {fmtDay(addDays(week, 6))}</Text>
        <Btn small kind="ghost" label={isThisWeek ? 'This week' : 'Next'} onPress={() => !isThisWeek && setWeek(addDays(week, 7))} disabled={isThisWeek} />
      </Row>

      <Row wrap style={{ gap: 12 }}>
        {tiles.map((x) => (
          <View key={x.label} style={{ flexGrow: 1, flexBasis: 150, backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, padding: 14 }}>
            <Text style={{ color: t.ink, fontSize: 30, fontWeight: '800' }}>{x.value}</Text>
            <Muted>{x.label}</Muted>
          </View>
        ))}
      </Row>

      <Card title="Friction log" hint={friction.length ? `${friction.length} this week, logged from Today. Look for repeats.` : undefined}>
        {friction.length ? friction.map((f) => {
          const a = areaOf(f.areaId);
          return (
            <Row key={f.id} style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.ink, fontSize: 15 }}>{f.text}</Text>
                <Row style={{ gap: 6 }}>
                  <Muted style={{ fontSize: 13 }}>{fmtDay(f.date)}</Muted>
                  {a ? <><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.color }} /><Muted style={{ fontSize: 13 }}>{a.name}</Muted></> : null}
                </Row>
              </View>
              <Pressable hitSlop={10} accessibilityLabel={`Remove friction: ${f.text}`} onPress={() => remove('friction', f.id)}>
                <Text style={{ color: t.mute, fontSize: 18, paddingHorizontal: 8 }}>×</Text>
              </Pressable>
            </Row>
          );
        }) : <Empty text="Nothing logged this week. Tap “Something bugged me” on Today when it happens: one line, no essay." />}
      </Card>

      <Card title="Reflect" hint="Honest beats impressive.">
        <Field label="What went well?" multiline value={review?.wins ?? ''} onChangeText={(v) => patchReview(week, { wins: v })} placeholder="Wins, big and small" />
        <Field label="What got in the way?" multiline value={review?.friction ?? ''} onChangeText={(v) => patchReview(week, { friction: v })} placeholder="Patterns, not excuses" />
        <Field label="Next week’s focus" multiline value={review?.focus ?? ''} onChangeText={(v) => patchReview(week, { focus: v })} placeholder="The one or two things that matter most" />
      </Card>

      <Card title="Coach’s read" hint="Claude reads this week’s numbers and your notes, then gives you a straight take.">
        {review?.coach ? <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }} selectable>{review.coach}</Text> : null}
        {coachErr ? <Text style={{ color: t.late, fontSize: 14 }}>{coachErr}</Text> : null}
        <Row wrap>
          <Btn label={review?.coach ? 'Ask again' : 'Get my coach’s read'} icon="sparkles-outline" onPress={getCoach} disabled={coaching} />
          <Btn kind="ghost" label="Share to Claude app" icon="share-outline" onPress={shareSummary} />
          {coaching ? <ActivityIndicator color={t.accent} /> : null}
        </Row>
      </Card>

      <Card title="Wheel of life" hint="Now: how each area feels today, 1–10. Target: where you want it. Rescore weekly; watch the gap close.">
        <Wheel areas={areas} />
        <WheelLegend />
        <Gaps showWhenNone />
        {areas.map((a) => (
          <View key={a.id} style={{ gap: 6, borderTopColor: t.line, borderTopWidth: 1, paddingTop: 10 }}>
            <Row>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: a.color }} />
              <Text style={{ color: t.ink, fontSize: 15, fontWeight: '600', flex: 1 }} numberOfLines={1}>{a.name}</Text>
            </Row>
            <Row wrap style={{ justifyContent: 'space-between', rowGap: 6 }}>
              <ScoreStepper label="Now" name={a.name} value={a.score} onChange={(v) => patch('areas', a.id, { score: v })} />
              <ScoreStepper label="Target" name={a.name} value={targetOf(a)} onChange={(v) => patch('areas', a.id, { target: v })} />
            </Row>
          </View>
        ))}
      </Card>

      <Card title="Journal" hint="Recent check-ins">
        {recent.length ? recent.map((j) => (
          <View key={j.id} style={{ borderBottomColor: t.line, borderBottomWidth: 1, paddingVertical: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: t.ink, fontWeight: '700' }}>{fmtDay(j.date)}</Text>
              <Muted>{j.mood ? MOODS[j.mood - 1] : ''}</Muted>
            </Row>
            {j.win ? <Muted>Win: {j.win}</Muted> : null}
            {j.grateful ? <Muted>Grateful: {j.grateful}</Muted> : null}
          </View>
        )) : <Empty text="Your daily check-ins from the Today screen collect here." />}
      </Card>
    </Screen>
  );
}

function ScoreStepper({ label, name, value, onChange }: { label: string; name: string; value: number; onChange: (v: number) => void }) {
  const t = useTheme();
  return (
    <Row style={{ gap: 4 }}>
      <Muted>{label}</Muted>
      <Stepper icon="remove" label={`Lower ${name} ${label.toLowerCase()}`} onPress={() => onChange(clampScore(value - 1))} />
      <Text style={{ color: t.ink, fontSize: 18, fontWeight: '800', width: 26, textAlign: 'center' }} accessibilityLabel={`${name} ${label.toLowerCase()} ${value}`}>{value}</Text>
      <Stepper icon="add" label={`Raise ${name} ${label.toLowerCase()}`} onPress={() => onChange(clampScore(value + 1))} />
    </Row>
  );
}

function Stepper({ icon, label, onPress }: { icon: 'add' | 'remove'; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={18} color={t.ink} />
    </Pressable>
  );
}
