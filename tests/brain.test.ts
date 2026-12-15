import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  b64ToBytes, brainSummary, candKey, fmtSecs, inboxNotes, isStalePick, isUrl, kindFromUrl, lastShown, noteTitle, parseNoteLine, parseReadLine,
  pickResurface, resurfaceCandidates, searchBrain, titleFromUrl,
} from '../src/lib/brain.ts';
import type { Journal, Note, Read } from '../src/lib/types.ts';

const areas = [{ id: 'area-work', name: 'Work & career' }, { id: 'area-growth', name: 'Mind & growth' }];
const note = (o: Partial<Note>): Note => ({ id: 'n1', text: 'x', createdAt: Date.parse('2026-12-01T10:00:00'), updatedAt: 1, ...o });
const read = (o: Partial<Read>): Read => ({ id: 'r1', title: 'Meditations', kind: 'book', status: 'reading', highlights: [], createdAt: 1, updatedAt: 1, ...o });

test('brain: one-line notes pick up an area and tags', () => {
  assert.deepEqual(parseNoteLine('Idea for the blog #work #Writing', areas), { text: 'Idea for the blog', areaId: 'area-work', tags: ['writing'] });
  assert.deepEqual(parseNoteLine('#idea A podcast about cities', areas), { text: 'A podcast about cities', areaId: null, tags: ['idea'] });
  assert.equal(parseNoteLine('Price is $5 # not a tag', areas).text, 'Price is $5 # not a tag');
  assert.equal(noteTitle('\n  First line\nsecond'), 'First line');
  const inbox = inboxNotes([note({ id: 'a', createdAt: 2 }), note({ id: 'b', createdAt: 1 }), note({ id: 'c', filed: true }), note({ id: 'd', deleted: true })]);
  assert.deepEqual(inbox.map((n) => n.id), ['b', 'a']);
});

test('brain: links and "Title by Author" onto the reading list', () => {
  assert.ok(isUrl('https://example.com/a'));
  assert.ok(isUrl('nesslabs.com/smart-notes'));
  assert.ok(!isUrl('Meditations by Marcus'));
  assert.equal(titleFromUrl('https://fs.blog/how-to-take-smart-notes/'), 'How to take smart notes');
  assert.equal(titleFromUrl('https://www.nytimes.com/2026/11/30/well/sleep-better-tonight.html?x=1'), 'Sleep better tonight');
  assert.equal(titleFromUrl('https://www.youtube.com/watch?v=abc123'), 'Youtube');
  assert.equal(kindFromUrl('https://youtu.be/abc'), 'video');
  assert.equal(kindFromUrl('open.spotify.com/episode/x'), 'podcast');
  assert.deepEqual(parseReadLine('Meditations by Marcus Aurelius #growth', areas), { title: 'Meditations', by: 'Marcus Aurelius', url: null, kind: 'book', areaId: 'area-growth' });
  assert.deepEqual(parseReadLine('https://fs.blog/how-to-take-smart-notes/', areas), { title: 'How to take smart notes', by: null, url: 'https://fs.blog/how-to-take-smart-notes/', kind: 'article', areaId: null });
  assert.deepEqual(parseReadLine('Deep work talk youtube.com/watch?v=1 #video', areas), { title: 'Deep work talk', by: null, url: 'https://youtube.com/watch?v=1', kind: 'video', areaId: null });
  assert.equal(parseReadLine('  ', areas), null);
});

test('brain: the resurfaced highlight is the one unseen longest, the same on every device', () => {
  const r = read({ highlights: [
    { id: 'h1', text: 'You have power over your mind', at: 1 },
    { id: 'h2', text: 'Waste no more time', at: 2, fav: true },
    { id: 'h3', text: 'Hidden', at: 3, hidden: true },
  ] });
  const cands = resurfaceCandidates([r], [note({ id: 'p', text: 'Pinned idea', pinned: true }), note({ id: 'q', text: 'Plain' })]);
  assert.deepEqual(cands.map(candKey).sort(), ['highlight:h1', 'highlight:h2', 'note:p']);
  const j = (date: string, id: string, skipped?: string[]): Journal => ({ id: date, date, big3: [], updatedAt: 1, resurface: { kind: id.startsWith('h') ? 'highlight' : 'note', id, skipped } });
  const shown = lastShown([j('2026-11-20', 'h1'), j('2026-11-28', 'h2'), j('2026-11-29', 'p', ['highlight:h1'])]);
  assert.equal(shown.get('highlight:h1'), '2026-11-29');
  // h1 3 days ago, h2 (favourite) 4 days ×2, p 3 days ×2 (pinned counts as favourite) → h2
  assert.equal(pickResurface(cands, shown, '2026-12-02')!.id, 'h2');
  assert.equal(pickResurface(cands, shown, '2026-12-02', ['highlight:h2'])!.id, 'p');
  // Never shown beats everything
  assert.equal(pickResurface(cands, new Map([['highlight:h2', '2026-12-01'], ['note:p', '2026-12-01']]), '2026-12-02')!.id, 'h1');
  assert.equal(pickResurface([], new Map(), '2026-12-02'), null);
});

