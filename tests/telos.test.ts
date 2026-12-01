import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filledCount, isStale, telosMarkdown, telosPatch, telosSummary } from '../src/lib/telos.ts';
import type { Telos } from '../src/lib/types.ts';

const t: Telos = { id: 'main', updatedAt: 1, mission: 'Build a calm, healthy life.', problems: 'Stress at work\nToo little sleep', sectionUpdated: { mission: '2026-01-01', problems: '2026-11-30' } };

test('telos: markdown in TELOS shape, empty sections left out, sparks listed', () => {
  const md = telosMarkdown(t, ['Live music']);
  assert.equal(md, '# TELOS\n\n## Mission\n\nBuild a calm, healthy life.\n\n## Problems to solve\n\nStress at work\nToo little sleep\n\n## Sparks\n\n- Live music\n');
  assert.equal(telosMarkdown(undefined), '# TELOS\n');
});

test('telos: stale after 90 days, counts, patch keeps other dates', () => {
  assert.equal(isStale(t, 'mission', '2026-12-01'), true);
  assert.equal(isStale(t, 'problems', '2026-12-01'), false);
  assert.equal(isStale(t, 'goals', '2026-12-01'), false); // empty is never stale
  assert.equal(filledCount(t), 2);
  assert.deepEqual(telosPatch(t, 'goals', 'Run a marathon', '2026-12-01'), { goals: 'Run a marathon', sectionUpdated: { mission: '2026-01-01', problems: '2026-11-30', goals: '2026-12-01' } });
});

test('telos: summary lines for Buddy and the coach', () => {
  assert.deepEqual(telosSummary(t, ['mission', 'problems', 'strategies']), ['Mission: Build a calm, healthy life.', 'Problems to solve: Stress at work Too little sleep']);
  assert.deepEqual(telosSummary(undefined, ['mission']), []);
});

test('telos: literal \\n from AI replies becomes real line breaks', async () => {
  const { unescapeText } = await import('../src/lib/telos.ts');
  assert.equal(unescapeText('Bad habits\\nProcrastination\\r\\nOverthinking'), 'Bad habits\nProcrastination\nOverthinking');
  assert.equal(unescapeText('No escapes here'), 'No escapes here');
});
