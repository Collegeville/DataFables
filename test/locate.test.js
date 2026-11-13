import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { numberForDate, resolveRequest } from '../site/core/locate.js';

const index = { first: '2026-11-12', last: '2026-11-14', numbers: { 1: '2026-11-12', 2: '2026-11-13', 3: '2026-11-14' } };
const q = (s) => new URLSearchParams(s);
const today = '2026-11-14';

describe('puzzle number resolution', () => {
  it('resolves ?n= through the index', () => {
    assert.deepEqual(resolveRequest(q('n=2'), index, today), { date: '2026-11-13' });
  });

  it('reports numbers that are not published', () => {
    assert.equal(resolveRequest(q('n=99'), index, today).date, null);
    assert.match(resolveRequest(q('n=99'), index, today).error, /#99/);
    assert.equal(resolveRequest(q('n=abc'), index, today).date, null);
    assert.equal(resolveRequest(q('n=2'), null, today).date, null);
  });

  it('falls back to ?date= and then today', () => {
    assert.deepEqual(resolveRequest(q('date=2026-11-12'), index, today), { date: '2026-11-12' });
    assert.deepEqual(resolveRequest(q('date=garbage'), index, today), { date: today });
    assert.deepEqual(resolveRequest(q(''), index, today), { date: today });
  });

  it('prefers ?n= when both are present', () => {
    assert.deepEqual(resolveRequest(q('n=1&date=2026-11-14'), index, today), { date: '2026-11-12' });
  });

  it('maps a date back to its number', () => {
    assert.equal(numberForDate(index, '2026-11-14'), 3);
    assert.equal(numberForDate(index, '2026-12-01'), null);
  });
});
