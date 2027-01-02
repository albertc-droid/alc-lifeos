import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, Switch, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { nativeGlass } from '@/components/Glass';
import { useShortcutsOn } from '@/components/Shortcuts';
import { Btn, Chip, ConfirmBtn, Field, Muted, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { cancelDailyCheckin, remindersSupported, scheduleDailyCheckin } from '@/lib/notifications';
import { DEFAULT_HEADS_UP, nextLine } from '@/lib/reminders';
import { openPhoneSettings, refreshReminders, sendTestReminder, useReminders } from '@/lib/reminderSync';
import { AREA_COLORS, selectAreas, today, uid, useStore } from '@/lib/store';
import { supabase, syncConfigured } from '@/lib/supabase';
import { fmtSleep, fmtSteps } from '@/lib/health';
import { fmtDay } from '@/lib/dates';
import { fmtMoney } from '@/lib/money';
import { getMoney } from '@/lib/moneyActions';
import { createAccount, signIn, signOut, syncNow, useSyncStatus } from '@/lib/sync';
import { COLLECTIONS } from '@/lib/types';
import { checkOwner, noteTurnedOn } from '@/components/LockGate';
import { canLock, lockSupported } from '@/lib/deviceLock';
import { LOCK_AFTER } from '@/lib/lock';
import { backupJson, readableHtml, type Tables } from '@/lib/exportData';
import { saveFile } from '@/lib/saveFile';
import { Restore } from '@/components/Restore';
import { pad } from '@/lib/dates';
import { EVENING_DEFAULT } from '@/lib/evening';
import { applyUpdate, checkForUpdate, otaLabel, otaSupported, useOta } from '@/lib/ota';
import { APP_VERSION } from '@/lib/version';
import { calendarAccess, calendarSupported, listCalendars, type PhoneCalendar } from '@/lib/phoneCalendar';
import { refreshEvents } from '@/lib/phoneEvents';
import { LOCAL_DEFAULT_URL, checkBackups, listLocalModels, needsHttps } from '@/lib/ai';
import { BACKUPS, BACKUP_NAMES, checkLine, type Backup, type CheckResult } from '@/lib/fallback';
import { useBuddy, type Everyday, type Provider } from '@/lib/buddyStore';
import { voiceAllowed, voiceGemini } from '@/lib/voiceText';
import { useTheme } from '@/theme';
import { refreshWidgets, appGroupInfo, widgetsError, widgetsShared, widgetsSupported, widgetsUpdatedAt } from '@/lib/widgets';

const REMINDER_TIMES: [number, number][] = [[7, 30], [12, 30], [18, 0], [20, 30], [21, 30]];

export default function Settings() {
  return (
    <Screen eyebrow="Buddy: a LifeOS" title="Settings" back>
      <Appearance />
      <AppLock />
      <KeyboardShortcuts />
      <Areas />
      <CheckinPopup />
      <PhoneReminders />
      <Reminders />
      <SyncCard />
      <AppleHealth />
      <DoubleTapPay />
      <SendToBuddy />
      <TimeSettings />
      <WidgetsHelp />
      <PeopleLink />
      <MoneyLink />
      <NotesLink />
      <BuddySettings />
      <Backup />
      <AppUpdates />
      <Muted>Buddy: a LifeOS v{APP_VERSION}</Muted>
    </Screen>
  );
}

const EVENING_HOURS = [17, 18, 19, 20, 21];

/** The app lock (v1.62.0): phones only. Turning it on or off takes a face, finger or passcode. */
function AppLock() {
  const on = useStore((s) => !!s.settings.lockOn);
  const after = useStore((s) => s.settings.lockAfter ?? 0);
  const setSettings = useStore((s) => s.setSettings);
  const [msg, setMsg] = useState<string | null>(null);
  if (!lockSupported) return null;
  const flip = async (next: boolean) => {
    setMsg(null);
    if (next && !(await canLock())) { setMsg('This phone has no passcode, face or fingerprint set up. Add one in the phone’s settings first.'); return; }
    const r = await checkOwner(next ? 'Turn on the lock' : 'Turn off the lock');
    if (r === 'no') return;
    if (next && r !== 'ok') { setMsg('The phone couldn’t check it was you, so the lock stays off.'); return; }
    if (next) noteTurnedOn();
    setSettings({ lockOn: next });
  };
  return (
    <Section label="App lock" gap={10} hint="Ask for Face ID, fingerprint or your passcode before Buddy opens, on this phone. Widgets and reminders still show on the lock screen.">
      <Segmented label="App lock" value={on ? 'on' : 'off'} onChange={(v) => void flip(v === 'on')} options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} />
      {on ? (
        <Row wrap>
          {LOCK_AFTER.map((x) => <Chip key={x.mins} label={x.label} active={after === x.mins} onPress={() => setSettings({ lockAfter: x.mins })} />)}
        </Row>
      ) : null}
      {msg ? <Muted>{msg}</Muted> : null}
    </Section>
  );
}

