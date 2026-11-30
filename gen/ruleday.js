(function (DataFables) {
  'use strict';

const { domainOf } = DataFables;
const { QUIET_RULE_MORALS, pickPhrase } = DataFables;
const { applyRule, overlaps, rulePool, ruleText } = DataFables;

const OPTIONS = 4;

function describe(previous, targets) {
  if (targets.every((t) => t.kind === 'row')) return `the duplicate in rows ${targets.map((t) => t.row + 1).join(' and ')}`;
  const t = targets[0];
  if (t.kind === 'column') return `every value in ${previous.columns[t.col]}`;
  return `row ${t.row + 1}'s ${previous.columns[t.col]} (${previous.rows[t.row][t.col]})`;
}

const linkTo = (previous) => ({
  previousDate: previous.date,
  ...(previous.number !== undefined && { previousNumber: previous.number }),
  ...(previous.slot && { previousSlot: previous.slot }),
});

// Rules that sound reasonable but fire on this clean table's good data.
function overStrictRules(domain, rows) {
  const out = [];
  domain.columns.forEach((col, c) => {
    const values = rows.map((r) => r[c]);
    if (col.kind === 'category' || col.kind === 'name') {
      out.push({ kind: 'unique', col: col.name });
    }
    if (col.kind === 'category') {
      const present = [...new Set(values)];
      if (present.length >= 2) out.push({ kind: 'oneOf', col: col.name, values: col.values.filter((v) => v !== present[0]) });
    }
    if (col.kind === 'int' || col.kind === 'decimal') {
      const nums = values.filter((v) => v !== '').map(Number).sort((a, b) => a - b);
      const [lo, hi] = col.valid;
      out.push({ kind: 'range', col: col.name, lo, hi: nums[nums.length - 2] });
      out.push({ kind: 'range', col: col.name, lo: nums[1], hi });
    }
    if (col.kind === 'ref' && col.optional) out.push({ kind: 'notBlank', col: col.name });
  });
  return out;
}

// When the find table was clean there is no defect to catch, so the question becomes:
// which rule can run on this table without flagging good data?
function buildCleanRuleDay({ rng, previous, variant = 0 }) {
  const domain = domainOf(previous);
  const flags = (spec) => applyRule(spec, previous.columns, previous.rows).length;
  const quiet = rulePool(domain).filter((s) => flags(s) === 0);
  const seen = new Set();
  const noisy = rng.shuffle(overStrictRules(domain, previous.rows)).filter((spec) => {
    const text = ruleText(spec);
    if (seen.has(text) || flags(spec) === 0) return false;
    seen.add(text);
    return true;
  });
  if (quiet.length === 0 || noisy.length < OPTIONS - 1) throw new Error('Not enough rules for a clean rule day');
  const correct = rng.pick(quiet);
  const options = rng.shuffle([correct, ...noisy.slice(0, OPTIONS - 1)]);
  return {
    rows: previous.rows,
    ...linkTo(previous),
    reveal: { type: 'clean', targets: [] },
    options: options.map((spec) => ruleText(spec)),
    optionSpecs: options,
    answer: {
      type: 'rule',
      correct: options.indexOf(correct),
      explanation:
        `"${ruleText(correct)}" passes every row of this clean table. Each of the other three would have flagged good data. ` +
        'A rule that fires on clean data teaches people to ignore its alarms.',
      rule: pickPhrase(QUIET_RULE_MORALS, variant),
    },
  };
}

// Builds a rule puzzle from a find puzzle: yesterday's on single-table days, or table a of a daily set.
function buildRuleDay({ rng, previous, variant = 0 }) {
  const prev = previous.answer;
  if (prev.type === 'clean' && previous.slot) return buildCleanRuleDay({ rng, previous, variant });
  if (!prev.ruleSpec) throw new Error(`Rule day needs a defect day before it; ${previous.date} has none`);
  const correct = prev.ruleSpec;
  const correctText = ruleText(correct);
  const catches = (spec) => overlaps(applyRule(spec, previous.columns, previous.rows), prev.targets);

  const seen = new Set([correctText]);
  const pool = rng.shuffle(rulePool(domainOf(previous))).filter((spec) => {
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
    ...linkTo(previous),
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

Object.assign(DataFables, { overStrictRules, buildRuleDay });
})(typeof module === 'object' && module.exports
  ? (require('./domains.js'), require('./phrasing.js'), require('./rules.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
