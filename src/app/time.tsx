import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Glass } from '@/components/Glass';
import { DayTimeline, FocusLive, useDayItems, useNowMinute, useNowMs } from '@/components/Time';
import { Btn, Check, Chip, Empty, Field, Muted, Progress, RemoveX, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { resolveBig3 } from '@/lib/bigThree';
import { addDays, dayInitial, fmtDay, weekStart } from '@/lib/dates';
import { tick } from '@/lib/haptics';
import { calendarAccess, calendarSupported } from '@/lib/phoneCalendar';
import { selectAreas, selectBlocks, selectFocus, selectTasks, today, useStore } from '@/lib/store';
import {
  dayLoad, fmtMins, fmtRange, fmtTime, focusStreak, focusTotals, parseBlockLine, planWeekFor, runningFocus,
} from '@/lib/time';
import { addBlockLine, ease, fillDay, patchPlan, settleFocus } from '@/lib/timeActions';
import { type, useTheme, useWide } from '@/theme';

type Tab = 'day' | 'focus' | 'week';
const TABS: { value: Tab; label: string }[] = [{ value: 'day', label: 'Day' }, { value: 'focus', label: 'Focus' }, { value: 'week', label: 'Week' }];

/**
 * Time & focus (v1.19.0, roadmap: Time and focus): the day plan as a timeline (blocks + the phone calendar), focus time
 * by area and day, and the week's plan. `?tab=` and `?date=` open a tab or day.
 */
export default function Time() {
  const params = useLocalSearchParams<{ tab?: string; date?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.some((x) => x.value === params.tab) ? (params.tab as Tab) : 'day');
  const [date, setDate] = useState(params.date ?? today());
  useEffect(() => { if (params.tab && TABS.some((x) => x.value === params.tab)) setTab(params.tab as Tab); }, [params.tab]);
  useEffect(() => { settleFocus(); }, []);
  const focus = useStore(useShallow(selectFocus));
  const ft = focusTotals(focus, weekStart(today()));
  const blocksToday = useStore((s) => selectBlocks(s).filter((b) => b.date === today()).length);

  return (
    <Screen eyebrow="Time & focus" title="Time" back
      sub={`${blocksToday ? `${blocksToday} ${blocksToday === 1 ? 'block' : 'blocks'} today` : 'Nothing blocked today'} · ${ft.total ? `${fmtMins(ft.total)} of focus this week` : 'no focus yet this week'}`}>
      <Segmented label="Time section" value={tab} options={TABS} onChange={(v) => { ease(); setTab(v); }} />
      {tab === 'day' ? <DayTab date={date} setDate={setDate} /> : tab === 'focus' ? <FocusTab /> : <WeekTab onDay={(d) => { setDate(d); ease(); setTab('day'); }} />}
    </Screen>
  );
}

function Switcher({ label, onPrev, onNext, prevLabel, nextLabel, extra }: {
  label: string; onPrev: () => void; onNext: () => void; prevLabel: string; nextLabel: string; extra?: React.ReactNode;
}) {
  const t = useTheme();
  const wide = useWide();
  const btn = (icon: 'chevron-back' | 'chevron-forward', a11y: string, onPress: () => void) => (
    <Pressable onPress={() => { tick(); onPress(); }} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={4}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? t.selected : 'transparent' })}>
      <Ionicons name={icon} size={18} color={t.ink} />
    </Pressable>
  );
  return (
    <Row style={{ justifyContent: wide ? 'flex-start' : 'center', gap: 8, marginTop: -6 }}>
      <Glass radius={22} style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
        {btn('chevron-back', prevLabel, onPrev)}
        <Text style={[type.smallSemi, { color: t.ink, paddingHorizontal: 8, minWidth: 96, textAlign: 'center' }]} accessibilityLiveRegion="polite">{label}</Text>
        {btn('chevron-forward', nextLabel, onNext)}
      </Glass>
      {extra}
    </Row>
  );
}

// ---------- Day ----------

