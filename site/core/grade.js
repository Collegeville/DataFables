export const MAX_GUESSES = 4;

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

// guess: { type, target } where target is null for a "clean" guess,
// or { kind: 'cell' | 'row' | 'column', row?, col? }.
export function grade(answer, guess) {
  const typeRight = guess.type === answer.type;
  let location;
  if (answer.type === 'clean' || guess.type === 'clean') {
    location = typeRight ? 'exact' : 'miss';
  } else {
    location = locationScore(answer.targets, guess.target);
  }
  return { location, type: typeRight ? 'right' : 'wrong', solved: typeRight && location === 'exact' };
}

export function gameStatus(results) {
  if (results.some((r) => r.solved)) return 'won';
  return results.length >= MAX_GUESSES ? 'lost' : 'playing';
}
