// Money weather (v1.53.0): the money free to spend, day by day until payday: bills on their days, ordinary spending every
// day. Sunny, cloudy (less than a week's spending left at some point) or storm (runs out). The same starting sums as
// "Can I afford this?" (afford.ts), no AI, nothing sent anywhere. Pure, so Node can test it.
import { moneyPosition } from './afford.ts';
import { addDays, daysBetween, fmtDay } from './dates.ts';
import { nextDue, type MoneyData } from './money.ts';

export type Sky = 'sunny' | 'cloudy' | 'storm' | 'unknown';

export interface WeatherDay { date: string; balance: number; bills: { name: string; amount: number }[] }

export interface Weather {
  sky: Sky;
  /** Free to spend today: accounts, less card, what's owed and pockets */
  start: number;
  asOf: string | null;
  /** Today first, then each day up to the end */
  days: WeatherDay[];
  /** The last day counted: the day before payday, or 30 days on */
  until: string;
  payday: string | null;
  /** The lowest point, and the first day under a week's spending or under nothing */
  low: { date: string; balance: number };
  tight: string | null;
  /** Ordinary spending a day; 0 = not enough logged to guess */
  perDay: number;
  /** What can be spent a day, after bills, to reach the end */
  safePerDay: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function moneyWeather(d: MoneyData, today: string, facts: string[] = []): Weather {
  const p = moneyPosition(d, today, facts);
  // Payday's own money isn't counted on: the question is whether this lasts until it.
  const until = p.payday ? addDays(p.payday, -1) : addDays(today, 30);
  const due = new Map<string, { name: string; amount: number }[]>();
  let billTotal = 0;
  for (const b of d.bills) {
    if (b.deleted) continue;
    for (let day = b.due, i = 0; day <= until && i < 60; day = nextDue(day, b.every, b.day), i++) {
      // Overdue ones still have to be paid: count them today.
      const on = day < today ? today : day;
      due.set(on, [...(due.get(on) ?? []), { name: b.name, amount: b.amount }]);
      billTotal += b.amount;
    }
  }
  const start = round(p.have - p.card - p.owe - p.pockets);
  const days: WeatherDay[] = [];
  let balance = start;
  const span = Math.max(0, daysBetween(today, until));
  for (let i = 0; i <= span; i++) {
    const date = addDays(today, i);
    const bills = due.get(date) ?? [];
    // Today's ordinary spending is taken as already logged.
    balance = round(balance - bills.reduce((a, b) => a + b.amount, 0) - (i ? p.day : 0));
    days.push({ date, balance, bills });
  }
  const low = days.reduce((a, x) => (x.balance < a.balance ? x : a), days[0]);
  const cushion = p.day * 7;
  const short = days.find((x) => x.balance < 0);
  const thin = days.find((x) => x.balance < cushion);
  const sky: Sky = !p.asOf ? 'unknown' : short ? 'storm' : thin ? 'cloudy' : 'sunny';
  return {
    sky, start, asOf: p.asOf, days, until, payday: p.payday,
    low: { date: low.date, balance: low.balance },
    tight: (short ?? thin)?.date ?? null,
    perDay: Math.round(p.day),
    safePerDay: span ? Math.max(0, Math.floor((start - billTotal) / span)) : Math.max(0, start - billTotal),
  };
}

export const SKY_ICON: Record<Sky, string> = { sunny: 'sunny', cloudy: 'partly-sunny', storm: 'thunderstorm', unknown: 'help-circle' };
export const SKY_NAME: Record<Sky, string> = { sunny: 'Sunny', cloudy: 'Cloudy', storm: 'Storm', unknown: 'No forecast yet' };

const goal = (w: Weather) => (w.payday ? `payday (${fmtDay(w.payday)})` : fmtDay(w.until));

/** The forecast in one sentence. */
export function weatherHeadline(w: Weather, f: (n: number) => string): string {
  const end = w.days[w.days.length - 1].balance;
  switch (w.sky) {
    case 'sunny': return `Clear skies: you reach ${goal(w)} with about ${f(end)} to spare.`;
    case 'cloudy': return `Cloudy: it gets tight around ${fmtDay(w.tight!)}, with about ${f(w.low.balance)} at the lowest.`;
    case 'storm': return `Storm: at this pace you run short on ${fmtDay(w.tight!)}.`;
    case 'unknown': return 'I can’t forecast yet: I don’t know what’s in your accounts.';
  }
}

export function weatherTip(w: Weather, f: (n: number) => string): string {
  if (w.sky === 'unknown') return 'Do a Monthly check-in (Money → Actions) with what each account holds.';
  const tips = [`Spend under ${f(w.safePerDay)} a day${w.perDay ? ` (you average ${f(w.perDay)})` : ''} to stay dry till ${goal(w)}.`];
  if (!w.perDay) tips.push('Log spending for a week and the forecast will count your everyday costs too; for now it only counts bills.');
  if (!w.payday) tips.push('Tell Buddy “remember I’m paid on the 25th” and it forecasts to payday.');
  return tips.join(' ');
}

const ASK = /^\s*(?:(?:hey|ok|okay|so|and)[,!]?\s+)*(?:buddy[,:!]?\s*)?(?:(?:what(?:['’]?s| is) )?(?:my |the )?money (?:weather|forecast)|(?:will|can|do) (?:i|we) (?:make it|last|survive)(?: (?:un)?til+| to) (?:pay ?day|my (?:next )?(?:salary|pay(?:check)?)|the end of (?:the )?month)|(?:cuaca|ramalan) (?:uang|duit|keuangan)|(?:aman|cukup)(?: (?:gak|ga|nggak))? (?:sampai|sampe) gajian(?: (?:gak|ga|nggak))?)\s*[.?!]*\s*$/i;

/** "Will I make it to payday?", when that is the whole message. */
export const weatherAsk = (text: string): boolean => ASK.test(text);
