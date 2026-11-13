import { KEYS, SCHEMA_VERSION, migrateStorage, readData, writeData } from './core/migrate.js';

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

export const loadGame = (date) => read(`${KEYS.gamePrefix}${date}`, null);
export const saveGame = (date, game) => write(`${KEYS.gamePrefix}${date}`, { ...game, schemaVersion: SCHEMA_VERSION });
export const loadHistory = () => read(KEYS.history, {});

export function saveRecord(record) {
  const history = loadHistory();
  if (history[record.date]) return;
  history[record.date] = { ...record, schemaVersion: SCHEMA_VERSION };
  write(KEYS.history, history);
}

const DEFAULT_SETTINGS = { sound: false };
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
