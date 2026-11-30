// Helpers shared by the table domains.
(function (DataFables) {
  'use strict';

const { dayNumber, fromDayNumber } = DataFables;

const FIRST = ['Ava', 'Liam', 'Noah', 'Mia', 'Sofia', 'Mateo', 'Amara', 'Kenji', 'Priya', 'Omar',
  'Elena', 'Jonah', 'Zara', 'Diego', 'Hana', 'Luca', 'Nia', 'Ravi', 'Ingrid', 'Tomás',
  'Leila', 'Chen', 'Maya', 'Felix', 'Aisha', 'Owen', 'Yuki', 'Sami', 'Iris', 'Kofi'];
const LAST = ['Patel', 'Garcia', 'Kim', 'Nguyen', 'Okafor', 'Rossi', 'Silva', 'Cohen', 'Haddad',
  'Larsen', 'Moreno', 'Tanaka', 'Novak', 'Mensah', 'Dubois', 'Kowalski', 'Reyes', 'Singh',
  'Ito', 'Fischer'];

function uniqueNames(rng, n) {
  const seen = new Set();
  const out = [];
  while (out.length < n) {
    const name = `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function randomDate(rng, from, to) {
  return fromDayNumber(rng.int(dayNumber(from), dayNumber(to)));
}

Object.assign(DataFables, { uniqueNames, randomDate });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
