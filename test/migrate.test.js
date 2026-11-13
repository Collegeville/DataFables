import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KEYS, SCHEMA_VERSION, migrateStorage, readData, storedVersion } from '../site/core/migrate.js';
import { exportData, mergeData, parseImport } from '../site/core/transfer.js';
import { currentStreak, summary } from '../site/core/stats.js';

function fakeStore(initial = {}, { failOn } = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    keys: () => [...map.keys()],
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => {
      if (failOn && failOn(k)) throw new Error('quota');
      map.set(k, v);
    },
  };
}

// Exactly what the shipped app wrote before schema versions existed.
const legacyHistory = {
  '2026-11-11': { date: '2026-11-11', mode: 'find', category: 'out_of_range', solved: true, guesses: 2, max: 4, difficulty: 2, scored: true },
  '2026-11-12': { date: '2026-11-12', mode: 'audit', category: 'audit', solved: true, guesses: 1, max: 2, difficulty: 2, scored: true },
};
const legacyGame = { guesses: [{ type: 'sentinel_value', target: { kind: 'cell', row: 2, col: 4 } }], scored: true };
const legacy = () => fakeStore({
  [KEYS.history]: JSON.stringify(legacyHistory),
  [`${KEYS.gamePrefix}2026-11-13`]: JSON.stringify(legacyGame),
  [KEYS.introSeen]: 'true',
});

describe('storage migration', () => {
  it('upgrades a pre-version store and stamps every record', () => {
    const store = legacy();
    assert.equal(storedVersion(store), 0);
    assert.equal(migrateStorage(store), SCHEMA_VERSION);
    const data = readData(store);
    for (const r of Object.values(data.history)) assert.equal(r.schemaVersion, 1);
    assert.equal(data.games['2026-11-13'].schemaVersion, 1);
  });

  it('keeps streak, points and in-progress guesses exactly as they were', () => {
    const store = legacy();
    const before = readData(store);
    migrateStorage(store);
    const after = readData(store);
    const today = '2026-11-13';
    assert.equal(currentStreak(Object.values(after.history), today), currentStreak(Object.values(before.history), today));
    assert.equal(currentStreak(Object.values(after.history), today), 2);
    assert.deepEqual(summary(Object.values(after.history), today), summary(Object.values(before.history), today));
    assert.deepEqual(after.games['2026-11-13'].guesses, legacyGame.guesses);
  });

  it('never removes or renames existing keys and keeps a backup', () => {
    const store = legacy();
    const keysBefore = store.keys();
    migrateStorage(store);
    for (const k of keysBefore) assert.ok(store.map.has(k), k);
    assert.deepEqual(JSON.parse(store.get(`${KEYS.backupPrefix}0`)).history, legacyHistory);
  });

  it('runs once', () => {
    const store = legacy();
    migrateStorage(store);
    const snapshot = new Map(store.map);
    migrateStorage(store);
    assert.deepEqual(store.map, snapshot);
  });

  it('leaves data readable and retries next time if a write fails', () => {
    const store = legacy();
    const metaFails = fakeStore(Object.fromEntries(store.map), { failOn: (k) => k === KEYS.meta });
    assert.throws(() => migrateStorage(metaFails));
    assert.equal(storedVersion(metaFails), 0);
    const failing = fakeStore(Object.fromEntries(store.map), { failOn: (k) => k.startsWith(KEYS.gamePrefix) });
    assert.throws(() => migrateStorage(failing));
    assert.equal(storedVersion(failing), 0);
    assert.deepEqual(Object.keys(readData(failing).history), Object.keys(legacyHistory));
  });

  it('handles an empty store', () => {
    const store = fakeStore();
    assert.equal(migrateStorage(store), SCHEMA_VERSION);
    assert.deepEqual(readData(store).history, {});
  });
});

describe('export and import', () => {
  it('round-trips history, games and settings', () => {
    const store = legacy();
    migrateStorage(store);
    const data = { ...readData(store), settings: { sound: true } };
    const text = JSON.stringify(exportData(data));
    const imported = parseImport(text);
    assert.deepEqual(imported.history, data.history);
    assert.deepEqual(imported.games, data.games);
    assert.deepEqual(imported.settings, { sound: true });
  });

  it('upgrades an export from an older schema', () => {
    const old = JSON.stringify({ format: 'datafables-stats', schemaVersion: 0, history: legacyHistory, games: {}, settings: {} });
    assert.equal(parseImport(old).history['2026-11-11'].schemaVersion, 1);
  });

  it('rejects files that are not exports', () => {
    assert.throws(() => parseImport('not json'), /not a DataFables/);
    assert.throws(() => parseImport('{"hello":1}'), /not a DataFables/);
    assert.throws(() => parseImport(JSON.stringify({ format: 'datafables-stats', schemaVersion: 99, history: {} })), /newer version/);
  });

  it('merges by date and never replaces a solved day with an unsolved one', () => {
    const local = {
      history: {
        '2026-11-10': { date: '2026-11-10', solved: true, guesses: 3 },
        '2026-11-11': { date: '2026-11-11', solved: false, guesses: 4 },
      },
      games: {},
      settings: { sound: false },
    };
    const incoming = {
      history: {
        '2026-11-10': { date: '2026-11-10', solved: false, guesses: 4 },
        '2026-11-11': { date: '2026-11-11', solved: true, guesses: 2 },
        '2026-11-12': { date: '2026-11-12', solved: true, guesses: 1 },
      },
      games: { '2026-11-13': { guesses: [{ type: 'clean', target: null }] } },
      settings: { sound: true, extra: 1 },
    };
    const merged = mergeData(local, incoming);
    assert.equal(merged.history['2026-11-10'].solved, true);
    assert.equal(merged.history['2026-11-11'].solved, true);
    assert.ok(merged.history['2026-11-12']);
    assert.equal(merged.added, 1);
    assert.equal(merged.upgraded, 1);
    assert.ok(merged.games['2026-11-13']);
    assert.deepEqual(merged.settings, { sound: false, extra: 1 });
  });
});
