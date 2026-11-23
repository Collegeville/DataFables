// The weekly ramp (generator version 3): sets at a requested level, a Monday-to-Saturday climb,
// a Sunday capstone, and every quality control the earlier generator had.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { addDays, dayNumber } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { checkTable, nearDefects } from '../site/core/checks.js';
import { generateDay, puzzleNumber } from '../site/core/puzzle.js';
import { CAPSTONE, findKnobs, levelFor } from '../site/core/ramp.js';
import { toCoreDay } from '../site/game/provider.js';

await import('../site/fables-core/fables.js');
const { Fables } = globalThis;

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
const day = (date) => generateDay(date, { number: puzzleNumber(date, config.firstPuzzle), config });
const WEEKS = 26;
const weeks = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, i) => day(addDays(config.rampFrom, 7 * w + i))));
const findType = (file) => decodePuzzleAnswer(file.tables[0]).type;

describe('the weekly ramp', () => {
  it('starts on a Monday after every pinned published set', () => {
    assert.equal(levelFor(config.rampFrom), 1);
    const pinned = Object.keys(JSON.parse(readFileSync(new URL('./fixtures/published-v2.json', import.meta.url), 'utf8')));
    assert.ok(pinned.every((d) => dayNumber(d) < dayNumber(config.rampFrom)));
  });

  it('leaves every day before it exactly as it was', () => {
    const { rampFrom, ...without } = config;
    for (let d = config.firstPuzzle; dayNumber(d) < dayNumber(config.rampFrom); d = addDays(d, 1)) {
      const n = puzzleNumber(d, config.firstPuzzle);
      assert.deepEqual(generateDay(d, { number: n, config }), generateDay(d, { number: n, config: without }), d);
    }
  });

  it(`climbs every day from Monday to Saturday, with the capstone hardest, for ${WEEKS} weeks`, () => {
    for (const week of weeks) {
      assert.deepEqual(week.map((f) => f.level), [1, 2, 3, 4, 5, 6, 'capstone']);
      assert.deepEqual(week.map((f) => f.capstone), [false, false, false, false, false, false, true]);
      for (let i = 1; i < 6; i++) assert.ok(week[i].difficultyScore > week[i - 1].difficultyScore, `${week[i].date} is not harder than the day before`);
      assert.ok(week[6].difficultyScore > week[5].difficultyScore, `${week[6].date}: the capstone is not the hardest`);
    }
  });

  it('uses each level\'s settings for the find table', () => {
    for (const week of weeks.slice(0, 2)) {
      week.forEach((f, i) => {
        const k = findKnobs(i === 6 ? CAPSTONE : i + 1);
        const t = f.tables[0];
        assert.equal(t.difficulty, k.difficulty, f.date);
        assert.equal(t.knobs.decoys, k.decoys, f.date);
        assert.ok(t.knobs.rows >= k.rows && t.knobs.rows <= k.rows + 1, `${f.date}: ${t.knobs.rows} rows`); // a duplicate row adds one
      });
    }
  });

  it('covers every defect type and one clean table each Monday to Saturday', () => {
    const all = [...DEFECT_TYPES.map((t) => t.id), 'clean'].sort();
    for (const week of weeks) assert.deepEqual(week.slice(0, 6).map(findType).sort(), all, week[0].date);
  });

  it('gives the capstone one of the week\'s defect types, never Saturday\'s, rotating evenly', () => {
    const counts = {};
    for (const week of weeks) {
      const cap = findType(week[6]);
      assert.notEqual(cap, 'clean');
      assert.notEqual(cap, findType(week[5]), week[6].date);
      counts[cap] = (counts[cap] ?? 0) + 1;
    }
    const values = Object.values(counts);
    assert.equal(values.length, DEFECT_TYPES.length);
    // The longest-waiting type goes next unless it is Saturday's, in which case it waits a week,
    // so turns stay within two of each other.
    assert.ok(Math.max(...values) - Math.min(...values) <= 2, JSON.stringify(counts));
  });

  it('passes the quality gate: every table agrees with the rules and has no near-defects', () => {
    for (const week of weeks) for (const f of week) for (const t of f.tables) {
      assert.deepEqual(checkTable(t), [], `${f.date} ${t.slot}`);
      assert.deepEqual(nearDefects(t), [], `${f.date} ${t.slot}`);
    }
  });

  it('stores the generator version, seeds and score inputs, and rebuilds identically', () => {
    const f = weeks[3][4];
    assert.equal(f.generatorVersion, 3);
    assert.ok(f.tables.every((t) => t.generatorVersion === 3 && t.seed));
    assert.deepEqual(Object.keys(f.difficultyInputs), ['find', 'audit', 'rule']);
    assert.deepEqual(day(f.date), f);
  });

  it('gives FablesCore days it accepts, with the ramp from its first Monday', () => {
    const before = Array.from({ length: 10 }, (_, i) => day(addDays(config.rampFrom, i - 10)));
    const daily = [...before, ...weeks.slice(0, 4).flat()].map(toCoreDay);
    assert.deepEqual(Fables.validateBank({ daily }, { ramp: config.rampFrom }), { ok: true, errors: [] });
    assert.equal(daily.at(-1).capstone, true);
  });
});
