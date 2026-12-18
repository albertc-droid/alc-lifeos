import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUDDY_SYSTEM, BUDDY_TOOLS, buddyContext, buddyTools, openAiTools, parseAction, parseOpenAiReply, starters, stripIds, toApiMessages, type BuddyData, type ChatMsg } from '../src/lib/buddy.ts';

const today = '2026-11-30'; // a Monday
const areas = [
  { id: 'area-health', name: 'Health & body', color: '#22C55E', score: 4, target: 8, order: 0, updatedAt: 1 },
  { id: 'area-money', name: 'Money', color: '#F59E0B', score: 3, target: 9, order: 1, updatedAt: 1 },
];
const data = (over: Partial<BuddyData> = {}): BuddyData => ({
  areas,
  tasks: [
    { id: 'rent', title: 'Pay rent', due: '2026-11-28', areaId: 'area-money', priority: 1, done: false, createdAt: 1, updatedAt: 1 },
    { id: 'gym', title: 'Book gym class', due: '2026-12-03', areaId: 'area-health', priority: 2, done: false, createdAt: 2, updatedAt: 1 },
    { id: 'idea', title: 'Read about index funds', priority: 2, done: false, createdAt: 3, updatedAt: 1 },
    { id: 'old', title: 'Old done thing', priority: 2, done: true, doneAt: '2026-11-29', createdAt: 4, updatedAt: 1 },
    { id: 'gone', title: 'Deleted task', priority: 2, done: false, createdAt: 5, updatedAt: 1, deleted: true },
  ],
  goals: [{ id: 'run', title: 'Run a 10k', why: 'Feel strong again', areaId: 'area-health', target: '2027-03-01', status: 'active', createdAt: 1, updatedAt: 1,
    milestones: [{ id: 'm1', title: 'Run 3k', done: true }, { id: 'm2', title: 'Run 5k', done: false }] }],
  habits: [{ id: 'walk', name: 'Walk', log: { '2026-11-29': 1, '2026-11-30': 1 }, order: 0, createdAt: 1, updatedAt: 1 }],
  journal: [
    { id: '2026-11-29', date: '2026-11-29', mood: 4, energy: 3, win: 'Finished the report', notes: 'secret check-in notes', big3: [{ title: 'Ship it', done: true }, { title: '', done: false }, { title: '', done: false }], updatedAt: 1 },
    { id: '2026-11-30', date: '2026-11-30', mood: 2, big3: [{ title: 'Pay rent', done: false }, { title: '', done: false }, { title: '', done: false }], updatedAt: 1 },
  ],
  reviews: [{ id: '2026-11-30', week: '2026-11-30', focus: 'Sleep earlier', updatedAt: 1 }],
  entries: [
    { id: 'e1', date: '2026-11-30', createdAt: 1, kind: 'evening', updatedAt: 1, feelings: ['Calm', 'Tired'], answers: [{ q: 'What did I do well?', a: 'MY PRIVATE WORDS about the day' }] },
    { id: 'e2', date: '2026-11-30', createdAt: 2, kind: 'morning', updatedAt: 1, sleep: 2, focus: ['area-money'] },
  ],
  friction: [{ id: 'f1', text: 'Meetings ran over', date: '2026-11-30', areaId: null, createdAt: 1, updatedAt: 1 }],
  sparks: [{ id: 's1', text: 'Live music', createdAt: 1, updatedAt: 1 }],
  ...over,
});
const now = new Date('2026-11-30T20:15:00');

