import { KEYED_ENCODING, encodePuzzleAnswer } from './answer.js';
import { buildAudit, rareValue } from './audit.js';
import { addDays, dayNumber } from './dates.js';
import { DEFECT_TYPES } from './defect-types.js';
import { CLEAN_RESULT, INJECTORS, columnsOf, isNumeric } from './defects.js';
import { DOMAINS } from './domains.js';
import { createRng } from './rng.js';
import { buildRuleDay } from './ruleday.js';
import { planForDate, planSetForDate } from './schedule.js';
import { SET_SLOTS } from './sets.js';

export const PUZZLE_VERSION = 2;
export const SET_FILE_VERSION = 3;
const MIN_ROWS = 10;
const MAX_ROWS = 12;

export function domainsFor(type) {
  if (type === 'clean' || type === 'audit') return Object.values(DOMAINS);
  return Object.values(DOMAINS).filter((d) => INJECTORS[type].supports(d));
}

// Generator changes switch on by date, so puzzles that are already published never change.
export function featuresFor(date, config = {}) {
  const on = (from) => !!from && dayNumber(date) >= dayNumber(from);
  return { columnWideFormat: on(config.columnWideFormatFrom) };
}

function finish(fields, answer) {
  return {
    version: PUZZLE_VERSION,
    answerEncoding: KEYED_ENCODING,
    ...fields,
    answer: encodePuzzleAnswer(answer, fields),
  };
}

function base(date, number, dom, mode, difficulty, slot) {
  return {
    mode,
    date,
    number,
    ...(slot && { slot }),
    domain: dom.id,
    title: dom.title,
    difficulty,
    columns: dom.columns.map((c) => c.name),
  };
}

// Decoys are unusual but valid values (age 74, humidity 96) that look suspicious and are not defects.
function addDecoys(rng, dom, rows, count) {
  const candidates = columnsOf(dom, (c) => isNumeric(c) && c.rare);
  for (let i = 0; i < count; i++) {
    const col = rng.pick(candidates);
    rows[rng.int(0, rows.length - 1)][col.index] = rareValue(rng, col);
  }
}

// `previous` is required for rule days; `mistake` optionally pins an audit day's wrong decision.
// `rowRange` and `decoys` are difficulty knobs; at their defaults they draw nothing extra from the rng,
// so daily puzzles are unaffected.
export function buildPuzzle({
  seed, date, number = 0, slot, series, tier, type, difficulty = 2, domain, previous, mistake, features = {},
  rowRange = [MIN_ROWS, MAX_ROWS], decoys = 0,
}) {
  const rng = createRng(seed);

  if (type === 'rule') {
    const { answer, optionSpecs, ...rest } = buildRuleDay({ rng, previous });
    return finish({ ...base(date, number, DOMAINS[previous.domain], 'rule', difficulty, slot), ...rest }, answer);
  }

  const pool = domainsFor(type);
  const dom = domain ? DOMAINS[domain] : rng.pick(pool);
  if (!dom || !pool.includes(dom)) throw new Error(`Domain ${domain} cannot host ${type}`);

  if (type === 'audit') {
    const { rows, decisions, answer } = buildAudit({ rng, domain: dom, mistake });
    return finish({ ...base(date, number, dom, 'audit', difficulty, slot), rows, decisions }, answer);
  }

  if (type !== 'clean' && !INJECTORS[type]) throw new Error(`Unknown puzzle type: ${type}`);
  const clean = dom.generate(rng, rng.int(rowRange[0], rowRange[1]));
  addDecoys(rng, dom, clean, decoys);
  const result = type === 'clean'
    ? { rows: clean, ...CLEAN_RESULT }
    : INJECTORS[type].inject({ rng, domain: dom, rows: clean, difficulty, features });
  const fields = {
    ...base(date, number, dom, 'find', difficulty, slot),
    ...(series && { series, tier, decoys }),
    rows: result.rows,
  };
  return finish(fields, {
    type,
    targets: result.targets,
    explanation: result.explanation,
    rule: result.rule,
    ruleSpec: result.ruleSpec,
  });
}

