// DataFables kept its own storage (datafables:* keys) until it moved to FablesCore's, like every
// Fables game, on 2026-12-01. This turns that saved data, or a stats file exported from it, into
// the core's shape ({ records, states, settings }) for the core's store to import. game.js runs it
// once per browser; the old keys are left as they were.
//
// Unlimited: until 2026-11-30 DataFables served a fixed pool (results keyed "U-312"). From
// 2026-12-01 Unlimited puzzles are made on demand and U-312 is a new puzzle, whose results were
// keyed "U2-312" with `edition: 2`. The old pool's results keep counting in runs and Skills under
// retired IDs (df-u1-312), so the two never mix.
(function (DataFables) {
  'use strict';

const { grade, markFor } = DataFables;
const { dayId, retiredUnlimitedId, tableId, unlimitedId } = DataFables;
const { SET_SLOTS, SLOT_LETTERS } = DataFables;

const isUnlimitedRecord = (r) => r.series === 'unlimited';

// Daily sets were moved back to launch day, so #1 and #2 were reissued as sets. Once a player had
// played a date's set, its records replaced the date's old single-table record in totals.
function currentRecords(records) {
  const setDates = new Set(records.filter((r) => r.slot).map((r) => r.date));
  return records.filter((r) => r.slot || isUnlimitedRecord(r) || !setDates.has(r.date));
}

// One DataFables history record, as a core record.
function toCoreRecord(r) {
  const common = { solved: !!r.solved, attempts: r.guesses, maxAttempts: r.max, ...(r.category && { category: r.category, concept: r.category }) };
  if (isUnlimitedRecord(r)) {
    const id = r.edition === 2 ? unlimitedId(r.number) : retiredUnlimitedId(r.number);
    return { id, serial: r.number, track: 'unlimited', date: r.date, at: r.playedAt, ...common };
  }
  const base = { serial: r.number, track: 'daily', date: r.date, onTime: r.scored !== false, at: r.playedAt ?? `${r.date}T12:00:00`, ...common };
  if (r.slot) {
    const play = (id) => (r.play ? `${id}@${r.play}` : id);
    return { ...base, id: play(tableId(r.number, r.slot)), set: play(dayId(r.number)), part: SLOT_LETTERS[r.slot], parts: SET_SLOTS.length };
  }
  // A single-table day from before daily sets.
  return { ...base, id: Number.isInteger(r.number) ? dayId(r.number) : `df-date-${r.date}` };
}

const toCoreRecords = (history) => currentRecords(Object.values(history ?? {})).map(toCoreRecord);

// Saved games, keyed "date/slot" (a daily table, "@2" for a repeat) or "U2-312" (Unlimited), as the
// core's in-progress states, each guess marked again against the puzzle. `dayOn(date)` gives the
// bank day for a date and `unlimited(n)` makes Unlimited U-n. Older keys (single tables, the
// retired pool) have nothing left to resume and are skipped.
function toCoreStates(games, { dayOn, unlimited }) {
  const states = {};
  for (const [key, game] of Object.entries(games ?? {})) {
    if (!game?.guesses?.length) continue;
    let id;
    let puzzle;
    let version;
    const u = /^U2-(\d+)$/.exec(key);
    const d = /^(\d{4}-\d{2}-\d{2})\/(find|audit|rule)(?:@(\d+))?$/.exec(key);
    if (u) {
      puzzle = unlimited(Number(u[1]));
      id = puzzle.id;
      version = puzzle.puzzleVersion;
    } else if (d) {
      const day = dayOn(d[1]);
      puzzle = day?.parts?.find((p) => p.slot === d[2]);
      if (!puzzle) continue;
      id = d[3] ? `${puzzle.id}@${d[3]}` : puzzle.id;
      version = day.puzzleVersion;
    } else continue;
    const results = game.guesses.map((g) => grade(puzzle.answer, g));
    states[id] = { answers: game.guesses, marks: results.map(markFor), solved: results.some((r) => r.solved), v: game.puzzleVersion ?? version ?? 1 };
  }
  return states;
}

// Everything DataFables kept, as the core's data. `flags` holds the smaller keys: the intro cards,
// the current Unlimited puzzle, the difficulty log and FablesCore's own choices.
function fromLegacy({ history = {}, games = {}, settings = {}, flags = {} }, puzzles) {
  const states = toCoreStates(games, puzzles);
  if (flags.introSeen) states['__intro:today'] = true;
  if (flags.unlimitedIntroSeen) states['__intro:unlimited'] = true;
  if (flags.unlimitedCurrent) states['__unlimited:current'] = flags.unlimitedCurrent;
  if (flags.difficultyLog && Object.keys(flags.difficultyLog).length) states['__difficulty-log'] = flags.difficultyLog;
  for (const [name, value] of Object.entries(flags.core ?? {})) states[`__${name}`] = value;
  return {
    records: Object.fromEntries(toCoreRecords(history).map((r) => [r.id, r])),
    states,
    settings: { ...(settings.sound !== undefined && { sound: !!settings.sound }), ...(settings.calibrate !== undefined && { calibrate: !!settings.calibrate }) },
  };
}

// What this browser kept under the datafables:* keys, or null if nothing.
function readLegacy(storage = globalThis.localStorage) {
  const read = (key) => {
    try {
      const raw = storage.getItem(key);
      return raw == null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  };
  const games = {};
  const core = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith('datafables:game:')) games[key.slice('datafables:game:'.length)] = read(key);
    else if (key?.startsWith('datafables:core:')) core[key.slice('datafables:core:'.length)] = read(key);
  }
  const history = read('datafables:history');
  let any = false;
  for (let i = 0; i < storage.length && !any; i++) any = !!storage.key(i)?.startsWith('datafables:');
  if (!any) return null;
  return {
    history: history ?? {},
    games,
    settings: read('datafables:settings') ?? {},
    flags: {
      introSeen: read('datafables:intro-seen'),
      unlimitedIntroSeen: read('datafables:intro-seen-unlimited'),
      unlimitedCurrent: read('datafables:unlimited-current'),
      difficultyLog: read('datafables:calibration'),
      core,
    },
  };
}

// A stats file exported by DataFables before the move ({ format: 'datafables-stats', history,
// games, settings }), or by FablesCore's "Your data" while DataFables used its own storage (the
// same file inside `data`).
const isLegacyFile = (file) => file?.format === 'datafables-stats' && typeof file.history === 'object';

Object.assign(DataFables, { currentRecords, toCoreRecord, toCoreRecords, toCoreStates, fromLegacy, readLegacy, isLegacyFile });
})(typeof module === 'object' && module.exports
  ? (require('../gen/grade.js'), require('../gen/ids.js'), require('../gen/sets.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
