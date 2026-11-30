import { SCHEMA_VERSION, upgradeData } from './migrate.js';

const MARKER = 'datafables-stats';

export function exportData(data, now = new Date()) {
  return {
    format: MARKER,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    history: data.history,
    games: data.games,
    settings: data.settings,
  };
}

// A parsed export (from FablesCore's "Your data", or a file saved by DataFables before it), upgraded
// to the current schema.
export function parseImportData(file) {
  if (file?.format !== MARKER || typeof file.history !== 'object') throw new Error('That file is not saved DataFables progress.');
  return upgradeData({ history: file.history, games: file.games ?? {}, settings: file.settings ?? {} }, file.schemaVersion ?? 0);
}

export function parseImport(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That file is not saved DataFables progress.');
  }
  return parseImportData(file);
}

// Merge by date. A solved day is never replaced by an unsolved one; otherwise the device's own data wins.
export function mergeData(local, incoming) {
  const history = { ...local.history };
  let added = 0;
  let upgraded = 0;
  for (const [date, record] of Object.entries(incoming.history)) {
    const mine = history[date];
    if (!mine) {
      history[date] = record;
      added++;
    } else if (!mine.solved && record.solved) {
      history[date] = record;
      upgraded++;
    }
  }
  const games = { ...local.games };
  let inProgress = 0;
  for (const [date, game] of Object.entries(incoming.games)) {
    const mine = games[date];
    if (!mine || (game.guesses?.length ?? 0) > (mine.guesses?.length ?? 0)) {
      games[date] = game;
      if (game.guesses?.length && !history[date]) inProgress++;
    }
  }
  return { history, games, settings: { ...incoming.settings, ...local.settings }, added, upgraded, inProgress };
}
