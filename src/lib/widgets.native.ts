// Home-screen widgets on the phones (v1.22.0): keeps the four widgets and the focus Live Activity in step with
// the app, and brings ticks made on the Today widget back into the app.
//
// - Feeds: Today (big three + habits), NowNext (blocks, phone events, focus), Highlight, Capture.
//   iPhone gets timelines (redraws at midnight and at every block start/end); Android gets one snapshot that the
//   widget re-reads with the phone's clock (it redraws every 30 minutes, see patches/).
// - Ticks: a tick on the widget is stored with the widget (its props' `ticks`). On start, on every return to the
//   front, on a widget tap while the app is open, and before every Today update, the app reads them, applies the
//   ones newer than the record (applyTicks), then writes fresh props, which clears them.
// - Focus: a running focus session shows on the Lock Screen and in the Dynamic Island (iPhone).
import { AppState, Platform } from 'react-native';
import { addDays, ymd } from './dates';
import { refreshEvents, usePhoneCache } from './phoneEvents';
import { selectBlocks, selectFocus, selectHabits, today, useStore } from './store';
import { runningFocus } from './time';
import {
  applyTicks, focusActivityPlan, highlightProps, nowNextMoments, nowNextProps, storable, ticksIn, todayProps,
  type FocusActivityProps, type TodayProps,
} from './widgetData';

export const widgetsSupported = Platform.OS === 'ios' || Platform.OS === 'android';

// The widget code (expo-widgets, Expo UI, the layouts) is loaded only inside startWidgets, inside a try:
// whatever goes wrong there, Buddy itself still opens (v1.22.0 crashed on launch on iPhone; fixed in v1.23.1).
type WidgetsModule = typeof import('@/widgets');
let Today: WidgetsModule['Today'] = null;
let NowNext: WidgetsModule['NowNext'] = null;
let Highlight: WidgetsModule['Highlight'] = null;
let Capture: WidgetsModule['Capture'] = null;
let Focus: WidgetsModule['Focus'] = null;

let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<void> = Promise.resolve();
let updatedAt: number | null = null;
const last: Record<string, string> = {};

/** When the widgets were last written (Settings shows it). */
export const widgetsUpdatedAt = () => updatedAt;

const safe = async (what: string, f: () => unknown) => {
  try { await f(); } catch (e) { if (__DEV__) console.warn(`[widgets] ${what}`, e); }
};

/** Everything the Today widget stored: every timeline entry on iPhone, the one snapshot on Android. */
async function storedToday(): Promise<unknown[]> {
  if (!Today) return [];
  if (Platform.OS === 'ios') return (await Today.getTimeline()).map((e) => e.props);
  // Android: read through the small native addition in patches/expo-widgets+*.patch.
  const native = (Today as unknown as { nativeWidgetObject?: { getSnapshot?: () => string | null } }).nativeWidgetObject;
  const raw = native?.getSnapshot?.();
  return raw ? [JSON.parse(raw)] : [];
}

/** Apply ticks made on the widget. Returns how many ticks were found (applied or stale). */
async function reconcile(): Promise<number> {
  const s = useStore.getState();
  if (!s.hydrated) return 0;
  const ticks = ticksIn(await storedToday());
  if (!ticks.length) return 0;
  const changes = applyTicks(ticks, { journal: s.journal, tasks: s.tasks, habits: s.habits });
  for (const c of changes) {
    if (c.coll === 'journal') s.patchJournal(c.id, c.changes);
    else s.patch(c.coll, c.id, c.changes as never);
  }
  return ticks.length;
}

const midnightAfter = (d: Date) => { const m = new Date(d); m.setHours(24, 0, 1, 0); return m; };
const startOf = (d: Date) => { const m = new Date(d); m.setHours(0, 0, 0, 0); return m.getTime(); };

/** Write a widget only when what it shows changed (keeps WidgetKit's reload budget for when it matters). */
function changed(name: string, props: object, force: boolean): boolean {
  const { u: _u, ...rest } = props as { u?: number };
  const json = JSON.stringify(rest);
  if (!force && last[name] === json) return false;
  last[name] = json;
  return true;
}

async function push(force = false) {
  const s = useStore.getState();
  if (!s.hydrated) return;
  // Ticks first, so fresh props never wipe a tick that hasn't been read yet. Any tick found means the widget's
  // stored props differ from ours, so Today is rewritten even if what it shows looks unchanged.
  let ticks = 0;
  await safe('reconcile', async () => { ticks = await reconcile(); });
  const st = useStore.getState();
  const now = new Date();
  const d = today();
  const midnight = midnightAfter(now);

  const tp: TodayProps = storable(todayProps(d, { journal: st.journal, tasks: st.tasks, habits: selectHabits(st) }, now.getTime()));
  if (Today && changed('Today', tp, force || ticks > 0)) {
    await safe('today', () => (Platform.OS === 'ios'
      ? Today!.updateTimeline([{ date: now, props: tp }, { date: midnight, props: tp }])
      : Today!.updateSnapshot(tp)));
  }

  const running = runningFocus(selectFocus(st));
  const cache = usePhoneCache.getState().byDate;
  const np = storable(nowNextProps(d, { blocks: selectBlocks(st), events: { [d]: cache[d] ?? [], [addDays(d, 1)]: cache[addDays(d, 1)] ?? [] }, focus: running }, now.getTime()));
  if (NowNext && changed('NowNext', np, force)) {
    await safe('nownext', () => (Platform.OS === 'ios'
      ? NowNext!.updateTimeline(nowNextMoments(np, d, now.getTime(), startOf(now)).map((t) => ({ date: new Date(t), props: np })))
      : NowNext!.updateSnapshot(np)));
  }

  const hp = storable(highlightProps(d, { journal: st.journal, reads: st.reads, notes: st.notes }, now.getTime()));
  if (Highlight && changed('Highlight', hp, force)) {
    await safe('highlight', () => (Platform.OS === 'ios'
      ? Highlight!.updateTimeline([{ date: now, props: hp }, { date: midnight, props: hp }])
      : Highlight!.updateSnapshot(hp)));
  }

  if (Capture && changed('Capture', { u: 0 }, force)) await safe('capture', () => Capture!.updateSnapshot({ u: 0 }));

  await safe('focus', () => syncFocusActivity(running));
  updatedAt = Date.now();
}

