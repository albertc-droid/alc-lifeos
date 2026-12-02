// The phone's own calendar (v1.19.0, iPhone and Android app): read-only. Events stay on the phone: they are shown on the
// day plan and told to Buddy on this device, never synced. Uses expo-calendar's current API (SDK 58).
import * as Calendar from 'expo-calendar';
import { minuteOf, type DayItem } from './time';
import { toDate } from './dates';

export interface PhoneCalendar { id: string; title: string; color?: string }

export const calendarSupported = true;

/** Is reading the calendar allowed? `ask` shows the system prompt if it hasn't been answered yet. */
export async function calendarAccess(ask: boolean): Promise<boolean> {
  try {
    const now = await Calendar.getCalendarPermissions();
    if (now.granted) return true;
    if (!ask || !now.canAskAgain) return false;
    return (await Calendar.requestCalendarPermissions()).granted;
  } catch {
    return false;
  }
}

export async function listCalendars(): Promise<PhoneCalendar[]> {
  try {
    const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    return cals.map((c) => ({ id: c.id, title: c.title, color: c.color })).sort((a, b) => a.title.localeCompare(b.title));
  } catch {
    return [];
  }
}

/** One day's events as timeline items (clipped to the day). All-day events come first with start 0 and mins 0. */
export async function eventsOn(date: string, ids: string[] | null): Promise<DayItem[]> {
  try {
    const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    const use = cals.filter((c) => !ids || ids.includes(c.id));
    if (!use.length) return [];
    const dayStart = toDate(date); dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
    const color = new Map(use.map((c) => [c.id, c.color]));
    const events = await Calendar.listEvents(use, dayStart, dayEnd);
    return events.map((e) => {
      const s = new Date(e.startDate);
      const en = new Date(e.endDate);
      const start = s <= dayStart ? 0 : minuteOf(s);
      const end = en >= dayEnd ? 1440 : minuteOf(en);
      return {
        id: `ev-${e.id}-${e.instanceId ?? ''}-${start}`, title: e.title || 'Busy', kind: 'event' as const, color: color.get(e.calendarId),
        start: e.allDay ? 0 : start, mins: e.allDay ? 0 : Math.max(15, end - start),
      };
    });
  } catch {
    return [];
  }
}
