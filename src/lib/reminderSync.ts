// Phone reminders (v1.44.0): keeps the phone's waiting notifications in step with the plan (reminders.ts). Phones only.
//
// These are local notifications: the phone itself holds them, so they go off with Buddy closed and with no internet, and
// need no push server (a free Apple ID can't have one). The flip side: a change made on another device reaches this phone's
// notifications only once Buddy is opened here and syncs.
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { AppState, Linking, Platform } from 'react-native';
import { create } from 'zustand';
import { remindersSupported } from './notifications';
import { DEFAULT_HEADS_UP, diffReminders, planReminders, PREFIX, safeUrl, type PlannedReminder } from './reminders';
import { addDays, fmtDay } from './dates';
import { nextDue, openOne, snoozed } from './repeat';
import { refreshEvents, usePhoneCache } from './phoneEvents';
import type { MeetItem } from './meet';
import { RESET_ID } from './reset';
import { today, useStore } from './store';
import type { IconName } from '@/components/ui';

/** ask = the phone hasn't asked yet; blocked = they said no (only the phone's own settings can change it). */
export type Access = 'unknown' | 'on' | 'ask' | 'blocked';
export const useReminders = create<{ access: Access; plan: PlannedReminder[]; error: string | null }>(() => ({ access: 'unknown', plan: [], error: null }));

/** What a button on a notification did, for the note at the top of Buddy (components/ReminderNote.tsx). */
export interface ReminderNoteText { title: string; sub?: string; icon: IconName; undo?: () => void }
export const useReminderNote = create<{ note: ReminderNoteText | null }>(() => ({ note: null }));

const CHANNEL = 'task-reminders';
/** The buttons on a task's notification (v1.48.0). No ":" or "-" in the name: iPhones don't show the buttons then. */
const BUTTONS = 'buddytask';
let started = false;
let asked = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
let last = '';

async function access(request: boolean): Promise<Access> {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain && request) p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'on' : p.canAskAgain ? 'ask' : 'blocked';
}

const channel = async () => {
  // Both buttons open Buddy. A button that doesn't would be lost when the phone has closed Buddy completely, and a task would
  // look done without being it.
  await Notifications.setNotificationCategoryAsync(BUTTONS, [
    { identifier: 'done', buttonTitle: 'Done', options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: 'Snooze 1 hour', options: { opensAppToForeground: true } },
  ]).catch(() => null); // without them the reminder itself still works
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Tasks and heads-ups', importance: Notifications.AndroidImportance.HIGH });
};

/** How many days of the phone's calendar are looked through for people they're about to meet (v1.72.0). */
const MEET_DAYS = 7;
/** Timed things coming up: the phone's calendar (when it's switched on) and Buddy's own time blocks. */
function plansAhead(): MeetItem[] {
  const s = useStore.getState();
  const d = today();
  const days = Array.from({ length: MEET_DAYS }, (_, i) => addDays(d, i));
  const events = s.settings.calendarOn ? days.flatMap((date) => (usePhoneCache.getState().byDate[date] ?? []).map((e) => ({ id: `${date}-${e.id}`, title: e.title, date, start: e.start, mins: e.mins }))) : [];
  const blocks = Object.values(s.blocks ?? {}).filter((b) => !b.deleted && b.date >= d && b.date <= days[MEET_DAYS - 1]);
  return [...events, ...blocks.map((b) => ({ id: b.id, title: b.title, date: b.date, start: b.start, mins: b.mins }))];
}

function planNow(): PlannedReminder[] {
  const s = useStore.getState();
  return planReminders(
    {
      tasks: Object.values(s.tasks), bills: Object.values(s.bills ?? {}), assets: Object.values(s.assets ?? {}),
      people: Object.values(s.people ?? {}), decisions: Object.values(s.decisions ?? {}), letters: Object.values(s.letters ?? {}), areas: s.areas,
      goalsOn: s.prefs?.[RESET_ID]?.deleted ? null : s.prefs?.[RESET_ID]?.reset?.next,
      recaps: true,
      plans: plansAhead(), spends: Object.values(s.spends ?? {}), experiments: Object.values(s.experiments ?? {}),
    },
    {
      now: Date.now(), today: today(), tasks: s.settings.taskReminders !== false, headsUp: s.settings.headsUp !== false,
      headsUpHour: s.settings.headsUpHour ?? DEFAULT_HEADS_UP,
    },
  );
}