function DayTab({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const t = useTheme();
  const d0 = today();
  const areas = useStore(useShallow(selectAreas));
  const journal = useStore((s) => s.journal[date]);
  const tasksMap = useStore((s) => s.tasks);
  const habitsMap = useStore((s) => s.habits);
  const calendarOn = useStore((s) => !!s.settings.calendarOn);
  const { items, allDay } = useDayItems(date);
  const now = useNowMinute();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const isToday = date === d0;
  const from = isToday ? now : 9 * 60;
  const p = parseBlockLine(text, areas);
  const load = dayLoad(items, isToday ? now : 0);
  const blocks = items.filter((i) => i.kind === 'block');
  const big3 = resolveBig3(journal?.big3 ?? [], tasksMap, habitsMap, date).filter((v) => v.kind !== 'empty' && !v.done);
  const titles = new Set(blocks.map((b) => b.title.toLowerCase()));
  const unplaced = big3.filter((v) => !titles.has(v.title.toLowerCase()));
  const toIdea = (v: (typeof big3)[number]) => ({
    title: v.title, ref: v.kind === 'task' || v.kind === 'habit' ? { kind: v.kind, id: v.id! } : null,
    areaId: v.kind === 'task' ? tasksMap[v.id!]?.areaId : v.kind === 'habit' ? habitsMap[v.id!]?.areaId : null, mins: v.kind === 'habit' ? 30 : 60,
  });
  const place = (list: typeof big3) => {
    const n = fillDay(date, list.map(toIdea), items, from);
    setNote(n === list.length ? '' : n ? `Found time for ${n} of ${list.length}; the day is full after that.` : 'No free stretch left for that today.');
  };
  const add = () => {
    const b = addBlockLine(text, date, items, from);
    if (b) { setText(''); setNote(`Added ${fmtRange(b.start, b.mins)} ${b.title}`); }
  };
  const turnOnCalendar = async () => {
    const ok = await calendarAccess(true);
    useStore.getState().setSettings({ calendarOn: ok });
    setNote(ok ? '' : 'Calendar access is off. Turn it on in the phone’s Settings → Buddy → Calendars.');
  };

  return (
    <>
      <Switcher label={isToday ? 'Today' : date === addDays(d0, 1) ? 'Tomorrow' : fmtDay(date)}
        prevLabel="Previous day" nextLabel="Next day" onPrev={() => setDate(addDays(date, -1))} onNext={() => setDate(addDays(date, 1))}
        extra={!isToday ? <Chip label="Today" onPress={() => setDate(d0)} /> : null} />

      <Section gap={8} label="Add a block" hint="One line with a time: “Deep work 9-11 #work”, “Gym 18:00 1h”. No time: it goes in the next free slot.">
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={text} onChangeText={(v) => { setText(v); setNote(''); }} onSubmitEditing={add} returnKeyType="done"
              placeholder="Deep work 9-11 #work" accessibilityLabel="New block" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!p.title} />
        </Row>
        {text.trim() && p.title ? (
          <Muted>{p.start !== null ? fmtRange(p.start, p.mins ?? 60) : `Next free slot · ${fmtMins(p.mins ?? 60)}`} · {p.title}{p.areaId ? ` · ${areas.find((a) => a.id === p.areaId)?.name}` : ''}</Muted>
        ) : note ? <Muted>{note}</Muted> : null}
        {unplaced.length ? (
          <View style={{ gap: 6 }}>
            <T v="meta" c="mute">Give your big three a time</T>
            <Row wrap style={{ gap: 6 }}>
              {unplaced.map((v) => <Chip key={v.title} label={v.title} onPress={() => place([v])} />)}
              {unplaced.length > 1 ? <Btn small kind="ghost" icon="sparkles-outline" label="All of them" a11y="Fill my day with the big three" onPress={() => place(unplaced)} /> : null}
            </Row>
          </View>
        ) : null}
      </Section>

      <Section label={isToday ? 'Today' : fmtDay(date)} gap={10}
        meta={`${blocks.length ? `${fmtMins(blocks.reduce((a, b) => a + b.mins, 0))} planned` : 'nothing planned'}${isToday ? ` · ${fmtMins(load.freeLeft)} free till 22:00` : ''}`}>
        {allDay.length ? <Row wrap style={{ gap: 6 }}>{allDay.map((e) => <Chip key={e.id} label={`All day · ${e.title}`} onPress={() => {}} />)}</Row> : null}
        {calendarSupported && !calendarOn ? (
          <Row style={{ gap: 8 }}>
            <Ionicons name="calendar-outline" size={15} color={t.mute} />
            <Muted style={{ flex: 1 }}>See your phone’s calendar events here too (they stay on this phone).</Muted>
            <Btn small kind="ghost" label="Show them" onPress={() => void turnOnCalendar()} />
          </Row>
        ) : null}
        <DayTimeline date={date}
          onOpen={(b) => router.push({ pathname: '/block', params: { id: b.id } })}
          onAddAt={(start) => router.push({ pathname: '/block', params: { date, start: String(start) } })} />
        <T v="meta" c="faint" style={{ textAlign: 'center' }}>Tap empty time to add · hold a block, then drag to move · drag its bottom edge to resize</T>
      </Section>
    </>
  );
}

// ---------- Focus ----------

