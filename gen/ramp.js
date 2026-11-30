// The weekly ramp (generator version 3), from config.rampFrom on.
//
// Monday to Saturday climb from level 1 to 6 and Sunday is the capstone. Each week's Monday to
// Saturday holds every defect type once and one clean table, in a seeded shuffle, so the weekday
// never gives the answer away. The capstone revisits one of the week's defect types (never
// Saturday's) at the hardest settings. Generator only: never shipped to the browser.
(function (DataFables) {
  'use strict';

const { addDays, dayNumber } = DataFables;
const { DEFECT_TYPES } = DataFables;
const { createRng } = DataFables;

const CAPSTONE = 7;

// The find table's settings per level. Every step up adds two rows and one decoy (an unusual but
// valid value); from Thursday the defect itself is the subtler version.
function findKnobs(level) {
  const l = Math.min(level, CAPSTONE);
  return { difficulty: l >= 4 ? 3 : 1, rows: 10 + 2 * (l - 1), decoys: l - 1 };
}

const isRampDay = (date, config = {}) => !!config.rampFrom && dayNumber(date) >= dayNumber(config.rampFrom);

// 1 (Monday) to 6 (Saturday), or CAPSTONE on Sunday. 1970-01-01 was a Thursday.
function levelFor(date) {
  const weekday = (((dayNumber(date) + 4) % 7) + 7) % 7;
  return weekday === 0 ? CAPSTONE : weekday;
}

const mondayOf = (date) => addDays(date, -(levelFor(date) === CAPSTONE ? 6 : levelFor(date) - 1));

const weekDays = (monday) => createRng(`datafables-ramp-week:${monday}`).shuffle([...DEFECT_TYPES.map((t) => t.id), 'clean']);

// The find type for every day of the week containing `date`. Monday to Saturday is a shuffle of
// every defect type and one clean table. The Sunday capstone goes to the week's defect type that
// has waited longest since its last capstone (never Saturday's), so capstones rotate evenly.
// `rampFrom` is the ramp's first Monday; capstones are counted from there.
function weekPlan(date, rampFrom = mondayOf(date)) {
  const target = mondayOf(date);
  const lastCapstone = new Map(DEFECT_TYPES.map((t, i) => [t.id, -1 - i]));
  let days;
  let capstone;
  for (let monday = mondayOf(rampFrom), w = 0; dayNumber(monday) <= dayNumber(target); monday = addDays(monday, 7), w++) {
    days = weekDays(monday);
    capstone = DEFECT_TYPES.map((t) => t.id).filter((t) => t !== days[5])
      .sort((a, b) => lastCapstone.get(a) - lastCapstone.get(b))[0];
    lastCapstone.set(capstone, w);
  }
  return { monday: target, types: [...days, capstone] };
}

// How many times `type` has been the find type on ramp days before `date`. Each type's wording
// advances once per appearance, so it comes back only after every variant has been used.
function appearancesBefore(type, date, rampFrom) {
  let count = 0;
  for (let monday = rampFrom; dayNumber(monday) <= dayNumber(date); monday = addDays(monday, 7)) {
    const { types } = weekPlan(monday, rampFrom);
    types.forEach((t, i) => {
      if (t === type && dayNumber(addDays(monday, i)) < dayNumber(date)) count++;
    });
  }
  return count;
}

function rampPlan(date, rampFrom = date, phrasings = 5) {
  const level = levelFor(date);
  const { types } = weekPlan(date, mondayOf(rampFrom));
  const findType = types[level - 1];
  return {
    level, capstone: level === CAPSTONE, findType, ...findKnobs(level),
    phrasing: appearancesBefore(findType, date, mondayOf(rampFrom)) % phrasings,
  };
}

// ---------- difficulty score

// How well each defect type hides, before the settings: a duplicate row is easy to see; an ID
// that points to nothing takes cross-checking.
const TYPE_BASE = { duplicate_row: 0, out_of_range: 0.1, sentinel_value: 0.2, format_inconsistency: 0.3, referential_break: 0.5, clean: 0.25 };


// The find table counts most; audit and rule add a little for their size.
const WEIGHTS = { find: 0.6, audit: 0.2, rule: 0.2 };

// Subtlety comes from the level's setting (1 or 3) for every kind of table, clean ones included:
// on hard days a clean table is surrounded by more decoys, and a defect is the subtler version.
// Each level adds 1.0 (two rows, one decoy), Thursday adds another 1.0 for subtlety, and type
// differences stay under 0.5, so the score climbs every day from Monday to Saturday.
function findScore(table, type) {
  const k = table.knobs ?? {};
  const subtlety = (table.difficulty ?? 2) >= 3 ? 2 : 1;
  return subtlety + (TYPE_BASE[type] ?? 0) + 0.2 * (k.rows ?? table.rows.length) + 0.6 * (k.decoys ?? 0);
}

const auditScore = (table) => 1 + 0.1 * table.decisions.length;
const ruleScore = (table) => 1 + 0.1 * table.options.length + 0.05 * table.rows.length;

function setScore(find, audit, rule, type) {
  const inputs = {
    find: Math.round(findScore(find, type) * 100) / 100,
    audit: Math.round(auditScore(audit) * 100) / 100,
    rule: Math.round(ruleScore(rule) * 100) / 100,
  };
  const score = WEIGHTS.find * inputs.find + WEIGHTS.audit * inputs.audit + WEIGHTS.rule * inputs.rule;
  return { difficultyScore: Math.round(score * 100) / 100, difficultyInputs: inputs };
}

Object.assign(DataFables, { CAPSTONE, findKnobs, isRampDay, levelFor, mondayOf, weekPlan, appearancesBefore, rampPlan, TYPE_BASE, WEIGHTS, findScore, auditScore, ruleScore, setScore });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), require('./defect-types.js'), require('./rng.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
