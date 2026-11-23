// Permanent puzzle IDs (FablesCore requires them): written into every published file, never
// changed once published, and unique across daily tables and Unlimited.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addDays } from '../site/core/dates.js';
import { dayId, tableId, unlimitedId, withIds } from '../site/core/ids.js';
import { generateDay, generateUnlimited, puzzleNumber } from '../site/core/puzzle.js';
import { contentOf, diffPublished } from '../scripts/reproduce.js';

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
const dayFor = (n) => {
  const date = addDays(config.firstPuzzle, n - 1);
  return generateDay(date, { number: puzzleNumber(date, config.firstPuzzle), config });
};

describe('puzzle IDs', () => {
  it('read like the numbers players see', () => {
    assert.equal(dayId(47), 'df-47');
    assert.deepEqual(['find', 'audit', 'rule'].map((s) => tableId(47, s)), ['df-47a', 'df-47b', 'df-47c']);
    assert.equal(unlimitedId(312), 'df-u-312');
  });

  it('are written into every daily set and every Unlimited file', () => {
    const day = dayFor(12);
    assert.equal(day.id, 'df-12');
    assert.deepEqual(day.tables.map((t) => t.id), ['df-12a', 'df-12b', 'df-12c']);
    assert.equal(generateUnlimited(312, { config }).id, 'df-u-312');
  });

  it('are unique across a year of days and the whole Unlimited pool', () => {
    const ids = new Set();
    for (let n = 1; n <= 365; n++) {
      const day = dayFor(n);
      for (const id of [day.id, ...day.tables.map((t) => t.id)]) {
        assert.ok(!ids.has(id), id);
        ids.add(id);
      }
    }
    for (let n = 1; n <= config.unlimitedPoolSize; n++) {
      const id = unlimitedId(n);
      assert.ok(!ids.has(id), id);
      ids.add(id);
    }
  });

  it('add nothing but the IDs', () => {
    const date = addDays(config.firstPuzzle, 20);
    const day = generateDay(date, { number: 21, config });
    const { id, tables, ...rest } = day;
    const bare = { ...rest, tables: tables.map(({ id: _, ...t }) => t) };
    assert.deepEqual(withIds(bare), day);
    assert.deepEqual(tables.map(contentOf), bare.tables.map(contentOf));
  });
});

describe('the reproduce check and IDs', () => {
  const day = dayFor(30);
  const strip = (f) => ({ ...f, id: undefined, tables: f.tables.map((t) => ({ ...t, id: undefined })) });

  it('accepts files published before IDs existed', () => {
    assert.deepEqual(diffPublished(day, strip(day)), []);
  });

  it('pins IDs once published', () => {
    assert.deepEqual(diffPublished(day, day), []);
    const renamed = { ...day, tables: day.tables.map((t, i) => (i === 1 ? { ...t, id: 'df-999b' } : t)) };
    assert.deepEqual(diffPublished(day, renamed), ['audit: id df-30b vs published df-999b']);
    assert.deepEqual(diffPublished(day, { ...day, id: 'df-31' }), ['day: id df-30 vs published df-31']);
  });
});