function Appearance() {
  const appearance = useStore((s) => s.settings.appearance ?? 'system');
  const from = useStore((s) => (s.settings.eveningFrom === undefined ? EVENING_DEFAULT : s.settings.eveningFrom));
  const setSettings = useStore((s) => s.setSettings);
  const tabBar = useStore((s) => s.settings.tabBar ?? 'apple');
  return (
    <Section label="Appearance" gap={10}>
      <Segmented label="Appearance" value={appearance} onChange={(v) => setSettings({ appearance: v })}
        options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      <Muted style={{ marginTop: 8 }}>Evening mode: from this hour until 4am, the app goes dark and Today becomes a short reflection (tonight’s question, mood, tomorrow’s big three).</Muted>
      <Row wrap>
        <Chip label="Off" active={from === null} onPress={() => setSettings({ eveningFrom: null })} />
        {EVENING_HOURS.map((h) => <Chip key={h} label={`${pad(h)}:00`} active={from === h} onPress={() => setSettings({ eveningFrom: h })} />)}
      </Row>
      {nativeGlass ? (
        <>
          <Muted style={{ marginTop: 8 }}>Tab bar: Apple's is the real Liquid Glass (like WhatsApp). Buddy's is our own design.</Muted>
          <Segmented label="Tab bar" value={tabBar} onChange={(v) => setSettings({ tabBar: v })}
            options={[{ value: 'apple', label: "Apple's" }, { value: 'buddy', label: "Buddy's" }]} />
        </>
      ) : null}
    </Section>
  );
}

/** Website only (v1.28.0): the keyboard shortcuts switch and the full list. */
function KeyboardShortcuts() {
  const on = useShortcutsOn();
  const setSettings = useStore((s) => s.setSettings);
  if (Platform.OS !== 'web') return null;
  return (
    <Section label="Keyboard shortcuts" gap={10} hint="On a computer: number keys jump between pages, C captures, B asks Buddy. Press ? anywhere to see them all.">
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>Use keyboard shortcuts</Muted>
        <Switch value={on} onValueChange={(v) => setSettings({ shortcutsOn: v })} accessibilityLabel="Use keyboard shortcuts" />
      </Row>
      <Row>
        <Btn small kind="ghost" icon="keypad-outline" label="See all shortcuts" onPress={() => router.push('/shortcuts')} />
      </Row>
    </Section>
  );
}

function Areas() {
  const t = useTheme();
  const areas = useStore(useShallow(selectAreas));
  const { patch, remove, upsert } = useStore.getState();
  const [name, setName] = useState('');

  const add = () => {
    if (!name.trim()) return;
    upsert('areas', { id: uid(), name: name.trim(), color: AREA_COLORS[areas.length % AREA_COLORS.length], score: 5, order: areas.length, updatedAt: Date.now() });
    setName('');
  };
  const nextColor = (c: string) => AREA_COLORS[(AREA_COLORS.indexOf(c) + 1) % AREA_COLORS.length];

  return (
    <Section label="Life areas" gap={10} hint="5–8 areas works best. Tap a colour to change it. Tasks use the first word as a #tag.">
      {areas.map((a) => (
        <Row key={a.id}>
          <Pressable onPress={() => patch('areas', a.id, { color: nextColor(a.color) })} accessibilityLabel={`Change colour of ${a.name}`}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: a.color }} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Field value={a.name} onChangeText={(v) => patch('areas', a.id, { name: v })} accessibilityLabel="Area name" />
          </View>
          <ConfirmBtn label="" a11y={`Delete ${a.name}`} confirmLabel="Sure?" onConfirm={() => remove('areas', a.id)} />
        </Row>
      ))}
      <Row>
        <View style={{ flex: 1 }}>
          <Field value={name} onChangeText={setName} onSubmitEditing={add} placeholder="Add an area — e.g. Home, Faith, Creativity" />
        </View>
        <Btn label="Add" icon="add" onPress={add} disabled={!name.trim()} />
      </Row>
      <Muted>Tip: in quick add, “#health” or “#rel” files a task under that area.</Muted>
    </Section>
  );
}

/** Phone apps only: new versions arrive by themselves (Expo Update); this shows where things stand and lets you check now. */
function AppUpdates() {
  const { status, checkedAt } = useOta();
  if (!otaSupported) return null;
  const line = status === 'checking' ? 'Checking for a new version…'
    : status === 'downloading' ? 'Downloading a new version…'
    : status === 'ready' ? 'A new version is ready. It switches on after your next break from Buddy (10+ minutes away), or now:'
    : status === 'error' ? 'Couldn’t check just now. It will try again next time you open Buddy.'
    : status === 'current' ? `Up to date${checkedAt ? ` (checked ${new Date(checkedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })})` : ''}.`
    : 'New versions arrive by themselves.';
  return (
    <Section label="App updates" gap={10} hint={otaLabel() ?? undefined}>
      <Muted>{line}</Muted>
      <Row>
        {status === 'ready'
          ? <Btn small icon="refresh" label="Restart with the new version" onPress={() => void applyUpdate()} />
          : <Btn small kind="ghost" icon="cloud-download-outline" label="Check now" disabled={status === 'checking' || status === 'downloading'} onPress={() => void checkForUpdate()} />}
      </Row>
    </Section>
  );
}

function CheckinPopup() {
  const on = useStore((s) => s.settings.checkinPopup !== false);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <Section label="Daily check-in card" gap={10} hint="When you open Buddy each morning and evening, a card asks how you’re feeling. On this device only.">
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>Show the check-in card</Muted>
        <Switch value={on} onValueChange={(v) => setSettings({ checkinPopup: v })} accessibilityLabel="Show the daily check-in card" />
      </Row>
    </Section>
  );
}

const HEADS_UP_HOURS = [6, 7, 8, 9, 10, 12];

