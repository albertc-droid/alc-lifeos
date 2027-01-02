import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Animated, Image, Linking, Platform, Pressable, Text, TextInput, View, type TextInputProps, type TextStyle } from 'react-native';
import type { ActionItem, BuddyAction, LookupDone } from '@/lib/buddy';
import { mainText } from '@/lib/buddyChat';
import { daysBetween, dueLabel, fmtDay, pastDayLabel } from '@/lib/dates';
import { gapLabel, lastDone } from '@/lib/drift';
import { fmtDate, kindOf, repeatLabel, whenText } from '@/lib/renewals';
import { outcomeOf } from '@/lib/decisions';
import { routeParts, routeText, type Route } from '@/lib/fallback';
import { fmtMoney, moneyOrDefault, MONEY_ID } from '@/lib/money';
import { fmtPaid } from '@/lib/abroad';
import { today, useStore } from '@/lib/store';
import { flowPace, flowParts, flowWords, FLOW_TICK } from '@/lib/flow';
import { isStill } from '@/lib/still';
import { fmtRange } from '@/lib/time';
import { nextDue, repeatText } from '@/lib/repeat';
import { withClock } from '@/lib/timeWords';
import { useMood } from '@/lib/useMood';
import { useOutfit } from '@/lib/useOutfit';
import { font, radius, type, useTheme } from '@/theme';
import { BuddyArt } from './BuddyArt';
import { Rise } from './Press';
import { Btn, Row, T, Tag, type IconName } from './ui';

const MARK = require('../../assets/buddy-mark.png');

/** Buddy's face (the app icon's blob, transparent background), in whatever mood he's in (v1.53.0) and whatever he has on. */
export function BuddyFace({ size = 32 }: { size?: number }) {
  const mood = useMood();
  const { outfit, golden } = useOutfit();
  if (mood !== 'calm' || outfit || golden) return <BuddyArt mood={mood} size={size} outfit={outfit} golden={golden} />;
  return <Image source={MARK} style={{ width: size, height: size }} accessibilityIgnoresInvertColors accessible={false} />;
}

/** "Thinking…" with a little dot animation; "Looking up “…”" while Buddy searches online (v1.24.0). */
export function Thinking({ looking }: { looking?: string | null }) {
  const t = useTheme();
  return (
    <Rise>
    <Row style={{ gap: 10, alignItems: 'flex-start' }} >
      <BuddyFace size={26} />
      {looking ? (
        <Row style={{ gap: 6, flex: 1, alignItems: 'flex-start', paddingTop: 3 }}>
          <Ionicons name="globe-outline" size={15} color={t.mute} style={{ marginTop: 1 }} />
          <T v="small" c="mute" style={{ flex: 1 }} accessibilityLabel={`Buddy is looking up ${looking}`}>{`Looking up “${looking}”`}</T>
          <Dots />
        </Row>
      ) : (
        <Row style={{ gap: 7, paddingTop: 3 }}>
          <T v="small" c="mute" accessibilityLabel="Buddy is thinking">Thinking</T>
          <Dots />
        </Row>
      )}
    </Row>
    </Rise>
  );
}

/** Three dots that swell one after the other while Buddy is busy. */
function Dots() {
  const t = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (isStill()) return;
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1100, easing: (x) => x, useNativeDriver: Platform.OS !== 'web' }));
    a.start();
    return () => a.stop();
  }, [v]);
  const looks = useMemo(() => [0, 1, 2].map((i) => {
    const at = 0.12 + i * 0.18;
    const swell = (rest: number, top: number) => v.interpolate({ inputRange: [0, at, at + 0.16, at + 0.36, 1], outputRange: [rest, rest, top, rest, rest] });
    return { opacity: swell(0.35, 1), transform: [{ translateY: swell(0, -3) }] };
  }), [v]);
  return (
    <Row style={{ gap: 4, height: 20 }}>
      {looks.map((look, i) => <Animated.View key={i} style={[{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: t.mute }, look]} />)}
    </Row>
  );
}

