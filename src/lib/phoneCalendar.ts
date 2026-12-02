// The phone's own calendar (v1.19.0). This is the website's version: there is no phone calendar in a browser.
// The phones use phoneCalendar.native.ts (Metro picks it by platform), which reads events with expo-calendar.
import type { DayItem } from './time';

export interface PhoneCalendar { id: string; title: string; color?: string }

export const calendarSupported = false;
export async function calendarAccess(_ask: boolean): Promise<boolean> { return false; }
export async function listCalendars(): Promise<PhoneCalendar[]> { return []; }
export async function eventsOn(_date: string, _ids: string[] | null): Promise<DayItem[]> { return []; }
