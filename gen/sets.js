// A daily set is three tables played in a fixed order. The rule table reuses the find table,
// so later tables stay locked until earlier ones are finished.
(function (DataFables) {
  'use strict';

const SET_SLOTS = ['find', 'audit', 'rule'];
const SLOT_LETTERS = { find: 'a', audit: 'b', rule: 'c' };
const SLOT_LABELS = { find: 'Find', audit: 'Audit', rule: 'Rule' };

// History and saved games for set tables live under "date/slot"; single-table days keep "date".
const recordKey = (date, slot) => (slot ? `${date}/${slot}` : date);

Object.assign(DataFables, { SET_SLOTS, SLOT_LETTERS, SLOT_LABELS, recordKey });
})(typeof module === 'object' && module.exports
  ? ((module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
