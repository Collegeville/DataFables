// How DataFables counted streaks and totals from its own saved records before it moved to
// FablesCore's storage, kept so the tests can check that the move changes none of them.
import { addDays, dayNumber } from '../../gen/dates.js';
import { SET_SLOTS } from '../../gen/sets.js';
import { currentRecords } from '../../game/legacy.js';

export { currentRecords };

// A record was written once per finished table:
// { date, mode, category, solved, guesses, max, difficulty, scored, slot?, number? }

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
    setsCompleted: setsCompleted(records),
    distribution,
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
  };
}


// Unlimited runs: solves in a row, in the order played.
export function runs(records) {
  const list = records.filter((r) => r.series === 'unlimited').sort((a, b) => (a.playedAt ?? '').localeCompare(b.playedAt ?? ''));
  let best = 0;
  let current = 0;
  for (const r of list) {
    current = r.solved ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best, played: list.length, solved: list.filter((r) => r.solved).length };
}
