import { ALL_ANSWER_TYPES } from './defect-types.js';
import { SLOT_LETTERS } from './sets.js';

export const CATEGORY_LABELS = {
  ...Object.fromEntries(ALL_ANSWER_TYPES.map((t) => [t.id, t.label])),
  clean: 'Recognizing clean data',
  audit: "Auditing a cleaner's work",
  rule: 'Choosing validation rules',
};

// "#47" for a single-table day; "#47a" for the first table of a daily set; "U-312" for Unlimited.
export function puzzleTag(puzzle) {
  if (!Number.isInteger(puzzle.number)) return '';
  if (puzzle.series === 'unlimited') return `U-${puzzle.number}`;
  return `#${puzzle.number}${puzzle.slot ? SLOT_LETTERS[puzzle.slot] : ''}`;
}
