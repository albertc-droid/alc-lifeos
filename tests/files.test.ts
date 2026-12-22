import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  baseName, checkSizes, childrenOf, cleanName, countIn, emptyFolder, extOf, fileKey, fileLine, fmtSize, folderPath, insideOf, kindOfFile,
  MAX_FILE_BYTES, MAX_PICK, mimeFor, moveTargets, renamed, totals, uniqueName, usageText, whereText,
} from '../src/lib/files.ts';
import { searchAll, type SearchData } from '../src/lib/search.ts';
import type { FileItem } from '../src/lib/types.ts';

const folder = (id: string, name: string, parent: string | null = null, extra: Partial<FileItem> = {}): FileItem =>
  ({ id, kind: 'folder', name, parent, createdAt: 1, updatedAt: 1, ...extra });
const file = (id: string, name: string, parent: string | null = null, size = 1000, extra: Partial<FileItem> = {}): FileItem =>
  ({ id, kind: 'file', name, parent, ext: extOf(name), mime: mimeFor(name), size, uploaded: true, createdAt: 1, updatedAt: 1, ...extra });

const tree = [
  folder('car', 'Car'), folder('ins', 'Insurance', 'car'), folder('tax', 'Taxes'), folder('old', 'Old', null, { deleted: true }),
  file('a', 'Policy 2026.pdf', 'ins', 2_400_000), file('b', 'STNK scan.jpg', 'car', 600_000), file('c', 'receipt.PDF', null, 80_000),
  file('d', 'gone.pdf', null, 5, { deleted: true }),
];

test('files: names, extensions and sizes', () => {
  assert.equal(extOf('Scan.PDF'), 'pdf');
  assert.equal(extOf('README'), '');
  assert.equal(extOf('archive.tar.gz'), 'gz');
  assert.equal(baseName('Scan 3.pdf'), 'Scan 3');
  assert.equal(fmtSize(12), '12 bytes');
  assert.equal(fmtSize(1), '1 byte');
  assert.equal(fmtSize(340 * 1024), '340 KB');
  assert.equal(fmtSize(1.25 * 1024 * 1024), '1.3 MB');
  assert.equal(fmtSize(42 * 1024 * 1024), '42 MB');
  assert.equal(fmtSize(1024 * 1024 * 1024), '1.00 GB');
  assert.equal(cleanName('  a/b\\c\n.pdf '), 'a b c .pdf');
  assert.equal(cleanName('   '), 'File');
  assert.equal(cleanName(`${'x'.repeat(200)}.pdf`).length, 120);
  assert.ok(cleanName(`${'x'.repeat(200)}.pdf`).endsWith('.pdf'));
  assert.equal(fileKey('u1', { id: 'f1', ext: 'pdf' }), 'u1/f1.pdf');
  assert.equal(fileKey('u1', { id: 'f1', ext: '' }), 'u1/f1');
});

test('files: types, from the picker or the extension', () => {
  assert.equal(mimeFor('a.pdf'), 'application/pdf');
  assert.equal(mimeFor('a.pdf', 'application/octet-stream'), 'application/pdf');
  assert.equal(mimeFor('a.bin', 'image/heic'), 'image/heic');
  assert.equal(mimeFor('a.zzz'), 'application/octet-stream');
  assert.equal(kindOfFile({ ext: 'docx' }), 'doc');
  assert.equal(kindOfFile({ ext: 'xlsx' }), 'sheet');
  assert.equal(kindOfFile({ ext: 'bin', mime: 'image/png' }), 'image');
  assert.equal(kindOfFile({ ext: '' }), 'other');
  assert.equal(fileLine(file('x', 'a.pdf', null, 2048)), 'PDF · 2 KB');
  assert.equal(fileLine(file('x', 'a.dmg', null, 2048, { uploaded: false })), 'DMG · 2 KB · Uploading…');
});

test('files: a second file of the same name gets a number; a rename keeps the extension', () => {
  assert.equal(uniqueName('Receipt.pdf', []), 'Receipt.pdf');
  assert.equal(uniqueName('Receipt.pdf', ['receipt.pdf']), 'Receipt (2).pdf');
  assert.equal(uniqueName('Receipt.pdf', ['Receipt.pdf', 'Receipt (2).pdf']), 'Receipt (3).pdf');
  assert.equal(uniqueName('Receipt (2).pdf', ['Receipt (2).pdf']), 'Receipt (3).pdf');
  assert.equal(uniqueName('Receipts', ['Receipts']), 'Receipts (2)');
  assert.equal(renamed('Scan.pdf', 'Lease'), 'Lease.pdf');
  assert.equal(renamed('Scan.pdf', 'Lease.pdf'), 'Lease.pdf');
  assert.equal(renamed('Scan', 'Lease'), 'Lease');
  assert.equal(renamed('Scan.pdf', '  '), 'Scan.pdf');
});

