// DataFables puzzles in the shape every Fables game uses (FablesCore's puzzle bank).
//
// A day is a multi-part puzzle: three tables played in order (find, audit, rule). Answers are
// stored in plain text, like every Fables game's: the repo's README carries the spoiler notice.
// Used by tools/build-bank.js to write puzzles/bank.js, and by the game in the browser to make
// Unlimited puzzles on demand.
(function (DataFables) {
  'use strict';

const { CONFIG } = DataFables;
const { maxGuesses } = DataFables;
const { tableId, unlimitedId, unlimitedSerial } = DataFables;
const { makeUnlimited, unlimitedTier, UNLIMITED_TIERS } = DataFables;
const { SLOT_LABELS } = DataFables;

// Fields of a generated table that the bank keeps elsewhere (on the day), and two that only
// tables published before 2026-11-30 carried.
const DROP = ['id', 'version', 'answerEncoding', 'answer', 'date', 'number', 'puzzleVersion'];

// One generated table as a bank puzzle: the game's own fields, plus its guess limit, its
// explanation and its moral (the one-line rule every Fables puzzle ends with), and the answer.
function toBankTable(t, id) {
  const { answer } = t;
  const fields = Object.fromEntries(Object.entries(t).filter(([k]) => !DROP.includes(k)));
  return {
    id,
    ...(t.slot && { label: SLOT_LABELS[t.slot] }),
    maxAttempts: maxGuesses(t.mode ?? 'find'),
    ...fields,
    mode: t.mode ?? 'find',
    explanation: answer.explanation,
    moral: answer.rule,
    answer,
  };
}

// A generated (or published) daily-set file as a bank day.
function toBankDay(file, serial = file.number) {
  if (file.kind !== 'set') throw new Error(`${file.date}: only daily sets can go in the bank`);
  const parts = file.tables.map((t) => toBankTable({ ...t, date: file.date, number: file.number }, tableId(serial, t.slot)));
  // Days from the weekly ramp carry a score from their three tables; earlier days use the average.
  const difficulty = file.difficultyScore ?? parts.reduce((sum, p) => sum + (p.difficulty ?? 0), 0) / parts.length;
  return {
    id: parts[0].id.slice(0, -1),
    serial,
    date: file.date,
    difficulty,
    capstone: !!file.capstone,
    ...(file.level !== undefined && { level: file.level === 'capstone' ? 7 : file.level }),
    ...(file.difficultyInputs && { difficultyInputs: file.difficultyInputs }),
    generatorVersion: file.generatorVersion,
    puzzleVersion: file.puzzleVersion ?? 1,
    parts,
  };
}

// ---------- Unlimited, made on demand

const UNLIMITED_LEVELS = Object.keys(UNLIMITED_TIERS).map(Number);

function unlimitedPuzzle(n) {
  const t = makeUnlimited(n, CONFIG);
  return {
    ...toBankTable(t, unlimitedId(n)),
    serial: n,
    level: t.tier,
    concept: 'find',
    puzzleVersion: t.puzzleVersion,
  };
}

// FablesCore's unlimitedGenerator: U-n is always the same puzzle.
const unlimitedGenerator = (make = unlimitedPuzzle) => ({
  levels: UNLIMITED_LEVELS,
  levelOf: unlimitedTier,
  idOf: unlimitedId,
  serialOf: unlimitedSerial,
  make,
});

// ---------- what the game keeps about each puzzle

const categoryOf = (mode, answer) => (mode === 'find' ? answer.type : mode);

// The facts DataFables saves with a result and grades against. `day` is the bank day a part
// belongs to; Unlimited puzzles have none.
function metaOf(puzzle, day = null) {
  return {
    mode: puzzle.mode,
    category: categoryOf(puzzle.mode, puzzle.answer),
    difficulty: puzzle.difficulty,
    date: day?.date ?? null,
    number: day ? day.serial : puzzle.serial,
    slot: puzzle.slot ?? null,
    series: puzzle.series ?? null,
    tier: puzzle.tier ?? null,
    generatorVersion: puzzle.generatorVersion ?? 1,
    puzzleVersion: (day ?? puzzle).puzzleVersion ?? 1,
    knobs: puzzle.knobs ?? null,
    answer: puzzle.answer,
  };
}

Object.assign(DataFables, { toBankDay, UNLIMITED_LEVELS, unlimitedPuzzle, unlimitedGenerator, categoryOf, metaOf });
})(typeof module === 'object' && module.exports
  ? (require('./config.js'), require('./grade.js'), require('./ids.js'), require('./puzzle.js'), require('./sets.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