/** A reply's words. A new one flows in word by word with a soft edge (src/lib/flow.ts); an old one is just there. */
export function FlowText({ text, flow }: { text: string; flow: boolean }) {
  const t = useTheme();
  const words = useMemo(() => flowWords(text), [text]);
  const [n, setN] = useState(() => (flow && !isStill() ? 0 : Infinity));
  const going = n < words.length + 3; // three more steps, so the last words finish fading in
  useEffect(() => {
    if (!going) return;
    const id = setInterval(() => setN((x) => x + flowPace(words.length)), FLOW_TICK);
    return () => clearInterval(id);
  }, [going, words]);
  if (!going) return <T selectable style={{ flex: 1, lineHeight: 23 }}>{text}</T>;
  const p = flowParts(words, n);
  return (
    <Text accessibilityLabel={text} style={[type.body, { color: t.ink, flex: 1, lineHeight: 23 }]}>
      {p.solid}
      {p.edge.map((e, i) => <Text key={i} style={{ color: t.ink + e.alpha }}>{e.text}</Text>)}
      <Text style={{ color: 'transparent' }}>{p.hidden}</Text>
    </Text>
  );
}

/**
 * The line under "Buddy" on top of the chat once a reply has come (v1.25.1): which brain and model really answered the last
 * one, e.g. "Answered by Groq (free) · openai/gpt-oss-20b". `route` undefined with `failed` = nobody could answer the last message.
 * It fades in again whenever the answer comes from somewhere new.
 */
export function RouteLine({ route, failed }: { route?: Route; failed?: boolean }) {
  const t = useTheme();
  const parts = route ? routeParts(route) : null;
  const text = failed ? 'Nobody could answer your last message' : parts ? `Answered by ${parts.who}` : '';
  const fade = useRef(new Animated.Value(0)).current;
  const key = `${text}|${parts?.model ?? ''}`;
  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [key, fade]);
  const icon: IconName = failed ? 'alert-circle-outline' : route?.via === 'local' ? 'hardware-chip-outline' : route?.via === 'claude' ? 'sparkles-outline' : 'cloud-outline';
  return (
    <Animated.View style={{ opacity: fade, flexDirection: 'row', alignItems: 'flex-start', gap: 5 }} accessible accessibilityLabel={failed ? text : route ? `Answered by ${routeText(route)}` : ''}>
      <Ionicons name={icon} size={13} color={failed ? t.ember : t.mute} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <T v="meta" c="ink2">{text}</T>
        {parts?.model && !failed ? <T v="meta" c="faint">{parts.model}</T> : null}
      </View>
    </Animated.View>
  );
}

/** Under a reply: what Buddy looked up online, with its sources as links (v1.24.0). */
export function Lookups({ items }: { items: LookupDone[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }} accessibilityLabel="Looked up online">
      {items.map((l, i) => (
        <View key={`${l.query}-${i}`} style={{ gap: 6 }}>
          <Row style={{ gap: 6, alignItems: 'flex-start' }}>
            <Ionicons name={l.error ? 'cloud-offline-outline' : 'globe-outline'} size={14} color={t.faint} style={{ marginTop: 2 }} />
            <T v="meta" c="mute" style={{ flex: 1 }}>{l.error ? `Couldn’t look up “${l.query}”: ${l.error}` : `Looked up “${l.query}”`}</T>
          </Row>
          {l.sources?.length ? (
            <Row wrap style={{ gap: 6, marginLeft: 20 }}>
              {l.sources.map((src) => (
                <Pressable key={src.url} onPress={() => void Linking.openURL(src.url)} accessibilityRole="link" accessibilityLabel={`Source: ${src.title}`}
                  {...(Platform.OS === 'web' ? { href: src.url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } : {})}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', paddingHorizontal: 9, paddingVertical: 4,
                    borderRadius: radius.pill, borderWidth: 1, borderColor: t.field, opacity: pressed ? 0.6 : 1 })}>
                  <Text style={[type.meta, { color: t.ink2, flexShrink: 1 }]} numberOfLines={1}>{src.title}</Text>
                  <Ionicons name="open-outline" size={11} color={t.faint} />
                </Pressable>
              ))}
            </Row>
          ) : null}
        </View>
      ))}
    </View>
  );
}

interface Look { icon: IconName; label: string; doneLabel: string; yes: string; title: string; editable: boolean; details: string[]; list?: string[] }