/** Phone reminders (v1.44.0): tasks with a time, and one morning heads-up on days that have something. This device only. */
function PhoneReminders() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const { access, plan, error } = useReminders();
  const [msg, setMsg] = useState<string | null>(null);
  const tasksOn = settings.taskReminders !== false;
  const headsOn = settings.headsUp !== false;
  const hour = settings.headsUpHour ?? DEFAULT_HEADS_UP;
  const change = (c: Parameters<typeof setSettings>[0], on = true) => { setSettings(c); void refreshReminders({ force: true, request: on }); };
  const test = async () => {
    setMsg((await sendTestReminder()) ? 'On its way in 5 seconds. Lock your phone to see it there.' : null);
  };

  return (
    <Section label="Reminders" gap={10} hint="Give a task a time (“Call the bank tomorrow 3pm”, or tell Buddy “remind me at 3pm to…”) and your phone buzzes.">
      {remindersSupported ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flex: 1 }}>Tasks with a time</Muted>
            <Switch value={tasksOn} onValueChange={(v) => change({ taskReminders: v }, v)} accessibilityLabel="Remind me of tasks with a time" />
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flex: 1 }}>Morning heads-up: bills, renewals, birthdays and decisions to look back on. Only on days that have one.</Muted>
            <Switch value={headsOn} onValueChange={(v) => change({ headsUp: v }, v)} accessibilityLabel="Morning heads-up" />
          </Row>
          {headsOn ? (
            <Row wrap>
              {HEADS_UP_HOURS.map((h) => <Chip key={h} label={`${pad(h)}:00`} active={hour === h} onPress={() => change({ headsUpHour: h })} />)}
            </Row>
          ) : null}
          {access === 'blocked' ? <Muted>Notifications are off for Buddy on this phone, so nothing can buzz.</Muted>
            : access === 'ask' ? <Muted>Your phone hasn’t allowed Buddy to send notifications yet. Tap Send a test to allow them.</Muted>
            : tasksOn || headsOn ? <Muted>{nextLine(plan, today())}</Muted> : null}
          {error ? <Muted>{`Reminders hit a problem: ${error.slice(0, 160)}`}</Muted> : null}
          <Row wrap>
            {access === 'blocked'
              ? <Btn small kind="ghost" icon="settings-outline" label="Open phone settings" onPress={openPhoneSettings} />
              : <Btn small kind="ghost" icon="notifications-outline" label="Send a test" onPress={() => void test()} />}
          </Row>
          {msg ? <Muted>{msg}</Muted> : null}
          <Muted>Something you add on another device reaches this phone when you open Buddy here.</Muted>
        </>
      ) : (
        <Muted>Your phones do the buzzing: set it up in Settings in the iPhone or Android app. A time you add here reaches a phone when you open Buddy on it.</Muted>
      )}
    </Section>
  );
}

function Reminders() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const [msg, setMsg] = useState<string | null>(null);

  const apply = async (on: boolean, hour = settings.reminderHour, minute = settings.reminderMinute) => {
    setSettings({ remindersOn: on, reminderHour: hour, reminderMinute: minute });
    if (!on) { await cancelDailyCheckin(); setMsg(null); return; }
    const ok = await scheduleDailyCheckin(hour, minute);
    if (!ok) { setSettings({ remindersOn: false }); setMsg('Notifications are blocked — allow them in your phone’s settings.'); }
    else setMsg(`Daily check-in set for ${pad(hour)}:${pad(minute)}.`);
  };

  return (
    <Section label="Daily check-in reminder" gap={10} hint="One nudge a day to tick habits, log mood and set tomorrow's big three.">
      {remindersSupported ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted>Remind me</Muted>
            <Switch value={settings.remindersOn} onValueChange={(v) => void apply(v)} />
          </Row>
          <Row wrap>
            {REMINDER_TIMES.map(([h, m]) => (
              <Chip key={`${h}${m}`} label={`${pad(h)}:${pad(m)}`} active={settings.reminderHour === h && settings.reminderMinute === m}
                onPress={() => void apply(true, h, m)} />
            ))}
          </Row>
          {msg ? <Muted>{msg}</Muted> : null}
        </>
      ) : (
        <Muted>Reminders work in the phone apps (Android and the iPhone app). The website and the home-screen web app can’t schedule them yet.</Muted>
      )}
    </Section>
  );
}

/**
 * Apple Health via a Shortcut (v1.15.0): make a private key for the "health" Edge Function, shown once, and see what
 * arrived last. The Shortcut itself is built on the iPhone (steps in programs/app.md → Apple Health).
 */
/** Time & focus (v1.19.0): open the page; on phones, show the phone's calendar on the day plan (read-only, stays on the phone). */
function TimeSettings() {
  const on = useStore((s) => !!s.settings.calendarOn);
  const ids = useStore((s) => s.settings.calendarIds ?? null);
  const setSettings = useStore((s) => s.setSettings);
  const [cals, setCals] = useState<PhoneCalendar[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => { if (on) void listCalendars().then(setCals); }, [on]);
  const toggle = async (v: boolean) => {
    if (!v) { setSettings({ calendarOn: false }); return; }
    const ok = await calendarAccess(true);
    setSettings({ calendarOn: ok });
    setMsg(ok ? '' : 'Buddy isn’t allowed to read your calendar. Turn it on in the phone’s Settings → Buddy → Calendars, then try again.');
  };
  const pick = (id: string) => {
    const all = cals.map((c) => c.id);
    const cur = ids ?? all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setSettings({ calendarIds: next.length === all.length ? null : next });
    void refreshEvents(today(), true);
  };
  return (
    <Section label="Time & focus" gap={10} hint="Your day as a timeline, the focus timer, and Sunday planning.">
      <Row><Btn kind="ghost" icon="time-outline" label="Open Time" onPress={() => router.push('/time')} /></Row>
      {calendarSupported ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted style={{ flex: 1 }}>Show my phone’s calendar on the day plan</Muted>
            <Switch value={on} onValueChange={(v) => void toggle(v)} accessibilityLabel="Show my phone’s calendar on the day plan" />
          </Row>
          <Muted>Events are only read on this phone: they’re never uploaded. Buddy sees today’s on this phone, to plan around them.</Muted>
          {on && cals.length > 1 ? (
            <Row wrap style={{ gap: 6 }}>
              {cals.map((c) => <Chip key={c.id} label={c.title} color={c.color} accessibilityRole="checkbox" active={!ids || ids.includes(c.id)} onPress={() => pick(c.id)} />)}
            </Row>
          ) : null}
          {msg ? <Muted>{msg}</Muted> : null}
        </>
      ) : <Muted>Your phone’s calendar shows on the day plan in the iPhone and Android apps.</Muted>}
    </Section>
  );
}

