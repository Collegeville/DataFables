import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeAnswer } from '../site/core/answer.js';
import { ALL_ANSWER_TYPES } from '../site/core/defect-types.js';
import { DOMAINS } from '../site/core/domains.js';
import { grade } from '../site/core/grade.js';
import { generatePuzzle } from '../site/core/puzzle.js';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { addDays } from '../site/core/dates.js';
import {
  currentRecords,
  byCategory, currentStreak, maxStreak, points, shareText, strengths, summary, weekly,
} from '../site/core/stats.js';

const rec = (date, solved, extra = {}) => ({
  date, mode: 'find', category: 'sentinel_value', solved, guesses: solved ? 2 : 4, max: 4, difficulty: 2, scored: true, ...extra,
});

describe('streaks', () => {
  const today = '2026-11-12';

  it('counts consecutive solved days ending today', () => {
    const records = [rec('2026-11-10', true), rec('2026-11-11', true), rec('2026-11-12', true)];
    assert.equal(currentStreak(records, today), 3);
  });

  it('does not break before today is played', () => {
    assert.equal(currentStreak([rec('2026-11-10', true), rec('2026-11-11', true)], today), 2);
  });

  it('breaks on a loss or a gap', () => {
    assert.equal(currentStreak([rec('2026-11-10', true), rec('2026-11-11', false), rec('2026-11-12', true)], today), 1);
    assert.equal(currentStreak([rec('2026-11-09', true), rec('2026-11-11', true)], today), 1);
    assert.equal(currentStreak([rec('2026-11-09', true)], today), 0);
  });

  it('ignores practice games', () => {
    assert.equal(currentStreak([rec('2026-11-11', true, { scored: false })], today), 0);
  });

  it('tracks the best run', () => {
    const records = ['01', '02', '03', '05', '06'].map((d) => rec(`2026-11-${d}`, true));
    assert.equal(maxStreak(records), 3);
  });
});

describe('summary and points', () => {
  it('rewards fewer guesses and harder puzzles', () => {
    assert.equal(points(rec('2026-11-12', true, { guesses: 1 })), 8);
    assert.equal(points(rec('2026-11-12', true, { guesses: 4 })), 2);
    assert.equal(points(rec('2026-11-12', true, { guesses: 1, difficulty: 3 })), 12);
    assert.equal(points(rec('2026-11-12', false)), 0);
  });

  it('summarizes scored games only', () => {
    const s = summary([rec('2026-11-11', true), rec('2026-11-12', false), rec('2026-11-01', true, { scored: false })], '2026-11-12');
    assert.equal(s.played, 2);
    assert.equal(s.solved, 1);
    assert.equal(s.winRate, 50);
    assert.deepEqual(s.distribution, { 2: 1 });
  });
});

describe('skills', () => {
  const records = [
    rec('2026-11-01', true, { category: 'duplicate_row', guesses: 1 }),
    rec('2026-11-02', true, { category: 'duplicate_row' }),
    rec('2026-11-03', false, { category: 'format_inconsistency' }),
    rec('2026-11-04', true, { category: 'clean', scored: false }),
  ];

  it('reports per-category accuracy, including practice', () => {
    const cats = byCategory(records);
    const dup = cats.find((c) => c.category === 'duplicate_row');
    assert.deepEqual([dup.attempts, dup.solved, dup.firstTry], [2, 2, 1]);
    assert.ok(cats.find((c) => c.category === 'clean'));
  });

  it('separates reliable types from those needing work', () => {
    const s = strengths(records);
    assert.deepEqual(s.reliable.map((c) => c.category), ['duplicate_row']);
    assert.deepEqual(s.needsWork.map((c) => c.category), ['format_inconsistency']);
    assert.equal(s.weakest.category, 'format_inconsistency');
  });

  it('limits the weekly view to the last seven days', () => {
    const w = weekly(records, '2026-11-08');
    assert.equal(w.played, 2);
    assert.equal(w.practice, 1);
  });
});

describe('share text', () => {
  const secretWords = [
    ...ALL_ANSWER_TYPES.flatMap((t) => [t.id, t.label.toLowerCase()]),
    'row ', 'column', 'cell',
    ...Object.values(DOMAINS).flatMap((d) => d.columns.map((c) => c.name)),
  ];

  function playAndShare(date) {
    const puzzle = generatePuzzle(date);
    const answer = decodePuzzleAnswer(puzzle);
    const guesses = puzzle.mode === 'find'
      ? [{ type: 'out_of_range', target: { kind: 'cell', row: 0, col: 1 } }, { type: answer.type, target: answer.targets[0] ?? null }]
      : [{ choice: (answer.correct + 1) % 4 }, { choice: answer.correct }];
    const results = guesses.map((g) => grade(answer, g));
    return { puzzle, answer, text: shareText({ puzzle, results, solved: true, max: 4, streak: 3, scored: true }) };
  }

  it('never names the answer type, location, column or value', () => {
    for (let i = 0; i < 60; i++) {
      const { puzzle, text } = playAndShare(addDays('2026-11-01', i));
      const lower = text.toLowerCase();
      for (const word of secretWords) assert.ok(!lower.includes(word), `${puzzle.date}: share text mentions "${word}"\n${text}`);
      for (const row of puzzle.rows) {
        for (const value of row) if (value.length > 3) assert.ok(!text.includes(value), `${puzzle.date}: leaks "${value}"`);
      }
    }
  });

  it('reads as a ledger with streak and mode', () => {
    const puzzle = { date: '2026-11-12', mode: 'find', answer: encodeAnswer({}) };
    const text = shareText({
      puzzle,
      results: [{ location: 'near', type: 'right', solved: false }, { location: 'exact', type: 'right', solved: true }],
      solved: true, max: 4, streak: 5, scored: true, url: 'https://example.org/datafables/',
    });
    assert.equal(text, [
      'DataFables · Nov 12 · Find day',
      'Solved in 2/4',
      '  guess 1: near · right type',
      '  guess 2: exact · right type',
      'Streak: 5 days',
      'https://example.org/datafables/',
    ].join('\n'));
  });

  it('marks practice games and omits the streak', () => {
    const text = shareText({
      puzzle: { date: '2026-11-01', mode: 'audit' },
      results: [{ location: 'miss', type: 'wrong', solved: false }, { location: 'miss', type: 'wrong', solved: false }],
      solved: false, max: 2, streak: 9, scored: false,
    });
    assert.ok(text.startsWith('DataFables · Nov 1 · Audit day (practice)'));
    assert.ok(!text.includes('Streak'));
  });
});

describe('days reissued as daily sets', () => {
  const single = { date: '2026-11-13', mode: 'find', category: 'clean', solved: true, guesses: 1, max: 4, difficulty: 2, scored: true };
  const set = ['find', 'audit', 'rule'].map((slot) => ({ ...single, slot, category: slot === 'find' ? 'clean' : slot, max: slot === 'find' ? 4 : 2 }));

  it('keep the old single-table result until the set is played, so the streak holds', () => {
    assert.deepEqual(currentRecords([single]), [single]);
    assert.equal(summary([single], '2026-11-13').currentStreak, 1);
  });

  it('count only the set once it is played, never both', () => {
    assert.deepEqual(currentRecords([single, ...set]), set);
    const s = summary([single, ...set], '2026-11-13');
    assert.equal(s.played, 3);
    assert.equal(s.currentStreak, 1);
  });
});