async function push(force: boolean, request: boolean) {
  if (!useStore.getState().hydrated) return;
  if (useStore.getState().settings.calendarOn && Object.values(useStore.getState().people ?? {}).some((p) => !p.deleted)) {
    const d = today();
    // Each day is read at most once a minute, so this costs nothing while they type.
    await Promise.all(Array.from({ length: MEET_DAYS }, (_, i) => refreshEvents(addDays(d, i)))).catch(() => undefined);
  }
  const plan = planNow();
  const sig = JSON.stringify(plan);
  if (!force && !request && sig === last) return;
  // The phone may ask once per start by itself, and only when there's a task that wants to buzz: a question with a reason.
  const mayAsk = request || (!asked && AppState.currentState === 'active' && plan.some((r) => r.kind === 'task'));
  if (mayAsk) asked = true;
  const acc = await access(mayAsk);
  useReminders.setState({ access: acc, plan, error: null });
  if (acc !== 'on') { last = ''; return; }
  await channel();
  const waiting = (await Notifications.getAllScheduledNotificationsAsync()).map((n) => n.identifier).filter((n) => n.startsWith(PREFIX));
  const { cancel, add } = diffReminders(plan, waiting);
  // Taken off first, so a phone near iOS's limit of 64 has room for the new ones.
  for (const name of cancel) await Notifications.cancelScheduledNotificationAsync(name);
  for (const { name, r } of add) {
    if (r.at <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: name,
      content: { title: r.title, body: r.body, sound: true, data: { kind: r.kind, url: r.url, ...(r.task ? { task: r.task } : {}) }, ...(r.task ? { categoryIdentifier: BUTTONS } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
    });
  }
  last = sig;
}

/** Bring the phone's notifications in step (one run at a time). `request`: ask for permission if the phone hasn't yet. */
export function refreshReminders(opts: { force?: boolean; request?: boolean } = {}): Promise<void> {
  if (!remindersSupported) return Promise.resolve();
  if (timer) { clearTimeout(timer); timer = null; }
  chain = chain.then(() => push(!!opts.force, !!opts.request)).catch((e) => {
    last = '';
    useReminders.setState({ error: e instanceof Error ? e.message : String(e) });
    if (__DEV__) console.warn('[reminders]', e);
  });
  return chain;
}

/** Start keeping them in step. Call once, after the store has loaded. */
export function startReminders() {
  if (started || !remindersSupported) return;
  started = true;
  void refreshReminders({ force: true });
  useStore.subscribe((s, before) => {
    if (s.tasks === before.tasks && s.bills === before.bills && s.assets === before.assets && s.people === before.people
      && s.decisions === before.decisions && s.letters === before.letters && s.blocks === before.blocks && s.spends === before.spends && s.experiments === before.experiments && s.prefs === before.prefs && s.areas === before.areas && s.settings === before.settings) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void refreshReminders(), 600);
  });
  AppState.addEventListener('change', (st) => {
    // Coming back: a new day, another time zone, or permission just switched on. Leaving: a task added a moment ago must
    // not wait for the pause above, because the phone may freeze Buddy before it ends.
    if (st === 'active') void refreshReminders({ force: true });
    else if (timer) void refreshReminders();
  });
}

// ---------- a tap on a reminder ----------
let openedAt = 0;
/** True just after a tap on a reminder brought Buddy up, so the daily check-in card doesn't cover what they opened. */
export const openedByReminder = () => Date.now() - openedAt < 5000;

let handled = '';
function open(r: Notifications.NotificationResponse | null) {
  if (!r) return;
  const n = r.notification;
  const key = `${n.request.identifier}:${n.date}:${r.actionIdentifier}`;
  const { url: link, task, kind } = n.request.content.data ?? {};
  const url = safeUrl(link);
  if (key === handled || !url) return;
  handled = key;
  openedAt = Date.now();
  try { Notifications.clearLastNotificationResponse(); } catch { /* it's remembered in `handled` too */ }
  if (r.actionIdentifier === 'done' || r.actionIdentifier === 'snooze') {
    // Android leaves a notification up after its button is tapped.
    void Notifications.dismissNotificationAsync(n.request.identifier).catch(() => undefined);
    if (kind === 'test') useReminderNote.setState({ note: { title: 'The buttons work too.', sub: 'On a real reminder this would have counted.', icon: 'checkmark-circle' } });
    else if (typeof task === 'string') press(r.actionIdentifier, task);
    return;
  }
  if (url === '/') router.navigate('/'); else router.push(url as Href);
}

/** Done or Snooze on a task's notification. The phone's waiting reminders follow at once, in case Buddy is closed right after. */
function press(button: 'done' | 'snooze', id: string) {
  const s = useStore.getState();
  const d = today();
  const t = openOne(s.tasks, id, d);
  const say = (note: ReminderNoteText) => useReminderNote.setState({ note });
  if (!t) return say({ title: 'That task isn’t there any more.', icon: 'information-circle-outline' });
  if (t.done) return say({ title: `Already done: ${t.title}`, icon: 'checkmark-circle' });
  if (button === 'done') {
    s.toggleTask(t.id);
    const next = nextDue({ ...t, doneAt: d });
    say({ title: `Done: ${t.title}`, sub: next ? `Next: ${fmtDay(next)}` : undefined, icon: 'checkmark-circle', undo: () => { if (useStore.getState().tasks[t.id]?.done) useStore.getState().toggleTask(t.id); } });
  } else {
    const to = snoozed(t, new Date());
    s.patch('tasks', t.id, to);
    say({ title: `Snoozed to ${to.time}: ${t.title}`, sub: t.repeat ? 'Just this once.' : undefined, icon: 'alarm-outline',
      undo: () => useStore.getState().patch('tasks', t.id, { due: t.due ?? null, time: t.time ?? null, usual: t.usual ?? null }) });
  }
  void refreshReminders();
}

/** Open what a tapped reminder is about, including the tap that started Buddy. Returns how to stop. */
export function startReminderTaps(): (() => void) | undefined {
  if (!remindersSupported) return undefined;
  try {
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  } catch (e) {
    if (__DEV__) console.warn('[reminders] taps', e);
    return undefined;
  }
}

/** Settings → Send a test: goes off in 5 seconds, so they can lock the phone and see it. False when not allowed. */
export async function sendTestReminder(): Promise<boolean> {
  if (!remindersSupported) return false;
  try {
    const acc = await access(true);
    useReminders.setState({ access: acc });
    if (acc !== 'on') return false;
    await channel();
    await Notifications.scheduleNotificationAsync({
      identifier: 'reminder-test',
      content: { title: 'Buddy here. Reminders work!', body: 'This is what one looks like.', sound: true, data: { kind: 'test', url: '/' }, categoryIdentifier: BUTTONS },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: Date.now() + 5000, channelId: CHANNEL },
    });
    void refreshReminders({ force: true });
    return true;
  } catch (e) {
    useReminders.setState({ error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

export const openPhoneSettings = () => void Linking.openSettings().catch(() => undefined);