/** Home-screen widgets (v1.22.0): how to add them, and a refresh. Phones only; the website says where they are. */
function WidgetsHelp() {
  const [at, setAt] = useState<number | null>(() => widgetsUpdatedAt());
  const ios = Platform.OS === 'ios';
  const steps = ios
    ? 'Touch and hold an empty spot on the Home Screen → Edit → Add Widget → Buddy. For the Lock Screen: hold the Lock Screen → Customize → Lock Screen → tap the widget row → Buddy.'
    : 'Touch and hold an empty spot on the home screen → Widgets → Buddy, then drag one onto the screen.';
  return (
    <Section label="Home-screen widgets" gap={10}
      hint="Today (tick your big three and habits right there), Now & next, Daily highlight and Quick capture. A running focus timer shows on the Lock Screen too.">
      {widgetsSupported ? (
        <>
          <Muted>{steps}</Muted>
          {(() => {
            // Details for the next chat: which app group this install has (iPhone, patched expo-widgets).
            const g = appGroupInfo();
            if (!g) return null;
            const what = g.reachable ? `working (${g.resolved})` : g.provisioned.length ? `not opening (granted: ${g.provisioned.join(', ')})` : 'none granted by this install';
            return <Muted style={{ fontSize: 13 }}>{`Shared storage: ${what}`}</Muted>;
          })()}
          {widgetsShared() === false ? <Muted>{'On this iPhone the widgets can’t reach Buddy’s data (the way Buddy was installed didn’t keep the storage they share), so they show “Open Buddy to load today”. The focus timer on the Lock Screen still works.'}</Muted> : null}
          {widgetsError() ? <Muted>{`Widgets couldn’t start on this phone: ${widgetsError()!.slice(0, 160)}`}</Muted> : null}
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Muted style={{ flex: 1 }}>{at ? `Last updated ${new Date(at).toTimeString().slice(0, 5)}` : 'They update whenever something changes here.'}</Muted>
            <Btn kind="ghost" small icon="refresh" label="Refresh widgets" onPress={() => { refreshWidgets(true); setTimeout(() => setAt(widgetsUpdatedAt()), 1200); }} />
          </Row>
        </>
      ) : <Muted>Widgets live on your phones: add them from the iPhone or Android home screen once the Buddy app is installed.</Muted>}
    </Section>
  );
}

function PeopleLink() {
  return (
    <Section label="People" gap={8} hint="The people who matter: keep-in-touch nudges, birthdays, notes and a catch-up log.">
      <Row><Btn kind="ghost" icon="people-outline" label="Open People" onPress={() => router.push('/people')} /></Row>
    </Section>
  );
}

function NotesLink() {
  return (
    <Section label="Second brain" gap={8} hint="Notes and ideas, the reading list and highlights. Photos and voice notes are kept privately in your Supabase (only your account can open them) and need you signed in to reach your other devices.">
      <Row><Btn kind="ghost" icon="bulb-outline" label="Open Notes" onPress={() => router.push('/notes')} /></Row>
    </Section>
  );
}

function MoneyLink() {
  return (
    <Section label="Money" gap={8} hint="Spending and budgets, bills, savings pots, net worth and the wait list. Currency is set on the Money page.">
      <Row><Btn kind="ghost" icon="wallet-outline" label="Open Money" onPress={() => router.push('/money')} /></Row>
    </Section>
  );
}

function AppleHealth() {
  const t = useTheme();
  const status = useSyncStatus((s) => s.status);
  const latest = useStore((s) => Object.values(s.health ?? {}).filter((h) => !h.deleted).sort((a, b) => b.date.localeCompare(a.date))[0]);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const address = `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/health`;
  const signedIn = status === 'idle' || status === 'syncing' || status === 'error';

  const make = async () => {
    if (!supabase) return;
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase.functions.invoke('health', { body: { action: 'new_key' } });
      if (error) throw new Error('Couldn’t make a key. Are you online and signed in?');
      setKey((data as { key?: string })?.key ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <Section label="Apple Health" gap={10}
      hint="Sleep, steps and resting heart rate, sent each morning by a Shortcut on your iPhone. Buddy uses them in your briefing, and Insights shows how sleep affects your mood.">
      {latest ? (
        <Muted>Last received for {fmtDay(latest.date)}: {[latest.sleepMinutes != null ? `slept ${fmtSleep(latest.sleepMinutes)}` : '', latest.steps != null ? `${fmtSteps(latest.steps)} steps` : '', latest.restingHr != null ? `resting heart ${latest.restingHr}` : ''].filter(Boolean).join(' · ')}</Muted>
      ) : <Muted>Nothing received yet.</Muted>}
      {!syncConfigured || !signedIn ? <Muted>Sign in above first; the Shortcut sends to your account.</Muted> : key ? (
        <View style={{ gap: 8 }}>
          <Muted>Your health key. It's shown only now; making a new one switches the old one off.</Muted>
          <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, color: t.ink, backgroundColor: t.block, padding: 10, borderRadius: 8 }}>{key}</Text>
          <Muted>Address for the Shortcut:</Muted>
          <Text selectable style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 12, color: t.ink2, backgroundColor: t.block, padding: 10, borderRadius: 8 }}>{address}</Text>
          <Row wrap>
            <Btn small kind="ghost" icon="share-outline" label="Copy or send the key" onPress={() => void Share.share({ message: key }).catch(() => {})} />
            <Btn small kind="ghost" icon="link-outline" label="Copy or send the address" onPress={() => void Share.share({ message: address }).catch(() => {})} />
          </Row>
        </View>
      ) : (
        <Row wrap>
          <Btn kind="ghost" icon="key-outline" label={busy ? 'Making a key…' : latest ? 'Make a new health key' : 'Create my health key'} disabled={busy} onPress={() => void make()} />
        </Row>
      )}
      {err ? <Muted style={{ color: t.ember }}>{err}</Muted> : null}
    </Section>
  );
}

