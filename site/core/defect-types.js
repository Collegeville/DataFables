export const DEFECT_TYPES = [
  { id: 'duplicate_row', label: 'Duplicate row' },
  { id: 'format_inconsistency', label: 'Format inconsistency' },
  { id: 'sentinel_value', label: 'Sentinel value' },
  { id: 'out_of_range', label: 'Out-of-range value' },
  { id: 'referential_break', label: 'Referential break' },
];

export const CLEAN = { id: 'clean', label: 'Data is clean' };

export const ALL_ANSWER_TYPES = [...DEFECT_TYPES, CLEAN];
