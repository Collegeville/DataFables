'use strict';
// Moving DataFables' own saved data into FablesCore's storage (game/legacy.js) must keep exactly
// the streaks, runs, totals and puzzles in progress that players already have. These tests build
// saved data the way DataFables wrote it.
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { metaOf, toBankDay, unlimitedPuzzle } = require('../gen/bank.js');
const { grade, markFor } = require('../gen/grade.js');
const { generateDay } = require('../gen/puzzle.js');
const { recordKey } = require('../gen/sets.js');
const { fromLegacy, isLegacyFile, readLegacy, toCoreRecord, toCoreRecords, toCoreStates } = require('../game/legacy.js');
const { loadBank } = require('../tools/build-bank.js');
const { currentStreak, maxStreak, runs, summary } = require('./helpers/legacy-stats.js');

// A bank day with each part's meta attached, as game.js does.
const coreDay = (file) => {
  const day = toBankDay(file);
  for (const part of day.parts) part.meta = metaOf(part, day);
  return day;
};

// FablesCore is a plain script; in this ES-module package it attaches itself to the global object.
const Fables = require('../fables-core/fables.js');
const today = '2026-11-23';
const bank = loadBank();
const puzzles = { dayOn: (date) => bank.daily.find((d) => d.date === date) ?? null, unlimited: unlimitedPuzzle };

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

describe('old saved data, as core records', () => {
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


describe('the move into FablesCore\'s storage', () => {
  const find23 = bank.daily.find((d) => d.date === '2026-11-23').parts[0];
  const games = {
    '2026-11-23/find': { guesses: [{ type: 'clean', target: null }], puzzleVersion: 1, scored: true },
    'U2-8': { guesses: [{ type: 'clean', target: null }], scored: false },
    'U-44': { guesses: [{ type: 'clean', target: null }] }, // the retired pool: nothing to resume
    '2026-11-12': { guesses: [{ type: 'clean' }] }, // a single table from before sets
  };
  const legacy = {
    history, games,
    settings: { sound: true, classCode: 'CS101', calibrate: true },
    flags: { introSeen: true, unlimitedIntroSeen: true, unlimitedCurrent: 'df-u-8', difficultyLog: { 'df-18a': { guesses: 2 } }, core: { 'unlimited:mode': 'pick' } },
  };

  it('brings every result across, with the same streaks, runs and totals', () => {
    const store = Fables.createStore('datafables', Fables.memoryStorage());
    const { added } = store.importData(fromLegacy(legacy, puzzles));
    assert.equal(added, toCoreRecords(history).length);
    const records = store.records();
    for (const day of ['2026-11-17', '2026-11-22', today]) assert.equal(Fables.currentStreak(records, day), currentStreak(Object.values(history), day), day);
    assert.equal(Fables.unlimitedRuns(records).best, runs(Object.values(history)).best);
  });

  it('brings puzzles in progress across, each guess marked again', () => {
    const states = toCoreStates(games, puzzles);
    assert.deepEqual(Object.keys(states).sort(), [find23.id, 'df-u-8'].sort());
    const expected = grade(find23.answer, { type: 'clean', target: null });
    assert.deepEqual(states[find23.id], { answers: [{ type: 'clean', target: null }], marks: [markFor(expected)], solved: expected.solved, v: 1 });
  });

  it('keeps settings, the intro cards, the current Unlimited puzzle, the difficulty log and the core\'s choices', () => {
    const store = Fables.createStore('datafables', Fables.memoryStorage());
    store.importData(fromLegacy(legacy, puzzles));
    assert.deepEqual(store.settings(), { sound: true, calibrate: true }, 'class codes are gone');
    assert.equal(store.loadState('__intro:today'), true);
    assert.equal(store.loadState('__intro:unlimited'), true);
    assert.equal(store.loadState('__unlimited:current'), 'df-u-8');
    assert.deepEqual(store.loadState('__difficulty-log'), { 'df-18a': { guesses: 2 } });
    assert.equal(store.loadState('__unlimited:mode'), 'pick');
  });

  it('adds nothing the second time', () => {
    const store = Fables.createStore('datafables', Fables.memoryStorage());
    store.importData(fromLegacy(legacy, puzzles));
    assert.deepEqual(store.importData(fromLegacy(legacy, puzzles)), { added: 0, upgraded: 0, inProgress: 0 });
  });

  it('reads the old keys from a browser\'s storage, and finds nothing where there was none', () => {
    const storage = Fables.memoryStorage();
    assert.equal(readLegacy(storage), null);
    storage.setItem('datafables:history', JSON.stringify(history));
    storage.setItem('datafables:game:2026-11-23/find', JSON.stringify(games['2026-11-23/find']));
    storage.setItem('datafables:core:unlimited:mode', JSON.stringify('pick'));
    storage.setItem('datafables:intro-seen', 'true');
    const only = Fables.memoryStorage();
    only.setItem('datafables:calibration', JSON.stringify({ 'df-18a': { guesses: 2 } }));
    assert.deepEqual(readLegacy(only).flags.difficultyLog, { 'df-18a': { guesses: 2 } }, 'any old key is enough to move');
    const read = readLegacy(storage);
    assert.deepEqual(Object.keys(read.games), ['2026-11-23/find']);
    assert.equal(read.flags.core['unlimited:mode'], 'pick');
    assert.equal(read.flags.introSeen, true);
  });

  it('imports a stats file exported before the move', () => {
    const file = JSON.parse(JSON.stringify({ format: 'datafables-stats', schemaVersion: 1, history, games, settings: { sound: false } }));
    assert.ok(isLegacyFile(file));
    assert.ok(!isLegacyFile({ format: 'fables-progress' }));
    const store = Fables.createStore('datafables', Fables.memoryStorage());
    assert.equal(store.importData(fromLegacy(file, puzzles)).added, toCoreRecords(history).length);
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

