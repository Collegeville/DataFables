import { CLEAN_RESULT, INJECTORS } from './defects.js';
import { DOMAINS } from './domains.js';
import { createRng } from './rng.js';
import { planForDate } from './schedule.js';

export const PUZZLE_VERSION = 1;
const MIN_ROWS = 10;
const MAX_ROWS = 12;

// Base64 over UTF-8: only to prevent accidental spoilers, not to hide anything.
export function encodeAnswer(answer) {
  const bytes = new TextEncoder().encode(JSON.stringify(answer));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function decodeAnswer(encoded) {
  const bytes = Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function domainsFor(type) {
  return Object.values(DOMAINS).filter((d) => type === 'clean' || INJECTORS[type].supports(d));
}

export function buildPuzzle({ seed, date, type, difficulty = 2, domain }) {
  if (type !== 'clean' && !INJECTORS[type]) throw new Error(`Unknown defect type: ${type}`);
  const rng = createRng(seed);
  const dom = domain ? DOMAINS[domain] : rng.pick(domainsFor(type));
  if (!dom) throw new Error(`Unknown domain: ${domain}`);
  const clean = dom.generate(rng, rng.int(MIN_ROWS, MAX_ROWS));
  const result = type === 'clean'
    ? { rows: clean, ...CLEAN_RESULT }
    : INJECTORS[type].inject({ rng, domain: dom, rows: clean, difficulty });
  return {
    version: PUZZLE_VERSION,
    date,
    domain: dom.id,
    title: dom.title,
    difficulty,
    columns: dom.columns.map((c) => c.name),
    rows: result.rows,
    answer: encodeAnswer({
      type,
      targets: result.targets,
      explanation: result.explanation,
      rule: result.rule,
    }),
  };
}

export function generatePuzzle(date, { salt = '' } = {}) {
  const plan = planForDate(date, salt);
  return buildPuzzle({ seed: `${salt}datafables:${date}`, date, ...plan });
}