/**
 * Double-tap payments (v1.53.0): a key for the "pay" Edge Function and the steps for the iPhone Shortcut that Back Tap runs.
 */
function SendToBuddy() {
  const t = useTheme();
  const [steps, setSteps] = useState(false);
  // iPhone gets it from a Shortcut; the website shows the steps too, so they can be read on a computer.
  if (Platform.OS === 'android') return null;
  const mono = { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, color: t.ink, backgroundColor: t.block, padding: 10, borderRadius: 8 };
  const line = (n: number, text: string) => <T v="small" c="ink2">{`${n}. ${text}`}</T>;
  return (
    <Section label="Send to Buddy" gap={10} hint="On an iPhone, tap Share on a link or a message in any app, pick Send to Buddy, and it lands here ready to save. Set it up once.">
      <Row><Btn kind="ghost" label={steps ? 'Hide the steps' : 'Show me how'} icon="share-outline" onPress={() => setSteps(!steps)} /></Row>
      {steps ? (
        <View style={{ gap: 8 }}>
          {line(1, 'Open Apple’s Shortcuts app and tap + for a new shortcut. Name it Send to Buddy.')}
          {line(2, 'Tap ⓘ at the bottom and switch on Show in Share Sheet.')}
          {line(3, 'In the first block, tap the words after Receive and leave Text and URLs on. Switch off pictures and the rest.')}
          {line(4, 'Search for URL Encode and tap it. It should read URL Encode Shortcut Input. Don’t tap the words inside it.')}
          {line(5, 'Search for Text and tap it. Paste this into its box:')}
          <Text selectable style={mono}>lifeos://capture?from=share&text=</Text>
          {line(6, 'With the cursor right after the = sign, tap URL Encoded Text just above the keyboard.')}
          {line(7, 'Search for Open URLs and tap it. It should read Open Text.')}
          {line(8, 'Try it: in Safari tap Share, then Send to Buddy.')}
          <Muted>Apple renames things now and then. If a step looks different, send me a screenshot. It takes text and links, not photos.</Muted>
        </View>
      ) : null}
    </Section>
  );
}

