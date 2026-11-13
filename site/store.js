// localStorage can be missing or throw (private mode, blocked storage); the game still works for the visit.
const GAME = (date) => `datafables:game:${date}`;
const HISTORY = 'datafables:history';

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
  } catch {
    // ignore: see note above
  }
}

export const hasSeenIntro = () => read('datafables:intro-seen', false);
export const markIntroSeen = () => write('datafables:intro-seen', true);

export const loadGame = (date) => read(GAME(date), null);
export const saveGame = (date, game) => write(GAME(date), game);
export const loadHistory = () => read(HISTORY, {});

export function saveRecord(record) {
  const history = loadHistory();
  if (history[record.date]) return;
  history[record.date] = record;
  write(HISTORY, history);
}
