import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, type ScrollViewInstance } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useBetData } from '@/components/Bets';
import { markDone } from '@/components/Drift';
import { startRoutine } from '@/components/Routines';
import { betNow, betWeeks, score } from '@/lib/bets';
import { doneMissions, missionLog, missionNow, rankOf } from '@/lib/missions';
import { offered, routinesIn, sizeText } from '@/lib/routines';
import { renewNow } from '@/components/Renewals';
import { uploadInto } from '@/components/Files';
import { HubBoard, stopArranging, useArranging, type Tile } from '@/components/HubBoard';
import { useMoney, useMoneyFmt } from '@/components/Money';
import { Rise } from '@/components/Press';
import { openBuddy } from '@/components/NavBar';
import { useDayItems, useNowMinute, useNowMs } from '@/components/Time';
import { Btn, GlassIconButton, Screen } from '@/components/ui';
import { inboxNotes } from '@/lib/brain';
import { useClock } from '@/lib/clock';
import { addDays, fmtLong } from '@/lib/dates';
import { EVENING_ENDS } from '@/lib/evening';
import { success, tap } from '@/lib/haptics';
import { healthLine, healthToday } from '@/lib/health';
import { hubOrder, togglePin, type HubArrangement, type HubId } from '@/lib/hub';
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
import { useEvening, useTheme, useWide } from '@/theme';

const PREFS_ID = 'main';

/**
 * The Hub (v1.23.0): hub and spoke. Every part of Buddy as a live tile with one quick action; tap a tile to open it, hold
 * one to arrange them (v1.78.0): drag it anywhere, up into the top rows to pin it (up to four). Synced. Pinned tiles are
 * bigger and show a second line. The tiles and the dragging are in src/components/HubBoard.tsx.
 */
export default function Hub() {
  const t = useTheme();
  const wide = useWide();
  const evening = useEvening();
  const hour = useClock((s) => s.hour);
  const d = evening && hour < EVENING_ENDS ? addDays(today(), -1) : today();
  const tiles = useTiles(d);
  const pinnedPref = useStore((s) => s.prefs?.[PREFS_ID]?.hubPinned);
  const restPref = useStore((s) => s.prefs?.[PREFS_ID]?.hubRest);
  const order = useMemo(() => hubOrder(pinnedPref, restPref), [pinnedPref, restPref]);
  const arranging = useArranging((s) => s.on);
  const [note, setNote] = useState<string | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const name = (id: HubId) => tiles.find((x) => x.id === id)!.title;

  const save = (o: HubArrangement) => {
    const cur = useStore.getState().prefs?.[PREFS_ID];
    useStore.getState().upsert('prefs', { ...(cur ?? { id: PREFS_ID, updatedAt: 0 }), hubPinned: o.pinned, hubRest: o.rest });
    setNote(null);
  };
  const pin = (id: HubId) => {
    const r = togglePin(order, id);
    save(r); success();
    setNote(r.did === 'pinned' ? r.dropped ? `${name(id)} pinned; ${name(r.dropped)} made room.` : `${name(id)} pinned to the top.` : `${name(id)} unpinned.`);
  };

  // Leaving the Hub, Escape on the website and Back on Android all mean Done.
  useFocusEffect(useCallback(() => () => stopArranging(), []));
  useEffect(() => {
    if (!arranging) { setNote(null); return; }
    const back = BackHandler.addEventListener('hardwareBackPress', () => { stopArranging(); return true; });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') stopArranging(); };
    if (Platform.OS === 'web') window.addEventListener('keydown', esc);
    return () => { back.remove(); if (Platform.OS === 'web') window.removeEventListener('keydown', esc); };
  }, [arranging]);

  return (
    <Screen eyebrow={fmtLong(d)} title="Hub" scroller={scroller}
      sub={note ?? (arranging ? 'Drag tiles around. Up top is pinned.' : 'All in one place. Hold a tile to move it.')}
      right={wide ? undefined : (
        <GlassIconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      )}
      float={arranging ? (
        // Just above the tab bar on phones, so it's under the thumb however far down the page is.
        <Rise style={{ marginBottom: wide ? 0 : 110, borderRadius: 999, backgroundColor: t.ground }}>
          <Btn label="Done" icon="checkmark" a11y="Done arranging" onPress={() => { tap(); stopArranging(); }} />
        </Rise>
      ) : undefined}>
      <HubBoard tiles={tiles} order={order} cols={wide ? 3 : 2} onOrder={save} onPin={pin} scroller={scroller} />
    </Screen>
  );
}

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
  const prefs = useStore(useShallow((s) => s.prefs));
  const routines = routinesIn(prefs);
  const nextRoutine = offered(routines, useEvening() ? 'evening' : 'morning', d);
  const missions = missionLog(prefs);
  const mission = missionNow(missions, d);
  const missionsDone = doneMissions(missions).length;
  const betData = useBetData();
  const bet = betNow(prefs, betData, d);
  const betsSoFar = betWeeks(prefs, betData, d);
  const thisBet = betsSoFar.find((w) => !w.over);
  const tally = score(betsSoFar);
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
      id: 'routines', title: 'Routines', icon: 'list-outline', color: '#0D9488',
      glance: nextRoutine ? `${nextRoutine.r.name}: ${sizeText(nextRoutine.r.steps)}` : routines.length ? 'Done for now. Nice.' : 'A few steps, one at a time',
      more: routines.length > 1 ? `${routines.length} routines` : undefined,
      open: () => router.push('/routines'),
      action: nextRoutine ? { label: 'Start', icon: 'play', run: () => startRoutine(nextRoutine.id) } : routines.length ? undefined : { label: 'Add', icon: 'add', run: () => router.push('/routines') },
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
      // The tile always opens the list; whoever is due is on the button (v1.79.1: it used to open them straight away, so the list was out of reach).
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
      id: 'missions', title: 'Field missions', icon: 'finger-print-outline', color: '#B4472B', alert: mission?.show === 'envelope',
      glance: mission?.show === 'envelope' ? 'A sealed envelope is waiting' : mission?.show === 'open' ? `On now: ${mission.x.m.name}` : missionsDone ? `${rankOf(missionsDone).name} · ${missionsDone} done` : 'The next envelope is on its way',
      open: () => router.push('/missions'),
    }),
    tile({
      id: 'bets', title: 'Bet against Buddy', icon: 'dice-outline', color: '#7C3AED', alert: bet?.show === 'result',
      glance: bet?.show === 'result' ? 'The result is in' : bet?.show === 'offer' ? 'He thinks he knows your week' : thisBet ? `This week: you ${thisBet.you}, Buddy ${thisBet.him}` : tally.you + tally.him ? `You ${tally.you}, Buddy ${tally.him}` : 'Prove him wrong',
      open: () => router.push('/bets'),
    }),
    tile({
      id: 'museum', title: 'Museum', icon: 'color-palette-outline', color: '#C9A05A',
      glance: 'Your firsts, records and oddities',
      open: () => router.push('/museum'),
    }),
    tile({
      id: 'machine', title: 'Time machine', icon: 'planet-outline', color: '#4F46E5',
      glance: 'Any past day on one page',
      open: () => router.push('/time-machine'),
      action: { label: 'Surprise me', icon: 'shuffle-outline', run: () => router.push({ pathname: '/time-machine', params: { random: '1' } }) },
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