function DoubleTapPay() {
  const t = useTheme();
  const status = useSyncStatus((s) => s.status);
  const last = useStore((s) => Object.values(s.spends ?? {}).filter((x) => !x.deleted && x.via === 'screen').sort((a, b) => b.createdAt - a.createdAt)[0]);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [steps, setSteps] = useState(false);
  const address = `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/functions/v1/pay`;
  const signedIn = status === 'idle' || status === 'syncing' || status === 'error';
  const mono = { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 12, color: t.ink, backgroundColor: t.block, padding: 10, borderRadius: 8 };

  const make = async () => {
    if (!supabase) return;
    setBusy(true); setErr(null);
    try {
      const { data, error } = await supabase.functions.invoke('pay', { body: { action: 'new_key' } });
      if (error) throw new Error('Couldn’t make a key. Are you online and signed in?');
      setKey((data as { key?: string })?.key ?? null);
      setSteps(true);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <Section label="Double-tap payments" gap={10}
      hint="On an iPhone, tap the back of the phone twice on a payment screen and the spend is logged. Your server reads the words on that screen and keeps only the amount, who you paid and the day.">
      {last ? <Muted>Last logged this way: {fmtMoney(last.amount, getMoney().currency)}{last.note ? ` · ${last.note}` : ''} ({fmtDay(last.date)}).</Muted> : null}
      {!syncConfigured || !signedIn ? <Muted>Sign in above first; the Shortcut sends to your account.</Muted> : (
        <>
          {key ? (
            <View style={{ gap: 8 }}>
              <Muted>Your key. It’s shown only now; making a new one switches the old one off.</Muted>
              <Text selectable style={mono}>{key}</Text>
              <Muted>Address:</Muted>
              <Text selectable style={mono}>{address}</Text>
              <Row wrap>
                <Btn small kind="ghost" icon="share-outline" label="Copy or send the key" onPress={() => void Share.share({ message: key }).catch(() => {})} />
                <Btn small kind="ghost" icon="link-outline" label="Copy or send the address" onPress={() => void Share.share({ message: address }).catch(() => {})} />
              </Row>
            </View>
          ) : (
            <Row wrap>
              <Btn kind="ghost" icon="key-outline" label={busy ? 'Making a key…' : last ? 'Make a new key' : 'Create my key'} disabled={busy} onPress={() => void make()} />
              <Btn kind="quiet" label={steps ? 'Hide the steps' : 'Show the steps'} onPress={() => setSteps(!steps)} />
            </Row>
          )}
          {steps ? (
            <View style={{ gap: 6 }}>
              {PAY_STEPS.map((x, i) => <Muted key={x}>{`${i + 1}. ${x}`}</Muted>)}
              <Muted>Some bank apps black out screenshots. If so, the banner says it couldn’t read any words.</Muted>
            </View>
          ) : null}
        </>
      )}
      {err ? <Muted style={{ color: t.ember }}>{err}</Muted> : null}
    </Section>
  );
}

const PAY_STEPS = [
  'Open the Shortcuts app on your iPhone and tap + to make a new one. Name it “Log payment”.',
  'Add the action “Take Screenshot”.',
  'Add “Extract Text from Image” (it uses the screenshot).',
  'Add “Get Contents of URL” and paste the address. Open its arrow: Method POST.',
  'Under Headers add x-pay-key, with your key as the value.',
  'Request Body: JSON. Add a Text field named text, and set its value to “Text from Image”.',
  'Add “Get Dictionary Value”: the value for the key message.',
  'Add “Show Notification” with that value. Tap Done.',
  'iPhone Settings → Accessibility → Touch → Back Tap → Double Tap → pick “Log payment”.',
];

function SyncCard() {
  const t = useTheme();
  const { status, error, lastSync, email } = useSyncStatus();
  const [addr, setAddr] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ready = addr.includes('@') && pass.length >= 8;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (!syncConfigured) {
    return (
      <Section label="Sync across devices" gap={10} hint="Everything is saved on this device right now.">
        <Muted>To sync your phone and the website, add your Supabase URL and key to the .env file (see README → “Turn on sync”), then restart the app.</Muted>
      </Section>
    );
  }

  return (
    <Section label="Sync across devices" gap={10} hint={email ? `Signed in as ${email}` : 'Sign in with your email and password. Same account on every device.'}>
      {status === 'signed-out' ? (
        <>
          <Field label="Email" value={addr} onChangeText={setAddr} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
            autoComplete="email" textContentType="username" placeholder="you@example.com" />
          <Field label="Password" value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete="password" textContentType="password" placeholder="At least 8 characters"
            onSubmitEditing={() => { if (ready) void run(() => signIn(addr.trim(), pass)); }} />
          <Row wrap>
            <Btn label="Sign in" icon="log-in-outline" disabled={busy || !ready} onPress={() => run(() => signIn(addr.trim(), pass))} />
            <Btn kind="ghost" label="Create account" disabled={busy || !ready} onPress={() => run(() => createAccount(addr.trim(), pass))} />
          </Row>
        </>
      ) : (
        <>
          <Muted>
            {status === 'syncing' ? 'Syncing…' : status === 'error' ? `Sync error: ${error}` : lastSync ? `Last synced ${new Date(lastSync).toLocaleTimeString()}` : 'Ready'}
          </Muted>
          <Row wrap>
            <Btn label="Sync now" icon="sync-outline" disabled={status === 'syncing'} onPress={() => void syncNow()} />
            <Btn kind="ghost" label="Sign out" onPress={() => run(signOut)} />
          </Row>
        </>
      )}
      {err ? <Text style={{ color: t.ember }}>{err}</Text> : null}
    </Section>
  );
}

/** Buddy's morning briefing on Today: on by default; this device only. */
function BriefingSwitch() {
  const on = useStore((s) => s.settings.briefingOn !== false);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Muted>Morning briefing on Today</Muted>
      <Switch value={on} onValueChange={(v) => setSettings({ briefingOn: v })} accessibilityLabel="Morning briefing on Today" />
    </Row>
  );
}

/** Online lookups (v1.24.0): Buddy may look up public facts on the web (the "lookup" function); on by default, this device only. */
function LookupsSwitch() {
  const on = useBuddy((s) => s.lookups !== false);
  const set = useBuddy((s) => s.set);
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>Online lookups</Muted>
        <Switch value={on} onValueChange={(v) => set({ lookups: v })} accessibilityLabel="Online lookups" />
      </Row>
      <Muted style={{ fontSize: 13 }}>
        {on
          ? 'Buddy can look up news, weather, opening hours and other public facts, about 1 cent each. Only the question is sent to the web search, never your data. You’ll see what it looked up, with links.'
          : 'Off: Buddy answers from what it already knows.'}
      </Muted>
    </View>
  );
}

/** Talking to Buddy (v1.34.0): the mic in Buddy's chat and quick capture. Off by default only in "Local model" with the free services off. */
function VoiceSwitch() {
  const on = useBuddy(voiceAllowed);
  const gemini = useBuddy(voiceGemini);
  const set = useBuddy((s) => s.set);
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>Talk to Buddy</Muted>
        <Switch value={on} onValueChange={(v) => set({ voice: v })} accessibilityLabel="Talk to Buddy" />
      </Row>
      <Muted style={{ fontSize: 13 }}>
        {on
          ? `A mic in Buddy’s chat and in quick capture. Hold the Buddy button to start talking straight away. Your recording goes to Groq’s free speech-to-text (Cloudflare’s if Groq is busy${gemini ? ', then Google’s Gemini' : ''}) only to turn it into words, and Buddy doesn’t keep it. Needs you signed in.`
          : 'Off: no mic, and nothing you say leaves this device.'}
      </Muted>
    </View>
  );
}