test('buddy context: tasks, goals, habits, check-ins and patterns, with ids', () => {
  const c = buddyContext(data(), { now, day: today, today, includeEntries: false });
  assert.match(c, /NOW: Monday 30 Nov 2026, 20:15 \(evening\)/);
  assert.match(c, /t:rent Pay rent \(due 2026-11-28, 2d overdue, Money, high priority\)/);
  assert.match(c, /TASKS in the next 14 days \(1\):\n- t:gym Book gym class/);
  assert.match(c, /INBOX, no date \(1\):\n- t:idea/);
  assert.match(c, /Done in the last 7 days: 1 \(Old done thing\)/);
  assert.doesNotMatch(c, /Deleted task/);
  assert.match(c, /g:run Run a 10k \(Health & body, target 2027-03-01, 50%\) why: Feel strong again steps: ✓ Run 3k; ☐ Run 5k/);
  assert.match(c, /h:walk Walk: today done, streak 2/);
  assert.match(c, /BIG THREE today \(2026-11-30\): 1\. Pay rent/);
  assert.match(c, /Sun 29 Nov: mood Good, energy Steady, win "Finished the report"/);
  assert.match(c, /focus: Sleep earlier/);
  assert.match(c, /Meetings ran over/);
  assert.match(c, /feelings this week: Calm 1, Tired 1/);
  assert.match(c, /morning focus this week: Money 1/);
  assert.match(c, /Biggest gaps: Money 3→9; Health & body 4→8/);
});

test('buddy context: journal words only when switched on', () => {
  const off = buddyContext(data(), { now, day: today, today, includeEntries: false });
  assert.doesNotMatch(off, /MY PRIVATE WORDS/);
  assert.doesNotMatch(off, /secret check-in notes/);
  assert.doesNotMatch(off, /JOURNAL ENTRIES/);
  const on = buddyContext(data(), { now, day: today, today, includeEntries: true });
  assert.match(on, /JOURNAL ENTRIES, last 14 days/);
  assert.match(on, /A: MY PRIVATE WORDS about the day/);
  assert.match(on, /secret check-in notes/);
  assert.match(on, /Morning \[Light sleep, focus Money\]/);
});

test('buddy context: before 4am the journal day is yesterday', () => {
  const c = buddyContext(data(), { now: new Date('2026-12-01T01:30:00'), day: today, today: '2026-12-01', includeEntries: false });
  assert.match(c, /\(night\)\. Today is 2026-12-01\. Before 4am the app still counts this as 2026-11-30\./);
  assert.match(c, /BIG THREE tomorrow \(2026-12-01\)/);
});

const ad = { areas, tasks: data().tasks, goals: data().goals };

test('buddy actions: add_task maps area name, priority, goal, date', () => {
  assert.deepEqual(parseAction('add_task', { title: '  Call  the bank ', due: '2026-12-02', area: 'money', priority: 'high', goal_id: 'g:run' }, ad),
    { kind: 'add_task', title: 'Call the bank', due: '2026-12-02', areaId: 'area-money', priority: 1, goalId: 'run', notes: null });
  assert.deepEqual(parseAction('add_task', { title: 'X', due: 'next tuesday', area: 'Spaceships', goal_id: 'nope' }, ad),
    { kind: 'add_task', title: 'X', due: null, areaId: null, priority: 2, goalId: null, notes: null });
  assert.equal(parseAction('add_task', { title: '   ' }, ad), null);
});

test('buddy actions: task changes need an open task', () => {
  assert.deepEqual(parseAction('complete_task', { task_id: 't:rent' }, ad), { kind: 'complete_task', taskId: 'rent' });
  assert.equal(parseAction('complete_task', { task_id: 'old' }, ad), null); // already done
  assert.equal(parseAction('complete_task', { task_id: 'made-up' }, ad), null);
  assert.deepEqual(parseAction('move_task', { task_id: 'gym', due: '2026-12-05' }, ad), { kind: 'move_task', taskId: 'gym', due: '2026-12-05' });
  assert.deepEqual(parseAction('move_task', { task_id: 'gym', due: 'none' }, ad), { kind: 'move_task', taskId: 'gym', due: null });
  assert.equal(parseAction('move_task', { task_id: 'gym', due: 'soon' }, ad), null);
});

