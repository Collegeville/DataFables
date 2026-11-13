import { decodePuzzleAnswer } from './answer.js';
import { DOMAINS } from './domains.js';
import { applyRule, overlaps, rulePool, ruleText } from './rules.js';

const OPTIONS = 4;

function describe(previous, targets) {
  if (targets.every((t) => t.kind === 'row')) return `the duplicate in rows ${targets.map((t) => t.row + 1).join(' and ')}`;
  const t = targets[0];
  if (t.kind === 'column') return `every value in ${previous.columns[t.col]}`;
  return `row ${t.row + 1}'s ${previous.columns[t.col]} (${previous.rows[t.row][t.col]})`;
}

// Builds a rule-day puzzle from a find-mode puzzle (normally yesterday's).
export function buildRuleDay({ rng, previous }) {
  const prev = decodePuzzleAnswer(previous);
  if (!prev.ruleSpec) throw new Error(`Rule day needs a defect day before it; ${previous.date} has none`);
  const correct = prev.ruleSpec;
  const correctText = ruleText(correct);
  const catches = (spec) => overlaps(applyRule(spec, previous.columns, previous.rows), prev.targets);

  const seen = new Set([correctText]);
  const pool = rng.shuffle(rulePool(DOMAINS[previous.domain])).filter((spec) => {
    const text = ruleText(spec);
    if (seen.has(text) || catches(spec)) return false;
    seen.add(text);
    return true;
  });
  const sameColumn = pool.filter((s) => s.col === correct.col);
  const distractors = [...sameColumn.slice(0, 1)];
  for (const spec of pool) {
    if (distractors.length >= OPTIONS - 1) break;
    if (!distractors.includes(spec)) distractors.push(spec);
  }
  if (distractors.length < OPTIONS - 1) throw new Error('Not enough distractor rules');

  const options = rng.shuffle([correct, ...distractors]);
  return {
    rows: previous.rows,
    previousDate: previous.date,
    ...(previous.number !== undefined && { previousNumber: previous.number }),
    reveal: { type: prev.type, targets: prev.targets },
    options: options.map((spec) => ruleText(spec)),
    optionSpecs: options,
    answer: {
      type: 'rule',
      correct: options.indexOf(correct),
      explanation:
        `"${correctText}" flags ${describe(previous, prev.targets)} and nothing else in the table; the other three would have let it through. ` +
        'A rule is the reusable part of a fix: run it on every new batch and the same problem cannot slip back in.',
      rule: correctText,
    },
  };
}
