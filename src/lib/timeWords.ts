// Clock times in plain words (v1.44.0), for tasks that remind you: "at 3pm", "15:30", "at 9", "in 20 minutes", "jam 3 sore".
// Pure, so Node can test it. Times are minutes after midnight here and "HH:MM" on a task.
import { addDays, pad } from './dates.ts';

/** "9", "9:30", "0930", "9.30", "9am", "2pm", "2:15pm", "14h", "14:30", "noon" → minutes, or null. */
export function parseTime(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (s === 'noon') return 12 * 60;
  if (s === 'midnight') return 0;
  const m = s.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?h?(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap === 'p' && h !== 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
  }
  if (h > 23) return null;
  return h * 60 + min;
}

/** 930 → "15:30" */
export const toClock = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
/** "15:30" → 930; null for anything else (so a broken record never schedules anything). */
export function clockMinutes(t: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
/** A time from a person or a model ("3pm", "15:00", "9.30") as "HH:MM", or null. */
export function cleanClock(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const min = parseTime(v);
  return min === null ? null : toClock(min);
}

export interface TimeHit {
  /** Minutes after midnight */
  min: number;
  /** "in 3 hours": days it runs past midnight; null for a clock time */
  days: number | null;
  /** "at 5": no am / pm said, so it may be moved to the afternoon when the morning one has gone */
  loose: boolean;
  /** Where it was written, to take it out of a title */
  from: number;
  to: number;
}

const DAYPART_PM = /\b(tonight|this evening|this afternoon|in the (?:evening|afternoon)|evening|afternoon|dinner|sore|malam)\b/i;
const DAYPART_AM = /\b(this morning|in the morning|morning|breakfast|pagi)\b/i;
const END = String.raw`(?=\s|$|[,;!?]|\.(?:\s|$))`;
const LEAD = String.raw`(?:^|\s)(?:(?:at|by|@)\s*)?`;

const RELATIVE = new RegExp(String.raw`(?:^|\s)in\s+(?:about\s+)?(half an|an?|\d{1,3}(?:[.,]\d)?)\s*(hours?|hrs?|h|minutes?|mins?)${END}`, 'gi');
const CLOCKS = [
  // 3pm, 3:30 pm, 3.30pm, and "3 p.m." as speech-to-text writes it
  new RegExp(String.raw`${LEAD}(\d{1,2}(?:[:.]\d{2})?\s?(?:[ap]m|[ap]\.m\.?))${END}`, 'gi'),
  // 15:30, 9:05
  new RegExp(String.raw`${LEAD}(\d{1,2}:\d{2})${END}`, 'gi'),
  new RegExp(String.raw`${LEAD}(noon|midnight)${END}`, 'gi'),
];
// "jam 3 sore", "pukul 15.30": only with minutes or a part of the day, so "buy jam 2 jars" stays a title
const JAM = new RegExp(String.raw`(?:^|\s)(?:jam|pukul)\s+(\d{1,2})(?:[:.](\d{2}))?(?:\s+(pagi|siang|sore|malam))?${END}`, 'gi');
// "at 5": only at the end, or before a day, a tag, "with" or "to call…", so "look at 3 flats" stays a title
const BARE = /(?:^|\s)(?:at|@)\s*(\d{1,2})(?=\s*(?:$|[,;!?#]|\.(?:\s|$)|o'?clock\b|(?:sharp|today|tonight|tomorrow|tmrw?|on|next|with|in the|this|every|each|setiap|tiap|to\s+[a-z]+|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b))/gi;
/** "9-11am", "3pm to 4pm": a stretch of time, which belongs in a time block, not a reminder. */
const RANGE = /\d{1,2}(?:[:.]\d{2})?\s?(?:[ap]\.?m\.?)?\s?(?:-|–|to|until|till)\s?\d{1,2}(?::\d{2}\s?(?:[ap]m)?|\s?[ap]m)\b/i;

const span = (m: RegExpMatchArray) => { const at = m.index ?? 0; const lead = /^\s/.test(m[0]) ? 1 : 0; return { from: at + lead, to: at + m[0].length }; };

/**
 * The one time a line names, or null when there's none, more than one ("9am and 9pm"), or a range. `now` (minutes after
 * midnight) is needed for "in 20 minutes"; without it those are left alone.
 */
export function findTime(text: string, now?: number): TimeHit | null {
  if (RANGE.test(text)) return null;
  const hits: TimeHit[] = [];
  if (now !== undefined) {
    for (const m of text.matchAll(RELATIVE)) {
      const n = /half/i.test(m[1]) ? 0.5 : /^an?$/i.test(m[1]) ? 1 : Number(m[1].replace(',', '.'));
      const add = Math.round(/^h/i.test(m[2]) ? n * 60 : n);
      if (add < 1) continue;
      const total = now + add;
      hits.push({ min: total % 1440, days: Math.floor(total / 1440), loose: false, ...span(m) });
    }
  }
  for (const re of CLOCKS) {
    for (const m of text.matchAll(re)) {
      const min = parseTime(m[1].replace(/([ap])\.m\.?$/i, '$1m'));
      if (min !== null) hits.push({ min, days: null, loose: false, ...span(m) });
    }
  }
  for (const m of text.matchAll(JAM)) {
    if (!m[2] && !m[3]) continue;
    let h = Number(m[1]);
    const mm = m[2] ? Number(m[2]) : 0;
    const part = m[3]?.toLowerCase();
    if (part === 'malam' && h === 12) h = 0;
    else if ((part === 'sore' || part === 'malam') && h < 12) h += 12;
    else if (part === 'siang' && h < 6) h += 12;
    if (h < 24 && mm < 60) hits.push({ min: h * 60 + mm, days: null, loose: false, ...span(m) });
  }
  for (const m of text.matchAll(BARE)) {
    let h = Number(m[1]);
    if (h > 23) continue;
    const at = span(m);
    const tail = /^\s*(?:o'?clock|sharp)/i.exec(text.slice(at.to));
    if (tail) at.to += tail[0].length;
    let loose = false;
    if (h >= 1 && h < 12) {
      if (DAYPART_AM.test(text)) { /* as said */ }
      else if (DAYPART_PM.test(text) || h < 7) h += 12;
      else loose = true;
    }
    hits.push({ min: h * 60, days: null, loose, ...at });
  }
  // "jam 15:30" reads as one time, not two: the longer of two that overlap stands.
  const one = hits.filter((h) => !hits.some((o) => o !== h && o.from < h.to && h.from < o.to && (o.to - o.from > h.to - h.from)));
  return one.length === 1 ? one[0] : null;
}

/** The line without the time in it. */
export const withoutTime = (text: string, hit: TimeHit) => `${text.slice(0, hit.from)} ${text.slice(hit.to)}`.replace(/\s+/g, ' ').trim();

/**
 * A time and the day it belongs to. No day said: today, or tomorrow once that time has gone. "At 9" with 9:00 already gone
 * today means 21:00. A day they named stands, even if the time has passed.
 */
export function settleTime(hit: Pick<TimeHit, 'min' | 'days' | 'loose'>, day: string | null, today: string, now?: number): { due: string; time: string } {
  if (hit.days !== null) return { due: addDays(today, hit.days), time: toClock(hit.min) };
  const gone = now !== undefined && hit.min <= now;
  if ((!day || day === today) && gone) {
    if (hit.loose && hit.min + 720 > now! && hit.min + 720 < 1440) return { due: today, time: toClock(hit.min + 720) };
    if (!day) return { due: addDays(today, 1), time: toClock(hit.min) };
  }
  return { due: day ?? today, time: toClock(hit.min) };
}

/** "Remind me to…" (and "ingatkan saya…"): what they want to be buzzed about, even with no time said. */
export const REMIND_ME = /\b(?:remind me|reminder to|ingatkan|ingetin)\b/i;
/** The words "remind me to" off the front of a title. */
export function withoutRemindMe(title: string): string {
  const s = title.replace(/^\s*(?:please\s+|pls\s+)?(?:set (?:a )?reminder|remind me|ingatkan(?: saya| aku)?|ingetin(?: gue| gw| aku)?)\b\s*(?:(?:to|about|that|for|untuk|buat)\b\s*)?/i, '');
  return s && s !== title ? s[0].toUpperCase() + s.slice(1) : title;
}

/** "Today 15:00": a day label with the time, when there is one. Left off once it's late (the day says enough). */
export const withClock = (label: string, time: string | null | undefined, late = false) => (time && !late ? `${label} ${time}` : label);
