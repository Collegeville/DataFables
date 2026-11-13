import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { detectAll } from '../site/core/detectors.js';
import { DOMAINS, domainOf } from '../site/core/domains.js';
import { UNLIMITED_TIERS, generateUnlimited, unlimitedIndex, unlimitedTier } from '../site/core/puzzle.js';
import { currentStreak, puzzleName, shareText, summary } from '../site/core/stats.js';
import { LOW_POOL, pickNext, runs, tierForRun, unlimitedKey } from '../site/core/unlimited.js';

const POOL = 500;

describe('Unlimited puzzles', () => {
  it('are each exactly the defect (or clean table) their key claims, at every level', () => {
    for (let n = 1; n <= 300; n++) {
      const p = generateUnlimited(n);
      const answer = decodePuzzleAnswer(p);
      const findings = detectAll(domainOf(p), p.rows);
      if (answer.type === 'clean') assert.deepEqual(findings, [], `U-${n}`);
      else {
        assert.equal(findings.length, 1, `U-${n}`);
        assert.equal(findings[0].type, answer.type, `U-${n}`);
      }
    }
  });

  it('reproduce the same table from the same number', () => {
    for (const n of [1, 42, 312, 500]) assert.deepEqual(generateUnlimited(n), generateUnlimited(n));
  });

  it('are labeled U-n, with their own answer key', () => {
    const p = generateUnlimited(312);
    assert.equal(puzzleName(p), 'DataFables U-312');
    assert.equal(p.series, 'unlimited');
    assert.equal(p.date, null);
    assert.ok(decodePuzzleAnswer(p).type);
  });

  it('get larger, subtler and more decoyed level by level', () => {
    const rowsAt = (tier) => {
      const sizes = [];
      for (let n = tier; n <= POOL; n += 5) sizes.push(generateUnlimited(n).rows.length);
      return sizes;
    };
    let previousMax = 0;
    for (const tier of [1, 2, 3, 4, 5]) {
      const sizes = rowsAt(tier);
      const { rowRange } = UNLIMITED_TIERS[tier];
      for (const s of sizes) assert.ok(s >= rowRange[0] && s <= rowRange[1] + 1, `level ${tier}: ${s} rows`);
      assert.ok(Math.min(...sizes) >= previousMax - 1, `level ${tier} should not shrink`);
      previousMax = Math.max(...sizes);
      assert.equal(generateUnlimited(tier).decoys, UNLIMITED_TIERS[tier].decoys);
    }
    assert.ok(UNLIMITED_TIERS[5].decoys > UNLIMITED_TIERS[1].decoys);
    assert.ok(UNLIMITED_TIERS[5].difficulty > UNLIMITED_TIERS[1].difficulty);
  });

  it('cover every defect type and clean tables within each level', () => {
    for (const tier of [1, 2, 3, 4, 5]) {
      const types = new Set();
      for (let n = tier; n <= tier + 5 * 11; n += 5) types.add(decodePuzzleAnswer(generateUnlimited(n)).type);
      assert.equal(types.size, 6, `level ${tier}: ${[...types]}`);
    }
  });

  it('index every number under its level', () => {
    const index = unlimitedIndex(POOL);
    assert.equal(index.count, POOL);
    const all = Object.values(index.tiers).flat().sort((a, b) => a - b);
    assert.deepEqual(all, Array.from({ length: POOL }, (_, i) => i + 1));
    for (const [tier, numbers] of Object.entries(index.tiers)) {
      for (const n of numbers) assert.equal(unlimitedTier(n), Number(tier));
    }
  });
});

describe('stored Unlimited puzzles never change', () => {
  // Players share ?u= links and keep history against these, so snapshots pin them.
  // unlimited-v1.json pins the retired version 1 pool (U-1 to U-500 as first published);
  // unlimited-v2.json pins the live pool, which reissued U-1 to U-500 with generator version 2.
  const liveConfig = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
  const snapshot = (n, config) => {
    const p = generateUnlimited(n, { config });
    return { rows: p.rows, domain: p.domain, tier: p.tier, answer: decodePuzzleAnswer(p) };
  };
  const sample = [1, 2, 3, 4, 5, 6, 17, 42, 99, 100, 250, 312, 499, 500];

  for (const [name, config, numbers] of [
    ['unlimited-v1.json', {}, sample],
    ['unlimited-v2.json', liveConfig, [...sample, 501, 777, 1000]],
  ]) {
    it(`match ${name}`, () => {
      const fixtureUrl = new URL(`./fixtures/${name}`, import.meta.url);
      assert.ok(existsSync(fixtureUrl), `test/fixtures/${name} is missing`);
      const fixture = JSON.parse(readFileSync(fixtureUrl, 'utf8'));
      for (const n of numbers) assert.deepEqual(snapshot(n, config), fixture[n], `U-${n} changed`);
    });
  }
});