const BACKUP_NOTES: Record<Backup, string> = {
  groq: 'Fast, with a free daily allowance.',
  gemini: 'Google’s free tier. Google may use what it’s sent there, and people there may read it. Also reads receipts and hears your voice.',
  cloudflare: 'A free daily allowance too.',
  openrouter: 'Free models run on other companies’ servers, each with its own rules, so this one is the least private. It goes last.',
};

/**
 * Free services (v1.25.0): Groq, Google Gemini, Cloudflare Workers AI and OpenRouter, asked through the server's "buddy-free" function.
 * By default they answer before Claude (2026-12-08); in "Claude first" only when Claude can't. This device chooses whether,
 * and which; the keys live on the server.
 */
function FreeBackups() {
  const t = useTheme();
  const claudeFirst = useBuddy((s) => s.provider === 'claude');
  const on = useBuddy((s) => s.free !== false);
  const backups = useBuddy((s) => (Array.isArray(s.backups) ? s.backups : BACKUPS));
  const set = useBuddy((s) => s.set);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Partial<Record<Backup, CheckResult>> | null>(null);
  const toggle = (p: Backup, v: boolean) => set({ backups: BACKUPS.filter((x) => (x === p ? v : backups.includes(x))) });
  const check = async () => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await checkBackups(BACKUPS.filter((p) => backups.includes(p)))); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Muted>Free services</Muted>
        <Switch value={on} onValueChange={(v) => set({ free: v })} accessibilityLabel="Free backups" />
      </Row>
      <Muted style={{ fontSize: 13 }}>
        {on
          ? `${claudeFirst
            ? 'If Claude and your local model can’t answer, Buddy asks free AI services instead: Groq, then Gemini, then Cloudflare, then OpenRouter.'
            : 'Buddy asks these before Claude: Groq, then Gemini, then Cloudflare, then OpenRouter. Claude is the last resort.'} Their answers are shorter and simpler, and they only do the everyday jobs: planning, the Why interview and the weekly coach skip them. They get your question, your last few messages and a short summary of your tasks, goals and habits. Never your journal text${claudeFirst ? '' : ', so a chat with your journal switched on skips them'}. Free services may keep what they receive.`
          : claudeFirst ? 'Off: if Claude and your local model can’t answer, Buddy says so.' : 'Off: Buddy asks your local model, then Claude.'}
      </Muted>
      {on ? (
        <>
          {BACKUPS.map((p) => (
            <View key={p} style={{ gap: 2 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Muted style={{ flex: 1 }}>{BACKUP_NAMES[p]}</Muted>
                <Switch value={backups.includes(p)} onValueChange={(v) => toggle(p, v)} accessibilityLabel={`Use ${BACKUP_NAMES[p]}`} />
              </Row>
              <Muted style={{ fontSize: 13 }}>{BACKUP_NOTES[p]}</Muted>
            </View>
          ))}
          <Row wrap>
            <Btn kind="ghost" label={busy ? 'Checking…' : 'Check what’s set up'} icon="pulse-outline" disabled={busy} onPress={() => void check()} />
          </Row>
          {res ? (
            <View style={{ gap: 2 }}>
              {BACKUPS.filter((p) => backups.includes(p)).map((p) => <Muted key={p}>{checkLine(BACKUP_NAMES[p], res[p])}</Muted>)}
              {BACKUPS.some((p) => backups.includes(p) && res[p]?.state === 'no_key') ? (
                <Muted style={{ fontSize: 13 }}>Keys are added on your server: Supabase → Edge Functions → Secrets. Names: GROQ_API_KEY · GEMINI_API_KEY · CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN · OPENROUTER_API_KEY. A service without a key is skipped.</Muted>
              ) : null}
            </View>
          ) : null}
          {err ? <Text style={{ color: t.ember }}>{err}</Text> : null}
        </>
      ) : null}
    </View>
  );
}

/** Buddy's memory (v1.45.0): how much he knows, and the page to change it. */
function MemoryRow() {
  const n = useStore((s) => Object.values(s.facts ?? {}).filter((f) => !f.deleted).length);
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Muted style={{ flex: 1 }}>{n ? `Buddy remembers ${n} ${n === 1 ? 'thing' : 'things'} about you.` : 'Things Buddy should always know about you, like when you’re paid.'}</Muted>
      <Btn small kind="ghost" icon="bookmark-outline" label={n ? 'See all' : 'Add some'} a11y="What Buddy knows about me" onPress={() => router.push('/memory')} />
    </Row>
  );
}

