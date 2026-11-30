(function (DataFables) {
  'use strict';

const DAY_MS = 86400000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// Days since 1970-01-01, computed in UTC so the result never depends on the host time zone.
function dayNumber(iso) {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS;
}

function fromDayNumber(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

function isValidIsoDate(s) {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  return fromDayNumber(dayNumber(s)) === s;
}

function addDays(iso, days) {
  return fromDayNumber(dayNumber(iso) + days);
}

function toUsSlash(iso) {
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

function toLongForm(iso) {
  const [y, m, d] = iso.split('-');
  return `${MONTHS[+m - 1]} ${+d}, ${y}`;
}

// Local calendar date in the player's time zone.
function localToday(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

Object.assign(DataFables, { ISO_DATE, dayNumber, fromDayNumber, isValidIsoDate, addDays, toUsSlash, toLongForm, localToday });
})(typeof module === 'object' && module.exports
  ? ((module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
