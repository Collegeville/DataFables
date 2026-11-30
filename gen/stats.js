import { addDays, dayNumber } from './dates.js';
import { ALL_ANSWER_TYPES } from './defect-types.js';
import { SET_SLOTS, SLOT_LABELS, SLOT_LETTERS } from './sets.js';

// A record is written once per finished table:
// { date, mode, category, solved, guesses, max, difficulty, scored, slot?, number?, classCode? }
// `category` is the answer type on find tables, or 'audit' / 'rule'.
// `scored` is true only for a table finished as that day's puzzle (not from the archive).
// `slot` exists only on daily-set tables; records without it come from single-table days.

export const CATEGORY_LABELS = {
  ...Object.fromEntries(ALL_ANSWER_TYPES.map((t) => [t.id, t.label])),
  clean: 'Recognizing clean data',
  audit: "Auditing a cleaner's work",
  rule: 'Choosing validation rules',
};

export function points(record) {
  return record.solved ? (record.max - record.guesses + 1) * (record.difficulty ?? 2) : 0;
}

// Days that keep a streak going. A daily set counts once all three tables were played that day,
// solved or not. A single-table day (no slot) counts exactly as it always did: solved that day.
export function streakDays(records) {
  const slotsByDate = new Map();
  const days = new Set();
  for (const r of records) {
    if (!r.scored) continue;
    if (!r.slot) {
      if (r.solved) days.add(r.date);
      continue;
    }
    const slots = slotsByDate.get(r.date) ?? new Set();
    slots.add(r.slot);
    slotsByDate.set(r.date, slots);
  }
  for (const [date, slots] of slotsByDate) if (SET_SLOTS.every((s) => slots.has(s))) days.add(date);
  return days;
}

export const setsCompleted = (records) => [...streakDays(records)]
  .filter((date) => records.some((r) => r.date === date && r.slot)).length;

// Today still counts as pending, so an unfinished today does not break the streak.
export function currentStreak(records, today) {
  const counted = streakDays(records);
  let day = counted.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (counted.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

export function maxStreak(records) {
  const days = [...streakDays(records)].map(dayNumber).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && d === days[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

// Daily sets were moved back to launch day, so #1 and #2 were reissued as sets. Once a player has
// played a date's set, that set's records replace the date's old single-table record in totals
// (the record itself stays stored). Until then the old record still counts, keeping streaks whole.
export function currentRecords(records) {
  const setDates = new Set(records.filter((r) => r.slot).map((r) => r.date));
  return records.filter((r) => r.slot || r.series === 'unlimited' || !setDates.has(r.date));
}

export function summary(all, today) {
  const records = currentRecords(all);
  const scored = records.filter((r) => r.scored);
  const solved = scored.filter((r) => r.solved);
  const distribution = {};
  for (const r of solved) distribution[r.guesses] = (distribution[r.guesses] ?? 0) + 1;
  return {
    played: scored.length,
    solved: solved.length,
    winRate: scored.length ? Math.round((100 * solved.length) / scored.length) : 0,
    currentStreak: currentStreak(records, today),
    maxStreak: maxStreak(records),
    points: scored.reduce((sum, r) => sum + points(r), 0),
    setsCompleted: setsCompleted(records),
    distribution,
  };
}

// Skill tracking uses every game, practice included.
export function byCategory(records) {
  const map = new Map();
  for (const r of records) {
    const c = map.get(r.category) ?? { category: r.category, attempts: 0, solved: 0, firstTry: 0 };
    c.attempts++;
    if (r.solved) c.solved++;
    if (r.solved && r.guesses === 1) c.firstTry++;
    map.set(r.category, c);
  }
  return [...map.values()]
    .map((c) => ({ ...c, accuracy: c.solved / c.attempts, label: CATEGORY_LABELS[c.category] ?? c.category }))
    .sort((a, b) => b.accuracy - a.accuracy || b.attempts - a.attempts);
}

export function strengths(records) {
  const cats = byCategory(records);
  return {
    reliable: cats.filter((c) => c.attempts >= 2 && c.accuracy >= 0.75),
    needsWork: cats.filter((c) => c.accuracy < 0.5),
    weakest: cats.length ? [...cats].sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)[0] : null,
  };
}

export function weekly(all, today) {
  const records = currentRecords(all);
  const from = dayNumber(today) - 6;
  const week = records.filter((r) => dayNumber(r.date) >= from && dayNumber(r.date) <= dayNumber(today));
  const scored = week.filter((r) => r.scored);
  return {
    played: scored.length,
    solved: scored.filter((r) => r.solved).length,
    practice: week.length - scored.length,
    setsCompleted: setsCompleted(week),
    ...strengths(week),
  };
}

const MODE_LABELS = { find: 'Find day', audit: 'Audit day', rule: 'Rule day' };

function describeResult(mode, result) {
  if (mode === 'find') return `${result.location} · ${result.type} type`;
  return result.solved ? 'right' : 'wrong';
}

// "#47" for a single-table day; "#47a" for the first table of a daily set; "U-312" for Unlimited.
export function puzzleTag(puzzle) {
  if (!Number.isInteger(puzzle.number)) return '';
  if (puzzle.series === 'unlimited') return `U-${puzzle.number}`;
  return `#${puzzle.number}${puzzle.slot ? SLOT_LETTERS[puzzle.slot] : ''}`;
}

export const puzzleName = (puzzle) => (puzzleTag(puzzle) ? `DataFables ${puzzleTag(puzzle)}` : 'DataFables');

function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// Spoiler-free by construction: only per-guess signals, never locations, values or type names.
// Unlimited puzzles show their level and the player's run instead of a date and streak.
export function shareText({ puzzle, results, solved, max, streak, scored, url, run }) {
  const unlimited = puzzle.series === 'unlimited';
  const header = unlimited
    ? `${puzzleName(puzzle)} · Unlimited · Level ${puzzle.tier}`
    : `${puzzleName(puzzle)} · ${shortDate(puzzle.date)} · ${MODE_LABELS[puzzle.mode] ?? 'Find day'}${scored ? '' : ' (practice)'}`;
  const lines = [
    header,
    solved ? `Solved in ${results.length}/${max}` : `Not solved (${max}/${max})`,
    ...results.map((r, i) => `  guess ${i + 1}: ${describeResult(puzzle.mode, r)}`),
  ];
  if (unlimited) lines.push(`Run: ${run}`);
  else if (scored) lines.push(`Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`);
  if (url) lines.push(url);
  return lines.join('\n');
}

// One header line, one line per table, then the streak. `tables` is [{ slot, solved, guesses, max }].
export function setShareText({ date, number, tables, streak, scored, url }) {
  const name = Number.isInteger(number) ? `DataFables #${number}` : 'DataFables';
  const lines = [`${name} · ${shortDate(date)} · Daily set${scored ? '' : ' (practice)'}`];
  for (const t of tables) {
    const tag = Number.isInteger(number) ? `${number}${SLOT_LETTERS[t.slot]}` : SLOT_LETTERS[t.slot];
    const result = t.solved ? `solved in ${t.guesses}/${t.max}` : `missed (${t.max}/${t.max})`;
    lines.push(`  ${tag.padEnd(4)} ${SLOT_LABELS[t.slot].padEnd(5)}  ${result}`);
  }
  if (scored) lines.push(`Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`);
  if (url) lines.push(url);
  return lines.join('\n');
}