test('files: over 50 MB left out, and at most 20 a pick', () => {
  const r = checkSizes([{ name: 'big.mov', size: MAX_FILE_BYTES + 1 }, { name: 'ok.pdf', size: MAX_FILE_BYTES }, { name: 'none.txt' }]);
  assert.deepEqual(r.ok.map((x) => x.name), ['ok.pdf', 'none.txt']);
  assert.deepEqual(r.tooBig.map((x) => x.name), ['big.mov']);
  const many = checkSizes(Array.from({ length: MAX_PICK + 3 }, (_, i) => ({ name: `${i}.pdf`, size: 1 })));
  assert.equal(many.ok.length, MAX_PICK);
  assert.equal(many.dropped, 3);
});

test('files: folders, paths and what sits where', () => {
  const top = childrenOf(tree, null);
  assert.deepEqual(top.folders.map((x) => x.name), ['Car', 'Taxes']); // deleted folder left out
  assert.deepEqual(top.files.map((x) => x.name), ['receipt.PDF']);
  assert.deepEqual(childrenOf(tree, 'car').folders.map((x) => x.id), ['ins']);
  assert.deepEqual(folderPath(tree, 'ins').map((x) => x.name), ['Car', 'Insurance']);
  assert.equal(whereText(tree, 'ins'), 'Car › Insurance');
  assert.equal(whereText(tree, null), 'Files');
  assert.deepEqual([...insideOf(tree, 'car')], ['ins']);
  assert.deepEqual(countIn(tree, 'car'), { files: 2, bytes: 3_000_000 });
  assert.deepEqual(totals(tree), { files: 3, folders: 3, bytes: 3_080_000 });
  // A loop in the data (two devices moved folders into each other) doesn't hang.
  const loop = [folder('x', 'X', 'y'), folder('y', 'Y', 'x')];
  assert.equal(folderPath(loop, 'x').length, 2);
});

test('files: moving never puts a folder inside itself, and deleting a folder keeps its files', () => {
  const car = tree.find((x) => x.id === 'car')!;
  const targets = moveTargets(tree, car).map((x) => x.label);
  assert.deepEqual(targets, ['Taxes']); // not Car itself, not Insurance inside it, not where it already is
  const pdf = tree.find((x) => x.id === 'a')!;
  assert.deepEqual(moveTargets(tree, pdf).map((x) => x.label), ['Files (top level)', 'Car', 'Taxes']);
  assert.deepEqual(emptyFolder(tree, tree.find((x) => x.id === 'ins')!), [{ id: 'a', parent: 'car' }]);
  assert.deepEqual(emptyFolder(tree, car).sort((p, q) => p.id.localeCompare(q.id)), [{ id: 'b', parent: null }, { id: 'ins', parent: null }]);
});

test('files: the storage meter', () => {
  const u = usageText(300 * 1024 * 1024, 20 * 1024 * 1024);
  assert.equal(u.line, '320 MB of 1 GB used (files 300 MB, photos and voice notes 20 MB)');
  assert.equal(u.near, false);
  assert.equal(usageText(900 * 1024 * 1024, 0).near, true);
  assert.equal(usageText(1024 * 1024 * 1024, 0).full, true);
  assert.equal(usageText(0, 0).line, '0 bytes of 1 GB used (files 0 bytes)');
});

test('files: search finds files by name and folder, and folders open in Files', () => {
  const d: SearchData = {
    today: '2026-12-22', areas: [], tasks: [], goals: [], habits: [], notes: [], reads: [], people: [], entries: [], sparks: [], spends: [], bills: [],
    pots: [], wants: [], blocks: [], categories: [], files: tree,
  };
  const r = searchAll('policy', d);
  assert.equal(r.top?.kind, 'file');
  assert.equal(r.top?.title, 'Policy 2026.pdf');
  assert.equal(r.top?.sub, 'Car › Insurance · PDF · 2.3 MB');
  assert.deepEqual(r.top?.href, { pathname: '/file', params: { id: 'a' } });
  // The folder's name finds what's inside it too.
  const ins = searchAll('insurance', d);
  const keys = [ins.top, ...ins.groups.flatMap((g) => g.hits)].map((h) => h?.key);
  assert.ok(keys.includes('file:ins') && keys.includes('file:a'));
  assert.deepEqual([ins.top, ...ins.groups.flatMap((g) => g.hits)].find((h) => h?.key === 'file:ins')?.href, { pathname: '/files', params: { folder: 'ins' } });
  assert.equal(searchAll('gone', d).groups.flatMap((g) => g.hits).some((h) => h.key === 'file:d'), false);
  // The page itself, by the words people use.
  assert.ok([searchAll('documents', d).top, ...searchAll('documents', d).groups.flatMap((g) => g.hits)].some((h) => h?.key === 'page:files'));
});
