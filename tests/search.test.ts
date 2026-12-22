import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatRows, fold, markParts, queryWords, scoreFields, searchAll, type SearchData } from '../src/lib/search.ts';

const T = Date.UTC(2026, 11, 16, 9);
const base = (over: Partial<SearchData> = {}): SearchData => ({
  today: '2026-12-16', areas: [{ id: 'area-money', name: 'Money', color: '#F59E0B', score: 5, order: 0, updatedAt: 0 }],
  tasks: [], goals: [], habits: [], notes: [], reads: [], people: [], entries: [], sparks: [], spends: [], bills: [], pots: [], wants: [], blocks: [],
  categories: [{ id: 'food', name: 'Food & drink' }], currency: 'IDR', ...over,
});
const task = (id: string, title: string, extra: object = {}) => ({ id, title, priority: 2 as const, done: false, createdAt: T, updatedAt: T, ...extra });

test('search: words in any order, accents and capitals ignored, bold marks on the original letters', () => {
  assert.deepEqual(queryWords('  Café,  RENT  café '), ['cafe', 'rent']);
  assert.equal(fold('Café').text, 'cafe');
  const m = scoreFields(['cafe'], 'Lunch at Café Nero');
  assert.ok(m);
  assert.deepEqual(m!.marks, [[9, 13]]);
  assert.deepEqual(markParts('Lunch at Café Nero', m!.marks).map((p) => p.bold ? `[${p.text}]` : p.text).join(''), 'Lunch at [Café] Nero');
  assert.equal(scoreFields(['cafe', 'zebra'], 'Lunch at Café Nero'), null); // every word must be there
  assert.ok(scoreFields(['nero', 'lunch'], 'Lunch at Café Nero')); // any order
  // A word that starts the title beats one inside it, which beats one in the notes.
  const start = scoreFields(['rent'], 'Rent for January')!.score;
  const inside = scoreFields(['rent'], 'Pay the rent')!.score;
  const notes = scoreFields(['rent'], 'Call landlord', ['about the rent'])!.score;
  assert.ok(start > inside && inside > notes);
  // One letter only matches the start of a word.
  assert.equal(scoreFields(['a'], 'Call'), null);
  assert.ok(scoreFields(['c'], 'Call'));
});

test('search: finds tasks, notes (with a snippet from the body), people, spends by amount, and pages', () => {
  const d = base({
    tasks: [task('t1', 'Pay rent', { due: '2026-12-18' }), task('t2', 'Old rent receipt', { done: true })],
    notes: [{ id: 'n1', text: 'Trip ideas\nMaybe Lisbon in spring, the tram and pastéis', createdAt: T, updatedAt: T, tags: ['travel'] }],
    people: [{ id: 'p1', name: 'Dad', relation: 'Family', log: [], createdAt: T, updatedAt: T }],
    spends: [{ id: 's1', amount: 140000, categoryId: 'food', note: 'Lunch', date: '2026-12-14', createdAt: T, updatedAt: T }],
  });
  const r = searchAll('rent', d, T);
  assert.equal(r.top?.key, 'task:t1'); // open task above the done one
  assert.ok(r.groups.find((g) => g.kind === 'task')?.hits.some((h) => h.key === 'task:t2'));
  assert.deepEqual(r.top?.href, { pathname: '/task', params: { id: 't1' } });

  const lis = searchAll('lisbon', d, T);
  assert.equal(lis.top?.key, 'note:n1');
  assert.equal(lis.top?.title, 'Trip ideas');
  assert.ok(lis.top?.snippet?.text.includes('Lisbon'));
  const [a, b] = lis.top!.snippet!.marks[0];
  assert.equal(lis.top!.snippet!.text.slice(a, b), 'Lisbon');
  assert.equal(searchAll('#travel', d, T).top?.key, 'note:n1');

  assert.equal(searchAll('dad', d, T).top?.key, 'person:p1');
  assert.equal(searchAll('140k', d, T).top?.key, 'spend:s1');
  assert.equal(searchAll('140.000', d, T).top?.key, 'spend:s1');
  assert.equal(searchAll('lunch', d, T).top?.key, 'spend:s1');

  const money = searchAll('money', d, T);
  assert.equal(money.top?.key, 'page:money');
  const settings = searchAll('dark mode', d, T); // other names for a page
  assert.equal(settings.top?.key, 'page:settings');
  assert.equal(settings.top?.snippet, undefined);
  assert.equal(searchAll('today', d, T).top?.tab, true);
  assert.equal(searchAll('zzzz', d, T).top, undefined);
});

