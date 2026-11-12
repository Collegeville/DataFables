import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gameStatus, grade } from '../site/core/grade.js';

const cellAnswer = { type: 'sentinel_value', targets: [{ kind: 'cell', row: 8, col: 4 }] };
const dupAnswer = { type: 'duplicate_row', targets: [{ kind: 'row', row: 1 }, { kind: 'row', row: 6 }] };
const cleanAnswer = { type: 'clean', targets: [] };

const g = (answer, type, target) => grade(answer, { type, target });

describe('grade: cell answers', () => {
  it('exact cell and type solves', () => {
    assert.deepEqual(g(cellAnswer, 'sentinel_value', { kind: 'cell', row: 8, col: 4 }), { location: 'exact', type: 'right', solved: true });
  });

  it('right cell, wrong type is exact but unsolved', () => {
    assert.deepEqual(g(cellAnswer, 'out_of_range', { kind: 'cell', row: 8, col: 4 }), { location: 'exact', type: 'wrong', solved: false });
  });

  it('same row or column is near', () => {
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'cell', row: 8, col: 1 }).location, 'near');
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'cell', row: 2, col: 4 }).location, 'near');
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'row', row: 8 }).location, 'near');
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'column', col: 4 }).location, 'near');
  });

  it('elsewhere is a miss', () => {
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'cell', row: 2, col: 1 }).location, 'miss');
    assert.equal(g(cellAnswer, 'sentinel_value', { kind: 'row', row: 2 }).location, 'miss');
  });

  it('guessing clean on a defect day misses both', () => {
    assert.deepEqual(g(cellAnswer, 'clean', null), { location: 'miss', type: 'wrong', solved: false });
  });
});

describe('grade: duplicate rows', () => {
  it('either copy solves', () => {
    assert.ok(g(dupAnswer, 'duplicate_row', { kind: 'row', row: 1 }).solved);
    assert.ok(g(dupAnswer, 'duplicate_row', { kind: 'row', row: 6 }).solved);
  });

  it('a cell in a duplicate row is near', () => {
    assert.equal(g(dupAnswer, 'duplicate_row', { kind: 'cell', row: 6, col: 2 }).location, 'near');
  });

  it('a column is a miss', () => {
    assert.equal(g(dupAnswer, 'duplicate_row', { kind: 'column', col: 0 }).location, 'miss');
  });
});

describe('grade: clean days', () => {
  it('answering clean solves', () => {
    assert.deepEqual(g(cleanAnswer, 'clean', null), { location: 'exact', type: 'right', solved: true });
  });

  it('flagging anything misses', () => {
    assert.deepEqual(g(cleanAnswer, 'out_of_range', { kind: 'cell', row: 0, col: 0 }), { location: 'miss', type: 'wrong', solved: false });
  });
});

describe('gameStatus', () => {
  const miss = { solved: false };
  const hit = { solved: true };
  it('tracks play, win and loss', () => {
    assert.equal(gameStatus([]), 'playing');
    assert.equal(gameStatus([miss, miss]), 'playing');
    assert.equal(gameStatus([miss, hit]), 'won');
    assert.equal(gameStatus([miss, miss, miss, miss]), 'lost');
  });
});