export function useLook(a: BuddyAction): Look {
  const areas = useStore((s) => s.areas);
  const tasks = useStore((s) => s.tasks);
  const goals = useStore((s) => s.goals);
  const notes = useStore((s) => s.notes);
  const money = useStore((s) => s.money?.[MONEY_ID]);
  const drift = useStore((s) => s.drift);
  const reads = useStore((s) => s.reads);
  const area = (id: string | null) => (id ? areas[id]?.name : undefined);
  const d = today();
  const when = (due: string | null) => (due ? dueLabel(due, d).text : null);
  switch (a.kind) {
    case 'add_task':
      return { icon: a.promisedTo ? 'hand-left-outline' : a.waitingOn ? 'hourglass-outline' : a.time ? 'alarm-outline' : 'checkbox-outline', label: a.promisedTo ? `Promised ${a.promisedTo}` : a.waitingOn ? `Waiting on ${a.waitingOn}` : a.time ? 'Reminder' : 'Add task',
        doneLabel: a.promisedTo ? 'On your promises; I’ll remind you' : a.waitingOn ? 'On your waiting list; I’ll bring it back then' : a.time ? 'Added to your tasks, with a reminder' : 'Added to your tasks', yes: 'Add it', title: a.title, editable: true, list: a.items?.map((x) => `☐ ${x}`),
        details: [a.due ? `${a.waitingOn ? 'Chase ' : ''}${withClock(when(a.due)!, a.time)}` : 'No date', a.repeat ? repeatText(a.repeat) : null, area(a.areaId), a.priority === 1 ? 'High priority' : a.priority === 3 ? 'Low priority' : null, a.goalId && goals[a.goalId] ? `↳ ${goals[a.goalId].title}` : null, a.notes].filter(Boolean) as string[] };
    case 'add_items':
      return { icon: 'list-outline', label: 'Add to checklist', doneLabel: 'Added to the list', yes: 'Add them', title: tasks[a.taskId]?.title ?? 'A task', editable: false, details: [], list: a.items.map((x) => `☐ ${x}`) };
    case 'complete_task': {
      const it = tasks[a.taskId];
      const nextUp = it?.repeat ? nextDue({ ...it, doneAt: it.doneAt ?? d }) : null;
      return { icon: 'checkmark-done-outline', label: 'Mark done', doneLabel: 'Marked done', yes: 'Mark done', title: tasks[a.taskId]?.title ?? 'A task', editable: false,
        details: [tasks[a.taskId]?.due ? when(tasks[a.taskId].due!) : null, nextUp ? `Next: ${when(nextUp)}` : null].filter(Boolean) as string[] };
    }
    case 'repeat_task':
      return { icon: 'repeat-outline', label: a.repeat ? 'Repeat' : 'Stop repeating', doneLabel: a.repeat ? 'It will keep coming back' : 'This is the last one', yes: a.repeat ? 'Repeat it' : 'Stop it', title: tasks[a.taskId]?.title ?? 'A task', editable: false,
        details: a.repeat ? [repeatText(a.repeat), a.due ? `First: ${withClock(when(a.due)!, a.time)}` : ''].filter(Boolean) : [] };
    case 'move_task':
      return { icon: 'calendar-outline', label: 'Move task', doneLabel: 'Moved', yes: 'Move it', title: tasks[a.taskId]?.title ?? 'A task', editable: false,
        details: [a.due ? `To ${withClock(fmtDay(a.due), a.time ?? (a.time === undefined ? tasks[a.taskId]?.time : null))}` : 'Take the date off', a.due && a.time === null ? 'No reminder' : null, a.once ? 'Just this once' : null].filter(Boolean) as string[] };
    case 'add_goal':
      return { icon: 'flag-outline', label: 'Set a goal', doneLabel: 'Goal set', yes: 'Set goal', title: a.title, editable: true,
        details: [a.target ? `By ${fmtDay(a.target)}` : null, area(a.areaId), a.why ? `Why: ${a.why}` : null].filter(Boolean) as string[], list: a.steps };
    case 'add_habit':
      return { icon: 'repeat-outline', label: 'Add habit', doneLabel: 'Habit added', yes: 'Add habit', title: a.name, editable: true, details: [area(a.areaId)].filter(Boolean) as string[] };
    case 'set_big_three':
      return { icon: 'list-outline', label: `Big three for ${a.day}`, doneLabel: 'Big three set', yes: 'Set them', title: '', editable: false, details: [], list: a.items };
    case 'plan_blocks':
      return { icon: 'time-outline', label: `Time blocks · ${a.date === d ? 'today' : dueLabel(a.date, d).text === 'Tomorrow' ? 'tomorrow' : fmtDay(a.date)}`, doneLabel: 'Blocked on your day plan', yes: 'Block them', title: '', editable: false,
        details: [], list: a.blocks.map((b) => `${fmtRange(b.start, b.mins)}  ${b.title}${b.focus ? ' ⚡' : ''}${area(b.areaId) ? ` · ${area(b.areaId)}` : ''}`) };
    case 'start_journal':
      return { icon: 'book-outline', label: 'Journal prompt', doneLabel: 'Opened in your journal', yes: 'Write it out', title: a.prompt, editable: true, details: [] };
    case 'add_trip':
      return { icon: 'airplane-outline', label: 'Add a trip', doneLabel: 'Added to your trips', yes: 'Add it', title: a.name, editable: false, details: [a.from === a.to ? fmtDay(a.from) : `${fmtDay(a.from)} to ${fmtDay(a.to)}`], list: a.notes ? [a.notes] : undefined };
    case 'experiment':
      return { icon: 'flask-outline', label: 'Experiment', doneLabel: 'Your experiment is on', yes: 'Start it', title: a.name, editable: false, details: [`${a.days} days`, a.start === d ? 'From today' : `From ${fmtDay(a.start)}`] };
    case 'used':
      return { icon: 'add-circle-outline', label: 'One more use', doneLabel: 'Counted', yes: 'Count it', title: a.name, editable: false, details: a.date !== d ? [pastDayLabel(a.date, d)] : [] };
    case 'save_note':
      return { icon: 'bulb-outline', label: 'Save a note', doneLabel: 'Saved to your notes inbox', yes: 'Save it', title: a.text, editable: true, details: [area(a.areaId)].filter(Boolean) as string[] };
    case 'person': {
      const how = a.talked === 'call' ? 'Call' : a.talked === 'message' ? 'Message' : a.talked === 'meet' ? 'Met' : 'Talked';
      return { icon: 'person-outline', label: a.personId ? 'People' : 'People · new', doneLabel: a.personId ? `Added to ${a.name}` : `${a.name} added to People`,
        yes: a.unsure ? 'Yes, them' : 'Save it', title: a.name, editable: false,
        details: [a.job, a.talked && a.date && a.date !== d ? pastDayLabel(a.date, d) : null].filter(Boolean) as string[],
        list: a.note ? [a.talked ? `${how}: ${a.note}` : a.note] : undefined };
    }
    case 'file_note': {
      const n = notes[a.noteId];
      const into = { task: 'Make it a task', goal: 'Make it a goal', journal: 'Move it to your journal', spark: 'Keep it as a spark', reading: 'Put it on your reading list', note: 'File it' }[a.as];
      return { icon: 'file-tray-full-outline', label: into, doneLabel: 'Sorted', yes: a.as === 'note' ? 'File it' : 'Do it',
        title: a.title ?? (n ? n.text.split('\n')[0].trim() : 'A note'), editable: a.as !== 'note' && a.as !== 'journal',
        details: [a.as === 'task' ? when(a.due) ?? 'No date' : null, area(a.areaId) ?? (a.as === 'note' ? 'No area' : null), a.title && n ? `From: ${n.text.split('\n')[0].slice(0, 60)}` : null].filter(Boolean) as string[] };
    }
    case 'log_spend': {
      const m = moneyOrDefault(money);
      const cat = m.categories.find((c) => c.id === a.categoryId)?.name;
      // A spend that is a drift item resets it too (v1.39.0): say so on the card, so nobody tells Buddy twice.
      const item = a.driftId ? drift?.[a.driftId] : undefined;
      const resets = item && !item.deleted ? item.name : null;
      const sp = a.split;
      return { icon: sp ? 'people-outline' : 'wallet-outline', label: sp ? 'Split bill' : 'Log a spend',
        doneLabel: `${sp ? 'Share logged' : 'Logged in Money'}${resets ? `, and ${resets} reset in Drift` : ''}`, yes: 'Log it',
        title: `${fmtMoney(sp ? sp.total : a.amount, m.currency)}${a.note ? ` · ${a.note}` : ''}`, editable: false,
        details: [cat, a.abroad ? fmtPaid(a.abroad) : null, a.date !== d ? pastDayLabel(a.date, d) : null, resets ? `Resets ${resets} in Drift` : null].filter(Boolean) as string[],
        list: !sp ? undefined : sp.by ? [`${sp.by} paid. You owe ${fmtMoney(a.amount, m.currency)}`]
          : [...sp.shares.map((x) => `${x.name} owes ${fmtMoney(x.amount, m.currency)}`), `Your share ${fmtMoney(a.amount, m.currency)}`] };
    }
    case 'split_paid': {
      const m = moneyOrDefault(money);
      const mine = a.debts[0]?.mine;
      return { icon: 'checkmark-done-outline', label: mine ? 'Paid back' : 'Paid you back', doneLabel: 'Split marked as paid', yes: 'Mark paid',
        title: `${fmtMoney(a.total, m.currency)} ${mine ? 'to' : 'from'} ${[...new Set(a.debts.map((x) => x.name))].join(' and ')}`, editable: false,
        details: [], list: a.debts.map((x) => `${x.note || 'Bill'} · ${fmtDay(x.date)} · ${fmtMoney(x.amount, m.currency)}`) };
    }
    case 'log_income': {
      const m = moneyOrDefault(money);
      return { icon: 'arrow-down-circle-outline', label: 'Money in', doneLabel: 'Logged in Money as money in', yes: 'Log it', title: `+${fmtMoney(a.amount, m.currency)}${a.note ? ` · ${a.note}` : ''}`, editable: false,
        details: [a.date !== d ? pastDayLabel(a.date, d) : null].filter(Boolean) as string[] };
    }
    case 'start_focus': {
      const task = a.taskId ? tasks[a.taskId]?.title : undefined;
      return { icon: 'timer-outline', label: 'Focus timer', doneLabel: 'Focus started', yes: 'Start', title: a.title ?? task ?? 'Focus', editable: false,
        details: [`${a.mins} min`, task && task !== a.title ? `↳ ${task}` : null].filter(Boolean) as string[] };
    }
    case 'log_done': {
      const known = a.driftId ? drift?.[a.driftId] : undefined;
      return { icon: 'hourglass-outline', label: known ? 'Drift · done again' : 'Drift · new', doneLabel: known ? 'Counter reset' : 'Now tracking it', yes: known ? 'Mark done' : 'Track it',
        title: a.name, editable: false,
        details: [pastDayLabel(a.date, d), a.everyDays ? gapLabel(a.everyDays) : null, known && lastDone(known) && lastDone(known)! < a.date ? `Before: ${fmtDay(lastDone(known)!)}` : null].filter(Boolean) as string[] };
    }
    case 'renewal': {
      const label = a.label || kindOf(a.assetKind).date;
      const left = daysBetween(d, a.due);
      return { icon: 'shield-checkmark-outline', label: a.renewedOn ? 'Renewals · renewed' : a.assetId ? 'Renewals · new date' : 'Renewals · new',
        doneLabel: a.renewedOn ? 'Renewed' : 'Date saved', yes: a.renewedOn ? 'Renew it' : 'Save it', title: a.thing, editable: false,
        details: [`${label} ${fmtDate(a.due, d)} (${left < 0 ? `passed ${whenText(left)}` : whenText(left)})`, repeatLabel(a.everyMonths),
          a.renewedOn && a.renewedOn !== d ? `Renewed ${pastDayLabel(a.renewedOn, d)}` : null, a.was && a.was !== a.due ? `Was ${fmtDate(a.was, d)}` : null].filter(Boolean) as string[] };
    }
    case 'decision':
      return { icon: 'git-branch-outline', label: 'Decision journal', doneLabel: 'Saved to your decisions', yes: 'Save it', title: a.title, editable: true,
        details: [a.why ? `Why: ${a.why}` : null, a.expect ? `You expect: ${a.expect}` : null,
          a.reviewOn ? `Look back ${whenText(daysBetween(d, a.reviewOn))} · ${fmtDate(a.reviewOn, d)}` : 'No look back', area(a.areaId)].filter(Boolean) as string[] };
    case 'remember':
      return { icon: a.private ? 'lock-closed-outline' : 'bookmark-outline', label: a.factId ? 'Remember · changed' : 'Remember this', doneLabel: a.factId ? 'Buddy has the new version' : 'Buddy will remember', yes: 'Remember it', title: a.text, editable: true,
        details: [a.private ? 'Private: local model only' : null, a.was ? `Was: ${a.was}` : null].filter(Boolean) as string[] };
    case 'forget':
      return { icon: 'bookmark-outline', label: 'Forget this', doneLabel: 'Forgotten', yes: 'Forget it', title: a.text, editable: false, details: [] };
    case 'decision_review':
      return { icon: 'git-branch-outline', label: 'Decision · looked back', doneLabel: 'Outcome saved', yes: 'Save it', title: a.title, editable: false,
        details: [outcomeOf(a.outcome)?.label ?? null, a.note].filter(Boolean) as string[] };
    case 'add_reading':
      return { icon: 'library-outline', label: `Reading list · ${a.readKind === 'book' ? 'Book' : a.readKind === 'article' ? 'Article' : a.readKind === 'video' ? 'Video' : a.readKind === 'podcast' ? 'Podcast' : 'Other'}`,
        doneLabel: a.already ? 'Already on your list, so nothing added' : 'On your reading list', yes: 'Add it', title: (a.already && reads?.[a.already]?.title) || a.title, editable: true, details: [a.by ? `by ${a.by}` : null, area(a.areaId)].filter(Boolean) as string[] };
  }
}

