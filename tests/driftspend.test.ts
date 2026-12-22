// A spend that is a drift item resets it (v1.39.0): "Spent 70k on haircut" logs the spend and resets Haircut in Drift, on
// every AI route, so the user doesn't tell Buddy twice. The match is strict on purpose and never makes a new drift item.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driftForSpend } from '../src/lib/drift.ts';
import { gatherCalls, linkSpendsToDrift, parseAction, type BuddyAction, type RawCall } from '../src/lib/buddy.ts';
import type { Drift } from '../src/lib/types.ts';

const mk = (id: string, name: string, deleted = false): Drift => ({ id, name, log: ['2026-11-01'], everyDays: 42, createdAt: 0, updatedAt: 0, deleted });
const ITEMS = [mk('hc', 'Haircut'), mk('oil', 'Oil change'), mk('vet', 'Vet visit'), mk('dad', 'Lunch with Dad'), mk('ac', 'Change AC filter'), mk('den', 'Dentist')];
const hit = (note: string) => driftForSpend(note, ITEMS)?.id ?? null;

test('drift for a spend: clear matches', () => {
  assert.equal(hit('haircut'), 'hc');
  assert.equal(hit('Haircut'), 'hc');
  assert.equal(hit('hair cut'), 'hc');
  assert.equal(hit('haircut at Barberia'), 'hc');
  assert.equal(hit('barber'), 'hc');
  assert.equal(hit('potong rambut'), 'hc');
  assert.equal(hit('oil change at Shell'), 'oil');
  assert.equal(hit('vet'), 'vet');
  assert.equal(hit('vet bill for Mochi'), 'vet');
  assert.equal(hit('dental cleaning'), 'den');
});

test('drift for a spend: no match when it isn\'t clearly the item', () => {
  for (const note of ['tip', 'lunch', 'cooking oil', 'AC filter', 'hair spray', 'coffee', '', 'flazz top up']) {
    assert.equal(hit(note), null, note);
  }
  // Two items fit: leave both alone.
  assert.equal(driftForSpend('haircut', [mk('a', 'Haircut'), mk('b', 'Haircut')]), null);
  // A deleted item is never reset.
  assert.equal(driftForSpend('haircut', [mk('a', 'Haircut', true)]), null);
});

const data = { areas: [], tasks: [], goals: [], drift: ITEMS, today: '2026-12-22', said: 'Spent 70k on haircut and 50k on tip' };
const spend = (amount: unknown, note: string): RawCall => ({ id: note, name: 'log_spend', input: { asked: true, amount, note } });

test('a spend call carries the drift item it resets; the tip carries none', () => {
  const a = parseAction('log_spend', { asked: true, amount: '70k', note: 'haircut' }, data) as Extract<BuddyAction, { kind: 'log_spend' }>;
  assert.equal(a.driftId, 'hc');
  assert.equal(a.date, '2026-12-22');
  const tip = parseAction('log_spend', { asked: true, amount: '50k', note: 'tip' }, data) as Extract<BuddyAction, { kind: 'log_spend' }>;
  assert.equal(tip.driftId, undefined);
  // Without drift data (an older caller) nothing changes.
  const plain = parseAction('log_spend', { asked: true, amount: '70k', note: 'haircut' }, { ...data, drift: undefined }) as Extract<BuddyAction, { kind: 'log_spend' }>;
  assert.equal(plain.driftId, undefined);
});

test('one reset per item per message: a log_done for it, or an earlier spend, takes it', () => {
  const p = (n: string, i: unknown) => parseAction(n, i, data)!;
  const both = linkSpendsToDrift([p('log_spend', { asked: true, amount: '70k', note: 'haircut' }), p('log_done', { asked: true, item: 'haircut' })]);
  assert.equal((both[0] as { driftId?: string }).driftId, undefined);
  assert.equal(both[1].kind, 'log_done');
  const twice = linkSpendsToDrift([p('log_spend', { asked: true, amount: '70k', note: 'haircut' }), p('log_spend', { asked: true, amount: '10k', note: 'haircut tip' })]);
  assert.equal((twice[0] as { driftId?: string }).driftId, 'hc');
  assert.equal((twice[1] as { driftId?: string }).driftId, undefined);
});

test('every route: "70k on haircut and 50k on tip" logs both spends and resets Haircut once', async () => {
  for (const via of ['local', 'groq', 'cloudflare', 'openrouter', 'claude']) {
    const got = await gatherCalls({ text: '', calls: [spend(70000, 'haircut')], via }, data.said, [], async () => ({ text: '', calls: [] }));
    const acts = linkSpendsToDrift(got.calls.map((c) => parseAction(c.name, c.input, data)).filter((a): a is BuddyAction => !!a));
    const resets = acts.filter((a) => a.kind === 'log_spend' && a.driftId === 'hc');
    assert.equal(acts.filter((a) => a.kind === 'log_spend').length, 2, via);
    assert.equal(resets.length, 1, via);
  }
});