function FocusTab() {
  const t = useTheme();
  const d = today();
  const [week, setWeek] = useState(weekStart(d));
  const focus = useStore(useShallow(selectFocus));
  const areas = useStore(useShallow(selectAreas));
  const plan = useStore((s) => s.plans?.[week]);
  const run = runningFocus(focus);
  const nowMs = useNowMs(!!run);
  const ft = focusTotals(focus, week);
  const streak = focusStreak(focus, d);
  const maxDay = Math.max(60, ...ft.byDay);
  const maxArea = Math.max(1, ...ft.byArea.map((x) => x[1]));
  const area = (id: string) => areas.find((a) => a.id === id);
  const recent = focus.filter((f) => f.endedAt && f.date >= week && f.date <= addDays(week, 6));
  const isThisWeek = week === weekStart(d);

  return (
    <>
      {run ? <FocusLive id={run.id} nowMs={nowMs} /> : (
        <View style={{ alignItems: 'flex-start' }}><Btn icon="flash-outline" label="Start a focus session" onPress={() => router.push('/focus')} /></View>
      )}
      <Switcher label={isThisWeek ? 'This week' : `${fmtDay(week)} – ${fmtDay(addDays(week, 6))}`} prevLabel="Previous week" nextLabel="Next week"
        onPrev={() => setWeek(addDays(week, -7))} onNext={() => setWeek(isThisWeek ? week : addDays(week, 7))} />

      <Section label="Focus time" gap={10} meta={streak > 1 && isThisWeek ? `${streak}-day streak` : undefined}>
        <Row style={{ alignItems: 'baseline' }}>
          <T v="number">{fmtMins(ft.total)}</T>
          <T v="small" c="mute">{ft.sessions} {ft.sessions === 1 ? 'session' : 'sessions'}{plan?.focusTarget ? ` · aim ${plan.focusTarget}h` : ''}</T>
        </Row>
        {plan?.focusTarget ? <Progress value={ft.total / (plan.focusTarget * 60)} /> : null}
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', height: 92, marginTop: 4 }}>
          {ft.days.map((day, i) => (
            <View key={day} style={{ alignItems: 'center', gap: 6, width: 36 }} accessibilityLabel={`${fmtDay(day)}: ${fmtMins(ft.byDay[i])}`}>
              <View style={{ width: 10, height: 60, justifyContent: 'flex-end', borderRadius: 5, backgroundColor: t.lineSoft, overflow: 'hidden' }}>
                <View style={{ height: `${Math.round((ft.byDay[i] / maxDay) * 100)}%`, backgroundColor: day === d ? t.ember : t.ink, borderRadius: 5 }} />
              </View>
              <T v="meta" c={day === d ? 'ink' : 'mute'}>{dayInitial(day)}</T>
            </View>
          ))}
        </Row>
      </Section>

      <Section label="By life area" gap={10}>
        {ft.byArea.length ? ft.byArea.map(([id, m]) => (
          <View key={id} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="small">{area(id)?.name ?? 'No area'}</T>
              <T v="small" c="mute">{fmtMins(m)}</T>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: t.lineSoft, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((m / maxArea) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: area(id)?.color ?? t.ink }} />
            </View>
          </View>
        )) : <Empty text="No focus sessions this week yet. Start one from Today or above; the minutes land here by life area." />}
      </Section>

      {recent.length ? (
        <Section label="Sessions" gap={0}>
          {recent.slice(0, 14).map((f) => (
            <Row key={f.id} style={{ minHeight: 48, borderBottomWidth: 1, borderBottomColor: t.lineSoft }}>
              <View style={{ flex: 1, paddingVertical: 6 }}>
                <T v="body" numberOfLines={1}>{f.title || area(f.areaId ?? '')?.name || 'Focus'}</T>
                <T v="meta" c="mute">{fmtDay(f.date)} · {fmtTime(new Date(f.startedAt).getHours() * 60 + new Date(f.startedAt).getMinutes())} · {fmtMins(f.mins ?? 0)}{f.areaId && f.title ? ` · ${area(f.areaId)?.name ?? ''}` : ''}</T>
              </View>
              <RemoveX label={`Remove focus session ${f.title ?? ''}`} onPress={() => { ease(); useStore.getState().remove('focus', f.id); }} />
            </Row>
          ))}
        </Section>
      ) : null}
    </>
  );
}

// ---------- Week ----------

