import { isValidIsoDate } from '../../site/core/dates.js';
import { detectAll } from '../../site/core/detectors.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

function parseLong(s) {
  const m = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(s);
  if (!m || !MONTHS.includes(m[1])) return null;
  return `${m[3]}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(m[2])}`;
}

function slashParts(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return m && [Number(m[1]), Number(m[2]), m[3]];
}

// Month-first or day-first, decided only by values that are unambiguous.
function convention(rows, c) {
  let monthFirst = false;
  let dayFirst = false;
  for (const row of rows) {
    const p = slashParts(row[c]);
    if (!p) continue;
    if (p[0] > 12) dayFirst = true;
    if (p[1] > 12) monthFirst = true;
  }
  if (monthFirst === dayFirst) return null;
  return monthFirst ? 'MD' : 'DM';
}

// Rules on one cleaning decision from first principles, without the answer key.
export function judge(domain, rows, d) {
  if (d.action === 'drop') {
    if (d.ref !== undefined) return JSON.stringify(rows[d.row]) === JSON.stringify(rows[d.ref]) ? 'good' : 'bad';
    const rowHasProblem = detectAll(domain, rows).some((f) => f.targets.some((t) => t.row === d.row));
    return rowHasProblem ? 'good' : 'bad';
  }
  const col = domain.columns[d.col];
  if (col.kind === 'int' || col.kind === 'decimal') {
    const sentinels = [...col.sentinels.easy, ...col.sentinels.hard].map(Number);
    if (d.before !== '' && sentinels.includes(Number(d.before))) return d.after === '' ? 'good' : 'bad';
    const m = /^-?\d+(\.\d+)?/.exec(d.before.replace(/^\$/, ''));
    return m && m[0] !== d.before && d.after === m[0] ? 'good' : 'bad';
  }
  if (col.kind === 'date') {
    let expected = parseLong(d.before);
    const p = slashParts(d.before);
    if (p) {
      const conv = convention(rows, d.col);
      if (!conv) return 'undecidable';
      const [mm, dd] = conv === 'MD' ? [p[0], p[1]] : [p[1], p[0]];
      expected = `${p[2]}-${pad(mm)}-${pad(dd)}`;
    }
    return expected && isValidIsoDate(expected) && d.after === expected ? 'good' : 'bad';
  }
  if (col.kind === 'category') {
    const canonical = col.values.find((v) => v.toLowerCase() === d.before.toLowerCase());
    return canonical && canonical !== d.before && d.after === canonical ? 'good' : 'bad';
  }
  if (col.kind === 'ref' && col.optional && d.before === '') return 'bad';
  return 'undecidable';
}

export function applyDecisions(rows, decisions, override = {}) {
  const out = rows.map((r) => r.slice());
  const dropped = new Set();
  for (const d of decisions) {
    const fix = override[d.id];
    if (d.action === 'drop') {
      if (fix?.action !== 'keep') dropped.add(d.row);
    } else {
      out[d.row][d.col] = fix ? fix.after : d.after;
    }
  }
  return out.filter((_, i) => !dropped.has(i));
}