// `number` is the puzzle's public sequence number, assigned by whoever publishes (see scripts/build.js).
export function generatePuzzle(date, { salt = '', number = 0, config = {} } = {}) {
  const plan = planForDate(date, salt);
  const previous = plan.type === 'rule'
    ? generatePuzzle(addDays(date, -1), { salt, number: number - 1, config })
    : undefined;
  return buildPuzzle({
    seed: `${salt}datafables:${date}`, date, number, ...plan, previous, features: featuresFor(date, config),
  });
}

export function isSetDay(date, config = {}) {
  return !!config.dailySetFrom && dayNumber(date) >= dayNumber(config.dailySetFrom);
}

// One file per date holding three tables in order: find, audit, then a rule table about the find table.
export function generateSet(date, { salt = '', number = 0, config = {} } = {}) {
  const plan = planSetForDate(date, salt);
  const seed = (slot) => `${salt}datafables:${date}:${slot}`;
  const common = { date, number, difficulty: plan.difficulty };
  const find = buildPuzzle({ ...common, seed: seed('find'), slot: 'find', type: plan.findType, features: featuresFor(date, config) });
  const audit = buildPuzzle({ ...common, seed: seed('audit'), slot: 'audit', type: 'audit' });
  const rule = buildPuzzle({ ...common, seed: seed('rule'), slot: 'rule', type: 'rule', previous: find });
  const tables = [find, audit, rule];
  if (tables.map((t) => t.slot).join() !== SET_SLOTS.join()) throw new Error('Set tables out of order');
  return { version: SET_FILE_VERSION, kind: 'set', date, number, tables };
}

// What gets published for a date: a daily set from config.dailySetFrom on, a single table before.
export function generateDay(date, options = {}) {
  return isSetDay(date, options.config) ? generateSet(date, options) : generatePuzzle(date, options);
}

// ---------- Unlimited ----------

// Each level is larger, subtler and has more decoys than the one before.
export const UNLIMITED_TIERS = {
  1: { rowRange: [10, 12], difficulty: 1, decoys: 0 },
  2: { rowRange: [12, 14], difficulty: 2, decoys: 1 },
  3: { rowRange: [14, 17], difficulty: 3, decoys: 2 },
  4: { rowRange: [17, 20], difficulty: 3, decoys: 3 },
  5: { rowRange: [20, 24], difficulty: 3, decoys: 4 },
};
const TIER_COUNT = Object.keys(UNLIMITED_TIERS).length;

export const unlimitedTier = (number) => ((number - 1) % TIER_COUNT) + 1;

// U-1, U-2, … rotate through the levels; within a level, every defect type and one clean
// table appear once per six puzzles. A number always produces the same table.
export function generateUnlimited(number, { salt = '' } = {}) {
  const tier = unlimitedTier(number);
  const k = Math.floor((number - 1) / TIER_COUNT);
  const types = [...DEFECT_TYPES.map((t) => t.id), 'clean'];
  const cycle = createRng(`${salt}datafables-unlimited-cycle:${tier}:${Math.floor(k / types.length)}`).shuffle(types);
  return buildPuzzle({
    seed: `${salt}datafables-unlimited:${number}`,
    date: null,
    number,
    series: 'unlimited',
    tier,
    type: cycle[k % types.length],
    features: { columnWideFormat: true },
    ...UNLIMITED_TIERS[tier],
  });
}

export function unlimitedIndex(count) {
  const tiers = Object.fromEntries(Object.keys(UNLIMITED_TIERS).map((t) => [t, []]));
  for (let n = 1; n <= count; n++) tiers[unlimitedTier(n)].push(n);
  return { count, tiers };
}

// Numbers run 1, 2, 3, … from the configured first puzzle date.
export function puzzleNumber(date, firstPuzzle) {
  return dayNumber(date) - dayNumber(firstPuzzle) + 1;
}