// ---------- the focus Live Activity (iPhone) ----------
type Activity = { update(p: FocusActivityProps, stale?: Date): Promise<void>; end(policy?: 'default' | 'immediate'): Promise<void> };
let activity: Activity | null = null;
let activityProps: FocusActivityProps | null = null;
let recovered = false;

async function syncFocusActivity(running: ReturnType<typeof runningFocus>) {
  if (!Focus || Platform.OS !== 'ios') return;
  if (!recovered) {
    recovered = true;
    // One left over from before the app was closed: adopt the first, end any others.
    const found = Focus.getInstances();
    if (found.length) {
      activity = found[0] as unknown as Activity;
      activityProps = { t: '', s: 0, e: 0 };
      for (const extra of found.slice(1)) await extra.end('immediate');
    }
  }
  const plan = focusActivityPlan(running, activityProps);
  if (plan.op === 'start') {
    activity = Focus.start(plan.props, 'lifeos://focus', new Date(plan.props.e)) as unknown as Activity;
    activityProps = plan.props;
  } else if (plan.op === 'update' && activity) {
    await activity.update(plan.props, new Date(plan.props.e));
    activityProps = plan.props;
  } else if (plan.op === 'end' && activity) {
    const a = activity;
    activity = null; activityProps = null;
    await a.end('immediate');
  }
}

/** Queue an update (one at a time). */
export function refreshWidgets(force = false) {
  chain = chain.then(() => push(force)).catch(() => undefined);
}

const soon = () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => refreshWidgets(), 800);
};

/** Start keeping the widgets in step. Call once, after the store has loaded. */
export function startWidgets() {
  if (started || !widgetsSupported) return;
  started = true;
  let listen: ((f: (e: { source: string }) => void) => unknown) | null = null;
  try {
    const w = require('../widgets') as WidgetsModule;
    ({ Today, NowNext, Highlight, Capture, Focus } = w);
    listen = (require('expo-widgets') as typeof import('expo-widgets')).addUserInteractionListener as never;
  } catch (e) {
    loadError = String(e);
    if (__DEV__) console.warn('[widgets] could not load', e);
    return;
  }
  if (!Today) return;
  try {
    run(listen);
  } catch (e) {
    loadError = String(e);
    if (__DEV__) console.warn('[widgets] could not start', e);
  }
}

/**
 * iPhone: whether the widgets can reach the storage they share with the app (the app group). Sideloadly with a free
 * Apple ID doesn't keep it (seen 2026-12-03), so the home-screen widgets stay on "Open Buddy to load today"; the focus
 * Live Activity works anyway (its layout is built in, its data travels with the activity). null = can't tell.
 */
export function widgetsShared(): boolean | null {
  if (Platform.OS !== 'ios' || !started || loadError) return null;
  try {
    const mod = (require('expo-widgets/build/ExpoWidgets') as { default?: { widgetsDirectory?: string | null } }).default;
    return !!mod?.widgetsDirectory;
  } catch { return null; }
}

/** iPhone: what the app sees of its app group (patched expo-widgets), for Settings. null = can't tell. */
export type AppGroupInfo = { declared: string; resolved: string; reachable: boolean; provisioned: string[] };
export function appGroupInfo(): AppGroupInfo | null {
  if (Platform.OS !== 'ios' || !started || loadError) return null;
  try {
    const info = (require('expo-widgets/build/ExpoWidgets') as { default?: { appGroupInfo?: AppGroupInfo } }).default?.appGroupInfo;
    return info && typeof info === 'object' ? info : null;
  } catch { return null; }
}

let loadError: string | null = null;
/** Why the widgets aren't running on this phone, if they aren't (Settings shows it). */
export const widgetsError = () => loadError;

function run(listen: ((f: (e: { source: string }) => void) => unknown) | null) {
  const d = today();
  void refreshEvents(d);
  void refreshEvents(addDays(d, 1));
  refreshWidgets(true);
  useStore.subscribe(soon);
  usePhoneCache.subscribe(soon);
  AppState.addEventListener('change', (st) => {
    if (st !== 'active') return;
    const day = ymd(new Date());
    void refreshEvents(day);
    void refreshEvents(addDays(day, 1));
    refreshWidgets(true);
  });
  // A tick on the widget while the app is open: bring it in now (the widget has already saved it).
  listen?.((e) => { if (e.source === 'Today') setTimeout(() => refreshWidgets(), 300); });
}
