(function (DataFables) {
  'use strict';

const { toLongForm, toUsSlash } = DataFables;
const { CLEAN_MORALS, explain, moral, pickPhrase } = DataFables;

const cell = (row, col) => ({ kind: 'cell', row, col });
const rowTarget = (row) => ({ kind: 'row', row });
// `variant` picks the phrasing (see phrasing.js); 0 is the original wording.
const withRule = (ruleSpec, variant) => ({ ruleSpec, rule: moral(ruleSpec, variant) });

function levelFor(rng, difficulty) {
  if (difficulty <= 1) return 'easy';
  if (difficulty >= 3) return 'hard';
  return rng.pick(['easy', 'hard']);
}

function columnsOf(domain, predicate) {
  return domain.columns.map((c, i) => ({ ...c, index: i })).filter(predicate);
}

const isNumeric = (c) => c.kind === 'int' || c.kind === 'decimal';
const allSentinels = (c) => [...c.sentinels.easy, ...c.sentinels.hard];
const isFormattable = (c) => c.kind === 'date' || c.kind === 'category' || (c.kind === 'decimal' && c.unitForms);

const columnWideCandidates = (domain) => columnsOf(domain, (c) => c.kind === 'date' || (c.kind === 'decimal' && c.unitForms));

// The whole column breaks the convention, so the defect is the column, not any one cell.
function wholeColumnFormat({ rng, domain, rows, variant }) {
  const col = rng.pick(columnWideCandidates(domain));
  const out = rows.map((row) => row.slice());
  let explanation;
  let ruleSpec;
  if (col.kind === 'date') {
    for (const row of out) row[col.index] = toUsSlash(row[col.index]);
    explanation = explain('columnDate', { col: col.name }, variant);
    ruleSpec = { kind: 'isoDate', col: col.name };
  } else {
    const form = rng.pick(col.unitForms);
    for (const row of out) row[col.index] = form(row[col.index]);
    explanation = explain('columnUnit', { col: col.name, sample: out[0][col.index] }, variant);
    ruleSpec = { kind: 'plainNumber', col: col.name, decimals: col.decimals };
  }
  return { rows: out, targets: [{ kind: 'column', col: col.index }], explanation, level: 'column', ...withRule(ruleSpec, variant) };
}

const INJECTORS = {
  duplicate_row: {
    supports: () => true,
    inject({ rng, domain, rows, difficulty, variant = 0 }) {
      const level = levelFor(rng, difficulty);
      const n = rows.length;
      let i;
      let j;
      if (level === 'easy') {
        i = rng.int(0, n - 1);
        j = i + 1;
      } else {
        i = rng.int(0, n - 3);
        j = rng.int(i + 2, n);
      }
      const out = rows.map((r) => r.slice());
      out.splice(j, 0, rows[i].slice());
      const idCol = domain.columns[0].name;
      return {
        rows: out,
        targets: [rowTarget(i), rowTarget(j)],
        level,
        explanation: explain('duplicate', { a: i + 1, b: j + 1, idCol, id: rows[i][0], noun: domain.noun }, variant),
        ...withRule({ kind: 'unique', col: idCol }, variant),
      };
    },
  },

  format_inconsistency: {
    supports: (domain) => columnsOf(domain, isFormattable).length > 0,
    inject({ rng, domain, rows, difficulty, features = {}, variant = 0 }) {
      // Gated by date so puzzles published before the feature existed never change.
      // The candidate check comes after the draw so version 1 consumes the rng exactly as before.
      if (features.columnWideFormat && rng.next() < 0.35 && columnWideCandidates(domain).length) {
        return wholeColumnFormat({ rng, domain, rows, variant });
      }
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isFormattable));
      const r = rng.int(0, rows.length - 1);
      const original = rows[r][col.index];
      const ctx = { r: r + 1, col: col.name, original };
      let value;
      let kind;
      let ruleSpec;
      if (col.kind === 'date') {
        value = level === 'easy' ? toLongForm(original) : toUsSlash(original);
        kind = 'formatDate';
        ruleSpec = { kind: 'isoDate', col: col.name };
      } else if (col.kind === 'category') {
        value = level === 'easy' ? original.toUpperCase() : original.toLowerCase();
        kind = 'formatCategory';
        ruleSpec = { kind: 'oneOf', col: col.name, values: col.values };
      } else {
        value = rng.pick(col.unitForms)(original);
        kind = 'formatUnit';
        ruleSpec = { kind: 'plainNumber', col: col.name, decimals: col.decimals };
      }
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        level,
        explanation: explain(kind, { ...ctx, value }, variant),
        ...withRule(ruleSpec, variant),
      };
    },
  },

  sentinel_value: {
    supports: (domain) => columnsOf(domain, isNumeric).length > 0,
    inject({ rng, domain, rows, difficulty, variant = 0 }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isNumeric));
      const r = rng.int(0, rows.length - 1);
      const value = rng.pick(col.sentinels[level]);
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        level,
        explanation: explain('sentinel', { r: r + 1, col: col.name, value }, variant),
        ...withRule({ kind: 'notIn', col: col.name, values: allSentinels(col) }, variant),
      };
    },
  },

  out_of_range: {
    supports: (domain) => columnsOf(domain, isNumeric).length > 0,
    inject({ rng, domain, rows, difficulty, variant = 0 }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isNumeric));
      const r = rng.int(0, rows.length - 1);
      const value = rng.pick(col.outliers[level]);
      const [lo, hi] = col.valid;
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        level,
        explanation: explain('outOfRange', { r: r + 1, col: col.name, value, lo, hi }, variant),
        ...withRule({ kind: 'range', col: col.name, lo, hi }, variant),
      };
    },
  },

  referential_break: {
    supports: (domain) => columnsOf(domain, (c) => c.kind === 'ref').length > 0 && !!domain.nextUnusedId,
    inject({ rng, domain, rows, difficulty, variant = 0 }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, (c) => c.kind === 'ref'));
      const candidates = rows.map((row, i) => i).filter((i) => rows[i][col.index] !== '');
      const r = rng.pick(candidates);
      const value = domain.nextUnusedId(rows, rng, level);
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        level,
        explanation: explain('referential', { r: r + 1, col: col.name, value, refersTo: col.refersTo }, variant),
        ...withRule({ kind: 'refExists', col: col.name, refersTo: col.refersTo }, variant),
      };
    },
  },
};

function cleanResult(variant = 0) {
  return {
    targets: [],
    level: null,
    explanation: explain('clean', {}, variant),
    rule: pickPhrase(CLEAN_MORALS, variant),
    ruleSpec: null,
  };
}

const CLEAN_RESULT = cleanResult(0);

Object.assign(DataFables, { columnsOf, isNumeric, allSentinels, INJECTORS, cleanResult, CLEAN_RESULT });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), require('./phrasing.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
