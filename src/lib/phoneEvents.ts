// Today's (or any day's) events from the phone calendar, cached in memory (never stored or synced).
// Refreshed when a day is shown, when the app comes back to the front, and every 5 minutes while it's open.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { calendarSupported, eventsOn } from './phoneCalendar';
import { useStore } from './store';
import type { DayItem } from './time';

interface Cache { byDate: Record<string, DayItem[]>; at: Record<string, number> }
export const usePhoneCache = create<Cache>(() => ({ byDate: {}, at: {} }));

const on = () => calendarSupported && !!useStore.getState().settings.calendarOn;

export async function refreshEvents(date: string, force = false) {
  if (!on()) { if (usePhoneCache.getState().byDate[date]?.length) usePhoneCache.setState((s) => ({ byDate: { ...s.byDate, [date]: [] } })); return; }
  const last = usePhoneCache.getState().at[date] ?? 0;
  if (!force && Date.now() - last < 60_000) return;
  usePhoneCache.setState((s) => ({ at: { ...s.at, [date]: Date.now() } }));
  const list = await eventsOn(date, useStore.getState().settings.calendarIds ?? null);
  usePhoneCache.setState((s) => ({ byDate: { ...s.byDate, [date]: list } }));
}

const EMPTY: DayItem[] = [];
/** The phone's events for a day: timed ones for the timeline, all-day ones as chips. Empty on the website. */
export function usePhoneEvents(date: string): { timed: DayItem[]; allDay: DayItem[] } {
  const enabled = useStore((s) => !!s.settings.calendarOn && calendarSupported);
  const ids = useStore((s) => s.settings.calendarIds);
  const list = usePhoneCache((s) => s.byDate[date]) ?? EMPTY;
  useEffect(() => {
    if (!enabled) return;
    void refreshEvents(date, true);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void refreshEvents(date); });
    const timer = setInterval(() => void refreshEvents(date), 5 * 60_000);
    return () => { sub.remove(); clearInterval(timer); };
  }, [enabled, date, ids]);
  if (!enabled) return { timed: EMPTY, allDay: EMPTY };
  return { timed: list.filter((e) => e.mins > 0), allDay: list.filter((e) => e.mins === 0) };
}
