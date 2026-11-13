import { KEYS, SCHEMA_VERSION, migrateStorage, readData, writeData } from './core/migrate.js';
import { recordKey } from './core/sets.js';

// localStorage can be missing or throw (private mode, blocked storage); the game still works for the visit.
const storage = {
  keys() {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
    return out;
  },
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function runMigrations() {
  try {
    return migrateStorage(storage);
  } catch {
    return null;
  }
}

export const hasSeenIntro = () => read(KEYS.introSeen, false);
export const markIntroSeen = () => write(KEYS.introSeen, true);
// A separate first-visit card for Unlimited, so players who already dismissed Today's still see it.
const UNLIMITED_INTRO = 'datafables:intro-seen-unlimited';
export const hasSeenUnlimitedIntro = () => read(UNLIMITED_INTRO, false);
export const markUnlimitedIntroSeen = () => write(UNLIMITED_INTRO, true);

// `key` is a date for single-table days or "date/slot" for daily-set tables (see core/sets.js).
export const loadGame = (key) => read(`${KEYS.gamePrefix}${key}`, null);
export const saveGame = (key, game) => write(`${KEYS.gamePrefix}${key}`, { ...game, schemaVersion: SCHEMA_VERSION });
export const loadHistory = () => read(KEYS.history, {});

// Unlimited records pass their own key ("U-312"); daily records are keyed by date and slot.
export function saveRecord(record, key = recordKey(record.date, record.slot)) {
  const history = loadHistory();
  if (history[key]) return;
  history[key] = { ...record, schemaVersion: SCHEMA_VERSION };
  write(KEYS.history, history);
}

const DEFAULT_SETTINGS = { sound: false, classCode: null, calibrate: false };

// Opt-in difficulty log: guess counts per table and its generator knobs, kept on this device only.
const CALIBRATION = 'datafables:calibration';
export const loadCalibration = () => read(CALIBRATION, {});
export function logCalibration(key, entry) {
  const log = loadCalibration();
  if (log[key]) return;
  log[key] = entry;
  write(CALIBRATION, log);
}
export const clearCalibration = () => write(CALIBRATION, {});
export const loadSettings = () => ({ ...DEFAULT_SETTINGS, ...read(KEYS.settings, {}) });
export const saveSettings = (settings) => write(KEYS.settings, settings);

export function readAll() {
  try {
    return readData(storage);
  } catch {
    return { history: {}, games: {}, settings: {} };
  }
}

export function writeAll(data) {
  try {
    writeData(storage, data);
    return true;
  } catch {
    return false;
  }
}
