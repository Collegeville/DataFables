'use strict';
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { AUDIT_MISTAKES } = require('../gen/audit.js');
const { addDays } = require('../gen/dates.js');
const { DEFECT_TYPES } = require('../gen/defect-types.js');
const { detectAll } = require('../gen/detectors.js');
const { DOMAINS, domainOf } = require('../gen/domains.js');
const { buildPuzzle, domainsFor, generateDay } = require('../gen/puzzle.js');
const { config, puzzleNumber } = require('./helpers/days.js');
const { createRng } = require('../gen/rng.js');
const { applyRule, overlaps, ruleText } = require('../gen/rules.js');
const { applyDecisions, judge } = require('./helpers/audit-judge.js');

const DEFECT_IDS = DEFECT_TYPES.map((t) => t.id);

const targetKey = (t) => ({ row: `row:${t.row}`, column: `col:${t.col}` }[t.kind] ?? `cell:${t.row}:${t.col}`);
// What a per-cell rule flags for a target: a column target means every cell in that column.
const flaggedKeys = (targets, rowCount) => targets.flatMap((t) => (t.kind === 'column'
  ? Array.from({ length: rowCount }, (_, r) => `cell:${r}:${t.col}`)
  : [targetKey(t)])).sort();

function normalize(findings) {
  return findings
    .map((f) => ({ type: f.type, targets: f.targets.map(targetKey).sort() }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function checkFind(puzzle) {
  const answer = puzzle.answer;
  const findings = detectAll(domainOf(puzzle), puzzle.rows);
  const expected = answer.type === 'clean' ? [] : [{ type: answer.type, targets: answer.targets }];
  assert.deepEqual(normalize(findings), normalize(expected), `${puzzle.date} ${puzzle.domain} ${answer.type}`);
  if (answer.ruleSpec) {
    const flagged = applyRule(answer.ruleSpec, puzzle.columns, puzzle.rows);
    assert.deepEqual(flagged.map(targetKey).sort(), flaggedKeys(answer.targets, puzzle.rows.length), `rule for ${answer.type}`);
    // Version 2 and later rotate five phrasings of each moral (see generator.test.js).
    if ((puzzle.generatorVersion ?? 1) < 2) assert.equal(answer.rule, ruleText(answer.ruleSpec));
  }
}

function checkAudit(puzzle) {
  const answer = puzzle.answer;
  const domain = domainOf(puzzle);
  const label = `${puzzle.domain} ${answer.mistake}`;
  assert.equal(puzzle.decisions.length, 4, label);
  for (const d of puzzle.decisions) {
    if (d.action === 'change') assert.equal(puzzle.rows[d.row][d.col], d.before, `${label}: before matches raw`);
  }
  const verdicts = puzzle.decisions.map((d) => judge(domain, puzzle.rows, d));
  assert.deepEqual(
    verdicts.flatMap((v, i) => (v === 'bad' ? [i] : [])),
    [answer.correct],
    `${label}: verdicts ${verdicts.join(',')}`,
  );
  assert.ok(!verdicts.includes('undecidable'), label);
  const fixed = applyDecisions(puzzle.rows, puzzle.decisions, { [answer.correct]: answer.fix });
  assert.deepEqual(detectAll(domain, fixed), [], `${label}: correctly cleaned table is clean`);
  const asCleaned = applyDecisions(puzzle.rows, puzzle.decisions);
  assert.notDeepEqual(asCleaned, fixed, `${label}: the wrong decision changes the outcome`);
}

function checkRule(puzzle, previous) {
  const answer = puzzle.answer;
  const prev = previous.answer;
  assert.equal(puzzle.options.length, 4);
  assert.equal(new Set(puzzle.options).size, 4);
  assert.equal(puzzle.options[answer.correct], ruleText(prev.ruleSpec));
  assert.deepEqual(puzzle.rows, previous.rows);
  assert.deepEqual(puzzle.reveal, { type: prev.type, targets: prev.targets });
}

function checkPuzzle(puzzle, previous) {
  if (puzzle.mode === 'audit') return checkAudit(puzzle);
  if (puzzle.mode === 'rule') return checkRule(puzzle, previous);
  return checkFind(puzzle);
}

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng('x');
    const b = createRng('x');
    for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
  });

  it('differs across seeds', () => {
    assert.notEqual(createRng('a').next(), createRng('b').next());
  });
});

