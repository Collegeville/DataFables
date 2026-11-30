// The store adapter must show the core exactly the streaks, runs and totals that DataFables
// players already have. These tests build saved data the way the pre-core app wrote it.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { metaOf, toBankDay, unlimitedPuzzle } from '../gen/bank.js';
import { generateDay } from '../gen/puzzle.js';
import { recordKey } from '../gen/sets.js';
import { currentStreak, maxStreak, summary } from '../gen/stats.js';
import { runs } from '../gen/unlimited.js';
import { createAdapter, fromCoreRecord, gameKeyFor, markFor, toCoreRecord, toCoreRecords } from '../game/records.js';

// A bank day with each part's meta attached, as game.js does.
const coreDay = (file) => {
  const day = toBankDay(file);
  for (const part of day.parts) part.meta = metaOf(part, day);
  return day;
};
const coreUnlimited = (n) => {
  const u = unlimitedPuzzle(n);
  u.meta = metaOf(u);
  return u;
};

// FablesCore is a plain script; in this ES-module package it attaches itself to the global object.
await import('../fables-core/fables.js');
const { Fables } = globalThis;
const today = '2026-11-23';

// A history as the pre-core app saved it.
const set = (date, number, solved = [true, true, true], scored = true) => Object.fromEntries(['find', 'audit', 'rule'].map((slot, i) => [
  recordKey(date, slot),
  { date, number, slot, mode: slot, category: slot === 'find' ? 'duplicate_row' : slot, solved: solved[i], guesses: solved[i] ? 1 : 2, max: slot === 'find' ? 4 : 2, difficulty: 2, scored },
]));
const unlimited = (number, solved, minute) => [`U-${number}`, {
  series: 'unlimited', number, tier: 1, date: '2026-11-20', playedAt: `2026-11-20T10:${String(minute).padStart(2, '0')}:00.000Z`,
  mode: 'find', category: 'clean', solved, guesses: solved ? 1 : 4, max: 4, difficulty: 2, scored: false,
}];
const history = {
  // #1 and #2 were single tables; #1's set was later played in full, #2's only partly.
  '2026-11-12': { date: '2026-11-12', number: 1, mode: 'find', category: 'clean', solved: true, guesses: 2, max: 4, difficulty: 2, scored: true },
  '2026-11-13': { date: '2026-11-13', number: 2, mode: 'find', category: 'clean', solved: false, guesses: 4, max: 4, difficulty: 2, scored: true },
  ...set('2026-11-12', 1),
  [recordKey('2026-11-13', 'find')]: { ...set('2026-11-13', 2)[recordKey('2026-11-13', 'find')] },
  ...set('2026-11-15', 4, [true, false, false]),
  ...set('2026-11-16', 5, [false, false, false]),
  ...set('2026-11-17', 6),
  ...set('2026-11-14', 3, [true, true, true], false), // archive practice: never a streak day
  ...set('2026-11-20', 9), ...set('2026-11-21', 10), ...set('2026-11-22', 11),
  ...Object.fromEntries([unlimited(1, true, 1), unlimited(6, true, 2), unlimited(2, false, 3), unlimited(7, true, 4), unlimited(3, true, 5)]),
};

describe('the store adapter reads existing saved data faithfully', () => {
  const core = toCoreRecords(history);
  const legacy = Object.values(history);

  it('gives the same current and best streak', () => {
    for (const day of ['2026-11-17', '2026-11-18', '2026-11-22', today, '2026-11-24']) {
      assert.equal(Fables.currentStreak(core, day), currentStreak(legacy, day), day);
    }
    assert.equal(Fables.maxStreak(core), maxStreak(legacy));
    assert.equal(Fables.currentStreak(core, today), 3);
  });

  it('gives the same Unlimited runs', () => {
    const coreRuns = Fables.unlimitedRuns(core);
    const legacyRuns = runs(legacy);
    assert.deepEqual([coreRuns.current, coreRuns.best, coreRuns.played], [legacyRuns.current, legacyRuns.best, legacyRuns.played]);
  });

  it('gives the same daily totals (tables played and solved, on the day only)', () => {
    const s = summary(legacy, today);
    const t = Fables.trackStats(core, 'daily');
    assert.deepEqual([t.played, t.solved], [s.played, s.solved]);
  });

  it('maps IDs, parts and practice the way the core expects', () => {
    const r = toCoreRecord(history[recordKey('2026-11-15', 'audit')]);
    assert.deepEqual(r, { id: 'df-d-0004b', serial: 4, track: 'daily', date: '2026-11-15', onTime: true, at: '2026-11-15T12:00:00',
      solved: false, attempts: 2, maxAttempts: 2, category: 'audit', concept: 'audit', set: 'df-d-0004', part: 'b', parts: 3 });
    assert.equal(toCoreRecord(history[recordKey('2026-11-14', 'find')]).onTime, false);
    // Results from the retired Unlimited pool keep counting, under IDs the new puzzles never use.
    assert.equal(toCoreRecord(history['U-7']).id, 'df-u1-7');
    assert.equal(toCoreRecord({ ...history['U-7'], edition: 2 }).id, 'df-u-7');
  });

  it('gives each result its kind, for FablesCore\'s Skills', () => {
    const skills = Fables.skillsOf(core);
    assert.deepEqual(skills.list.map((s) => s.concept).sort(), ['audit', 'clean', 'duplicate_row', 'rule']);
    assert.equal(skills.list.find((s) => s.concept === 'duplicate_row').attempts, core.filter((r) => r.category === 'duplicate_row').length);
  });

  it('drops an old single-table record once that day\'s set has been played', () => {
    const ids = toCoreRecords(history).map((r) => r.id);
    assert.ok(!ids.includes('df-d-0001') && !ids.includes('df-d-0002'));
    assert.ok(ids.includes('df-d-0001a'));
  });
});

