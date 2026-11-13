import { toLongForm, toUsSlash } from './dates.js';
import { ruleText } from './rules.js';

const cell = (row, col) => ({ kind: 'cell', row, col });
const rowTarget = (row) => ({ kind: 'row', row });
const withRule = (ruleSpec) => ({ ruleSpec, rule: ruleText(ruleSpec) });

function levelFor(rng, difficulty) {
  if (difficulty <= 1) return 'easy';
  if (difficulty >= 3) return 'hard';
  return rng.pick(['easy', 'hard']);
}

export function columnsOf(domain, predicate) {
  return domain.columns.map((c, i) => ({ ...c, index: i })).filter(predicate);
}

export const isNumeric = (c) => c.kind === 'int' || c.kind === 'decimal';
export const allSentinels = (c) => [...c.sentinels.easy, ...c.sentinels.hard];
const isFormattable = (c) => c.kind === 'date' || c.kind === 'category' || (c.kind === 'decimal' && c.unitForms);

// The whole column breaks the convention, so the defect is the column, not any one cell.
function wholeColumnFormat({ rng, domain, rows }) {
  const candidates = columnsOf(domain, (c) => c.kind === 'date' || (c.kind === 'decimal' && c.unitForms));
  const col = rng.pick(candidates);
  const out = rows.map((row) => row.slice());
  let explanation;
  let ruleSpec;
  if (col.kind === 'date') {
    for (const row of out) row[col.index] = toUsSlash(row[col.index]);
    explanation =
      `Every ${col.name} value is written MM/DD/YYYY instead of YYYY-MM-DD. The problem is the column, not one cell: ` +
      'dates like 03/05 are ambiguous, and stored this way they sort as text, not as dates.';
    ruleSpec = { kind: 'isoDate', col: col.name };
  } else {
    const form = rng.pick(col.unitForms);
    for (const row of out) row[col.index] = form(row[col.index]);
    explanation =
      `Every ${col.name} value has a unit attached (for example "${out[0][col.index]}"), so the whole column is text, not numbers. ` +
      'Sums and averages over it fail. The fix belongs to the column: strip the unit and keep it in the column name.';
    ruleSpec = { kind: 'plainNumber', col: col.name, decimals: col.decimals };
  }
  return { rows: out, targets: [{ kind: 'column', col: col.index }], explanation, ...withRule(ruleSpec) };
}

export const INJECTORS = {
  duplicate_row: {
    supports: () => true,
    inject({ rng, domain, rows, difficulty }) {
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
        explanation:
          `Rows ${i + 1} and ${j + 1} are identical, down to ${idCol} ${rows[i][0]}. ` +
          `A duplicate record double-counts whatever the row stands for, which here inflates ${domain.noun}.`,
        ...withRule({ kind: 'unique', col: idCol }),
      };
    },
  },

  format_inconsistency: {
    supports: (domain) => columnsOf(domain, isFormattable).length > 0,
    inject({ rng, domain, rows, difficulty, features = {} }) {
      // Gated by date so puzzles published before the feature existed never change.
      if (features.columnWideFormat && rng.next() < 0.35) return wholeColumnFormat({ rng, domain, rows });
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isFormattable));
      const r = rng.int(0, rows.length - 1);
      const original = rows[r][col.index];
      let value;
      let explanation;
      let ruleSpec;
      if (col.kind === 'date') {
        value = level === 'easy' ? toLongForm(original) : toUsSlash(original);
        explanation =
          `Row ${r + 1} writes ${col.name} as "${value}" while every other row uses YYYY-MM-DD. ` +
          'Mixed date formats break sorting and parsing, and a form like 03/05 is ambiguous: March 5 or May 3?';
        ruleSpec = { kind: 'isoDate', col: col.name };
      } else if (col.kind === 'category') {
        value = level === 'easy' ? original.toUpperCase() : original.toLowerCase();
        explanation =
          `Row ${r + 1} has ${col.name} "${value}", which differs from "${original}" only in capitalization. ` +
          'Filters and group-bys treat them as two different categories, so counts split silently.';
        ruleSpec = { kind: 'oneOf', col: col.name, values: col.values };
      } else {
        value = rng.pick(col.unitForms)(original);
        explanation =
          `Row ${r + 1} stores ${col.name} as "${value}" with a unit attached, so it is text, not a number. ` +
          'Sums and averages will skip it or fail on it.';
        ruleSpec = { kind: 'plainNumber', col: col.name, decimals: col.decimals };
      }
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return { rows: out, targets: [cell(r, col.index)], explanation, ...withRule(ruleSpec) };
    },
  },

  sentinel_value: {
    supports: (domain) => columnsOf(domain, isNumeric).length > 0,
    inject({ rng, domain, rows, difficulty }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isNumeric));
      const r = rng.int(0, rows.length - 1);
      const value = rng.pick(col.sentinels[level]);
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        explanation:
          `Row ${r + 1} has ${col.name} = ${value}. That is a placeholder code some systems write when the real value is unknown, not a measurement. ` +
          'Taken at face value it skews averages and totals. Unlike an out-of-range value, which needs investigating, a placeholder has a known fix: convert it to missing.',
        ...withRule({ kind: 'notIn', col: col.name, values: allSentinels(col) }),
      };
    },
  },

  out_of_range: {
    supports: (domain) => columnsOf(domain, isNumeric).length > 0,
    inject({ rng, domain, rows, difficulty }) {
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
        explanation:
          `Row ${r + 1} has ${col.name} = ${value}, outside the plausible range ${lo} to ${hi}. ` +
          'It is not a known placeholder code, so it is most likely an entry or conversion error. Investigate it rather than silently deleting it.',
        ...withRule({ kind: 'range', col: col.name, lo, hi }),
      };
    },
  },

  referential_break: {
    supports: (domain) => columnsOf(domain, (c) => c.kind === 'ref').length > 0 && !!domain.nextUnusedId,
    inject({ rng, domain, rows, difficulty }) {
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
        explanation:
          `Row ${r + 1} lists ${col.name} ${value}, but no row has ${col.refersTo} ${value}. ` +
          'A join on this key will silently drop or orphan the record.',
        ...withRule({ kind: 'refExists', col: col.name, refersTo: col.refersTo }),
      };
    },
  },
};

export const CLEAN_RESULT = {
  targets: [],
  explanation:
    'Nothing is wrong with this table. Every ID is unique, every value is in range and consistently formatted, and every reference resolves. ' +
    'Recognizing clean data is a real skill: over-cleaning destroys good data.',
  rule: 'Run the checks; if none fire, leave the data alone.',
  ruleSpec: null,
};
