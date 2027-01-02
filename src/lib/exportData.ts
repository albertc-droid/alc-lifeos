// "Download my stuff" (v1.61.0): a readable page anyone can open, and a full backup file. Uploaded files and photos aren't
// inside either one (the page lists their names). Pure, so Node can test it.
import { fmtMoney } from './money.ts';
import { letterState } from './letters.ts';
import type { Coll, Entities } from './types.ts';

export type Tables = { [K in Coll]?: Record<string, Entities[K]> };

const live = <K extends Coll>(t: Tables, c: K): Entities[K][] => Object.values((t[c] ?? {}) as Record<string, Entities[K]>).filter((x) => !x.deleted);

export function backupJson(t: Tables, colls: readonly Coll[], exportedAt: string): string {
  const data = Object.fromEntries(colls.map((c) => [c, live(t, c)]));
  return JSON.stringify({ app: 'Buddy: a LifeOS', exportedAt, ...data }, null, 2);
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Lines joined with " · ", empty ones left out. */
const join = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(' · ');

/** One readable HTML page: every record in plain words, newest first. */
export function readableHtml(t: Tables, today: string): string {
  const money = live(t, 'money')[0];
  const f = (n: number) => fmtMoney(n, money?.currency);
  const cat = (id?: string | null) => money?.categories?.find((c) => c.id === id)?.name ?? id ?? '';
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const newest = <T,>(xs: T[], key: (x: T) => string) => [...xs].sort((a, b) => key(b).localeCompare(key(a)));
  const sections: [string, string[]][] = [
    ['Why', live(t, 'telos').flatMap((x) => (['mission', 'goals', 'problems', 'strategies', 'challenges', 'beliefs', 'wisdom'] as const).filter((k) => x[k]).map((k) => `${k.toUpperCase()}: ${x[k]}`))],
    ['Life areas', live(t, 'areas').map((x) => `${x.name}: ${x.score}/10, aiming for ${x.target ?? 8}`)],
    ['Goals', live(t, 'goals').map((x) => join(x.title, x.status, x.why, x.milestones.map((m) => `${m.done ? '☑' : '☐'} ${m.title}`).join(', ')))],
    ['Tasks', newest(live(t, 'tasks'), (x) => x.doneAt ?? x.due ?? '').map((x) => join(`${x.done ? '☑' : '☐'} ${x.title}`, x.due, x.waitingOn && `waiting on ${x.waitingOn}`, x.promisedTo && `promised ${x.promisedTo}`, x.notes, x.items?.map((i) => `${i.done ? '☑' : '☐'} ${i.title}`).join(', ')))],
    ['Habits', live(t, 'habits').map((x) => `${x.name}: done on ${Object.keys(x.log).sort().reverse().join(', ') || 'no days yet'}`)],
    ['Journal', newest(live(t, 'entries'), (x) => x.date).map((x) => join(x.date, x.title, x.body, x.answers?.filter((a) => a.a.trim()).map((a) => `${a.q} ${a.a}`).join(' / '), x.feelings?.join(', ')))],
    ['Daily check-ins', newest(live(t, 'journal'), (x) => x.date).map((x) => join(x.date, x.mood ? `mood ${x.mood}/5` : '', x.energy ? `energy ${x.energy}/5` : '', x.win, x.grateful, x.notes)).filter((l) => l.includes('·'))],
    ['Weekly reviews', newest(live(t, 'reviews'), (x) => x.week).map((x) => join(x.week, x.wins, x.friction, x.focus))],
    ['Notes', newest(live(t, 'notes').map((x) => ({ ...x, on: day(x.createdAt) })), (x) => x.on).map((x) => `${x.on}\n${x.text}`)],
    ['Reading list', live(t, 'reads').map((x) => join(x.title, x.by, x.status, x.takeaway, x.highlights.map((h) => `“${h.text}”`).join(' ')))],
    ['People', live(t, 'people').map((x) => join(x.name, x.relation, x.job, x.contact, x.birthday && `birthday ${x.birthday}`, x.notes, x.met, x.lives, x.family, x.likes, x.dislikes, x.gifts,
      x.jots?.map((j) => join(j.date, j.text)).join(' / '), x.log?.map((c) => join(c.date, c.kind, c.note)).join(' / ')))],
    ['Spending', newest(live(t, 'spends'), (x) => x.date).map((x) => join(x.date, f(x.amount), cat(x.categoryId), x.note))],
    ['Money in', newest(live(t, 'incomes'), (x) => x.date).map((x) => join(x.date, f(x.amount), x.note))],
    ['Bills', live(t, 'bills').map((x) => join(x.name, f(x.amount), `every ${x.every}`, `next ${x.due}`))],
    ['Savings pots', live(t, 'pots').map((x) => join(x.name, `saved ${f(x.log.reduce((n, l) => n + l.amount, 0))}`, x.target ? `target ${f(x.target)}` : ''))],
    ['Wait list', live(t, 'wants').map((x) => join(x.name, x.price ? f(x.price) : '', x.decision ?? 'waiting'))],
    ['Net worth by month', newest(live(t, 'worth'), (x) => x.month).map((x) => join(x.month, ...Object.entries(x.values).map(([id, v]) => `${money?.accounts?.find((a) => a.id === id)?.name ?? id}: ${f(v)}`)))],
    ['Trips', live(t, 'trips').map((x) => join(x.name, `${x.from} to ${x.to}`, x.budget ? `budget ${f(x.budget)}` : '', x.notes))],
    ['Experiments', newest(live(t, 'experiments'), (x) => x.start).map((x) => join(x.name, `${x.start}, ${x.days} days`, `stuck to it ${Object.values(x.checks ?? {}).filter((v) => v === 'yes').length} of ${Object.keys(x.checks ?? {}).length} days`, x.verdict && `verdict: ${x.verdict.pick}`))],
    ['Routines', live(t, 'prefs').filter((x) => x.routine).map((x) => join(x.routine!.name, x.routine!.steps.map((s) => `${s.title}${s.mins ? ` (${s.mins} min)` : ''}`).join(', '), `done ${Object.keys(x.routine!.log ?? {}).length} times`))],
    ['Field missions done', live(t, 'prefs').filter((x) => x.mission?.state === 'done').map((x) => join(x.mission!.doneOn, x.mission!.name, x.mission!.brief))],
    ['Cost per use', live(t, 'gear').map((x) => join(x.name, `${f(x.price)}${x.every ? ` every ${x.every}` : ''}`, `since ${x.since}`, `${Object.values(x.log ?? {}).reduce((n, v) => n + v, 0)} uses logged`))],
    ['Decisions', newest(live(t, 'decisions'), (x) => x.date).map((x) => join(x.date, x.title, x.why, x.expect, x.review && `turned out ${x.review.outcome.replace('_', ' ')} ${x.review.note ?? ''}`))],
    ['Drift', live(t, 'drift').map((x) => `${x.name}: ${x.log.join(', ') || 'never'}`)],
    ['Renewals', live(t, 'assets').map((x) => join(x.name, x.dates.map((r) => `${r.label} ${r.due}`.trim()).join(', '), x.notes))],
    ['Week plans', newest(live(t, 'plans'), (x) => x.week).map((x) => join(x.week, x.outcomes.map((o) => `${o.done ? '☑' : '☐'} ${o.title}`).join(', '), x.lookback))],
    ['Sparks', live(t, 'sparks').map((x) => x.text)],
    ['Things that bugged me', newest(live(t, 'friction'), (x) => x.date).map((x) => join(x.date, x.text))],
    ['What Buddy knows about me', live(t, 'facts').map((x) => `${x.text}${x.private ? ' (private)' : ''}`)],
    ['Letters to future me', live(t, 'letters').map((x) => (letterState(x, today) === 'sealed' ? `Written ${x.writtenOn}, sealed until ${x.openOn}` : join(`Written ${x.writtenOn}`, x.text)))],
    ['Files (names only)', live(t, 'files').filter((x) => x.kind === 'file').map((x) => x.name)],
  ];
  const body = sections.filter(([, lines]) => lines.length)
    .map(([title, lines]) => `<h2>${esc(title)} <small>${lines.length}</small></h2>\n<ul>\n${lines.map((l) => `<li>${esc(l)}</li>`).join('\n')}\n</ul>`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>My Buddy, ${esc(today)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f1e1c;background:#fff}h2{margin-top:2rem;border-bottom:1px solid #ddd}small{color:#888;font-weight:400}li{margin:.4rem 0;white-space:pre-wrap}@media(prefers-color-scheme:dark){body{background:#191919;color:#eee}}</style>
</head><body>
<h1>My Buddy</h1>
<p>Saved on ${esc(today)}. Keep it somewhere private: it isn’t locked.</p>
${body || '<p>Nothing to show yet.</p>'}
</body></html>
`;
}