describe('the store adapter writes records the way DataFables always has', () => {
  const day = coreDay(generateDay('2026-11-23', { number: 12, config: { firstPuzzle: '2026-11-12', dailySetFrom: '2026-11-12', generatorV2From: '2026-11-12', columnWideFormatFrom: '2026-11-12' } }));

  it('a finished daily table becomes a history record under date/slot', () => {
    const part = day.parts[1];
    const entry = { id: part.id, serial: 12, track: 'daily', date: '2026-11-23', onTime: true, solved: true, attempts: 1, maxAttempts: 2, at: '2026-11-23T08:00:00Z' };
    const { key, record } = fromCoreRecord(entry, part.meta);
    assert.equal(key, '2026-11-23/audit');
    assert.deepEqual(record, { date: '2026-11-23', number: 12, slot: 'audit', mode: 'audit', category: 'audit', solved: true, guesses: 1, max: 2, difficulty: part.meta.difficulty, scored: true });
    // ...and reads back as the same core record.
    assert.deepEqual(toCoreRecord({ ...record, playedAt: entry.at }), { ...entry, category: 'audit', concept: 'audit', part: 'b', set: 'df-d-0012', parts: 3 });
  });

  it('a finished Unlimited puzzle becomes a U2-n record, apart from the retired pool\'s U-n', () => {
    const u = coreUnlimited(312);
    const { key, record } = fromCoreRecord({ id: u.id, track: 'unlimited', date: today, solved: false, attempts: 4, maxAttempts: 4, at: 'T' }, u.meta);
    assert.equal(key, 'U2-312');
    assert.equal(record.edition, 2);
    assert.equal(toCoreRecord(record).id, 'df-u-312');
    assert.equal(record.series, 'unlimited');
    assert.equal(record.scored, false);
    assert.equal(record.playedAt, 'T');
  });

  it('saved games keep their old keys', () => {
    assert.equal(gameKeyFor(day.parts[2].id, day.parts[2].meta), '2026-11-23/rule');
    assert.equal(gameKeyFor('df-u-44', null), 'U2-44');
  });

  it('a repeat of a daily table is saved apart from its first play', () => {
    const part = day.parts[0];
    assert.equal(gameKeyFor(`${part.id}@2`, part.meta), '2026-11-23/find@2');
    const entry = { id: `${part.id}@2`, serial: 12, track: 'daily', date: '2027-12-08', onTime: true, solved: true, attempts: 1, maxAttempts: 4, at: '2027-12-08T08:00:00Z' };
    const { key, record } = fromCoreRecord(entry, part.meta);
    assert.equal(key, '2026-11-23/find@2');
    assert.equal(record.date, '2027-12-08');
    assert.deepEqual([toCoreRecord(record).id, toCoreRecord(record).set], [`${part.id}@2`, 'df-d-0012@2']);
  });
});

describe('puzzles in the core\'s shape', () => {
  it('a daily set becomes a three-part day the core accepts', () => {
    const file = generateDay('2026-11-23', { number: 12, config: { firstPuzzle: '2026-11-12', dailySetFrom: '2026-11-12', generatorV2From: '2026-11-12', columnWideFormatFrom: '2026-11-12' } });
    const day = coreDay(file);
    assert.deepEqual(day.parts.map((p) => [p.id, p.label, p.maxAttempts]), [['df-d-0012a', 'Find', 4], ['df-d-0012b', 'Audit', 2], ['df-d-0012c', 'Rule', 2]]);
    assert.deepEqual(Fables.validateBank({ daily: [day] }, { ramp: false }), { ok: true, errors: [] });
    assert.equal(day.parts[0].moral, file.tables[0].answer.rule);
  });

  it('share marks: solved is green, right place or family is yellow, else red', () => {
    assert.equal(markFor({ solved: true, location: 'exact', type: 'right' }), 'hit');
    assert.equal(markFor({ solved: false, location: 'near', type: 'wrong' }), 'near');
    assert.equal(markFor({ solved: false, location: 'miss', type: 'close' }), 'near');
    assert.equal(markFor({ solved: false, location: 'miss', type: 'wrong' }), 'miss');
  });
});

describe('the store adapter and FablesCore\'s "Your data"', () => {
  // A stand-in for game/store.js, holding data the way DataFables saves it.
  const fakeStore = (data) => ({
    readAll: () => structuredClone(data),
    writeAll: (next) => { data.history = next.history; data.games = next.games; data.settings = next.settings; return true; },
    loadSettings: () => data.settings,
  });

  it('exports in DataFables\' own format and imports it on another device, old files included', () => {
    const phone = createAdapter({ store: fakeStore({ history: set('2026-11-20', 9), games: { '2026-11-21/find': { guesses: [{ type: 'clean' }] } }, settings: { sound: true } }), known: () => null, today });
    const saved = JSON.parse(JSON.stringify(phone.exportData()));
    assert.equal(saved.format, 'datafables-stats');
    const laptopData = { history: {}, games: {}, settings: { sound: false } };
    const laptop = createAdapter({ store: fakeStore(laptopData), known: () => null, today });
    assert.deepEqual(laptop.importData(saved), { added: 3, upgraded: 0, inProgress: 1 });
    assert.equal(Object.keys(laptopData.history).length, 3);
    assert.equal(laptopData.settings.sound, false, "this device's settings win");
    assert.deepEqual(laptop.importData(saved), { added: 0, upgraded: 0, inProgress: 0 });
    assert.throws(() => laptop.importData({ hello: 1 }), /not saved DataFables progress/);
  });
});
