(function (DataFables) {
  'use strict';

const { isValidIsoDate } = DataFables;

const INT = /^-?\d+$/;

function ruleText(spec) {
  switch (spec.kind) {
    case 'unique': return `${spec.col} must be unique across all rows.`;
    case 'range': return `${spec.col} must be between ${spec.lo} and ${spec.hi}.`;
    case 'notIn': return `${spec.col} must not be a placeholder code (${spec.values.join(', ')}); convert those to missing.`;
    case 'isoDate': return `Every ${spec.col} value must match YYYY-MM-DD.`;
    case 'oneOf': return `${spec.col} must be exactly one of: ${spec.values.join(', ')}.`;
    case 'plainNumber':
      return spec.decimals
        ? `${spec.col} must be a plain number with ${spec.decimals} decimal places; the unit belongs in the column name.`
        : `${spec.col} must be a whole number.`;
    case 'refExists': return `Every non-empty ${spec.col} must match an existing ${spec.refersTo}.`;
    case 'notBlank': return `${spec.col} must not be blank.`;
    default: throw new Error(`Unknown rule kind: ${spec.kind}`);
  }
}

function cellFails(spec, value) {
  switch (spec.kind) {
    case 'range': {
      if (value === '' || !Number.isFinite(Number(value))) return false;
      const n = Number(value);
      return n < spec.lo || n > spec.hi;
    }
    case 'notIn':
      return value !== '' && spec.values.map(Number).includes(Number(value));
    case 'isoDate':
      return !isValidIsoDate(value);
    case 'oneOf':
      return !spec.values.includes(value);
    case 'plainNumber':
      return !(spec.decimals ? new RegExp(`^-?\\d+\\.\\d{${spec.decimals}}$`) : INT).test(value);
    case 'notBlank':
      return value === '';
    default:
      throw new Error(`Not a per-cell rule: ${spec.kind}`);
  }
}

// Runs a rule against a table and returns what it flags: rows for `unique`, cells otherwise.
function applyRule(spec, columns, rows) {
  const c = columns.indexOf(spec.col);
  if (c < 0) throw new Error(`No column ${spec.col}`);
  if (spec.kind === 'unique') {
    const byValue = new Map();
    rows.forEach((row, r) => byValue.set(row[c], [...(byValue.get(row[c]) ?? []), r]));
    return [...byValue.values()].filter((rs) => rs.length > 1).flat().sort((a, b) => a - b)
      .map((row) => ({ kind: 'row', row }));
  }
  if (spec.kind === 'refExists') {
    const ids = new Set(rows.map((row) => row[columns.indexOf(spec.refersTo)]));
    return rows.flatMap((row, r) => (row[c] !== '' && !ids.has(row[c]) ? [{ kind: 'cell', row: r, col: c }] : []));
  }
  return rows.flatMap((row, r) => (cellFails(spec, row[c]) ? [{ kind: 'cell', row: r, col: c }] : []));
}

function overlaps(flagged, targets) {
  return flagged.some((f) => targets.some((t) => {
    if (t.kind === 'column') return f.kind === 'cell' && f.col === t.col;
    if (f.row !== t.row) return false;
    return f.kind === 'row' || t.kind === 'row' || f.col === t.col;
  }));
}

// Every rule a reasonable analyst might propose for this domain, good or bad.
function rulePool(domain) {
  const pool = [];
  for (const col of domain.columns) {
    const name = col.name;
    switch (col.kind) {
      case 'id':
        pool.push({ kind: 'unique', col: name });
        break;
      case 'name':
        pool.push({ kind: 'notBlank', col: name });
        break;
      case 'category':
        pool.push({ kind: 'oneOf', col: name, values: col.values });
        break;
      case 'date':
        pool.push({ kind: 'isoDate', col: name });
        break;
      case 'int':
      case 'decimal': {
        const [lo, hi] = col.valid;
        pool.push(
          { kind: 'range', col: name, lo, hi },
          { kind: 'range', col: name, lo, hi: hi * 10 },
          { kind: 'notIn', col: name, values: [...col.sentinels.easy, ...col.sentinels.hard] },
          { kind: 'plainNumber', col: name, decimals: col.kind === 'decimal' ? col.decimals : 0 },
        );
        break;
      }
      case 'ref':
        pool.push({ kind: 'refExists', col: name, refersTo: col.refersTo }, { kind: 'notBlank', col: name });
        break;
      default:
        break;
    }
  }
  return pool;
}

Object.assign(DataFables, { ruleText, applyRule, overlaps, rulePool });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
