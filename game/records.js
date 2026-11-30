// The bridge between DataFables' saved data and FablesCore's records.
//
// DataFables keeps its storage exactly as it was (datafables:* keys, history records keyed
// "date/slot", saved games with their guesses). Nothing is copied or converted: the core reads and
// writes through this adapter, so every streak and saved game carries over.
//
// Unlimited: until 2026-11-30 DataFables served a fixed pool (records keyed "U-312"). From
// 2026-12-01 Unlimited puzzles are made on demand, and U-312 is a new puzzle. Its results are
// keyed "U2-312" with `edition: 2`; the old pool's results keep counting in stats and runs under
// retired IDs (df-u1-312), so the two never mix.
import { grade } from '../gen/grade.js';
import { exportData, mergeData, parseImportData } from '../gen/transfer.js';
import { dayId, retiredUnlimitedId, tableId, unlimitedId } from '../gen/ids.js';
import { SET_SLOTS, SLOT_LETTERS, recordKey } from '../gen/sets.js';
import { currentRecords } from '../gen/stats.js';
import { isUnlimitedRecord } from '../gen/unlimited.js';

const LETTER_SLOT = Object.fromEntries(Object.entries(SLOT_LETTERS).map(([slot, letter]) => [letter, slot]));

// ---------- pure mapping (tested in test/records.test.js)

export const UNLIMITED_EDITION = 2;
const unlimitedKey = (number) => `U2-${number}`;
// A repeat of a daily puzzle (ID df-d-0005a@2) is saved apart from its first play.
const playOf = (id) => Number(/@(\d+)$/.exec(id ?? '')?.[1] ?? 0) || null;
const withPlay = (key, play) => (play ? `${key}@${play}` : key);

// One DataFables history record, as the core sees it.
export function toCoreRecord(r) {
  const common = { solved: !!r.solved, attempts: r.guesses, maxAttempts: r.max, category: r.category, ...(r.category && { concept: r.category }) };
  if (isUnlimitedRecord(r)) {
    const id = r.edition === UNLIMITED_EDITION ? unlimitedId(r.number) : retiredUnlimitedId(r.number);
    return { id, serial: r.number, track: 'unlimited', date: r.date, at: r.playedAt, ...common };
  }
  const base = { serial: r.number, track: 'daily', date: r.date, onTime: r.scored !== false, at: r.playedAt ?? `${r.date}T12:00:00`, ...common };
  if (r.slot) {
    const play = (id) => withPlay(id, r.play);
    return { ...base, id: play(tableId(r.number, r.slot)), set: play(dayId(r.number)), part: SLOT_LETTERS[r.slot], parts: SET_SLOTS.length };
  }
  // A single-table day from before daily sets.
  return { ...base, id: Number.isInteger(r.number) ? dayId(r.number) : `df-date-${r.date}` };
}

// All of a player's history, as the core sees it. A day's old single-table record stops counting
// once that day's set has been played (DataFables' own rule, from core/stats.js), so a day is
// never counted twice.
export const toCoreRecords = (history) => currentRecords(Object.values(history)).map(toCoreRecord);

// A core record, plus what the game knows about the puzzle, as a DataFables history record.
export function fromCoreRecord(entry, meta) {
  const shared = {
    mode: meta.mode,
    category: meta.category,
    solved: entry.solved,
    guesses: entry.attempts,
    max: entry.maxAttempts,
    difficulty: meta.difficulty,
  };
  if (meta.series === 'unlimited') {
    return { key: unlimitedKey(meta.number), record: { series: 'unlimited', edition: UNLIMITED_EDITION, number: meta.number, tier: meta.tier, date: entry.date, playedAt: entry.at, ...shared, scored: false } };
  }
  const play = playOf(entry.id);
  return {
    key: withPlay(recordKey(meta.date, meta.slot), play),
    record: { date: play ? entry.date : meta.date, ...(Number.isInteger(meta.number) && { number: meta.number }), ...(meta.slot && { slot: meta.slot }), ...(play && { play }), ...shared, scored: entry.onTime !== false },
  };
}

