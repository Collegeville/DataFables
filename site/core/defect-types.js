export const DEFECT_TYPES = [
  { id: 'duplicate_row', label: 'Duplicate row', hint: 'The same record appears twice' },
  { id: 'format_inconsistency', label: 'Format inconsistency', hint: 'Written differently from the rest of its column' },
  { id: 'sentinel_value', label: 'Sentinel value', hint: 'A placeholder code standing in for missing data' },
  { id: 'out_of_range', label: 'Out-of-range value', hint: 'A value that cannot be real' },
  { id: 'referential_break', label: 'Referential break', hint: 'An ID that points to nothing' },
];

export const CLEAN = { id: 'clean', label: 'Data is clean', hint: 'Nothing here needs fixing' };

export const ALL_ANSWER_TYPES = [...DEFECT_TYPES, CLEAN];

export function typeLabel(id) {
  return ALL_ANSWER_TYPES.find((t) => t.id === id)?.label ?? id;
}
