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

export function parseImport(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That file is not a DataFables stats export.');
  }
  if (file?.format !== MARKER || typeof file.history !== 'object') throw new Error('That file is not a DataFables stats export.');
  return upgradeData({ history: file.history, games: file.games ?? {}, settings: file.settings ?? {} }, file.schemaVersion ?? 0);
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
  for (const [date, game] of Object.entries(incoming.games)) {
    const mine = games[date];
    if (!mine || (game.guesses?.length ?? 0) > (mine.guesses?.length ?? 0)) games[date] = game;
  }
  return { history, games, settings: { ...incoming.settings, ...local.settings }, added, upgraded };
}
