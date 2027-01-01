import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { LayoutAnimation, Platform, Pressable, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { markDone } from '@/components/Drift';
import { renewNow } from '@/components/Renewals';
import { uploadInto } from '@/components/Files';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { openBuddy } from '@/components/NavBar';
import { useDayItems, useNowMinute, useNowMs } from '@/components/Time';
import { GlassIconButton, Screen, T, type IconName } from '@/components/ui';
import { inboxNotes } from '@/lib/brain';
import { useClock } from '@/lib/clock';
import { addDays, fmtLong } from '@/lib/dates';
import { EVENING_ENDS } from '@/lib/evening';
import { success, tick } from '@/lib/haptics';
import { healthLine, healthToday } from '@/lib/health';
import { hubOrder, togglePin, type HubId } from '@/lib/hub';
import { checkInWritten, journalStreak } from '@/lib/journal';
import { budgetStatus, fmtMonth } from '@/lib/money';
import { defaultMonth } from '@/lib/recap';
import { reachOut } from '@/lib/people';
import { currentTrip, tripPhase } from '@/lib/trips';
import { letterState, readyLetters } from '@/lib/letters';
import { liveExperiments, dayOf, phaseOf } from '@/lib/experiment';
import { selectExperiments, selectLetters, selectTrips, selectAssets, selectDecisions, selectFiles, selectDrift, selectHabits, selectNotes, selectPeople, selectReads, selectSpends, today, useStore } from '@/lib/store';
import { driftState, dueDrift, dueText } from '@/lib/drift';
import { comingUp, flatten, renewalState, statusText } from '@/lib/renewals';
import { fmtSize, totals } from '@/lib/files';
import { usePendingCount } from '@/lib/fileStore';
import { dueReviews, outcomeLine, reviewStatus, statusLine } from '@/lib/decisions';
import { fmtMins, fmtTime, focusState, nowNext, planDue, runningFocus } from '@/lib/time';
import { radius, type, useEvening, useTheme, useWide } from '@/theme';
import { Badge, badgeKey } from '@/components/Shortcuts';
import type { ShortcutAction } from '@/lib/shortcuts';

const PREFS_ID = 'main';
const GAP = 10;
const native = Platform.OS !== 'web';
const smooth = () => { if (native) LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity')); };

interface Tile {
  id: HubId;
  title: string;
  icon: IconName;
  /** Accent for the icon disc */
  color: string;
  /** The live line: what's going on there right now */
  glance: string;
  /** A second, quieter line (pinned tiles show it) */
  more?: string;
  /** Something worth a look (ember dot) */
  alert?: boolean;
  open: () => void;
  action?: { label: string; icon: IconName; run: () => void };
}

/**
 * The Hub (v1.23.0): hub and spoke. Every part of Buddy as a live tile with one quick action; tap a tile to open it,
 * hold one to pin it to the top (up to four, synced). Pinned tiles are bigger and show a second line.
 */
export default function Hub() {
  const wide = useWide();
  const evening = useEvening();
  const hour = useClock((s) => s.hour);
  const d = evening && hour < EVENING_ENDS ? addDays(today(), -1) : today();
  const tiles = useTiles(d);
  const pinnedPref = useStore((s) => s.prefs?.[PREFS_ID]?.hubPinned);
  const { pinned, rest } = hubOrder(pinnedPref);
  const [note, setNote] = useState<string | null>(null);
  const [rowW, setRowW] = useState(0);
  const cols = wide ? 3 : 2;
  const byId = (id: HubId) => tiles.find((x) => x.id === id)!;

  const pin = (id: HubId) => {
    const r = togglePin(pinnedPref, id);
    smooth(); success();
    const cur = useStore.getState().prefs?.[PREFS_ID];
    useStore.getState().upsert('prefs', { ...(cur ?? { id: PREFS_ID, updatedAt: 0 }), hubPinned: r.pinned });
    const name = byId(id).title;
    setNote(r.did === 'pinned' ? `${name} pinned to the top${r.dropped ? `; ${byId(r.dropped).title} made room` : ''}.` : `${name} unpinned.`);
  };

  return (
    <Screen eyebrow={fmtLong(d)} title="Hub" sub="Everything in one place. Hold a tile to pin it."
      right={wide ? undefined : (
        <GlassIconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      )}>
      {pinned.length ? (
        <View style={{ gap: 10 }} accessibilityLabel="Pinned">
          {pinned.map((id) => <TileView key={id} tile={byId(id)} big pinned onPin={() => pin(id)} />)}
        </View>
      ) : null}
      {note ? <T v="small" c="mute" accessibilityRole="text">{note}</T> : null}
      {/* v1.24.3 (user: tiles side by side should match, rows may differ): a wrapped row stretches its tiles to the
          tallest one in that row; exact column widths from the measured row, so an odd last tile stays one column wide. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }} onLayout={(e) => setRowW(e.nativeEvent.layout.width)}>
        {rest.map((id) => (
          <View key={id} style={{ width: rowW ? Math.floor((rowW - GAP * (cols - 1)) / cols) : wide ? '31.9%' : '48.5%' }}>
            <TileView tile={byId(id)} onPin={() => pin(id)} />
          </View>
        ))}
      </View>
    </Screen>
  );
}

const glanceStyle = [type.small, { fontSize: 13, lineHeight: 18 }];

function TileView({ tile, big, pinned, onPin }: { tile: Tile; big?: boolean; pinned?: boolean; onPin: () => void }) {
  const t = useTheme();
  const disc = (
    <View style={{ width: big ? 40 : 34, height: big ? 40 : 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: `${tile.color}${t.dark ? '33' : '1F'}` }}>
      <Ionicons name={tile.icon} size={big ? 20 : 17} color={tile.color} />
      {tile.alert ? <View style={{ position: 'absolute', top: -2, right: -2, width: 9, height: 9, borderRadius: 5, backgroundColor: t.ember, borderWidth: 2, borderColor: t.block }} /> : null}
    </View>
  );
  const action = tile.action ? (
    <Pressable onPress={() => { tick(); tile.action!.run(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${tile.title}: ${tile.action.label}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: big ? 'center' : 'flex-start', maxWidth: big ? 180 : '100%', paddingHorizontal: 11, minHeight: 32, borderRadius: 16,
        backgroundColor: pressed ? t.selected : t.ground, borderWidth: 1, borderColor: t.field })}>
      <Ionicons name={tile.action.icon} size={14} color={t.ink} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.smallMedium, { color: t.ink, fontSize: 13, flexShrink: 1 }]}>{tile.action.label}</Text>
    </Pressable>
  ) : null;
  const words: ReactNode = (
    <View style={{ flex: big ? 1 : undefined, gap: 2 }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.smallSemi, { color: t.ink }]}>{tile.title}</Text>
      <Text numberOfLines={big ? 1 : 2} maxFontSizeMultiplier={1.3} style={[glanceStyle, { color: tile.alert ? t.ink : t.ink2 }]}>{tile.glance}</Text>
      {big && tile.more ? <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[type.meta, { color: t.mute }]}>{tile.more}</Text> : null}
    </View>
  );
  return (
    <Pressable onPress={tile.open} onLongPress={onPin} delayLongPress={380}
      accessibilityRole="button" accessibilityLabel={`${tile.title}. ${tile.glance}${pinned ? '. Pinned' : ''}`}
      accessibilityHint={pinned ? 'Hold to unpin' : 'Hold to pin to the top'}
      accessibilityActions={[{ name: 'activate' }, { name: 'longpress', label: pinned ? 'Unpin' : 'Pin to the top' }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onPin() : tile.open())}
      style={({ pressed }) => ({
        backgroundColor: t.block, borderRadius: radius.xl - 4, padding: big ? 14 : 12, gap: big ? 0 : 10, minHeight: big ? 72 : 128, flex: big ? undefined : 1,
        flexDirection: big ? 'row' : 'column', alignItems: big ? 'center' : 'stretch',
        transform: [{ scale: pressed ? 0.98 : 1 }], opacity: pressed ? 0.92 : 1,
        borderWidth: pinned ? 1 : 0, borderColor: t.field,
      })}>
      {big ? (
        <>
          {disc}
          <View style={{ width: 12 }} />
          {words}
          {action ? <View style={{ marginLeft: 10 }}>{action}</View> : <Ionicons name="chevron-forward" size={16} color={t.faint} />}
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            {disc}
            <Ionicons name="chevron-forward" size={14} color={t.faint} style={{ marginTop: 2 }} />
          </View>
          {words}
          {/* Sits at the bottom when the tile is stretched to match its neighbour. */}
          {action ? <View style={{ marginTop: 'auto' }}>{action}</View> : null}
        </>
      )}
      {TILE_KEY[tile.id] ? <Badge k={badgeKey(TILE_KEY[tile.id]!)} /> : null}
    </Pressable>
  );
}

