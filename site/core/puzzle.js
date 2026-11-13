import { KEYED_ENCODING, encodePuzzleAnswer } from './answer.js';
import { buildAudit } from './audit.js';
import { addDays, dayNumber } from './dates.js';
import { CLEAN_RESULT, INJECTORS } from './defects.js';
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

// `previous` is required for rule days; `mistake` optionally pins an audit day's wrong decision.
export function buildPuzzle({ seed, date, number = 0, slot, type, difficulty = 2, domain, previous, mistake, features = {} }) {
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
  const clean = dom.generate(rng, rng.int(MIN_ROWS, MAX_ROWS));
  const result = type === 'clean'
    ? { rows: clean, ...CLEAN_RESULT }
    : INJECTORS[type].inject({ rng, domain: dom, rows: clean, difficulty, features });
  return finish({ ...base(date, number, dom, 'find', difficulty, slot), rows: result.rows }, {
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

// Numbers run 1, 2, 3, … from the configured first puzzle date.
export function puzzleNumber(date, firstPuzzle) {
  return dayNumber(date) - dayNumber(firstPuzzle) + 1;
}
