// The bridge between DataFables' saved data and FablesCore's records.
//
// DataFables keeps its storage exactly as it was (datafables:* keys, history records keyed
// "date/slot" or "U-312", saved games with their guesses). Nothing is copied or converted: the
// core reads and writes through this adapter, so every streak, point and saved game carries over.
import { grade } from '../core/grade.js';
import { dayId, tableId, unlimitedId } from '../core/ids.js';
import { SET_SLOTS, SLOT_LETTERS, recordKey } from '../core/sets.js';
import { currentRecords } from '../core/stats.js';
import { isUnlimitedRecord, unlimitedKey } from '../core/unlimited.js';

const LETTER_SLOT = Object.fromEntries(Object.entries(SLOT_LETTERS).map(([slot, letter]) => [letter, slot]));

// ---------- pure mapping (tested in test/records.test.js)

// One DataFables history record, as the core sees it.
export function toCoreRecord(r) {
  const common = { solved: !!r.solved, attempts: r.guesses, maxAttempts: r.max, category: r.category, ...(r.classCode && { classCode: r.classCode }) };
  if (isUnlimitedRecord(r)) {
    return { id: unlimitedId(r.number), serial: r.number, track: 'unlimited', date: r.date, at: r.playedAt, ...common };
  }
  const base = { serial: r.number, track: 'daily', date: r.date, onTime: r.scored !== false, at: r.playedAt ?? `${r.date}T12:00:00`, ...common };
  if (r.slot) {
    return { ...base, id: tableId(r.number, r.slot), set: dayId(r.number), part: SLOT_LETTERS[r.slot], parts: SET_SLOTS.length };
  }
  // A single-table day from before daily sets.
  return { ...base, id: Number.isInteger(r.number) ? dayId(r.number) : `df-date-${r.date}` };
}

// All of a player's history, as the core sees it. A day's old single-table record stops counting
// once that day's set has been played (DataFables' own rule, from core/stats.js), so a day is
// never counted twice.
export const toCoreRecords = (history) => currentRecords(Object.values(history)).map(toCoreRecord);

// A core record, plus what the provider knows about the puzzle, as a DataFables history record.
export function fromCoreRecord(entry, meta) {
  const shared = {
    mode: meta.mode,
    category: meta.category,
    solved: entry.solved,
    guesses: entry.attempts,
    max: entry.maxAttempts,
    difficulty: meta.difficulty,
    ...(entry.classCode && { classCode: entry.classCode }),
  };
  if (meta.series === 'unlimited') {
    return { key: unlimitedKey(meta.number), record: { series: 'unlimited', number: meta.number, tier: meta.tier, date: entry.date, playedAt: entry.at, ...shared, scored: false } };
  }
  return {
    key: recordKey(meta.date, meta.slot),
    record: { date: meta.date, ...(Number.isInteger(meta.number) && { number: meta.number }), ...(meta.slot && { slot: meta.slot }), ...shared, scored: entry.onTime !== false },
  };
}

// The saved-game key for a puzzle ID: "date/slot" for a daily table, "U-312" for Unlimited.
export function gameKeyFor(id, meta) {
  const u = /^df-u-(\d+)$/.exec(id);
  if (u) return unlimitedKey(Number(u[1]));
  if (!meta) return null;
  return recordKey(meta.date, meta.slot);
}

// Each guess's square in the shared grid: solved is green; right place or right family is yellow.
export function markFor(result) {
  if (result.solved) return 'hit';
  return result.location !== 'miss' || result.type !== 'wrong' ? 'near' : 'miss';
}

// ---------- the store adapter

const CURRENT_UNLIMITED = 'datafables:unlimited-current';

// `store` is site/store.js; `known(id)` gives the provider's facts about a loaded puzzle;
// `today` is the player's date; `onFinished(entry, meta)` lets the game log extras (difficulty log).
export function createAdapter({ store, known, today, onFinished }) {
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
      const { classCode } = store.loadSettings();
      const { key, record } = fromCoreRecord({ ...entry, ...(classCode && { classCode }) }, meta);
      if (store.loadHistory()[key]) return false;
      store.saveRecord({ ...record, ...(meta.series !== 'unlimited' && { playedAt: entry.at }) }, key);
      onFinished?.(entry, meta);
      return true;
    },
    solvedIds: () => new Set(records().filter((r) => r.solved).map((r) => r.id)),

    loadState(id) {
      if (id === '__intro:today') return store.hasSeenIntro() || null;
      if (id === '__intro:unlimited') return store.hasSeenUnlimitedIntro() || null;
      if (id === '__unlimited:current') return read(CURRENT_UNLIMITED);
      const meta = known(id);
      const key = gameKeyFor(id, meta);
      const saved = key && store.loadGame(key);
      if (!saved?.guesses?.length || !meta) return null;
      // Unlimited U-1 to U-500 were reissued with generator version 2; guesses saved against the
      // older table no longer point at the same rows, so that puzzle starts fresh.
      if (meta.series === 'unlimited' && (saved.generatorVersion ?? 1) !== (meta.generatorVersion ?? 1)) return null;
      // The same for any puzzle reissued since the guesses were saved.
      if (meta.series === 'unlimited' && (saved.reissue ?? 0) !== (meta.reissue ?? 0)) return null;
      const results = saved.guesses.map((g) => grade(meta.answer, g));
      // `v`: the puzzle version the guesses were made on. Saves from before versions were made on the
      // version that is current now (reissues were already handled above), so they count as it.
      return { answers: saved.guesses, marks: results.map(markFor), solved: results.some((r) => r.solved), v: saved.puzzleVersion ?? meta.puzzleVersion ?? 1 };
    },
    saveState(id, state) {
      if (id === '__intro:today') return state && store.markIntroSeen();
      if (id === '__intro:unlimited') return state && store.markUnlimitedIntroSeen();
      if (id === '__unlimited:current') return write(CURRENT_UNLIMITED, state);
      const meta = known(id);
      const key = gameKeyFor(id, meta);
      if (!key) return false;
      return store.saveGame(key, {
        guesses: state.answers,
        ...(state.v && { puzzleVersion: state.v }),
        scored: meta.series === 'unlimited' ? false : meta.date === today,
        ...(meta.series === 'unlimited' && { generatorVersion: meta.generatorVersion ?? 1, ...(meta.reissue && { reissue: meta.reissue }) }),
      });
    },

    settings: () => store.loadSettings(),
    saveSettings: (s) => store.saveSettings({ ...store.loadSettings(), ...s }),
  };
}

export { LETTER_SLOT };
