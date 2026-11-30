// Permanent puzzle IDs, as FablesCore requires. They are written into every published file by the
// generator and pinned by the reproduce check, so once a puzzle is out its ID never changes.
// They read like the numbers players already see: day #47 is df-47, its tables df-47a, df-47b,
// df-47c, and Unlimited U-312 is df-u-312.
import { SLOT_LETTERS } from './sets.js';

export const dayId = (number) => `df-${number}`;
export const tableId = (number, slot) => `df-${number}${SLOT_LETTERS[slot] ?? ''}`;
export const unlimitedId = (number) => `df-u-${number}`;

// A copy of a published file with its IDs added. Nothing else changes.
export function withIds(file) {
  if (file.series === 'unlimited') return { id: unlimitedId(file.number), ...file };
  if (file.kind === 'set') {
    return { id: dayId(file.number), ...file, tables: file.tables.map((t) => ({ id: tableId(file.number, t.slot), ...t })) };
  }
  return { id: dayId(file.number), ...file }; // a single-table day from before daily sets
}