describe('column-wide format defects', () => {
  const columnPuzzles = [];
  for (const domain of domainsFor('format_inconsistency')) {
    it(`whole-column variants in ${domain.id} are exactly what the key claims`, () => {
      let seen = 0;
      for (let s = 0; s < 120; s++) {
        const p = buildPuzzle({ seed: `cw:${s}`, date: '2026-12-05', type: 'format_inconsistency', domain: domain.id, features: { columnWideFormat: true } });
        checkFind(p);
        if (p.answer.targets[0].kind === 'column') {
          seen++;
          columnPuzzles.push(p);
        }
      }
      assert.ok(seen > 10, `only ${seen} column-wide puzzles`);
    });
  }

  it('rule days after a column-wide defect still have exactly one catching rule', async () => {
    const { buildRuleDay } = require('../gen/ruleday.js');
    for (const [i, previous] of columnPuzzles.entries()) {
      const prev = previous.answer;
      const built = buildRuleDay({ rng: createRng(`cwr:${i}`), previous });
      built.optionSpecs.forEach((spec, j) => {
        assert.equal(overlaps(applyRule(spec, previous.columns, previous.rows), prev.targets), j === built.answer.correct);
      });
    }
  });
});

describe('clean tables', () => {
  for (const domain of Object.values(DOMAINS)) {
    it(`${domain.id}: no detector fires and ids are unique`, () => {
      for (let s = 0; s < 200; s++) {
        const rows = domain.generate(createRng(`clean:${s}`), 12);
        assert.deepEqual(detectAll(domain, rows), []);
        assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
      }
    });
  }
});

describe('find days: every defect type, domain and difficulty', () => {
  for (const type of [...DEFECT_IDS, 'clean']) {
    for (const domain of domainsFor(type)) {
      it(`${type} in ${domain.id}`, () => {
        for (const difficulty of [1, 2, 3]) {
          for (let s = 0; s < 60; s++) {
            checkFind(buildPuzzle({ seed: `t:${s}`, date: '2026-01-01', type, difficulty, domain: domain.id }));
          }
        }
      });
    }
  }
});

describe('audit days: every mistake and domain', () => {
  for (const mistake of AUDIT_MISTAKES) {
    for (const domain of domainsFor('audit')) {
      it(`${mistake} in ${domain.id}`, () => {
        for (let s = 0; s < 80; s++) {
          const p = buildPuzzle({ seed: `a:${s}`, date: '2026-01-01', type: 'audit', domain: domain.id, mistake });
          checkAudit(p);
          assert.equal(p.answer.mistake, mistake);
        }
      });
    }
  }
});

describe('rule days', () => {
  for (const type of DEFECT_IDS) {
    for (const domain of domainsFor(type)) {
      it(`after ${type} in ${domain.id}`, () => {
        for (let s = 0; s < 40; s++) {
          const previous = buildPuzzle({ seed: `p:${s}`, date: '2026-01-01', type, domain: domain.id, difficulty: 1 + (s % 3) });
          checkRule(buildPuzzle({ seed: `r:${s}`, date: '2026-01-02', type: 'rule', previous }), previous);
        }
      });
    }
  }

  it('distractors never catch the defect', async () => {
    const { buildRuleDay } = require('../gen/ruleday.js');
    for (const type of DEFECT_IDS) {
      for (const domain of domainsFor(type)) {
        for (let s = 0; s < 40; s++) {
          const previous = buildPuzzle({ seed: `d:${s}`, date: '2026-01-01', type, domain: domain.id });
          const prev = previous.answer;
          const built = buildRuleDay({ rng: createRng(`dr:${s}`), previous });
          built.optionSpecs.forEach((spec, i) => {
            const caught = overlaps(applyRule(spec, previous.columns, previous.rows), prev.targets);
            assert.equal(caught, i === built.answer.correct, `${type}/${domain.id}: ${ruleText(spec)}`);
          });
        }
      }
    }
  });

  it('refuses to follow a day without a defect', () => {
    const previous = buildPuzzle({ seed: 'c', date: '2026-01-01', type: 'clean' });
    assert.throws(() => buildPuzzle({ seed: 'r', date: '2026-01-02', type: 'rule', previous }));
  });
});

describe('daily sets', () => {
  const days = Array.from({ length: 400 }, (_, i) => addDays(config.rampFrom, i)).map((d) => generateDay(d, { number: puzzleNumber(d), config }));

  it('each table checks out against its key', () => {
    for (const day of days) {
      const [find, audit, rule] = day.tables;
      checkPuzzle(find);
      checkPuzzle(audit);
      if (find.answer.type !== 'clean') checkPuzzle(rule, find); // clean days: see sets.test.js
    }
  });

  it('the same date always gives the same set', () => {
    for (const day of days.slice(0, 30)) assert.deepEqual(generateDay(day.date, { number: day.number, config }), day);
  });

  it('different dates give different tables', () => {
    const finds = days.map((d) => JSON.stringify(d.tables[0].rows));
    assert.equal(new Set(finds).size, finds.length);
  });

  it('fit the size limits for a five-minute phone session', () => {
    for (const day of days) {
      for (const p of day.tables) {
        assert.ok(p.rows.length >= 6 && p.rows.length <= 30, `${day.date} ${p.slot}: ${p.rows.length} rows`);
        assert.ok(p.columns.length >= 3 && p.columns.length <= 7, `${day.date} ${p.slot}: ${p.columns.length} columns`);
        for (const row of p.rows) assert.equal(row.length, p.columns.length);
      }
    }
  });
});
