(function (DataFables) {
  'use strict';

const { ruleText } = DataFables;

// Explanation and moral templates. Variant 0 of every list is the original wording, so generator
// version 1 output never changes; version 2 rotates through the variants so a type's text rarely
// repeats within a month.
const PHRASINGS = 5;
const pick = (list, variant) => list[((variant % list.length) + list.length) % list.length];

const EXPLAIN = {
  duplicate: [
    (c) => `Rows ${c.a} and ${c.b} are identical, down to ${c.idCol} ${c.id}. A duplicate record double-counts whatever the row stands for, which here inflates ${c.noun}.`,
    (c) => `Row ${c.b} is a copy of row ${c.a}: same ${c.idCol} (${c.id}), same everything. Counted twice, it quietly inflates ${c.noun}.`,
    (c) => `${c.idCol} ${c.id} appears in both row ${c.a} and row ${c.b}, with every field matching. One record entered twice makes ${c.noun} look bigger than it is.`,
    (c) => `Rows ${c.a} and ${c.b} describe the same record (${c.idCol} ${c.id}). Any total built on this table will count it twice and overstate ${c.noun}.`,
    (c) => `There are two copies of ${c.idCol} ${c.id}, in rows ${c.a} and ${c.b}. Duplicates usually come from a load that ran twice, and they skew ${c.noun}.`,
  ],
  formatDate: [
    (c) => `Row ${c.r} writes ${c.col} as "${c.value}" while every other row uses YYYY-MM-DD. Mixed date formats break sorting and parsing, and a form like 03/05 is ambiguous: March 5 or May 3?`,
    (c) => `"${c.value}" in row ${c.r} breaks the YYYY-MM-DD pattern the rest of ${c.col} follows. Sorted as text it lands in the wrong place, and a parser may misread it.`,
    (c) => `Every ${c.col} is YYYY-MM-DD except row ${c.r}, which says "${c.value}". One stray format is enough to make date math and filters fail on that row.`,
    (c) => `Row ${c.r}'s ${c.col}, "${c.value}", uses a different date format from its neighbors. Day and month can swap silently when formats mix.`,
    (c) => `The ${c.col} column mixes formats: row ${c.r} has "${c.value}" instead of YYYY-MM-DD. Tools that expect one format will skip or misparse it.`,
  ],
  formatCategory: [
    (c) => `Row ${c.r} has ${c.col} "${c.value}", which differs from "${c.original}" only in capitalization. Filters and group-bys treat them as two different categories, so counts split silently.`,
    (c) => `"${c.value}" in row ${c.r} should read "${c.original}". To a computer they are different labels, so this row falls out of every "${c.original}" count.`,
    (c) => `Row ${c.r}'s ${c.col} is "${c.value}", a capitalization variant of "${c.original}". A report grouped by ${c.col} would show it as its own category.`,
    (c) => `The ${c.col} labels are consistent except row ${c.r}: "${c.value}" instead of "${c.original}". Case-sensitive matching will miss it.`,
    (c) => `Row ${c.r} spells ${c.col} as "${c.value}". It means "${c.original}", but a filter for "${c.original}" will not find it.`,
  ],
  formatUnit: [
    (c) => `Row ${c.r} stores ${c.col} as "${c.value}" with a unit attached, so it is text, not a number. Sums and averages will skip it or fail on it.`,
    (c) => `"${c.value}" in row ${c.r} carries its unit inside the value. The rest of ${c.col} is plain numbers, so this cell will be dropped from any calculation.`,
    (c) => `Row ${c.r}'s ${c.col} has a unit glued on ("${c.value}"). That turns a number into text, and totals over the column will quietly leave it out.`,
    (c) => `Every ${c.col} is a bare number except row ${c.r}, "${c.value}". Units belong in the column name, not in the cell.`,
    (c) => `Row ${c.r} writes ${c.col} as "${c.value}". A spreadsheet will read it as text, so it vanishes from sums and averages.`,
  ],
  columnDate: [
    (c) => `Every ${c.col} value is written MM/DD/YYYY instead of YYYY-MM-DD. The problem is the column, not one cell: dates like 03/05 are ambiguous, and stored this way they sort as text, not as dates.`,
    (c) => `The whole ${c.col} column uses MM/DD/YYYY. No single cell is the culprit; the column needs converting to YYYY-MM-DD before anyone sorts or joins on it.`,
    (c) => `All of ${c.col} is in MM/DD/YYYY form. That is a column-level problem: ambiguous dates and text sorting affect every row, so the fix is to convert the column.`,
    (c) => `${c.col} is consistently MM/DD/YYYY, but consistently wrong for this dataset's YYYY-MM-DD convention. Flag the column, not a cell.`,
    (c) => `Each ${c.col} reads MM/DD/YYYY. A date column stored this way sorts as text and invites day-month mix-ups, so the whole column needs reformatting.`,
  ],
  columnUnit: [
    (c) => `Every ${c.col} value has a unit attached (for example "${c.sample}"), so the whole column is text, not numbers. Sums and averages over it fail. The fix belongs to the column: strip the unit and keep it in the column name.`,
    (c) => `All of ${c.col} carries a unit inside the value ("${c.sample}" and so on). As text, the column cannot be summed or averaged; the unit belongs in the header.`,
    (c) => `${c.col} is stored as text throughout, with units like "${c.sample}". This is a column problem: no calculation over it will work until the units come out.`,
    (c) => `Every cell in ${c.col} looks like "${c.sample}": a number with a unit stuck on. The whole column needs cleaning, not one row.`,
    (c) => `The ${c.col} column mixes numbers and units in every cell (e.g. "${c.sample}"). Treat it as one column-wide fix: strip the unit, keep the number.`,
  ],
  sentinel: [
    (c) => `Row ${c.r} has ${c.col} = ${c.value}. That is a placeholder code some systems write when the real value is unknown, not a measurement. Taken at face value it skews averages and totals. Unlike an out-of-range value, which needs investigating, a placeholder has a known fix: convert it to missing.`,
    (c) => `${c.value} in row ${c.r}'s ${c.col} is a stand-in for "unknown", not a real reading. Leave it in and every average over ${c.col} is wrong. The fix is simple: make it missing.`,
    (c) => `Row ${c.r} records ${c.col} as ${c.value}, a classic placeholder code. It is not an error to investigate but a missing value in disguise.`,
    (c) => `The ${c.value} in row ${c.r} is a sentinel: a code meaning "no data". Treated as a number, it drags ${c.col} statistics far off. Convert it to missing.`,
    (c) => `${c.col} = ${c.value} in row ${c.r} is the kind of value a system writes when it has nothing to write. It should be blank, not a number that skews totals.`,
  ],
  outOfRange: [
    (c) => `Row ${c.r} has ${c.col} = ${c.value}, outside the plausible range ${c.lo} to ${c.hi}. It is not a known placeholder code, so it is most likely an entry or conversion error. Investigate it rather than silently deleting it.`,
    (c) => `${c.col} = ${c.value} in row ${c.r} cannot be real: plausible values run from ${c.lo} to ${c.hi}. It is not a placeholder code, so check the source before changing it.`,
    (c) => `Row ${c.r}'s ${c.col} of ${c.value} falls outside ${c.lo} to ${c.hi}. That points to a typo or a unit mix-up; find out which before fixing it.`,
    (c) => `Nothing in the range ${c.lo} to ${c.hi} explains row ${c.r}'s ${c.col} of ${c.value}. Unlike a placeholder, it has no known fix, so flag it and investigate.`,
    (c) => `${c.value} is out of range for ${c.col} (${c.lo} to ${c.hi}), in row ${c.r}. Deleting it hides the mistake; tracing it back fixes the cause.`,
  ],
  referential: [
    (c) => `Row ${c.r} lists ${c.col} ${c.value}, but no row has ${c.refersTo} ${c.value}. A join on this key will silently drop or orphan the record.`,
    (c) => `${c.col} ${c.value} in row ${c.r} points to a ${c.refersTo} that does not exist in the table. Any lookup through it comes back empty.`,
    (c) => `Row ${c.r} references ${c.refersTo} ${c.value}, and there is no such ${c.refersTo}. The record is orphaned: joins will drop it without a warning.`,
    (c) => `There is no ${c.refersTo} ${c.value}, yet row ${c.r} names it as its ${c.col}. A broken reference like this hides rows from every joined report.`,
    (c) => `Row ${c.r}'s ${c.col} (${c.value}) leads nowhere: no row carries that ${c.refersTo}. Fix the reference or the missing row, or reports will silently lose it.`,
  ],
  clean: [
    () => 'Nothing is wrong with this table. Every ID is unique, every value is in range and consistently formatted, and every reference resolves. Recognizing clean data is a real skill: over-cleaning destroys good data.',
    () => 'This table is clean. IDs are unique, values are in range and well formatted, and references resolve. Knowing when to leave data alone is as important as knowing what to fix.',
    () => 'No defect here. Unusual-looking values are still valid, and every check passes. Changing clean data only introduces errors.',
    () => 'The table passes every check: no duplicates, no placeholders, no broken references, no stray formats. The right move was to leave it alone.',
    () => 'Everything here is in order. A good analyst says so with confidence instead of inventing a problem to fix.',
  ],
};

function explain(kind, ctx, variant = 0) {
  return pick(EXPLAIN[kind], variant)(ctx);
}

const MORALS = {
  unique: [
    (s) => ruleText(s),
    (s) => `No two rows may share a ${s.col}.`,
    (s) => `Check that ${s.col} never repeats.`,
    (s) => `Each ${s.col} identifies exactly one row.`,
    (s) => `Reject any table where a ${s.col} appears twice.`,
  ],
  range: [
    (s) => ruleText(s),
    (s) => `Flag any ${s.col} below ${s.lo} or above ${s.hi}.`,
    (s) => `A ${s.col} outside ${s.lo} to ${s.hi} needs a second look.`,
    (s) => `Keep ${s.col} within ${s.lo} to ${s.hi}, and investigate anything outside.`,
    (s) => `Check every ${s.col} against its plausible range, ${s.lo} to ${s.hi}.`,
  ],
  notIn: [
    (s) => ruleText(s),
    (s) => `Turn ${s.col} placeholders (${s.values.join(', ')}) into missing values before analysis.`,
    (s) => `Never average a ${s.col} placeholder (${s.values.join(', ')}); treat it as missing.`,
    (s) => `Scan ${s.col} for the codes ${s.values.join(', ')} and blank them out.`,
    (s) => `Know your placeholder codes: in ${s.col}, ${s.values.join(', ')} mean "missing".`,
  ],
  isoDate: [
    (s) => ruleText(s),
    (s) => `Store every ${s.col} as YYYY-MM-DD, with no exceptions.`,
    (s) => `Reject any ${s.col} that is not in YYYY-MM-DD form.`,
    (s) => `One date format per column: YYYY-MM-DD for ${s.col}.`,
    (s) => `Validate ${s.col} against YYYY-MM-DD before sorting or joining.`,
  ],
  oneOf: [
    (s) => ruleText(s),
    (s) => `Match ${s.col} exactly against its allowed values: ${s.values.join(', ')}.`,
    (s) => `${s.col} labels are case-sensitive; only ${s.values.join(', ')} are valid.`,
    (s) => `Check every ${s.col} against the official list: ${s.values.join(', ')}.`,
    (s) => `Anything in ${s.col} that is not exactly ${s.values.join(', ')} gets flagged.`,
  ],
  plainNumber: [
    (s) => ruleText(s),
    (s) => (s.decimals ? `${s.col} holds bare numbers with ${s.decimals} decimal places; units go in the header.` : `${s.col} holds whole numbers only.`),
    (s) => (s.decimals ? `Reject any ${s.col} with a unit or symbol in the cell.` : `Reject any ${s.col} that is not a plain whole number.`),
    (s) => `Numbers in ${s.col} must parse as numbers, with nothing attached.`,
    (s) => `Keep units out of ${s.col}; a cell that is not a plain number is text.`,
  ],
  refExists: [
    (s) => ruleText(s),
    (s) => `Every ${s.col} must point to a real ${s.refersTo}.`,
    (s) => `Check each ${s.col} against the list of ${s.refersTo} values.`,
    (s) => `A ${s.col} with no matching ${s.refersTo} is a broken link; flag it.`,
    (s) => `Before joining, confirm every non-empty ${s.col} exists as a ${s.refersTo}.`,
  ],
};

function moral(spec, variant = 0) {
  return pick(MORALS[spec.kind], variant)(spec);
}

const moralVariants = (spec) => MORALS[spec.kind].map((f) => f(spec));

const CLEAN_MORALS = [
  'Run the checks; if none fire, leave the data alone.',
  'When every check passes, the best cleaning is no cleaning.',
  'Clean data needs a confident "nothing to fix", not an invented problem.',
  'Trust the checks: if none fire, ship the data as it is.',
  'Over-cleaning is a defect too. Leave good data alone.',
];

const QUIET_RULE_MORALS = [
  'A good rule stays quiet on good data.',
  'A rule that fires on clean data gets ignored; pick rules that only fire on real problems.',
  'Judge a rule by its false alarms as well as its catches.',
  'The best validation rule is silent until something is actually wrong.',
  'Noisy rules train people to click past warnings. Keep rules quiet on clean data.',
];

const AUDIT_MORALS = {
  drop_valid_outlier: [
    () => 'Remove only values that fail a rule (out of range, placeholder, duplicate). Flag unusual but valid values for review instead.',
    () => 'Unusual is not the same as wrong. Flag extremes for review; delete only what fails a rule.',
    () => 'An outlier inside the plausible range is data. Review it before you drop it.',
    () => 'Deleting real extremes biases the data toward the middle. Keep them unless a rule says otherwise.',
    () => 'A cleaner should explain every deletion with a failed rule, not with "looks odd".',
  ],
  fill_blank: [
    () => 'Before filling a blank, check whether blank is a legitimate value for that column.',
    () => 'Some blanks are answers. Ask whether "none" is valid before filling one in.',
    () => 'Do not fill a blank that means "no value applies".',
    () => 'A blank can be correct. Filling it invents a fact.',
    () => 'Check what a blank means before treating it as missing.',
  ],
  impute_mean: [
    () => 'Placeholder codes become missing values. Never fill them silently with an average.',
    () => 'Turn a placeholder into missing; do not replace it with a made-up average.',
    () => 'An imputed mean looks like a measurement but is not one. Keep unknowns unknown unless you document the fill.',
    () => 'Never let a cleaner invent values silently. Missing is more honest than a mean.',
    () => 'Filling a placeholder with the column mean hides how much data is actually missing.',
  ],
  bad_date_parse: [
    () => "Infer a date column's convention from its unambiguous values, then apply it to the ambiguous ones.",
    () => 'A date with a day above 12 tells you the convention. Use it for every ambiguous date in the column.',
    () => 'Do not guess day-first or month-first per row; decide once per column from the evidence.',
    () => 'Ambiguous dates need the column\'s convention, not the parser\'s default.',
    () => 'Check one unambiguous date before converting a column of 03/05-style dates.',
  ],
  over_merge: [
    (k) => `Merge rows only when every field agrees. A shared ${k} is not a match.`,
    (k) => `Two rows with the same ${k} can still be two different records. Match on the key, not the ${k}.`,
    (k) => `Deduplicate on identifiers, not on ${k}.`,
    (k) => `A matching ${k} is a hint, not proof. Check every field before merging.`,
    (k) => `Merging on ${k} alone deletes real records that happen to share it.`,
  ],
};

function auditMoral(kind, variant = 0, key) {
  return pick(AUDIT_MORALS[kind], variant)(key);
}

const pickPhrase = (list, variant = 0) => pick(list, variant);

Object.assign(DataFables, { PHRASINGS, explain, moral, moralVariants, CLEAN_MORALS, QUIET_RULE_MORALS, AUDIT_MORALS, auditMoral, pickPhrase });
})(typeof module === 'object' && module.exports
  ? (require('./rules.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
