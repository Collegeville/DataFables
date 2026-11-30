(function (DataFables) {
  'use strict';

const { typeTier } = DataFables;

const MAX_GUESSES = 4;
const CHOICE_GUESSES = 2;

// Audit and rule days are multiple choice, so fewer guesses keep them from being brute-forced.
function maxGuesses(mode = 'find') {
  return mode === 'find' ? MAX_GUESSES : CHOICE_GUESSES;
}

function scoreAgainst(a, target) {
  if (a.kind === 'cell') {
    if (target.kind === 'cell' && target.row === a.row && target.col === a.col) return 'exact';
    const sameRow = (target.kind === 'cell' || target.kind === 'row') && target.row === a.row;
    const sameCol = (target.kind === 'cell' || target.kind === 'column') && target.col === a.col;
    return sameRow || sameCol ? 'near' : 'miss';
  }
  if (a.kind === 'row') {
    if (target.kind === 'row' && target.row === a.row) return 'exact';
    return target.kind === 'cell' && target.row === a.row ? 'near' : 'miss';
  }
  if (a.kind === 'column') {
    if (target.kind === 'column' && target.col === a.col) return 'exact';
    return target.kind === 'cell' && target.col === a.col ? 'near' : 'miss';
  }
  return 'miss';
}

const RANK = { miss: 0, near: 1, exact: 2 };

function locationScore(answerTargets, target) {
  let best = 'miss';
  for (const a of answerTargets) {
    const score = scoreAgainst(a, target);
    if (RANK[score] > RANK[best]) best = score;
  }
  return best;
}

// Find days: guess is { type, target }, where target is null for a "clean" guess,
// or { kind: 'cell' | 'row' | 'column', row?, col? }. `type` is 'right', 'close' or 'wrong'.
// Audit and rule days: guess is { choice }.
function grade(answer, guess) {
  if (answer.type === 'audit' || answer.type === 'rule') {
    const solved = guess.choice === answer.correct;
    return { location: solved ? 'exact' : 'miss', type: solved ? 'right' : 'wrong', solved };
  }
  const type = typeTier(guess.type, answer.type);
  let location;
  if (answer.type === 'clean' || guess.type === 'clean') {
    location = type === 'right' ? 'exact' : 'miss';
  } else {
    location = locationScore(answer.targets, guess.target);
  }
  return { location, type, solved: type === 'right' && location === 'exact' };
}

// Each guess's square in the shared grid: solved is green; right place or right family is yellow.
function markFor(result) {
  if (result.solved) return 'hit';
  return result.location !== 'miss' || result.type !== 'wrong' ? 'near' : 'miss';
}

Object.assign(DataFables, { MAX_GUESSES, maxGuesses, grade, markFor });
})(typeof module === 'object' && module.exports
  ? (require('./defect-types.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
