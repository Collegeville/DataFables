import { addDays, dayNumber } from './dates.js';
import { ALL_ANSWER_TYPES } from './defect-types.js';

// A record is written once per finished game:
// { date, mode, category, solved, guesses, max, difficulty, scored }
// `category` is the answer type on find days, or 'audit' / 'rule'.
// `scored` is true only for a puzzle finished as that day's puzzle (not from the archive).

export const CATEGORY_LABELS = {
  ...Object.fromEntries(ALL_ANSWER_TYPES.map((t) => [t.id, t.label])),
  clean: 'Recognizing clean data',
  audit: "Auditing a cleaner's work",
  rule: 'Choosing validation rules',
};

export function points(record) {
  return record.solved ? (record.max - record.guesses + 1) * (record.difficulty ?? 2) : 0;
}

const scoredSolved = (records) => new Set(records.filter((r) => r.scored && r.solved).map((r) => r.date));

// Today's puzzle still counts as pending, so an unplayed today does not break the streak.
export function currentStreak(records, today) {
  const solved = scoredSolved(records);
  let day = solved.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (solved.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

export function maxStreak(records) {
  const days = [...scoredSolved(records)].map(dayNumber).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && d === days[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export function summary(records, today) {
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

export function weekly(records, today) {
  const from = dayNumber(today) - 6;
  const week = records.filter((r) => dayNumber(r.date) >= from && dayNumber(r.date) <= dayNumber(today));
  const scored = week.filter((r) => r.scored);
  return {
    played: scored.length,
    solved: scored.filter((r) => r.solved).length,
    practice: week.length - scored.length,
    ...strengths(week),
  };
}

const MODE_LABELS = { find: 'Find day', audit: 'Audit day', rule: 'Rule day' };

function describeResult(mode, result) {
  if (mode === 'find') return `${result.location} · ${result.type} type`;
  return result.solved ? 'right' : 'wrong';
}

export const puzzleName = (puzzle) => (Number.isInteger(puzzle.number) ? `DataFables #${puzzle.number}` : 'DataFables');

// Spoiler-free by construction: only per-guess signals, never locations, values or type names.
export function shareText({ puzzle, results, solved, max, streak, scored, url }) {
  const [y, m, d] = puzzle.date.split('-').map(Number);
  const dateLabel = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const lines = [
    `${puzzleName(puzzle)} · ${dateLabel} · ${MODE_LABELS[puzzle.mode] ?? 'Find day'}${scored ? '' : ' (practice)'}`,
    solved ? `Solved in ${results.length}/${max}` : `Not solved (${max}/${max})`,
    ...results.map((r, i) => `  guess ${i + 1}: ${describeResult(puzzle.mode, r)}`),
  ];
  if (scored) lines.push(`Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`);
  if (url) lines.push(url);
  return lines.join('\n');
}
