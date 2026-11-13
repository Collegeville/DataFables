// Every change to what the app stores is one step here, run once at startup, one version at a time.
// Rules: never rename or clear an existing key; add fields; keep a backup until the new write succeeds.

export const SCHEMA_VERSION = 1;

export const KEYS = {
  history: 'datafables:history',
  settings: 'datafables:settings',
  meta: 'datafables:meta',
  introSeen: 'datafables:intro-seen',
  gamePrefix: 'datafables:game:',
  backupPrefix: 'datafables:backup:v',
};

const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fn(v)]));

// STEPS[i] upgrades data from version i to version i + 1.
const STEPS = [
  // 0 -> 1: stamp every history record and saved game with its schema version.
  (data) => ({
    ...data,
    history: mapValues(data.history, (r) => ({ ...r, schemaVersion: 1 })),
    games: mapValues(data.games, (g) => ({ ...g, schemaVersion: 1 })),
  }),
];

export function upgradeData(data, fromVersion = 0) {
  if (fromVersion > SCHEMA_VERSION) throw new Error(`Data is from a newer version (${fromVersion}) of DataFables`);
  let out = { history: {}, games: {}, settings: {}, ...data };
  for (let v = fromVersion; v < SCHEMA_VERSION; v++) out = STEPS[v](out);
  return out;
}

function parse(raw, fallback) {
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// `store` is { keys(): string[], get(key): string | null, set(key, value: string): void }.
export function storedVersion(store) {
  return parse(store.get(KEYS.meta), {})?.schemaVersion ?? 0;
}

export function readData(store) {
  const games = {};
  for (const key of store.keys()) {
    if (!key.startsWith(KEYS.gamePrefix)) continue;
    const game = parse(store.get(key), null);
    if (game) games[key.slice(KEYS.gamePrefix.length)] = game;
  }
  return {
    history: parse(store.get(KEYS.history), {}),
    games,
    settings: parse(store.get(KEYS.settings), {}),
  };
}

export function writeData(store, data) {
  store.set(KEYS.history, JSON.stringify(data.history));
  for (const [date, game] of Object.entries(data.games)) store.set(`${KEYS.gamePrefix}${date}`, JSON.stringify(game));
  store.set(KEYS.settings, JSON.stringify(data.settings));
}

// Returns the version the store is at afterwards. If a write throws, the version marker is not
// advanced, the original data stays readable (plus a backup copy), and the next startup retries.
export function migrateStorage(store) {
  const from = storedVersion(store);
  if (from >= SCHEMA_VERSION) return from;
  const data = readData(store);
  const backupKey = `${KEYS.backupPrefix}${from}`;
  if (store.get(backupKey) == null) store.set(backupKey, JSON.stringify(data));
  writeData(store, upgradeData(data, from));
  store.set(KEYS.meta, JSON.stringify({ schemaVersion: SCHEMA_VERSION }));
  return SCHEMA_VERSION;
}