test('brain: search, Buddy summary, media helpers', () => {
  const notes = [note({ id: 'a', text: 'Podcast about cities', tags: ['idea'] }), note({ id: 'b', text: 'Groceries', filed: true })];
  const reads = [read({ highlights: [{ id: 'h', text: 'The obstacle is the way', at: 1 }] })];
  const s = searchBrain('obstacle', notes, reads);
  assert.equal(s.highlights.length, 1);
  assert.equal(searchBrain('IDEA', notes, reads).notes[0].id, 'a');
  const lines = brainSummary({ notes, reads, areas, resurface: { kind: 'highlight', id: 'h', readId: 'r1' } }, '2026-12-02');
  assert.ok(lines[0].startsWith('Inbox: 1 note to sort'));
  assert.ok(lines.some((l) => l.includes('n:a "Podcast about cities" #idea')));
  assert.ok(lines.some((l) => l.startsWith('Reading now: "Meditations"')));
  assert.ok(lines.some((l) => l.startsWith("Today's resurfaced highlight")));
  assert.deepEqual(brainSummary({ notes: [], reads: [], areas }, '2026-12-02'), []);
  assert.deepEqual([...b64ToBytes('aGVsbG8=')], [...new TextEncoder().encode('hello')]);
  assert.deepEqual([...b64ToBytes('data:image/png;base64,aGk=')], [104, 105]);
  assert.equal(fmtSecs(125), '2:05');
});

test('full-page writer: a note splits into title + body and joins back exactly', async () => {
  const { splitNote, joinNote } = await import('../src/lib/brain.ts');
  for (const x of ['', 'Just a title', 'Title\nBody line\n\nmore', '\nBody without a title', 'Title\n', ' spaced \n body ']) {
    const { title, body } = splitNote(x);
    assert.ok(!title.includes('\n'));
    assert.equal(joinNote(title, body), x === 'Title\n' ? 'Title' : x);
  }
  assert.deepEqual(splitNote('Groceries\nmilk\neggs'), { title: 'Groceries', body: 'milk\neggs' });
});

test('full-page writer: only new #words become tags, an area name becomes the area', async () => {
  const { newHashtags } = await import('../src/lib/brain.ts');
  assert.deepEqual(newHashtags('', 'Plan #idea and #Idea, #work', areas), { tags: ['idea'], areaId: 'area-work' });
  assert.deepEqual(newHashtags('old #idea', 'old #idea\nnew #book', areas), { tags: ['book'], areaId: null });
  assert.deepEqual(newHashtags('', 'no tags, a#b, #', areas), { tags: [], areaId: null });
});

test('brain: unpinning the only pinned note leaves nothing to show, so Today drops it (v1.28.1)', () => {
  const pinned = note({ id: 'p', text: 'Pinned idea', pinned: true });
  const pick = { kind: 'note' as const, id: 'p' };
  assert.equal(isStalePick(pick, resurfaceCandidates([], [pinned])), false);
  const after = resurfaceCandidates([], [{ ...pinned, pinned: false }]);
  assert.equal(pickResurface(after, new Map(), '2026-12-15', [candKey(pick)]), null);
  assert.equal(isStalePick(pick, after), true);
  // A highlight marked "Not again" is stale too; a deleted note as well.
  const r = read({ highlights: [{ id: 'h', text: 'Quote', at: 1, hidden: true }] });
  assert.equal(isStalePick({ kind: 'highlight', id: 'h' }, resurfaceCandidates([r], [])), true);
  assert.equal(isStalePick(pick, resurfaceCandidates([], [{ ...pinned, deleted: true }])), true);
});