/**
 * A change on a card. A suggestion waits for "Do it" (titles can be edited first); something they asked for is already done
 * (v1.31.0) and shows what happened with an Undo.
 */
export function ActionCard({ item, onDecide, onUndo }: { item: ActionItem; onDecide: (yes: boolean, edited?: string) => void; onUndo?: () => void }) {
  const t = useTheme();
  const look = useLook(item.action);
  const [text, setText] = useState(mainText(item.action) ?? '');
  const pending = item.status === 'pending';
  // The person this card wrote to: the new one it made, or the one it added to.
  const personId = item.undo?.person?.id;
  const prompt = item.action.kind === 'start_journal';
  const titleStyle: TextStyle = prompt ? { fontFamily: font.serif, fontSize: 19, lineHeight: 25 } : type.bodyMedium;
  return (
    <View style={{ borderWidth: 1, borderColor: t.field, borderRadius: radius.l, padding: 14, gap: 8, backgroundColor: t.ground }}
      accessibilityLabel={`${item.auto ? 'Done' : 'Suggestion'}: ${look.label}`}>
      <Row style={{ gap: 6 }}>
        <Ionicons name={look.icon} size={16} color={t.ember} />
        <T v="label" c="mute">{look.label}</T>
      </Row>
      {look.title || look.editable ? (
        look.editable && pending ? (
          <GrowInput value={text} onChangeText={setText} accessibilityLabel={`${look.label}: text`} min={(titleStyle.lineHeight ?? 22) + 4} max={160}
            style={[titleStyle, { color: t.ink, paddingVertical: 2 }, webNoOutline]} />
        ) : (
          <Text style={[titleStyle, { color: pending ? t.ink : t.ink2 }]}>{item.status === 'done' && !(item.action.kind === 'add_reading' && item.action.already) ? text || look.title : look.title}</Text>
        )
      ) : null}
      {look.list?.length ? (
        <View style={{ gap: 2 }}>
          {look.list.map((x, i) => <T key={i} v="small" c="ink2">{item.action.kind === 'set_big_three' ? `${i + 1}. ${x}` : item.action.kind === 'add_goal' ? `☐ ${x}` : x}</T>)}
        </View>
      ) : null}
      {look.details.length ? (
        <Row wrap style={{ gap: 6 }}>{look.details.map((x) => <Tag key={x} label={x} />)}</Row>
      ) : null}
      {pending ? (
        <Row style={{ gap: 4, marginTop: 2 }}>
          <Btn small label={look.yes} icon="checkmark" onPress={() => onDecide(true, look.editable ? text : undefined)} disabled={look.editable && !text.trim()} />
          <Btn small kind="quiet" label="Skip" onPress={() => onDecide(false)} />
        </Row>
      ) : (
        <Row style={{ gap: 6 }}>
          <Ionicons name={item.status === 'done' ? 'checkmark-circle' : item.status === 'undone' ? 'arrow-undo-outline' : 'remove-circle-outline'} size={16} color={item.status === 'done' && item.auto ? t.ember : t.mute} />
          <T v="small" c="mute" style={{ flex: 1 }}>{item.status === 'done' ? look.doneLabel : item.status === 'undone' ? 'Undone' : 'Skipped'}</T>
          {item.status === 'done' && item.action.kind === 'start_focus' ? (
            <Btn small kind="quiet" label="Open timer" onPress={() => router.push('/focus')} />
          ) : null}
          {item.status === 'done' && item.action.kind === 'add_reading' && item.action.already ? (
            <Btn small kind="quiet" label="Open" a11y="Open the one on your reading list" onPress={() => router.replace({ pathname: '/read', params: { id: (item.action as { already: string }).already } })} />
          ) : null}
          {item.status === 'done' && item.action.kind === 'log_spend' && item.action.split && item.undo?.remove?.[0] ? (
            <Btn small kind="quiet" label="Open" a11y="Open this split to edit or share it" onPress={() => router.replace({ pathname: '/split', params: { id: item.undo!.remove![0].id } })} />
          ) : null}
          {item.status === 'done' && item.action.kind === 'person' && personId ? (
            <Btn small kind="quiet" label="Open" a11y={`Open ${item.action.name} in People`} onPress={() => router.replace({ pathname: '/person', params: { id: personId } })} />
          ) : null}
          {item.status === 'done' && item.action.kind === 'remember' ? (
            <Btn small kind="quiet" label="See all" a11y="See what Buddy knows about me" onPress={() => router.replace('/memory')} />
          ) : null}
          {item.status === 'done' && item.undo && onUndo ? (
            <Btn small kind="quiet" label="Undo" icon="arrow-undo-outline" onPress={onUndo} />
          ) : null}
        </Row>
      )}
    </View>
  );
}

