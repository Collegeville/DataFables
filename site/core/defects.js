import { toLongForm, toUsSlash } from './dates.js';

const cell = (row, col) => ({ kind: 'cell', row, col });
const rowTarget = (row) => ({ kind: 'row', row });

function levelFor(rng, difficulty) {
  if (difficulty <= 1) return 'easy';
  if (difficulty >= 3) return 'hard';
  return rng.pick(['easy', 'hard']);
}

function columnsOf(domain, predicate) {
  return domain.columns.map((c, i) => ({ ...c, index: i })).filter(predicate);
}

const isNumeric = (c) => c.kind === 'int' || c.kind === 'decimal';
const isFormattable = (c) => c.kind === 'date' || c.kind === 'category' || (c.kind === 'decimal' && c.unitForms);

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
        rule: `${idCol} must be unique across all rows.`,
      };
    },
  },

  format_inconsistency: {
    supports: (domain) => columnsOf(domain, isFormattable).length > 0,
    inject({ rng, domain, rows, difficulty }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isFormattable));
      const r = rng.int(0, rows.length - 1);
      const original = rows[r][col.index];
      let value;
      let explanation;
      let rule;
      if (col.kind === 'date') {
        value = level === 'easy' ? toLongForm(original) : toUsSlash(original);
        explanation =
          `Row ${r + 1} writes ${col.name} as "${value}" while every other row uses YYYY-MM-DD. ` +
          'Mixed date formats break sorting and parsing, and a form like 03/05 is ambiguous: March 5 or May 3?';
        rule = `Every ${col.name} value must match YYYY-MM-DD.`;
      } else if (col.kind === 'category') {
        value = level === 'easy' ? original.toUpperCase() : original.toLowerCase();
        explanation =
          `Row ${r + 1} has ${col.name} "${value}", which differs from "${original}" only in capitalization. ` +
          'Filters and group-bys treat them as two different categories, so counts split silently.';
        rule = `${col.name} must be exactly one of: ${col.values.join(', ')}.`;
      } else {
        value = rng.pick(col.unitForms)(original);
        explanation =
          `Row ${r + 1} stores ${col.name} as "${value}" with a unit attached, so it is text, not a number. ` +
          'Sums and averages will skip it or fail on it.';
        rule = `${col.name} must be a plain number with ${col.decimals} decimal places; the unit belongs in the column name.`;
      }
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return { rows: out, targets: [cell(r, col.index)], explanation, rule };
    },
  },

  sentinel_value: {
    supports: (domain) => columnsOf(domain, isNumeric).length > 0,
    inject({ rng, domain, rows, difficulty }) {
      const level = levelFor(rng, difficulty);
      const col = rng.pick(columnsOf(domain, isNumeric));
      const r = rng.int(0, rows.length - 1);
      const value = rng.pick(col.sentinels[level]);
      const all = [...col.sentinels.easy, ...col.sentinels.hard];
      const out = rows.map((row) => row.slice());
      out[r][col.index] = value;
      return {
        rows: out,
        targets: [cell(r, col.index)],
        explanation:
          `Row ${r + 1} has ${col.name} = ${value}. That is a placeholder code some systems write when the real value is unknown, not a measurement. ` +
          'Taken at face value it skews averages and totals. Unlike an out-of-range value, which needs investigating, a placeholder has a known fix: convert it to missing.',
        rule: `Treat ${col.name} values in the known placeholder set (${all.join(', ')}) as missing.`,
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
        rule: `${col.name} must be between ${lo} and ${hi}.`,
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
        rule: `Every non-empty ${col.name} must match an existing ${col.refersTo}.`,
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
};
