import { encodeAnswer } from './answer.js';
import { buildAudit } from './audit.js';
import { addDays } from './dates.js';
import { CLEAN_RESULT, INJECTORS } from './defects.js';
import { DOMAINS } from './domains.js';
import { createRng } from './rng.js';
import { buildRuleDay } from './ruleday.js';
import { planForDate } from './schedule.js';

export const PUZZLE_VERSION = 1;
const MIN_ROWS = 10;
const MAX_ROWS = 12;

export function domainsFor(type) {
  if (type === 'clean' || type === 'audit') return Object.values(DOMAINS);
  return Object.values(DOMAINS).filter((d) => INJECTORS[type].supports(d));
}

function base(date, dom, mode, difficulty) {
  return {
    version: PUZZLE_VERSION,
    mode,
    date,
    domain: dom.id,
    title: dom.title,
    difficulty,
    columns: dom.columns.map((c) => c.name),
  };
}

// `previous` is required for rule days; `mistake` optionally pins an audit day's wrong decision.
export function buildPuzzle({ seed, date, type, difficulty = 2, domain, previous, mistake }) {
  const rng = createRng(seed);

  if (type === 'rule') {
    const built = buildRuleDay({ rng, previous });
    const { answer, optionSpecs, ...rest } = built;
    return { ...base(date, DOMAINS[previous.domain], 'rule', difficulty), ...rest, answer: encodeAnswer(answer) };
  }

  const pool = domainsFor(type);
  const dom = domain ? DOMAINS[domain] : rng.pick(pool);
  if (!dom || !pool.includes(dom)) throw new Error(`Domain ${domain} cannot host ${type}`);

  if (type === 'audit') {
    const { rows, decisions, answer } = buildAudit({ rng, domain: dom, mistake });
    return { ...base(date, dom, 'audit', difficulty), rows, decisions, answer: encodeAnswer(answer) };
  }

  if (type !== 'clean' && !INJECTORS[type]) throw new Error(`Unknown puzzle type: ${type}`);
  const clean = dom.generate(rng, rng.int(MIN_ROWS, MAX_ROWS));
  const result = type === 'clean'
    ? { rows: clean, ...CLEAN_RESULT }
    : INJECTORS[type].inject({ rng, domain: dom, rows: clean, difficulty });
  return {
    ...base(date, dom, 'find', difficulty),
    rows: result.rows,
    answer: encodeAnswer({
      type,
      targets: result.targets,
      explanation: result.explanation,
      rule: result.rule,
      ruleSpec: result.ruleSpec,
    }),
  };
}

export function generatePuzzle(date, { salt = '' } = {}) {
  const plan = planForDate(date, salt);
  const previous = plan.type === 'rule' ? generatePuzzle(addDays(date, -1), { salt }) : undefined;
  return buildPuzzle({ seed: `${salt}datafables:${date}`, date, ...plan, previous });
}