/**
 * Multi-line text box that starts one line tall and grows with the text (up to `max`).
 * Native inputs grow by themselves; on the web the textarea is sized from its content.
 */
export function GrowInput({ min, max, value, style, border = 0, ...rest }: TextInputProps & { min: number; max: number; border?: number }) {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => { if (!value) setH(null); }, [value]);
  const web = Platform.OS === 'web';
  // The measured height leaves out the border, so add it back, and hide the scrollbar until the box is full
  // (Windows draws a classic ▲▼ scrollbar on a textarea that overflows by even a pixel).
  const want = (h ?? min) + border * 2;
  const webSize = { height: Math.min(max, Math.max(min, want)), overflowY: want > max ? 'auto' : 'hidden' } as unknown as TextStyle;
  return (
    <TextInput {...rest} value={value} multiline {...(web ? { rows: 1 } : {})}
      onContentSizeChange={web ? (e) => setH(e.nativeEvent.contentSize.height) : undefined}
      style={[style, web ? webSize : { minHeight: min, maxHeight: max }]} />
  );
}

/** Floating Buddy button (phones), above the round + button. */
export function BuddyButton({ onPress, onLongPress, size = 52 }: { onPress: () => void; onLongPress?: () => void; size?: number }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="button" accessibilityLabel="Talk to Buddy"
      accessibilityHint={onLongPress ? 'Hold to start talking straight away' : undefined} hitSlop={4}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#1F1E1C', opacity: pressed ? 0.85 : 1,
        shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6,
        borderWidth: t.dark ? 1 : 0, borderColor: t.glass.border })}>
      <BuddyFace size={Math.round(size * 0.78)} />
    </Pressable>
  );
}

const webNoOutline = { outlineStyle: 'none' } as unknown as TextStyle;
