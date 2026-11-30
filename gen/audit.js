(function (DataFables) {
  'use strict';

const { toLongForm, toUsSlash } = DataFables;
const { allSentinels, columnsOf, isNumeric } = DataFables;
const { auditMoral } = DataFables;

const AUDIT_MISTAKES = ['drop_valid_outlier', 'wrong_imputation', 'bad_date_parse', 'over_merge'];
const GOOD_KINDS = ['sentinel_blank', 'date_longform', 'category_case', 'unit_strip', 'exact_duplicate'];
const DECISIONS = 4;

const dayOf = (iso) => Number(iso.slice(8, 10));
const monthOf = (iso) => Number(iso.slice(5, 7));
const swapDayMonth = (iso) => `${iso.slice(0, 4)}-${iso.slice(8, 10)}-${iso.slice(5, 7)}`;

// Unusual but valid: inside the plausible range and never a placeholder code.
function rareValue(rng, col) {
  for (;;) {
    const v = col.kind === 'int' ? String(rng.int(...col.rare)) : rng.float(col.rare[0], col.rare[1], col.decimals);
    if (!allSentinels(col).includes(v)) return v;
  }
}

// Rows are objects so decisions can point at them while rows are inserted; indices are resolved at the end.
function tryBuild(rng, domain, mistake, { version = 1, variant = 0 } = {}) {
  const clean = domain.generate(rng, rng.int(10, 12), { version });
  const raw = clean.map((cells, i) => ({ cells: cells.slice(), orig: i }));
  const used = new Set();
  const decisions = [];
  const numericCols = columnsOf(domain, isNumeric);
  const dateCol = columnsOf(domain, (c) => c.kind === 'date')[0];
  const categoryCols = columnsOf(domain, (c) => c.kind === 'category');
  const unitCols = numericCols.filter((c) => c.unitForms);

  const take = (pred = () => true) => {
    const options = raw.filter((r) => !used.has(r) && r.orig !== undefined && pred(r));
    if (options.length === 0) return null;
    const r = rng.pick(options);
    used.add(r);
    return r;
  };

  // ---- the one wrong decision ----
  if (mistake === 'drop_valid_outlier') {
    const row = take();
    const col = rng.pick(numericCols);
    const v = rareValue(rng, col);
    row.cells[col.index] = v;
    const [lo, hi] = col.valid;
    decisions.push({
      action: 'drop', rowObj: row, wrong: true, fix: { action: 'keep' },
      note: () => `Outlier in ${col.name}`,
      explain: (ix) =>
        `Row ${ix(row)} was removed as an outlier, but ${col.name} = ${v} is unusual, not impossible: anything from ${lo} to ${hi} is plausible. ` +
        'Deleting real extremes quietly biases the data toward the middle.',
      rule: auditMoral('drop_valid_outlier', variant),
    });
  } else if (mistake === 'wrong_imputation') {
    const refCol = columnsOf(domain, (c) => c.kind === 'ref' && c.optional)[0];
    const blankRow = refCol && raw.find((r) => r.cells[refCol.index] === '');
    if (blankRow && rng.next() < 0.5) {
      used.add(blankRow);
      const counts = new Map();
      for (const r of raw) {
        const v = r.cells[refCol.index];
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      const mode = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      decisions.push({
        action: 'change', rowObj: blankRow, col: refCol.index, before: '', after: mode, wrong: true, fix: { after: '' },
        note: () => 'Filled missing value with the most common value',
        explain: (ix) =>
          `Row ${ix(blankRow)}'s ${refCol.name} was blank because ${domain.blankReason?.(blankRow.cells) ?? `${blankRow.cells[1]} is at the top of the org chart and reports to no one`}. ` +
          `The cleaner filled it with ${mode}, inventing ${domain.invented ?? 'a reporting line'}. A blank can be the correct value.`,
        rule: auditMoral('fill_blank', variant),
      });
    } else {
      const row = take();
      const col = rng.pick(numericCols);
      const before = rng.pick(allSentinels(col));
      row.cells[col.index] = before;
      const others = clean.filter((_, i) => i !== row.orig).map((cells) => Number(cells[col.index]));
      const mean = (others.reduce((a, b) => a + b, 0) / others.length).toFixed(col.kind === 'int' ? 1 : col.decimals);
      decisions.push({
        action: 'change', rowObj: row, col: col.index, before, after: mean, wrong: true, fix: { after: '' },
        note: () => 'Filled missing value with the column mean',
        explain: (ix) =>
          `Row ${ix(row)}'s ${col.name} was ${before}, a placeholder code meaning "unknown". ` +
          `The cleaner replaced it with the column mean, ${mean}, inventing a value nobody measured. It should have become blank.`,
        rule: auditMoral('impute_mean', variant),
      });
    }
  } else if (mistake === 'bad_date_parse') {
    const c = dateCol.index;
    const evidence = take((r) => dayOf(r.cells[c]) > 12);
    const ambiguous = take((r) => dayOf(r.cells[c]) <= 12 && dayOf(r.cells[c]) !== monthOf(r.cells[c]));
    if (!evidence || !ambiguous) return null;
    const evidenceIso = evidence.cells[c];
    const evidenceRaw = toUsSlash(evidenceIso);
    evidence.cells[c] = evidenceRaw;
    const iso = ambiguous.cells[c];
    const before = toUsSlash(iso);
    const after = swapDayMonth(iso);
    ambiguous.cells[c] = before;
    decisions.push(
      { action: 'change', rowObj: evidence, col: c, before: evidenceRaw, after: evidenceIso, note: () => 'Standardized date' },
      {
        action: 'change', rowObj: ambiguous, col: c, before, after, wrong: true, fix: { after: iso },
        note: () => 'Standardized date',
        explain: (ix) =>
          `Row ${ix(ambiguous)}'s ${dateCol.name} "${before}" was read as day/month, giving ${after}. ` +
          `But row ${ix(evidence)} has "${evidenceRaw}", which only works as month/day, so this source writes the month first. The correct value is ${iso}.`,
        rule: auditMoral('bad_date_parse', variant),
      },
    );
  } else if (mistake === 'over_merge') {
    const keyIndex = domain.columns.findIndex((c) => c.name === domain.mergeKey);
    let keep;
    let dropped;
    if (domain.namesake) {
      keep = take();
      dropped = { cells: domain.namesake(clean, rng, keep.cells, { version }) };
      raw.push(dropped);
    } else {
      const free = raw.filter((r) => !used.has(r));
      const pairs = [];
      free.forEach((a, i) => free.slice(i + 1).forEach((b) => {
        if (a.cells[keyIndex] === b.cells[keyIndex]) pairs.push([a, b]);
      }));
      if (pairs.length === 0) return null;
      [keep, dropped] = rng.pick(pairs);
      used.add(keep);
      used.add(dropped);
    }
    const key = domain.mergeKey;
    const value = keep.cells[keyIndex];
    decisions.push({
      action: 'drop', rowObj: dropped, refObj: keep, wrong: true, fix: { action: 'keep' },
      note: (ix) => `Merged into row ${ix(keep)} (same ${key})`,
      explain: (ix) => {
        const differ = domain.columns.filter((_, i) => keep.cells[i] !== dropped.cells[i]).map((c) => c.name);
        return `Row ${ix(dropped)} was merged into row ${ix(keep)} because both have ${key} "${value}", but they differ in ${differ.join(', ')}. ` +
          `They are two different ${domain.entity}, and the merge deleted a real one.`;
      },
      rule: auditMoral('over_merge', variant, key),
    });
  }

  // ---- correct decisions ----
  const available = GOOD_KINDS.filter((k) => (k !== 'unit_strip' || unitCols.length) && (k !== 'category_case' || categoryCols.length));
  const goodsNeeded = DECISIONS - decisions.length;
  for (const kind of rng.shuffle(available).slice(0, goodsNeeded)) {
    const row = take();
    if (!row) return null;
    if (kind === 'sentinel_blank') {
      const col = rng.pick(numericCols);
      const before = rng.pick(allSentinels(col));
      row.cells[col.index] = before;
      decisions.push({ action: 'change', rowObj: row, col: col.index, before, after: '', note: () => 'Placeholder code removed' });
    } else if (kind === 'date_longform') {
      const iso = row.cells[dateCol.index];
      const before = toLongForm(iso);
      row.cells[dateCol.index] = before;
      decisions.push({ action: 'change', rowObj: row, col: dateCol.index, before, after: iso, note: () => 'Standardized date' });
    } else if (kind === 'category_case') {
      const col = rng.pick(categoryCols);
      const original = row.cells[col.index];
      const before = rng.next() < 0.5 ? original.toUpperCase() : original.toLowerCase();
      row.cells[col.index] = before;
      decisions.push({ action: 'change', rowObj: row, col: col.index, before, after: original, note: () => 'Fixed capitalization' });
    } else if (kind === 'unit_strip') {
      const col = rng.pick(unitCols);
      const value = row.cells[col.index];
      const before = rng.pick(col.unitForms)(value);
      row.cells[col.index] = before;
      decisions.push({ action: 'change', rowObj: row, col: col.index, before, after: value, note: () => 'Removed unit' });
    } else if (kind === 'exact_duplicate') {
      const copy = { cells: row.cells.slice() };
      raw.splice(rng.int(raw.indexOf(row) + 1, raw.length), 0, copy);
      decisions.push({ action: 'drop', rowObj: copy, refObj: row, note: (ix) => `Exact duplicate of row ${ix(row)}` });
    }
  }

  const index = (obj) => raw.indexOf(obj);
  const human = (obj) => index(obj) + 1;
  decisions.sort((a, b) => index(a.rowObj) - index(b.rowObj) || (a.col ?? -1) - (b.col ?? -1));
  const wrongId = decisions.findIndex((d) => d.wrong);
  const wrong = decisions[wrongId];

  return {
    rows: raw.map((r) => r.cells),
    decisions: decisions.map((d, id) => ({
      id,
      action: d.action,
      row: index(d.rowObj),
      ...(d.col !== undefined && { col: d.col, before: d.before, after: d.after }),
      ...(d.refObj && { ref: index(d.refObj) }),
      note: d.note(human),
    })),
    answer: {
      type: 'audit',
      correct: wrongId,
      fix: wrong.fix,
      mistake,
      explanation: wrong.explain(human),
      rule: wrong.rule,
    },
  };
}

function buildAudit({ rng, domain, mistake, version = 1, variant = 0 }) {
  const kind = mistake ?? rng.pick(AUDIT_MISTAKES);
  for (let attempt = 0; attempt < 25; attempt++) {
    const built = tryBuild(rng, domain, kind, { version, variant });
    if (built) return built;
  }
  throw new Error(`Could not build a ${kind} audit for ${domain.id}`);
}

Object.assign(DataFables, { AUDIT_MISTAKES, rareValue, buildAudit });
})(typeof module === 'object' && module.exports
  ? (require('./dates.js'), require('./defects.js'), require('./phrasing.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
