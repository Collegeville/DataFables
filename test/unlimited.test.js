import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectAll } from '../gen/detectors.js';
import { domainOf } from '../gen/domains.js';
import { UNLIMITED_TIERS, makeUnlimited } from '../gen/puzzle.js';
import { config } from './helpers/days.js';
import { currentStreak, summary } from '../gen/stats.js';
import { runs } from '../gen/unlimited.js';

const POOL = 500;

describe('Unlimited puzzles', () => {
  it('are each exactly the defect (or clean table) their key claims, at every level', () => {
    for (let n = 1; n <= 300; n++) {
      const p = makeUnlimited(n, config);
      const answer = p.answer;
      const findings = detectAll(domainOf(p), p.rows);
      if (answer.type === 'clean') assert.deepEqual(findings, [], `U-${n}`);
      else {
        assert.equal(findings.length, 1, `U-${n}`);
        assert.equal(findings[0].type, answer.type, `U-${n}`);
      }
    }
  });

  it('reproduce the same table from the same number', () => {
    for (const n of [1, 42, 312, 500]) assert.deepEqual(makeUnlimited(n, config), makeUnlimited(n, config));
  });

  it('are labeled U-n, with their own answer key', () => {
    const p = makeUnlimited(312, config);
    assert.equal(p.id, 'df-u-312');
    assert.equal(p.series, 'unlimited');
    assert.equal(p.date, null);
    assert.ok(p.answer.type);
  });

  it('get larger, subtler and more decoyed level by level', () => {
    const rowsAt = (tier) => {
      const sizes = [];
      for (let n = tier; n <= POOL; n += 5) sizes.push(makeUnlimited(n, config).rows.length);
      return sizes;
    };
    let previousMax = 0;
    for (const tier of [1, 2, 3, 4, 5]) {
      const sizes = rowsAt(tier);
      const { rowRange } = UNLIMITED_TIERS[tier];
      for (const s of sizes) assert.ok(s >= rowRange[0] && s <= rowRange[1] + 1, `level ${tier}: ${s} rows`);
      assert.ok(Math.min(...sizes) >= previousMax - 1, `level ${tier} should not shrink`);
      previousMax = Math.max(...sizes);
      assert.equal(makeUnlimited(tier, config).decoys, UNLIMITED_TIERS[tier].decoys);
    }
    assert.ok(UNLIMITED_TIERS[5].decoys > UNLIMITED_TIERS[1].decoys);
    assert.ok(UNLIMITED_TIERS[5].difficulty > UNLIMITED_TIERS[1].difficulty);
  });

  it('cover every defect type and clean tables within each level', () => {
    for (const tier of [1, 2, 3, 4, 5]) {
      const types = new Set();
      for (let n = tier; n <= tier + 5 * 11; n += 5) types.add(makeUnlimited(n, config).answer.type);
      assert.equal(types.size, 6, `level ${tier}: ${[...types]}`);
    }
  });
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

  it('never touch the daily streak or points', () => {
    const daily = { date: '2026-11-19', mode: 'find', category: 'clean', solved: true, guesses: 2, max: 4, difficulty: 2, scored: true };
    const withUnlimited = [daily, rec(1, true, 1), rec(6, true, 2), rec(11, true, 3)];
    assert.equal(currentStreak(withUnlimited, '2026-11-20'), currentStreak([daily], '2026-11-20'));
    assert.equal(summary(withUnlimited, '2026-11-20').points, summary([daily], '2026-11-20').points);
    assert.equal(summary(withUnlimited, '2026-11-20').played, 1);
  });
});