/** Tiles whose page has a keyboard shortcut: its key shows as a badge while Ctrl (⌘) is held (website, v1.30.0). */
const TILE_KEY: Partial<Record<HubId, ShortcutAction>> = { time: 'time', notes: 'notes', money: 'money', people: 'people', buddy: 'buddy', settings: 'settings' };

/** Every tile with its live line and quick action, for the day `d`. */
function useTiles(d: string): Tile[] {
  const t = useTheme();
  const { items } = useDayItems(d);
  const focus = useStore(useShallow((s) => Object.values(s.focus ?? {}).filter((f) => !f.deleted)));
  const run = runningFocus(focus);
  const nowMs = useNowMs(!!run);
  const nowMin = useNowMinute();
  const plans = useStore((s) => s.plans);
  const habits = useStore(useShallow(selectHabits));
  const notes = useStore(useShallow(selectNotes));
  const reads = useStore(useShallow(selectReads));
  const spends = useStore(useShallow(selectSpends));
  const people = useStore(useShallow(selectPeople));
  const drift = useStore(useShallow(selectDrift));
  const assets = useStore(useShallow(selectAssets));
  const decisions = useStore(useShallow(selectDecisions));
  const files = useStore(useShallow(selectFiles));
  const trip = currentTrip(useStore(useShallow(selectTrips)), d, 30);
  const letters = useStore(useShallow(selectLetters));
  const ready = readyLetters(letters, d).length;
  const sealed = letters.filter((l) => letterState(l, d) === 'sealed').length;
  const allTests = useStore(useShallow(selectExperiments));
  const test = liveExperiments(allTests, d)[0];
  const testPhase = test ? phaseOf(test, d) : null;
  const filesUp = usePendingCount();
  const m = useMoney();
  const entries = useStore((s) => s.entries);
  const journal = useStore((s) => s.journal);
  const health = useStore((s) => s.health ?? {});
  const toggleHabit = useStore((s) => s.toggleHabit);

  // Time & focus
  const nn = nowNext(items, d === today() ? nowMin : -1);
  const fs = run ? focusState(run, nowMs) : null;
  const timeGlance = run && fs ? `Focusing${run.title ? `: ${run.title}` : ''} · ${fmtMins(Math.ceil(fs.remaining / 60000))} left`
    : nn.now ? `Now: ${nn.now.title}` : nn.next ? `Next ${fmtTime(nn.next.start)} · ${nn.next.title}` : 'Nothing planned yet';
  const timeMore = !run && nn.now && nn.next ? `Then ${fmtTime(nn.next.start)} · ${nn.next.title}` : planDue(plans ?? {}, d) ? 'Your week isn\'t planned yet' : `${items.filter((i) => i.kind === 'block').length} blocks today`;

  // Habits
  const doneH = habits.filter((h) => h.log[d]).length;
  const nextHabit = habits.find((h) => !h.log[d]);

  // Drift
  const dueD = dueDrift(drift, d, 9);
  const topD = dueD[0];
  const topS = topD ? driftState(topD, d) : null;
  const overdueD = dueD.filter((x) => driftState(x, d).status === 'overdue').length;

  // Renewals
  const closeR = comingUp(assets, d, 9);
  const topR = closeR[0];
  const lateR = closeR.filter((x) => renewalState(x.date, x.asset.kind, d).status === 'late').length;
  const allR = flatten(assets);
  const nextR = allR.sort((a, b) => a.date.due.localeCompare(b.date.due))[0];

  // Decisions
  const dueC = dueReviews(decisions, d, 9);
  const topC = dueC[0];
  const nextC = decisions.filter((x) => reviewStatus(x, d) === 'waiting').sort((a, b) => (a.reviewOn ?? '').localeCompare(b.reviewOn ?? ''))[0];

  // Files
  const ft = totals(files);
  const newestFile = files.filter((x) => x.kind === 'file').sort((a, b) => b.createdAt - a.createdAt)[0];

  // Second brain
  const inbox = inboxNotes(notes);
  const reading = reads.filter((r) => r.status === 'reading');
  const want = reads.filter((r) => r.status === 'want').length;

  // Money
  const b = m.currency ? budgetStatus(m, spends, d) : null;
  const { f } = useMoneyFmt();

  // People
  const ro = reachOut(people, d, 1)[0];

  // Review / plan
  const due = planDue(plans ?? {}, d);

  // Writing streak
  const days = new Set<string>([
    ...Object.values(entries).filter((e) => !e.deleted).map((e) => e.date),
    ...Object.values(journal).filter((j) => !j.deleted && checkInWritten(j)).map((j) => j.date),
  ]);
  const streak = journalStreak(days, d);
  const moods = Object.values(journal).filter((j) => !j.deleted && j.mood && j.date > addDays(d, -7) && j.date <= d).map((j) => j.mood!);

  // Health
  const h = healthToday(health, d);
  const hl = healthLine(h, d);

  const tile = (x: Tile) => x;
  return [
    tile({
      id: 'time', title: 'Time & focus', icon: 'time-outline', color: t.ember, glance: timeGlance, more: timeMore, alert: !!run,
      open: () => router.push('/time'),
      action: run ? { label: 'Open timer', icon: 'timer-outline', run: () => router.push('/focus') } : { label: 'Focus', icon: 'play', run: () => router.push('/focus') },
    }),
    tile({
      id: 'habits', title: 'Habits', icon: 'repeat-outline', color: '#22C55E',
      glance: habits.length ? `${doneH} of ${habits.length} done today` : 'Add a small daily habit',
      more: !habits.length ? undefined : nextHabit ? 'Tap the button to tick the next one' : 'All done. Nice.',
      open: () => router.push('/habits'),
      action: nextHabit ? { label: nextHabit.name, icon: 'checkmark', run: () => toggleHabit(nextHabit.id, d) } : habits.length ? undefined : { label: 'Add', icon: 'add', run: () => router.push('/habits') },
    }),
    tile({
      id: 'drift', title: 'Drift', icon: 'hourglass-outline', color: '#14B8A6', alert: overdueD > 0,
      glance: topD && topS ? `${topD.name}: ${dueText(topS).toLowerCase()}` : drift.length ? 'Nothing due again yet' : 'Days since the every-so-often things',
      more: dueD.length > 1 ? `${dueD.length} due again` : drift.length && !topD ? `${drift.length} tracked` : undefined,
      open: () => router.push('/drift'),
      action: topD ? { label: 'Done', icon: 'checkmark', run: () => markDone(topD, d) } : drift.length ? undefined : { label: 'Add', icon: 'add', run: () => router.push('/drift') },
    }),
    tile({
      id: 'renewals', title: 'Renewals', icon: 'shield-checkmark-outline', color: '#0EA5E9', alert: lateR > 0,
      glance: topR ? `${topR.asset.name}: ${statusText(topR.date, topR.asset.kind, d).toLowerCase()}`
        : nextR ? `Next: ${nextR.asset.name}, ${statusText(nextR.date, nextR.asset.kind, d).toLowerCase()}` : 'Insurance, road tax, passport dates',
      more: closeR.length > 1 ? `${closeR.length} coming up` : allR.length && !topR ? `${allR.length} ${allR.length === 1 ? 'date' : 'dates'} kept` : undefined,
      open: () => router.push('/renewals'),
      action: topR && topR.date.everyMonths ? { label: 'Renewed', icon: 'checkmark', run: () => renewNow(topR.asset, topR.date, d) }
        : allR.length || assets.length ? undefined : { label: 'Add', icon: 'add', run: () => router.push('/renewals') },
    }),
    tile({
      id: 'decisions', title: 'Decisions', icon: 'git-branch-outline', color: '#6366F1', alert: dueC.length > 0,
      glance: topC ? `Look back: ${topC.title}` : nextC ? `Next look back: ${statusLine(nextC, d).replace(/^Look back /, '')}` : decisions.length ? outcomeLine(decisions) || `${decisions.length} kept` : 'Note a decision, look back later',
      more: dueC.length > 1 ? `${dueC.length} to look back on` : topC ? 'How did it turn out?' : undefined,
      open: () => router.push('/decisions'),
      action: topC ? { label: 'Look back', icon: 'arrow-forward', run: () => router.push({ pathname: '/decision', params: { id: topC.id } }) } : { label: 'Add', icon: 'add', run: () => router.push('/decisions') },
    }),
    tile({
      id: 'files', title: 'Files', icon: 'folder-open-outline', color: '#A16207',
      glance: filesUp ? `Uploading ${filesUp} ${filesUp === 1 ? 'file' : 'files'}…` : ft.files ? `${ft.files} ${ft.files === 1 ? 'file' : 'files'} · ${fmtSize(ft.bytes)}` : 'PDFs, scans and receipts, on every device',
      more: newestFile ? `Latest: ${newestFile.name}` : undefined,
      open: () => router.push('/files'),
      // Upload starts from the tap itself (the website's file chooser only opens straight from a tap), then the page opens.
      action: { label: 'Upload', icon: 'cloud-upload-outline', run: () => { void uploadInto(null, 'file'); router.push('/files'); } },
    }),
    tile({
      id: 'notes', title: 'Notes', icon: 'bulb-outline', color: '#F59E0B', alert: inbox.length >= 5,
      glance: inbox.length ? `${inbox.length} to sort in your inbox` : notes.length ? `Inbox clear · ${notes.length} notes` : 'Catch ideas before they vanish',
      more: inbox[0] ? `Oldest: ${inbox[0].text.split('\n')[0].slice(0, 60)}` : undefined,
      open: () => router.push(inbox.length ? { pathname: '/notes', params: { tab: 'inbox' } } : '/notes'),
      action: { label: 'Jot', icon: 'add', run: () => router.push({ pathname: '/capture', params: { kind: 'note' } }) },
    }),
    tile({
      id: 'reading', title: 'Reading', icon: 'book-outline', color: '#8B5CF6',
      glance: reading[0] ? `Reading ${reading[0].title}` : want ? `${want} on your list` : 'Keep what you read',
      more: reading[0] ? `${reading[0].highlights.filter((x) => !x.hidden).length} highlights` : undefined,
      open: () => router.push(reading[0] ? { pathname: '/read', params: { id: reading[0].id } } : { pathname: '/notes', params: { tab: 'reading' } }),
      action: reading[0] ? { label: 'Highlight', icon: 'add', run: () => router.push({ pathname: '/read', params: { id: reading[0].id, add: '1' } }) } : undefined,
    }),
    tile({
      id: 'money', title: 'Money', icon: 'wallet-outline', color: '#06B6D4', alert: !!(b && b.left !== null && b.left < 0),
      glance: !b ? 'Set up your money' : b.left !== null ? (b.left >= 0 ? `${f(b.left)} left this month` : `${f(-b.left)} over budget`) : `${f(b.spent)} spent this month`,
      more: b ? `${f(b.spent)} spent so far` : undefined,
      open: () => router.push('/money'),
      action: b ? { label: 'Spend', icon: 'add', run: () => router.push('/spend') } : undefined,
    }),
    tile({
      id: 'people', title: 'People', icon: 'people-outline', color: '#F43F5E', alert: !!ro,
      glance: ro ? ro.text : people.length ? 'Everyone\'s up to date' : 'Add the people who matter',
      // The tile always opens the list; whoever is due is on the button (v1.72.1: it used to open them straight away, so the list was out of reach).
      open: () => router.push('/people'),
      action: ro ? { label: ro.person.name, icon: 'arrow-forward', run: () => router.push({ pathname: '/person', params: { id: ro.person.id } }) } : undefined,
    }),
    tile({
      id: 'trips', title: 'Trips', icon: 'airplane-outline', color: '#0EA5E9',
      glance: trip ? `${trip.name} · ${tripPhase(trip, d) === 'on' ? 'on now' : 'soon'}` : 'One budget for a holiday',
      open: () => router.push('/trips'),
      action: trip ? { label: trip.name, icon: 'arrow-forward', run: () => router.push({ pathname: '/trip', params: { id: trip.id } }) } : undefined,
    }),
    tile({
      id: 'letters', title: 'Letters', icon: 'mail-outline', color: '#A855F7', alert: !!ready,
      glance: ready ? 'One is ready to open' : sealed ? `${sealed} sealed` : 'Write to future you',
      open: () => router.push('/letters'),
    }),
    tile({
      id: 'experiments', title: 'Experiments', icon: 'flask-outline', color: '#10B981', alert: testPhase === 'over',
      glance: !test ? (allTests.length ? `${allTests.length} done. Try another?` : 'Change one thing for two weeks') : testPhase === 'over' ? `${test.name}: what’s the verdict?` : testPhase === 'ahead' ? `${test.name}, starting soon` : `${test.name} · day ${dayOf(test, d)} of ${test.days}`,
      open: () => router.push('/experiments'),
    }),
    tile({
      id: 'review', title: due ? 'Plan your week' : 'Weekly review', icon: due ? 'calendar-outline' : 'stats-chart-outline', color: '#3B82F6', alert: !!due,
      glance: due ? 'Ten calm minutes for next week' : 'Wins, friction and your wheel',
      open: () => router.push(due ? '/plan' : '/review'),
    }),
    tile({
      id: 'recap', title: 'Monthly recap', icon: 'calendar-number-outline', color: '#D946EF',
      glance: `${fmtMonth(defaultMonth(d), d)} on one page`,
      open: () => router.push('/recap'),
    }),
    tile({
      id: 'insights', title: 'Insights', icon: 'pulse-outline', color: '#EC4899',
      glance: streak ? `${streak}-day writing streak` : moods.length ? `${moods.length} check-ins this week` : 'Patterns from your journal',
      open: () => router.push('/insights'),
    }),
    tile({
      id: 'health', title: 'Health', icon: 'heart-outline', color: '#84CC16',
      glance: hl || 'Connect Apple Health',
      open: () => router.push(hl ? '/insights' : '/settings'),
    }),
    tile({
      id: 'buddy', title: 'Buddy', icon: 'chatbubble-ellipses-outline', color: t.ink,
      glance: 'Ask, plan or think out loud',
      open: openBuddy,
    }),
    tile({
      id: 'settings', title: 'Settings', icon: 'settings-outline', color: t.mute,
      glance: 'Look, sync, Buddy, reminders',
      open: () => router.push('/settings'),
    }),
  ];
}