const rec = (number, solved, minute) => ({
  series: 'unlimited', number, date: '2026-11-20', playedAt: `2026-11-20T10:${String(minute).padStart(2, '0')}:00.000Z`,
  mode: 'find', category: 'clean', solved, guesses: solved ? 1 : 4, max: 4, difficulty: 2, scored: false,
});

describe('runs', () => {
  it('count consecutive solves in the order played', () => {
    const records = [rec(1, true, 1), rec(6, true, 2), rec(2, false, 3), rec(7, true, 4), rec(3, true, 5)];
    assert.deepEqual(runs(records), { current: 2, best: 2, played: 5, solved: 4 });
  });

  it('track the best run separately from the current one', () => {
    const records = [1, 2, 3, 4].map((n, i) => rec(n, true, i)).concat([rec(5, false, 9)]);
    assert.deepEqual(runs(records), { current: 0, best: 4, played: 5, solved: 4 });
  });

  it('raise the level every three solves, up to five', () => {
    assert.deepEqual([0, 2, 3, 5, 6, 9, 12, 40].map(tierForRun), [1, 1, 2, 2, 3, 4, 5, 5]);
  });

  it('never touch the daily streak or points', () => {
    const daily = { date: '2026-11-19', mode: 'find', category: 'clean', solved: true, guesses: 2, max: 4, difficulty: 2, scored: true };
    const withUnlimited = [daily, rec(1, true, 1), rec(6, true, 2), rec(11, true, 3)];
    assert.equal(currentStreak(withUnlimited, '2026-11-20'), currentStreak([daily], '2026-11-20'));
    assert.equal(summary(withUnlimited, '2026-11-20').points, summary([daily], '2026-11-20').points);
    assert.equal(summary(withUnlimited, '2026-11-20').played, 1);
  });

  it('use their own history keys', () => {
    assert.equal(unlimitedKey(312), 'U-312');
  });
});

describe('picking the next Unlimited puzzle', () => {
  const index = unlimitedIndex(60);

  it('takes the lowest unplayed number at the run\'s level', () => {
    assert.deepEqual(pickNext(index, new Set(), 0), { number: 1, tier: 1, wantedTier: 1, remaining: 11, low: false });
    assert.equal(pickNext(index, new Set([1, 6]), 0).number, 11);
    assert.equal(pickNext(index, new Set(), 3).number, 2);
    assert.equal(pickNext(index, new Set(), 12).number, 5);
  });

  it('warns when a level runs low', () => {
    const played = new Set(index.tiers[1].slice(0, 12 - LOW_POOL));
    assert.equal(pickNext(index, played, 0).low, true);
  });

  it('falls back to the nearest level, then reports an empty pool', () => {
    const playedLevel1 = new Set(index.tiers[1]);
    const next = pickNext(index, playedLevel1, 0);
    assert.equal(next.tier, 2);
    assert.equal(next.low, true);
    const everything = new Set(Object.values(index.tiers).flat());
    assert.equal(pickNext(index, everything, 0).number, null);
  });
});

describe('Unlimited share text', () => {
  it('leads with DataFables U-n and ends with the run', () => {
    const text = shareText({
      puzzle: { series: 'unlimited', number: 312, tier: 3, mode: 'find' },
      results: [{ location: 'near', type: 'close', solved: false }, { location: 'exact', type: 'right', solved: true }],
      solved: true, max: 4, run: 7, scored: false, url: 'https://example.org/df/',
    });
    assert.deepEqual(text.split('\n'), [
      'DataFables U-312 · Unlimited · Level 3',
      'Solved in 2/4',
      '  guess 1: near · close type',
      '  guess 2: exact · right type',
      'Run: 7',
      'https://example.org/df/',
    ]);
  });
});
