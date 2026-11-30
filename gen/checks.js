// Quality gate for generated tables, run by the build (and tests) on everything published.
// A table passes only if the game's own validation rules agree with its answer key.
(function (DataFables) {
  'use strict';

const { isValidIsoDate } = DataFables;
const { detectAll } = DataFables;
const { REFERENCE_YEAR, domainOf } = DataFables;
const { overStrictRules } = DataFables;
const { applyRule, overlaps, rulePool, ruleText } = DataFables;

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
function judge(domain, rows, d) {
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

function applyDecisions(rows, decisions, override = {}) {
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

const targetKey = (t) => ({ row: `row:${t.row}`, column: `col:${t.col}` }[t.kind] ?? `cell:${t.row}:${t.col}`);
const findingKey = (f) => `${f.type}|${f.targets.map(targetKey).sort().join(',')}`;

function checkFind(table, answer) {
  const findings = detectAll(domainOf(table), table.rows).map(findingKey).sort();
  const expected = answer.type === 'clean' ? [] : [findingKey(answer)];
  return JSON.stringify(findings) === JSON.stringify(expected)
    ? []
    : [`validation rules found [${findings.join('; ') || 'nothing'}] but the key claims [${expected.join('; ') || 'clean'}]`];
}

function checkAudit(table, answer) {
  const domain = domainOf(table);
  const errors = [];
  const verdicts = table.decisions.map((d) => judge(domain, table.rows, d));
  const bad = verdicts.flatMap((v, i) => (v === 'bad' ? [i] : []));
  if (verdicts.includes('undecidable')) errors.push(`a cleaning decision cannot be judged: ${verdicts.join(', ')}`);
  if (bad.length !== 1 || bad[0] !== answer.correct) errors.push(`judge finds wrong decisions [${bad}] but the key claims [${answer.correct}]`);
  const fixed = applyDecisions(table.rows, table.decisions, { [answer.correct]: answer.fix });
  if (detectAll(domain, fixed).length) errors.push('the correctly cleaned table still has a defect');
  return errors;
}

function checkRule(table, answer) {
  const domain = domainOf(table);
  const candidates = [...rulePool(domain), ...overStrictRules(domain, table.rows)];
  const specFor = (text) => candidates.find((s) => ruleText(s) === text);
  const specs = table.options.map(specFor);
  if (specs.some((s) => !s)) return ['an option is not a known validation rule'];
  const clean = table.reveal.type === 'clean';
  const errors = [];
  specs.forEach((spec, i) => {
    const flagged = applyRule(spec, table.columns, table.rows);
    const good = clean ? flagged.length === 0 : overlaps(flagged, table.reveal.targets);
    if (good !== (i === answer.correct)) {
      errors.push(`option ${i + 1} ("${table.options[i]}") ${good ? 'also works' : 'does not work'} but the key says otherwise`);
    }
  });
  return errors;
}

// Errors mean the answer key and the game's own rules disagree. Any error fails the build.
function checkTable(table) {
  const { answer } = table;
  if (!answer || typeof answer !== 'object') return ['the table has no answer'];
  if (table.mode === 'audit') return checkAudit(table, answer);
  if (table.mode === 'rule') return checkRule(table, answer);
  return checkFind(table, answer);
}

// Things a careful player could defensibly flag even though they are not the intended defect.
function nearDefects(table) {
  const { columns, rows } = table;
  const issues = [];
  columns.forEach((name, c) => {
    if (name !== 'customer' && name !== 'name') return;
    const counts = new Map();
    for (const row of rows) counts.set(row[c], (counts.get(row[c]) ?? 0) + 1);
    const [value, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (rows.length >= 8 && count / rows.length > 0.35) issues.push(`${name} "${value}" fills ${count} of ${rows.length} rows`);
  });
  const seen = new Map();
  rows.forEach((row, i) => {
    const key = JSON.stringify(row.slice(1));
    const j = seen.get(key);
    if (j !== undefined && JSON.stringify(rows[j]) !== JSON.stringify(row)) issues.push(`rows ${j + 1} and ${i + 1} match on everything but the ID`);
    seen.set(key, i);
  });
  const age = columns.indexOf('age');
  const hired = columns.indexOf('hire_date');
  if (age >= 0 && hired >= 0) {
    rows.forEach((row, i) => {
      const years = Number(row[age]);
      if (!isValidIsoDate(row[hired]) || !/^\d+$/.test(row[age]) || years < 16 || years > 80) return;
      const ageAtHire = years - (REFERENCE_YEAR - Number(row[hired].slice(0, 4)));
      if (ageAtHire < 16) issues.push(`row ${i + 1} was hired at about age ${ageAtHire}`);
    });
  }
  // Something that points to one that came later: an invitation, a relay, a replaced order, a parent.
  for (const [ref, id, date] of [['invited_by', 'member_id', 'joined'], ['relay_id', 'sensor_id', 'installed'], ['replaces_id', 'order_id', 'ordered_on'], ['parent_id', 'account_id', 'opened'], ['split_from', 'sample_id', 'logged_on']]) {
    const [r, k, d] = [ref, id, date].map((name) => columns.indexOf(name));
    if (r < 0 || d < 0) continue;
    const when = new Map(rows.map((row) => [row[k], row[d]]));
    rows.forEach((row, i) => {
      const before = when.get(row[r]);
      if (before && isValidIsoDate(before) && isValidIsoDate(row[d]) && before > row[d]) issues.push(`row ${i + 1} points to ${row[r]}, which came later`);
    });
  }
  // An order that replaces another drug's, or a sample split from another material; or two that follow the same one.
  for (const [ref, id, kind] of [['replaces_id', 'order_id', 'drug'], ['split_from', 'sample_id', 'material']]) {
    const [r, k, c] = [ref, id, kind].map((name) => columns.indexOf(name));
    if (r < 0 || c < 0) continue;
    const kinds = new Map(rows.map((row) => [row[k], row[c].toLowerCase()]));
    const followed = new Map();
    rows.forEach((row, i) => {
      if (row[r] === '') return;
      if (kinds.has(row[r]) && kinds.get(row[r]) !== row[c].toLowerCase()) issues.push(`row ${i + 1} follows ${row[r]}, of another ${kind}`);
      const same = followed.get(row[r]);
      if (same !== undefined && rows[same][k] !== row[k]) issues.push(`rows ${same + 1} and ${i + 1} both follow ${row[r]}`);
      followed.set(row[r], i);
    });
  }
  // A day with more than 24 hours in it.
  const sleep = columns.indexOf('sleep_hours');
  const travel = columns.indexOf('travel_minutes');
  if (sleep >= 0 && travel >= 0) {
    rows.forEach((row, i) => {
      const [h, m] = [Number(row[sleep]), Number(row[travel])];
      if (h >= 0 && h <= 24 && m >= 0 && m <= 1440 && h + m / 60 > 24) issues.push(`row ${i + 1} holds more than 24 hours`);
    });
  }
  return issues;
}

Object.assign(DataFables, { judge, applyDecisions, checkTable, nearDefects });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), require('./detectors.js'), require('./domains.js'), require('./ruleday.js'), require('./rules.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
