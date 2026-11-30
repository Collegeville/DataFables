// A daily set is three tables played in a fixed order. The rule table reuses the find table,
// so later tables stay locked until earlier ones are finished.
export const SET_SLOTS = ['find', 'audit', 'rule'];
export const SLOT_LETTERS = { find: 'a', audit: 'b', rule: 'c' };
export const SLOT_LABELS = { find: 'Find', audit: 'Audit', rule: 'Rule' };

// History and saved games for set tables live under "date/slot"; single-table days keep "date".
export const recordKey = (date, slot) => (slot ? `${date}/${slot}` : date);
