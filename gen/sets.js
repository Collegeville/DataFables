// A daily set is three tables played in a fixed order. The rule table reuses the find table,
// so later tables stay locked until earlier ones are finished.
export const SET_SLOTS = ['find', 'audit', 'rule'];
export const SLOT_LETTERS = { find: 'a', audit: 'b', rule: 'c' };
export const SLOT_LABELS = { find: 'Find', audit: 'Audit', rule: 'Rule' };

export const slotFromLetter = (letter) => SET_SLOTS.find((s) => SLOT_LETTERS[s] === letter) ?? null;

export function nextSlot(slot) {
  const i = SET_SLOTS.indexOf(slot);
  return i >= 0 && i < SET_SLOTS.length - 1 ? SET_SLOTS[i + 1] : null;
}

// History and saved games for set tables live under "date/slot"; single-table days keep "date".
export const recordKey = (date, slot) => (slot ? `${date}/${slot}` : date);

// `done` maps slot -> { solved } for each finished table.
export function setProgress(done) {
  const current = SET_SLOTS.find((s) => !done[s]) ?? null;
  const steps = SET_SLOTS.map((slot) => {
    const d = done[slot];
    let state = 'locked';
    if (d) state = d.solved ? 'solved' : 'missed';
    else if (slot === current) state = 'current';
    return { slot, letter: SLOT_LETTERS[slot], label: SLOT_LABELS[slot], state, open: state !== 'locked' };
  });
  return { steps, current, complete: current === null };
}

// A class code tags records so a student can export stats for an instructor. No server sees it.
export function parseClassCode(raw) {
  const code = (raw ?? '').trim();
  return /^[A-Za-z0-9_-]{1,32}$/.test(code) ? code : null;
}