test('buddy actions: goal, habit, big three, journal prompt, unknown tool', () => {
  assert.deepEqual(parseAction('add_goal', { title: 'Save 1k', steps: ['Open account', '', 'Auto-transfer'], target_date: '2027-02-30' }, ad),
    { kind: 'add_goal', title: 'Save 1k', why: null, areaId: null, target: null, steps: ['Open account', 'Auto-transfer'] });
  assert.deepEqual(parseAction('add_habit', { name: 'Stretch', area: 'Health' }, ad), { kind: 'add_habit', name: 'Stretch', areaId: 'area-health' });
  assert.deepEqual(parseAction('set_big_three', { day: 'tomorrow', items: ['A', 'B', 'C', 'D'] }, ad), { kind: 'set_big_three', day: 'tomorrow', items: ['A', 'B', 'C'] });
  assert.equal(parseAction('set_big_three', { day: 'today', items: [] }, ad), null);
  assert.deepEqual(parseAction('start_journal', { prompt: 'What matters?' }, ad), { kind: 'start_journal', prompt: 'What matters?' });
  assert.equal(parseAction('delete_everything', {}, ad), null);
  assert.equal(parseAction('add_task', null, ad), null);
});

test('buddy history: alternating roles, outcomes noted, errors dropped, starts with the user', () => {
  const history: ChatMsg[] = [
    { id: '0', role: 'buddy', text: 'Hello!', at: 0 },
    { id: '1', role: 'user', text: 'Plan my evening', at: 1 },
    { id: '2', role: 'buddy', text: '', at: 2, error: 'offline' },
    { id: '3', role: 'user', text: 'Hello?', at: 3 },
    { id: '4', role: 'buddy', text: 'Try this.', at: 4, actions: [
      { id: 'a', name: 'add_task', input: {}, status: 'done', action: { kind: 'add_task', title: 'Stretch', due: null, areaId: null, priority: 2, goalId: null, notes: null } },
      { id: 'b', name: 'start_journal', input: {}, status: 'skipped', action: { kind: 'start_journal', prompt: 'Why?' } },
    ] },
    { id: '5', role: 'user', text: 'Thanks', at: 5 },
  ];
  const m = toApiMessages(history);
  assert.deepEqual(m.map((x) => x.role), ['user', 'assistant', 'user']);
  assert.equal(m[0].content, 'Plan my evening\n\nHello?');
  assert.match(m[1].content, /^Try this\.\n\[Suggested add_task \{"title":"Stretch"/);
  assert.match(m[1].content, /they tapped Do it, it is done\]/);
  assert.match(m[1].content, /\[Suggested start_journal \{"prompt":"Why\?"\}: they skipped it\]/);
  assert.equal(toApiMessages(history, 1).length, 1);
});

test('buddy local replies: text, tool calls with string or object arguments, think tags dropped', () => {
  const r = parseOpenAiReply({ choices: [{ message: { content: '<think>hmm</think> Sure thing.', tool_calls: [
    { id: 'c1', function: { name: 'add_task', arguments: '{"title":"Call mum"}' } },
    { function: { name: 'start_journal', arguments: { prompt: 'Why now?' } } },
    { function: { name: 'add_habit', arguments: '{oops' } },
  ] } }] });
  assert.equal(r.text, 'Sure thing.');
  assert.deepEqual(r.calls, [
    { id: 'c1', name: 'add_task', input: { title: 'Call mum' } },
    { id: 'call_1', name: 'start_journal', input: { prompt: 'Why now?' } },
    { id: 'call_2', name: 'add_habit', input: {} },
  ]);
  assert.deepEqual(parseOpenAiReply({}), { text: '', calls: [] });
});

test('buddy tools: every tool has an object schema; OpenAI shape mirrors it; starters by time of day', () => {
  for (const t of BUDDY_TOOLS) {
    assert.equal((t.input_schema as { type: string }).type, 'object');
    assert.equal((t.input_schema as { additionalProperties: boolean }).additionalProperties, false);
  }
  assert.equal(openAiTools()[0].function.name, 'add_task');
  assert.equal(starters(9)[0], 'What should I focus on today?');
  assert.equal(starters(21)[1], 'Help me plan tomorrow');
});

test('buddy text: snapshot ids are taken out, ordinary colons stay; prompt asks for human dates', () => {
  const ids = ['mx3h1gb6ctylm6', 'rent', 'run'];
  assert.equal(stripIds('Then do your 20 push-ups (h:mx3h1gb6ctylm6) to start that streak.', ids), 'Then do your 20 push-ups to start that streak.');
  assert.equal(stripIds('Pay rent [t:rent], then t:rent again, and g:run.', ids), 'Pay rent, then again, and.');
  assert.equal(stripIds('Ratio 3:2 at 9:30, h:unknown stays.', ids), 'Ratio 3:2 at 9:30, h:unknown stays.');
  assert.equal(stripIds('First line.\n\nSecond (t:rent) line.', ids), 'First line.\n\nSecond line.');
  assert.match(BUDDY_SYSTEM, /never as YYYY-MM-DD, and never show the ids/);
});

test('buddy: time blocks card and the TIME snapshot', () => {
  assert.deepEqual(parseAction('plan_blocks', { date: '2026-12-01', blocks: [{ title: 'Deep work', start: '09:00', minutes: 90, area: 'Money', focus: true }, { title: 'Nope', start: 'later', minutes: 30 }] }, ad),
    { kind: 'plan_blocks', date: '2026-12-01', blocks: [{ title: 'Deep work', start: 540, mins: 90, areaId: 'area-money', focus: true }] });
  assert.equal(parseAction('plan_blocks', { date: '2026-12-01', blocks: [] }, ad), null);
  assert.equal(parseAction('plan_blocks', { date: 'tomorrow', blocks: [{ title: 'X', start: '9:00', minutes: 30 }] }, ad), null);
  assert.ok(BUDDY_TOOLS.some((t) => t.name === 'plan_blocks'));
  assert.ok(buddyTools(true).length <= 12); // the Edge Functions accept up to 12 tools, look_up included
  const c = buddyContext(data({ time: {
    blocks: [{ id: 'b1', date: today, start: 21 * 60, mins: 30, title: 'Read', createdAt: 1, updatedAt: 1 }],
    focus: [{ id: 'f', date: today, startedAt: 1, planMins: 25, endedAt: 2, mins: 25, areaId: 'area-health', createdAt: 1, updatedAt: 1 }],
    plans: [], events: [{ id: 'e', start: 22 * 60, mins: 60, title: 'Call with Sam', kind: 'event' }],
  } }), { now, day: today, today, includeEntries: false });
  assert.match(c, /TIME & FOCUS/);
  assert.match(c, /21:00–21:30 Read; 22:00–23:00 Call with Sam \(phone calendar\)/);
  assert.match(c, /Focus time this week: 25m in 1 sessions \(today 25m\); by area: Health & body 25m/);
  assert.doesNotMatch(buddyContext(data(), { now, day: today, today, includeEntries: false }), /TIME & FOCUS/);
});

test('buddy actions: second brain (save a note, sort an inbox note, add to the reading list)', () => {
  const withNotes = { ...ad, notes: [{ id: 'n1', filed: false }, { id: 'n2', filed: true }] };
  assert.deepEqual(parseAction('save_note', { text: ' Podcast idea: cities ', area: 'money' }, withNotes), { kind: 'save_note', text: 'Podcast idea: cities', areaId: 'area-money' });
  assert.deepEqual(parseAction('file_note', { note_id: 'n:n1', as: 'task', title: 'Email Sam', due: '2026-12-03', area: 'money' }, withNotes),
    { kind: 'file_note', noteId: 'n1', as: 'task', title: 'Email Sam', areaId: 'area-money', due: '2026-12-03' });
  assert.equal(parseAction('file_note', { note_id: 'n2', as: 'task' }, withNotes), null); // already filed
  assert.equal(parseAction('file_note', { note_id: 'n1', as: 'trash' }, withNotes), null);
  assert.equal((parseAction('file_note', { note_id: 'n1', as: 'note', due: '2026-12-03' }, withNotes) as { due: string | null }).due, null);
  assert.deepEqual(parseAction('add_reading', { title: 'Talk', url: 'https://youtu.be/x' }, withNotes),
    { kind: 'add_reading', title: 'Talk', by: null, readKind: 'video', url: 'https://youtu.be/x', areaId: null });
  assert.equal((parseAction('add_reading', { title: 'Meditations', by: 'Marcus Aurelius', url: 'javascript:alert(1)' }, withNotes) as { url: string | null }).url, null);
  const c = buddyContext({ ...data(), brain: { notes: [{ id: 'n1', text: 'Call the plumber', createdAt: Date.parse('2026-12-01T09:00:00'), updatedAt: 1 }], reads: [] } },
    { now: new Date('2026-12-01T10:00:00'), day: '2026-12-01', today: '2026-12-01', includeEntries: false });
  assert.match(c, /SECOND BRAIN/);
  assert.match(c, /n:n1 "Call the plumber" \(today\)/);
});

test('buddy: which Claude answers, and which local addresses a phone can open', async () => {
  const { brainFor, needsHttps } = await import('../src/lib/buddy.ts');
  assert.equal(brainFor('How did today go, honestly?'), 'everyday');
  assert.equal(brainFor('Help me plan tomorrow'), 'deep');
  assert.equal(brainFor('Can you schedule my afternoon?'), 'deep');
  assert.equal(brainFor('time block the report'), 'deep');
  assert.equal(brainFor('My plant died'), 'everyday'); // whole words only
  assert.equal(needsHttps('http://localhost:1234/v1'), false);
  assert.equal(needsHttps('http://127.0.0.1:11434/v1'), false);
  assert.equal(needsHttps('http://100.101.102.103:1234/v1'), true);
  assert.equal(needsHttps('http://my-pc.tail1234.ts.net/v1'), true);
  assert.equal(needsHttps('https://my-pc.tail1234.ts.net/v1'), false);
});

test('buddy actions: add_goal_or_habit routes to a goal or a habit (one tool since v1.36.0, to stay within 12)', () => {
  assert.deepEqual(parseAction('add_goal_or_habit', { type: 'habit', title: 'Stretch', area: 'Health' }, ad), { kind: 'add_habit', name: 'Stretch', areaId: 'area-health' });
  assert.deepEqual(parseAction('add_goal_or_habit', { type: 'goal', title: 'Save 1k' }, ad),
    { kind: 'add_goal', title: 'Save 1k', why: null, areaId: null, target: null, steps: [] });
  assert.equal(parseAction('add_goal_or_habit', { type: 'habit' }, ad), null);
});

test('buddy actions: log_done matches a drift item, dates it and starts a new one', () => {
  const drift = [{ id: 'hc', name: 'Haircut', everyDays: 42, log: ['2026-11-01'], createdAt: 0, updatedAt: 0 }];
  const d = { ...ad, drift, today: '2026-12-17', said: '' };
  assert.deepEqual(parseAction('log_done', { asked: true, item: 'got a haircut' }, d), { kind: 'log_done', driftId: 'hc', name: 'Haircut', date: '2026-12-17', everyDays: null });
  assert.deepEqual(parseAction('log_done', { asked: true, item: 'd:hc', date: 'yesterday' }, { ...d, said: 'had it cut yesterday' }), { kind: 'log_done', driftId: 'hc', name: 'Haircut', date: '2026-12-16', everyDays: null });
  assert.deepEqual(parseAction('log_done', { asked: true, item: 'AC filter', every_days: 90 }, { ...d, said: 'changed the AC filter on Monday' }),
    { kind: 'log_done', driftId: null, name: 'AC filter', date: '2026-12-14', everyDays: 90 });
  assert.equal(parseAction('log_done', { asked: true, item: '' }, d), null);
  // a date nobody said is dropped in a chat (same as spends, v1.35.9)
  assert.equal((parseAction('log_done', { asked: true, item: 'Haircut', date: '2026-12-16' }, { ...d, said: 'got a haircut' }) as { date: string }).date, '2026-12-17');
  assert.equal((parseAction('log_done', { asked: true, item: 'Haircut', date: '2026-12-16' }, { ...d, said: 'got a haircut yesterday' }) as { date: string }).date, '2026-12-16');
  assert.equal(parseAction('log_done', { asked: true, item: 'Oil change', every_days: 99999 }, d)?.kind, 'log_done');
  assert.equal((parseAction('log_done', { asked: true, item: 'Oil change', every_days: 99999 }, d) as { everyDays: number | null }).everyDays, null);
});

test('buddy actions: log_done keeps renewal dates (v1.38.0), on every brain', () => {
  const rd = (id: string, label: string, due: string, everyMonths: number | null = 12) => ({ id, label, due, everyMonths, warnDays: null, log: [] });
  const assets = [
    { id: 'car', name: 'Yaris Cross', kind: 'vehicle' as const, dates: [rd('ins', 'Insurance', '2027-01-10'), rd('tax', 'Road tax', '2027-08-12')], createdAt: 0, updatedAt: 0 },
    { id: 'pp', name: 'Passport', kind: 'document' as const, dates: [rd('pe', 'Expires', '2029-05-01', null)], createdAt: 0, updatedAt: 0 },
  ];
  const drift = [{ id: 'hc', name: 'Haircut', everyDays: 42, log: ['2026-11-01'], createdAt: 0, updatedAt: 0 }];
  const d = { ...ad, drift, assets, today: '2026-12-18', said: '' };
  // a new thing with its date
  assert.deepEqual(parseAction('log_done', { asked: true, item: 'Home insurance', due: '3 March', every_days: 365 }, { ...d, said: 'home insurance renews 3 March every year' }),
    { kind: 'renewal', assetId: null, dateId: null, thing: 'Home insurance', label: '', assetKind: 'home', due: '2027-03-03', was: null, renewedOn: null, everyMonths: 12 });
  // a known date moved, by name or by r: id
  const moved = parseAction('log_done', { asked: true, item: 'car insurance', due: '2027-02-01' }, { ...d, said: 'my car insurance actually renews 1 Feb' });
  assert.equal(moved?.kind, 'renewal');
  assert.deepEqual([(moved as { dateId: string }).dateId, (moved as { due: string }).due, (moved as { was: string }).was], ['ins', '2027-02-01', '2027-01-10']);
  assert.equal((parseAction('log_done', { asked: true, item: 'r:pe', due: 'May 2036' }, { ...d, said: 'got a new passport, expires May 2036' }) as { renewedOn: string }).renewedOn, '2026-12-18');
  // renewed with no new date: one repeat on from the old date
  assert.deepEqual(parseAction('log_done', { asked: true, item: 'road tax' }, { ...d, said: 'renewed the road tax today' }),
    { kind: 'renewal', assetId: 'car', dateId: 'tax', thing: 'Yaris Cross', label: 'Road tax', assetKind: 'vehicle', due: '2028-08-12', was: '2027-08-12', renewedOn: '2026-12-18', everyMonths: 12 });
  // a date that doesn't repeat can't be renewed without the new date: nothing changes
  assert.equal(parseAction('log_done', { asked: true, item: 'passport' }, { ...d, said: 'renewed my passport' }), null);
  // a model that put the future date in `date` still sets it
  assert.equal((parseAction('log_done', { asked: true, item: 'Gym membership', date: '2027-06-01' }, { ...d, said: 'gym membership renews 1 June' }) as { due: string }).due, '2027-06-01');
  // Drift is unchanged
  assert.equal(parseAction('log_done', { asked: true, item: 'haircut' }, { ...d, said: 'got a haircut' })?.kind, 'log_done');
  assert.equal(parseAction('log_done', { asked: true, item: 'AC filter' }, { ...d, said: 'changed the AC filter' })?.kind, 'log_done');
});

test('buddy context: renewals in the full and the lean snapshot, never their notes', () => {
  const assets = [{ id: 'car', name: 'Yaris Cross', kind: 'vehicle' as const, notes: 'policy 98765', dates: [{ id: 'ins', label: 'Insurance', due: '2026-12-20', everyMonths: 12, warnDays: null, log: [] }], createdAt: 0, updatedAt: 0 }];
  for (const lean of [false, true]) {
    const c = buddyContext(data({ assets }), { now, day: today, today, includeEntries: false, lean });
    assert.match(c, /RENEWALS/);
    assert.match(c, /- r:ins Yaris Cross: insurance 2026-12-20/);
    assert.ok(!c.includes('98765'));
  }
  assert.equal(stripIds('Done (r:ins).', ['ins']), 'Done.');
});
