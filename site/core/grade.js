export const MAX_GUESSES = 4;
const CHOICE_GUESSES = 2;

// Audit and rule days are multiple choice, so fewer guesses keep them from being brute-forced.
export function maxGuesses(mode = 'find') {
  return mode === 'find' ? MAX_GUESSES : CHOICE_GUESSES;
}

function locationScore(answerTargets, target) {
  let best = 'miss';
  for (const a of answerTargets) {
    if (a.kind === 'cell') {
      if (target.kind === 'cell' && target.row === a.row && target.col === a.col) return 'exact';
      const sameRow = (target.kind === 'cell' || target.kind === 'row') && target.row === a.row;
      const sameCol = (target.kind === 'cell' || target.kind === 'column') && target.col === a.col;
      if (sameRow || sameCol) best = 'near';
    } else if (a.kind === 'row') {
      if (target.kind === 'row' && target.row === a.row) return 'exact';
      if (target.kind === 'cell' && target.row === a.row) best = 'near';
    }
  }
  return best;
}

// Find days: guess is { type, target }, where target is null for a "clean" guess,
// or { kind: 'cell' | 'row' | 'column', row?, col? }.
// Audit and rule days: guess is { choice }.
export function grade(answer, guess) {
  if (answer.type === 'audit' || answer.type === 'rule') {
    const solved = guess.choice === answer.correct;
    return { location: solved ? 'exact' : 'miss', type: solved ? 'right' : 'wrong', solved };
  }
  const typeRight = guess.type === answer.type;
  let location;
  if (answer.type === 'clean' || guess.type === 'clean') {
    location = typeRight ? 'exact' : 'miss';
  } else {
    location = locationScore(answer.targets, guess.target);
  }
  return { location, type: typeRight ? 'right' : 'wrong', solved: typeRight && location === 'exact' };
}

export function gameStatus(results, max = MAX_GUESSES) {
  if (results.some((r) => r.solved)) return 'won';
  return results.length >= max ? 'lost' : 'playing';
}