// The saved-game key for a puzzle ID: "date/slot" for a daily table, "U2-312" for Unlimited.
export function gameKeyFor(id, meta) {
  const u = /^df-u-(\d+)$/.exec(id);
  if (u) return unlimitedKey(Number(u[1]));
  if (!meta) return null;
  return withPlay(recordKey(meta.date, meta.slot), playOf(id));
}

// Each guess's square in the shared grid: solved is green; right place or right family is yellow.
export function markFor(result) {
  if (result.solved) return 'hit';
  return result.location !== 'miss' || result.type !== 'wrong' ? 'near' : 'miss';
}

// ---------- the store adapter

const CURRENT_UNLIMITED = 'datafables:unlimited-current';
// FablesCore's opt-in difficulty log, kept where DataFables always kept it, so earlier entries stay.
const DIFFICULTY_LOG = 'datafables:calibration';
// Anything else FablesCore keeps about how the player uses the game (its IDs start with __).
const CORE_STATE = 'datafables:core:';

// `store` is game/store.js; `known(id)` gives the game's facts about a puzzle (gen/bank.js metaOf);
// `today` is the player's date.
export function createAdapter({ store, known, today }) {
  const read = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // storage blocked; the visit still works
    }
  };

  const records = () => toCoreRecords(store.loadHistory());

  return {
    records,
    record(entry) {
      const meta = known(entry.id);
      if (!meta) return false;
      const { key, record } = fromCoreRecord(entry, meta);
      if (store.loadHistory()[key]) return false;
      store.saveRecord({ ...record, ...(meta.series !== 'unlimited' && { playedAt: entry.at }) }, key);
      return true;
    },
    solvedIds: () => new Set(records().filter((r) => r.solved).map((r) => r.id)),

    loadState(id) {
      if (id === '__intro:today') return store.hasSeenIntro() || null;
      if (id === '__intro:unlimited') return store.hasSeenUnlimitedIntro() || null;
      if (id === '__unlimited:current') return read(CURRENT_UNLIMITED);
      if (id === '__difficulty-log') return read(DIFFICULTY_LOG);
      if (id.startsWith('__')) return read(`${CORE_STATE}${id.slice(2)}`); // other core choices, such as Run or Pick
      const meta = known(id);
      const key = gameKeyFor(id, meta);
      const saved = key && store.loadGame(key);
      if (!saved?.guesses?.length || !meta) return null;
      const results = saved.guesses.map((g) => grade(meta.answer, g));
      // `v`: the puzzle version the guesses were made on. Saves from before versions were made on the
      // version that is current now (reissues were already handled above), so they count as it.
      return { answers: saved.guesses, marks: results.map(markFor), solved: results.some((r) => r.solved), v: saved.puzzleVersion ?? meta.puzzleVersion ?? 1 };
    },
    saveState(id, state) {
      if (id === '__intro:today') return state && store.markIntroSeen();
      if (id === '__intro:unlimited') return state && store.markUnlimitedIntroSeen();
      if (id === '__unlimited:current') return write(CURRENT_UNLIMITED, state);
      if (id === '__difficulty-log') return write(DIFFICULTY_LOG, state);
      if (id.startsWith('__')) return write(`${CORE_STATE}${id.slice(2)}`, state);
      const meta = known(id);
      const key = gameKeyFor(id, meta);
      if (!key) return false;
      return store.saveGame(key, {
        guesses: state.answers,
        ...(state.v && { puzzleVersion: state.v }),
        scored: meta.series === 'unlimited' ? false : meta.date === today,
      });
    },

    settings: () => store.loadSettings(),
    saveSettings: (s) => store.saveSettings({ ...store.loadSettings(), ...s }),

    // FablesCore's "Your data" in Help. DataFables keeps its own export format, so files saved
    // before the core offered this still import.
    exportData: () => exportData({ ...store.readAll(), settings: store.loadSettings() }),
    importData(data) {
      const merged = mergeData(store.readAll(), parseImportData(data));
      if (!store.writeAll(merged)) throw new Error('This browser would not save the imported results.');
      return { added: merged.added, upgraded: merged.upgraded, inProgress: merged.inProgress };
    },
  };
}

export { LETTER_SLOT };