function BuddySettings() {
  const t = useTheme();
  const provider = useBuddy((s) => s.provider);
  const localUrl = useBuddy((s) => s.localUrl);
  const localModel = useBuddy((s) => s.localModel);
  const localFallback = useBuddy((s) => s.localFallback !== false);
  const set = useBuddy((s) => s.set);
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const check = async () => {
    setBusy(true); setErr(null); setModels(null);
    try {
      const list = await listLocalModels(localUrl);
      setModels(list);
      if (list.length && !list.includes(localModel)) set({ localModel: list[0] });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <Section label="Buddy" gap={10} hint="Which AI Buddy (and the weekly coach) use on this device.">
      <Segmented<Provider> label="Buddy's AI" value={provider} onChange={(v) => set({ provider: v })}
        options={[{ value: 'auto', label: 'Free first' }, { value: 'claude', label: 'Claude first' }, { value: 'local', label: 'Local model' }]} />
      <Muted>
        {provider === 'auto'
          ? 'Order: your local model (if you set one up below), then Groq, Gemini, Cloudflare and OpenRouter, and Claude only as the last resort. Keeps Claude’s cost down.'
          : provider === 'claude'
            ? 'Order: Claude, then your local model (if set up), then the free services.'
            : 'Order: your local model, then the free services, then Claude (if you leave “When it doesn’t answer, use Claude” on). To keep everything on your computer, also turn the free services off below.'}
      </Muted>
      <MemoryRow />
      <BriefingSwitch />
      <LookupsSwitch />
      <VoiceSwitch />
      {provider === 'claude' ? (
        <>
          <Muted>Claude, through your Supabase server, where your Anthropic key is kept (never in the app). Works on every device once you’re signed in.</Muted>
          <ClaudeModel />
        </>
      ) : null}
      {provider !== 'claude' ? (
        <>
          <Muted>{provider === 'auto' ? 'Optional: ' : ''}A model on your computer (LM Studio or Ollama). Free and private: your words go only to your own computer. On this computer use its localhost address. On a phone, use the computer’s Tailscale https address (Tailscale switched on, on both).{provider === 'auto' ? ' Leave the model empty to skip it.' : ''}</Muted>
          <Field label="Server address" value={localUrl} onChangeText={(v) => set({ localUrl: v })} autoCapitalize="none" autoCorrect={false}
            placeholder={LOCAL_DEFAULT_URL} />
          <Muted style={{ fontSize: 13 }}>LM Studio: http://localhost:1234/v1 · Ollama: {LOCAL_DEFAULT_URL} · Phone over Tailscale: https://your-pc.your-tailnet.ts.net/v1</Muted>
          {Platform.OS !== 'web' && needsHttps(localUrl) ? (
            <Text style={{ color: t.ember }}>Phones only open https addresses on other computers. Use the Tailscale https address of your computer (tailscale serve), not http.</Text>
          ) : null}
          <Field label="Model" value={localModel} onChangeText={(v) => set({ localModel: v })} autoCapitalize="none" autoCorrect={false}
            placeholder="e.g. llama3.1:8b" />
          <Row wrap>
            <Btn kind="ghost" label={busy ? 'Checking…' : 'Check connection'} icon="pulse-outline" disabled={busy} onPress={() => void check()} />
          </Row>
          {models ? (
            models.length ? (
              <>
                <Muted>Connected. Pick a model:</Muted>
                <Row wrap>{models.map((m) => <Chip key={m} label={m} active={m === localModel} onPress={() => set({ localModel: m })} />)}</Row>
              </>
            ) : <Muted>Connected, but no models are installed yet.</Muted>
          ) : null}
          {err ? <Text style={{ color: t.ember }}>{err}</Text> : null}
          {provider === 'local' ? (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <Muted style={{ flex: 1 }}>When it doesn’t answer, use Claude</Muted>
                <Switch value={localFallback} onValueChange={(v) => set({ localFallback: v })} accessibilityLabel="When the local model doesn’t answer, use Claude" />
              </Row>
              <Muted style={{ fontSize: 13 }}>Computer asleep or Tailscale off: Buddy knocks for 4 seconds, then asks the free services and, last, Claude, and says so under the reply. Switched off, nothing leaves your computer.</Muted>
            </>
          ) : (
            <Muted style={{ fontSize: 13 }}>Computer asleep or Tailscale off: Buddy knocks for 4 seconds, then asks the free services, and says so under the reply.</Muted>
          )}
        </>
      ) : null}
      {provider === 'auto' ? (
        <>
          <Muted>Claude, the last resort, through your Supabase server, where your Anthropic key is kept (never in the app).</Muted>
          <ClaudeModel />
        </>
      ) : null}
      <FreeBackups />
    </Section>
  );
}

/** Which Claude answers everyday chats and the morning briefing; the heavy jobs always use Sonnet (v1.20.0). */
function ClaudeModel() {
  const everyday = useBuddy((s) => s.everyday ?? 'haiku');
  const set = useBuddy((s) => s.set);
  return (
    <View style={{ gap: 8 }}>
      <Segmented<Everyday> label="Everyday chats" value={everyday} onChange={(v) => set({ everyday: v })}
        options={[{ value: 'haiku', label: 'Haiku (cheapest)' }, { value: 'sonnet', label: 'Sonnet (sharpest)' }]} />
      <Muted>
        {everyday === 'haiku'
          ? 'Everyday chats and the morning briefing use Claude Haiku 5.5: well under a cent per chat. Planning your day or week, the Why interview and the weekly coach use Sonnet 5.5, for the care those need.'
          : 'Everything uses Claude Sonnet 5.5: the sharpest replies, about 10 cents per chat.'}
      </Muted>
    </View>
  );
}

function Backup() {
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (kind: 'page' | 'backup') => {
    setMsg(null);
    const tables = useStore.getState() as unknown as Tables;
    const d = today();
    try {
      const done = kind === 'page'
        ? await saveFile(`buddy-${d}.html`, 'text/html', readableHtml(tables, d))
        : await saveFile(`buddy-backup-${d}.json`, 'application/json', backupJson(tables, COLLECTIONS, new Date().toISOString()));
      if (done === 'saved') setMsg(Platform.OS === 'web' ? 'Saved to your downloads.' : 'Saved.');
    } catch (e) {
      setMsg(`That didn’t save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <Section label="Download my stuff" gap={10} hint="Your data, your exit. A page you can open and read, or a full backup file. Neither is locked, so keep them somewhere private. Uploaded files and photos stay in Buddy (their names are listed).">
      <Row wrap>
        <Btn label="Readable copy" icon="document-text-outline" onPress={() => void save('page')} />
        <Btn kind="ghost" label="Full backup" icon="download-outline" onPress={() => void save('backup')} />
      </Row>
      {msg ? <Muted>{msg}</Muted> : null}
      <Restore />
    </Section>
  );
}
