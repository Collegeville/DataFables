// Families group defects a careful player could confuse; a guess in the right family earns "close".
(function (DataFables) {
  'use strict';

const FAMILIES = {
  records: 'Rows and keys',
  values: 'Values',
  format: 'Formatting',
};

const DEFECT_TYPES = [
  { id: 'duplicate_row', label: 'Duplicate row', hint: 'The same record appears twice', family: 'records' },
  { id: 'format_inconsistency', label: 'Format inconsistency', hint: 'Written differently from the rest of its column', family: 'format' },
  { id: 'sentinel_value', label: 'Sentinel value', hint: 'A placeholder code standing in for missing data', family: 'values' },
  { id: 'out_of_range', label: 'Out-of-range value', hint: 'A value that cannot be real', family: 'values' },
  { id: 'referential_break', label: 'Referential break', hint: 'An ID that points to nothing', family: 'records' },
];

const CLEAN = { id: 'clean', label: 'Data is clean', hint: 'Nothing here needs fixing' };

const ALL_ANSWER_TYPES = [...DEFECT_TYPES, CLEAN];

function typeLabel(id) {
  return ALL_ANSWER_TYPES.find((t) => t.id === id)?.label ?? id;
}

function familyOf(id) {
  return DEFECT_TYPES.find((t) => t.id === id)?.family ?? null;
}

// 'right', 'close' (different type, same family), or 'wrong'.
function typeTier(guessType, answerType) {
  if (guessType === answerType) return 'right';
  const family = familyOf(guessType);
  return family && family === familyOf(answerType) ? 'close' : 'wrong';
}

Object.assign(DataFables, { FAMILIES, DEFECT_TYPES, CLEAN, ALL_ANSWER_TYPES, typeLabel, familyOf, typeTier });
})(typeof module === 'object' && module.exports
  ? ((module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
