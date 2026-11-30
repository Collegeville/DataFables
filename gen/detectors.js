(function (DataFables) {
  'use strict';

const { isValidIsoDate } = DataFables;

const INT = /^-?\d+$/;

function decimalPattern(decimals) {
  return new RegExp(`^-?\\d+\\.\\d{${decimals}}$`);
}

function isWellFormatted(col, value) {
  switch (col.kind) {
    case 'id':
      return col.pattern.test(value);
    case 'ref':
      return value === '' ? !!col.optional : /^\S+$/.test(value);
    case 'name':
      return value.length > 0 && value === value.trim();
    case 'category':
      return col.values.includes(value);
    case 'date':
      return isValidIsoDate(value);
    case 'int':
      return INT.test(value);
    case 'decimal':
      return decimalPattern(col.decimals).test(value);
    default:
      throw new Error(`Unknown column kind: ${col.kind}`);
  }
}

const sentinelSet = (col) => new Set([...col.sentinels.easy, ...col.sentinels.hard].map(Number));

// Every rule a careful analyst would run on this domain. Returns one finding per problem.
function detectAll(domain, rows) {
  const findings = [];
  const { columns } = domain;

  const seen = new Map();
  rows.forEach((row, i) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) {
      findings.push({ type: 'duplicate_row', targets: [{ kind: 'row', row: seen.get(key) }, { kind: 'row', row: i }] });
    } else {
      seen.set(key, i);
    }
  });

  // A column where no value fits the format is one column-wide problem, not many cell problems.
  const brokenColumns = new Set(columns.flatMap((col, c) =>
    (rows.length > 1 && rows.every((row) => !isWellFormatted(col, row[c])) ? [c] : [])));
  for (const c of brokenColumns) findings.push({ type: 'format_inconsistency', targets: [{ kind: 'column', col: c }] });

  rows.forEach((row, r) => {
    columns.forEach((col, c) => {
      if (brokenColumns.has(c)) return;
      const value = row[c];
      const target = [{ kind: 'cell', row: r, col: c }];
      // A blank number is a missing value: the correct result of cleaning a placeholder.
      if (value === '' && (col.kind === 'int' || col.kind === 'decimal')) return;
      if (!isWellFormatted(col, value)) {
        findings.push({ type: 'format_inconsistency', targets: target });
        return;
      }
      if (col.kind === 'int' || col.kind === 'decimal') {
        const num = Number(value);
        if (sentinelSet(col).has(num)) {
          findings.push({ type: 'sentinel_value', targets: target });
        } else if (num < col.valid[0] || num > col.valid[1]) {
          findings.push({ type: 'out_of_range', targets: target });
        }
      }
    });
  });

  columns.forEach((col, c) => {
    if (col.kind !== 'ref') return;
    const refIndex = columns.findIndex((x) => x.name === col.refersTo);
    const ids = new Set(rows.map((row) => row[refIndex]));
    rows.forEach((row, r) => {
      if (row[c] !== '' && !ids.has(row[c])) {
        findings.push({ type: 'referential_break', targets: [{ kind: 'cell', row: r, col: c }] });
      }
    });
  });

  return findings;
}

Object.assign(DataFables, { detectAll });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
