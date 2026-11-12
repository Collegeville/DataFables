import { DEFECT_TYPES } from './defect-types.js';
import { dayNumber } from './dates.js';
import { createRng } from './rng.js';

// Placeholder until the semester-aware calendar exists: each Monday-to-Sunday week covers
// every defect type plus one clean day, in a date-seeded order, so the weekday predicts nothing.
export function planForDate(date, salt = '') {
  const n = dayNumber(date);
  const week = Math.floor((n + 3) / 7);
  const weekday = (n + 3) % 7;
  const rng = createRng(`${salt}datafables-week:${week}`);
  const ids = DEFECT_TYPES.map((t) => t.id);
  const slots = rng.shuffle([...ids, 'clean', rng.pick(ids)]);
  return { type: slots[weekday], difficulty: 2 };
}