function WeekTab({ onDay }: { onDay: (d: string) => void }) {
  const t = useTheme();
  const d = today();
  // At the weekend, once next week is planned, open on next week.
  const upcoming = planWeekFor(d);
  const [week, setWeek] = useState(() => (upcoming !== weekStart(d) && useStore.getState().plans?.[upcoming]?.plannedAt ? upcoming : weekStart(d)));
  const plan = useStore((s) => s.plans?.[week]);
  const blocks = useStore(useShallow(selectBlocks));
  const tasks = useStore(useShallow(selectTasks));
  const focus = useStore(useShallow(selectFocus));
  const areas = useStore(useShallow(selectAreas));
  const ft = focusTotals(focus, week);
  const days = ft.days;
  const nextPlan = planWeekFor(d);
  const isThisWeek = week === weekStart(d);
  const outcomes = plan && !plan.deleted ? plan.outcomes : [];
  const toggle = (id: string) => { tick(); patchPlan(week, { outcomes: outcomes.map((o) => (o.id === id ? { ...o, done: !o.done } : o)) }); };

  return (
    <>
      <Switcher label={isThisWeek ? 'This week' : week === addDays(weekStart(d), 7) ? 'Next week' : `${fmtDay(week)} – ${fmtDay(addDays(week, 6))}`}
        prevLabel="Previous week" nextLabel="Next week" onPrev={() => setWeek(addDays(week, -7))} onNext={() => setWeek(addDays(week, 7))} />

      <Section label="Outcomes" gap={4}
        right={(
          <Row style={{ gap: 4 }}>
            {outcomes.length ? <T v="meta" c="mute">{outcomes.filter((o) => o.done).length} of {outcomes.length} done</T> : null}
            <Btn small kind="quiet" icon="create-outline" label={plan?.plannedAt ? 'Edit plan' : 'Plan it'} onPress={() => router.push({ pathname: '/plan', params: { week } })} />
          </Row>
        )}>
        {outcomes.length ? outcomes.map((o) => (
          <Row key={o.id} style={{ minHeight: 48, gap: 4 }}>
            <Check done={!!o.done} onPress={() => toggle(o.id)} label={`${o.title} done`} />
            <View style={{ flex: 1 }}>
              <T v="body" style={o.done ? { color: t.faint, textDecorationLine: 'line-through' } : undefined}>{o.title}</T>
              {o.areaId ? <T v="meta" c="mute">{areas.find((a) => a.id === o.areaId)?.name}</T> : null}
            </View>
          </Row>
        )) : (
          <View style={{ gap: 8 }}>
            <Muted>{week === nextPlan ? 'Not planned yet. Ten calm minutes now make the whole week lighter.' : 'No plan for this week.'}</Muted>
            {week >= weekStart(d) ? <View style={{ alignItems: 'flex-start' }}><Btn small icon="calendar-outline" label="Plan this week" onPress={() => router.push({ pathname: '/plan', params: { week } })} /></View> : null}
          </View>
        )}
        {plan?.focusTarget ? (
          <View style={{ gap: 6, marginTop: 10 }}>
            <T v="small" c="mute">Focus: {fmtMins(ft.total)} of {plan.focusTarget}h</T>
            <Progress value={ft.total / (plan.focusTarget * 60)} />
          </View>
        ) : null}
        {plan?.lookback ? <T v="small" c="ink2" style={{ marginTop: 8, fontStyle: 'italic' }}>“{plan.lookback}”</T> : null}
      </Section>

      <Section label="Day by day" gap={0}>
        {days.map((day, i) => {
          const b = blocks.filter((x) => x.date === day);
          const due = tasks.filter((x) => !x.done && x.due === day).length;
          const bits = [b.length ? `${b.length} ${b.length === 1 ? 'block' : 'blocks'} · ${fmtMins(b.reduce((a, x) => a + x.mins, 0))}` : null, due ? `${due} ${due === 1 ? 'task' : 'tasks'} due` : null, ft.byDay[i] ? `${fmtMins(ft.byDay[i])} focus` : null].filter(Boolean);
          return (
            <Pressable key={day} onPress={() => onDay(day)} accessibilityRole="button" accessibilityLabel={`Open ${fmtDay(day)}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12, borderBottomWidth: 1, borderBottomColor: t.lineSoft, backgroundColor: pressed ? t.selected : 'transparent' })}>
              <View style={{ width: 70 }}><T v={day === d ? 'smallSemi' : 'small'} c={day === d ? 'ink' : 'ink2'}>{fmtDay(day).slice(0, 6)}</T></View>
              <T v="small" c={bits.length ? 'ink2' : 'faint'} style={{ flex: 1 }} numberOfLines={1}>{bits.join(' · ') || 'Open'}</T>
              <Ionicons name="chevron-forward" size={16} color={t.faint} />
            </Pressable>
          );
        })}
      </Section>
    </>
  );
}
