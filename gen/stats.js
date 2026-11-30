(function (DataFables) {
  'use strict';

const { ALL_ANSWER_TYPES } = DataFables;
const { SLOT_LETTERS } = DataFables;

const CATEGORY_LABELS = {
  ...Object.fromEntries(ALL_ANSWER_TYPES.map((t) => [t.id, t.label])),
  clean: 'Recognizing clean data',
  audit: "Auditing a cleaner's work",
  rule: 'Choosing validation rules',
};

// "#47" for a single-table day; "#47a" for the first table of a daily set; "U-312" for Unlimited.
function puzzleTag(puzzle) {
  if (!Number.isInteger(puzzle.number)) return '';
  if (puzzle.series === 'unlimited') return `U-${puzzle.number}`;
  return `#${puzzle.number}${puzzle.slot ? SLOT_LETTERS[puzzle.slot] : ''}`;
}

Object.assign(DataFables, { CATEGORY_LABELS, puzzleTag });
})(typeof module === 'object' && module.exports
  ? (require('./defect-types.js'), require('./sets.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
