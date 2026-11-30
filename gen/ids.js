// Permanent puzzle IDs, in the form every Fables game uses: day #47 is df-d-0047, its tables
// df-d-0047a, df-d-0047b and df-d-0047c, and Unlimited U-312 is df-u-312.
(function (DataFables) {
  'use strict';

const { SLOT_LETTERS } = DataFables;

const dayId = (number) => `df-d-${String(number).padStart(4, '0')}`;
const tableId = (number, slot) => `${dayId(number)}${SLOT_LETTERS[slot] ?? ''}`;
const unlimitedId = (number) => `df-u-${number}`;
const unlimitedSerial = (id) => {
  const m = /^df-u-(\d+)$/.exec(id ?? '');
  return m ? Number(m[1]) : null;
};

// Unlimited puzzles from the pool that DataFables served until 2026-11-30. They are no longer
// served; the ID only keeps their results apart from the new puzzles' (see game/legacy.js).
const retiredUnlimitedId = (number) => `df-u1-${number}`;

// IDs from before 2026-12-01 (df-47, df-47a) as today's IDs, so old shared links still open.
function currentId(id) {
  const m = /^df-(\d+)([abc]?)$/.exec(id ?? '');
  return m ? `${dayId(Number(m[1]))}${m[2]}` : id;
}

// A copy of a generated file with its IDs added. Nothing else changes.
function withIds(file) {
  if (file.series === 'unlimited') return { id: unlimitedId(file.number), ...file };
  if (file.kind === 'set') {
    return { id: dayId(file.number), ...file, tables: file.tables.map((t) => ({ id: tableId(file.number, t.slot), ...t })) };
  }
  return { id: dayId(file.number), ...file }; // a single-table day from before daily sets
}

Object.assign(DataFables, { dayId, tableId, unlimitedId, unlimitedSerial, retiredUnlimitedId, currentId, withIds });
})(typeof module === 'object' && module.exports
  ? (require('./sets.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
