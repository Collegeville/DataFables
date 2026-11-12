import { DEFECT_TYPES } from './defect-types.js';
import { dayNumber } from './dates.js';
import { createRng } from './rng.js';

export const CYCLE_DAYS = 8;

// Placeholder until the semester-aware calendar exists: every 8-day cycle holds each puzzle
// type once in a date-seeded order, so the weekday predicts nothing. Rule day always
// directly follows a defect day, since it asks about that day's defect.
export function planForDate(date, salt = '') {
  const n = dayNumber(date);
  const cycle = Math.floor(n / CYCLE_DAYS);
  const rng = createRng(`${salt}datafables-cycle:${cycle}`);
  const defects = DEFECT_TYPES.map((t) => t.id);
  const slots = rng.shuffle([...defects, 'clean', 'audit']);
  const defectSlots = slots.flatMap((t, i) => (defects.includes(t) ? [i] : []));
  slots.splice(rng.pick(defectSlots) + 1, 0, 'rule');
  return { type: slots[n - cycle * CYCLE_DAYS], difficulty: 2 };
}