test('search: extras act on what was typed; empty search suggests; arrow-key order', () => {
  const d = base({ tasks: [task('t1', 'Pay rent'), task('t2', 'Rent a car'), task('t3', 'Rent skis'), task('t4', 'Rent bikes'), task('t5', 'Rent tent'), task('t6', 'Rent boat')] });
  const r = searchAll('rent', d, T);
  assert.deepEqual(r.extra.map((x) => x.key), ['x:task', 'x:capture', 'x:buddy']);
  assert.deepEqual(r.extra[0].href, { pathname: '/task', params: { title: 'rent' } });
  assert.deepEqual(r.extra[2].href, { pathname: '/buddy', params: { q: 'rent' } });
  const tasks = r.groups.find((g) => g.kind === 'task')!;
  assert.equal(tasks.total, 5);
  const taskRows = (open?: Set<'task'>) => flatRows(r, open).filter((h) => h.kind === 'task').length;
  assert.equal(taskRows(), 1 + 4); // the top hit + 4 shown, then "Show 1 more"
  assert.equal(taskRows(new Set(['task'])), 1 + 5);
  assert.deepEqual(flatRows(r).slice(-3).map((h) => h.key), ['x:task', 'x:capture', 'x:buddy']);

  const empty = searchAll('  ', d, T);
  assert.equal(empty.top, undefined);
  assert.equal(empty.extra.length, 0);
  assert.equal(empty.groups[0].label, 'Quick actions');
  assert.ok(empty.groups[1].hits.length > 0); // recently changed
  // The keyboard shortcuts page only on the website.
  assert.equal(searchAll('keyboard', d, T).top, undefined);
  assert.equal(searchAll('keyboard', { ...d, web: true }, T).top?.key, 'page:shortcuts');
});

test('search: finds drift items and the Drift page (v1.36.0)', () => {
  const d = base({ drift: [{ id: 'hc', name: 'Haircut', everyDays: 42, log: ['2026-11-01'], createdAt: T, updatedAt: T }] });
  const r = searchAll('hair', d, T);
  assert.equal(r.top?.key, 'drift:hc');
  assert.deepEqual(r.top?.href, { pathname: '/drift-item', params: { id: 'hc' } });
  assert.match(r.top?.sub ?? '', /6 weeks ago/);
  assert.ok([searchAll('drift', d, T).top, ...searchAll('drift', d, T).groups.flatMap((g) => g.hits)].some((h) => h?.key.endsWith('drift') && h.kind === 'page'));
});

test('search: finds renewal things and the Renewals page (v1.38.0)', () => {
  const d = base({ assets: [{ id: 'car', name: 'Yaris Cross', kind: 'vehicle', notes: 'policy 4455', dates: [{ id: 'ins', label: 'Insurance', due: '2027-01-10', everyMonths: 12, warnDays: null, log: [] }], createdAt: T, updatedAt: T }] });
  const r = searchAll('yaris', d, T);
  assert.equal(r.top?.key, 'asset:car');
  assert.deepEqual(r.top?.href, { pathname: '/asset', params: { id: 'car' } });
  assert.ok([searchAll('insurance', d, T).top, ...searchAll('insurance', d, T).groups.flatMap((g) => g.hits)].some((h) => h?.key === 'asset:car'));
  assert.ok([searchAll('passport', d, T).top, ...searchAll('passport', d, T).groups.flatMap((g) => g.hits)].some((h) => h?.key.endsWith('renewals') && h.kind === 'page'));
});

test('search: finds decisions and the Decisions page (v1.39.0)', () => {
  const d = base({ decisions: [{ id: 'gym', title: 'Switch to the gym near work', why: 'closer to the office', date: '2026-09-01', reviewOn: '2026-12-01', review: null, createdAt: T, updatedAt: T }] });
  const all = (q: string) => { const r = searchAll(q, d, T); return [r.top, ...r.groups.flatMap((g) => g.hits)]; };
  assert.equal(searchAll('gym', d, T).top?.key, 'decision:gym');
  assert.deepEqual(searchAll('gym', d, T).top?.href, { pathname: '/decision', params: { id: 'gym' } });
  assert.ok(all('office').some((h) => h?.key === 'decision:gym'));
  assert.ok(all('decision journal').some((h) => h?.key.endsWith('decisions') && h.kind === 'page'));
});
