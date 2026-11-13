import { KEYED_ENCODING, encodePuzzleAnswer } from './answer.js';
import { buildAudit } from './audit.js';
import { addDays, dayNumber } from './dates.js';
import { CLEAN_RESULT, INJECTORS } from './defects.js';
import { DOMAINS } from './domains.js';
import { createRng } from './rng.js';
import { buildRuleDay } from './ruleday.js';
import { planForDate } from './schedule.js';

export const PUZZLE_VERSION = 2;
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

function base(date, number, dom, mode, difficulty) {
  return {
    mode,
    date,
    number,
    domain: dom.id,
    title: dom.title,
    difficulty,
    columns: dom.columns.map((c) => c.name),
  };
}

// `previous` is required for rule days; `mistake` optionally pins an audit day's wrong decision.
export function buildPuzzle({ seed, date, number = 0, type, difficulty = 2, domain, previous, mistake, features = {} }) {
  const rng = createRng(seed);

  if (type === 'rule') {
    const { answer, optionSpecs, ...rest } = buildRuleDay({ rng, previous });
    return finish({ ...base(date, number, DOMAINS[previous.domain], 'rule', difficulty), ...rest }, answer);
  }

  const pool = domainsFor(type);
  const dom = domain ? DOMAINS[domain] : rng.pick(pool);
  if (!dom || !pool.includes(dom)) throw new Error(`Domain ${domain} cannot host ${type}`);

  if (type === 'audit') {
    const { rows, decisions, answer } = buildAudit({ rng, domain: dom, mistake });
    return finish({ ...base(date, number, dom, 'audit', difficulty), rows, decisions }, answer);
  }

  if (type !== 'clean' && !INJECTORS[type]) throw new Error(`Unknown puzzle type: ${type}`);
  const clean = dom.generate(rng, rng.int(MIN_ROWS, MAX_ROWS));
  const result = type === 'clean'
    ? { rows: clean, ...CLEAN_RESULT }
    : INJECTORS[type].inject({ rng, domain: dom, rows: clean, difficulty, features });
  return finish({ ...base(date, number, dom, 'find', difficulty), rows: result.rows }, {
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

// Numbers run 1, 2, 3, … from the configured first puzzle date.
export function puzzleNumber(date, firstPuzzle) {
  return dayNumber(date) - dayNumber(firstPuzzle) + 1;
}
