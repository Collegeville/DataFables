import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeAnswer, encodeAnswer } from '../site/core/answer.js';
import { AUDIT_MISTAKES } from '../site/core/audit.js';
import { addDays } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { detectAll } from '../site/core/detectors.js';
import { DOMAINS } from '../site/core/domains.js';
import { buildPuzzle, domainsFor, generatePuzzle } from '../site/core/puzzle.js';
import { createRng } from '../site/core/rng.js';
import { applyRule, overlaps, ruleText } from '../site/core/rules.js';
import { CYCLE_DAYS, planForDate } from '../site/core/schedule.js';
import { applyDecisions, judge } from './helpers/audit-judge.js';

const DEFECT_IDS = DEFECT_TYPES.map((t) => t.id);
const targetKey = (t) => (t.kind === 'row' ? `row:${t.row}` : `cell:${t.row}:${t.col}`);

function normalize(findings) {
  return findings
    .map((f) => ({ type: f.type, targets: f.targets.map(targetKey).sort() }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function checkFind(puzzle) {
  const answer = decodeAnswer(puzzle.answer);
  const findings = detectAll(DOMAINS[puzzle.domain], puzzle.rows);
  const expected = answer.type === 'clean' ? [] : [{ type: answer.type, targets: answer.targets }];
  assert.deepEqual(normalize(findings), normalize(expected), `${puzzle.date} ${puzzle.domain} ${answer.type}`);
  if (answer.ruleSpec) {
    const flagged = applyRule(answer.ruleSpec, puzzle.columns, puzzle.rows);
    assert.deepEqual(flagged.map(targetKey).sort(), answer.targets.map(targetKey).sort(), `rule for ${answer.type}`);
    assert.equal(answer.rule, ruleText(answer.ruleSpec));
  }
}

function checkAudit(puzzle) {
  const answer = decodeAnswer(puzzle.answer);
  const domain = DOMAINS[puzzle.domain];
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
  const answer = decodeAnswer(puzzle.answer);
  const prev = decodeAnswer(previous.answer);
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

describe('answer encoding', () => {
  it('round-trips unicode text', () => {
    const answer = { type: 'x', explanation: 'Tomás — 21.4 °C' };
    assert.deepEqual(decodeAnswer(encodeAnswer(answer)), answer);
  });

  it('does not expose the answer as plain text', () => {
    const encoded = encodeAnswer({ type: 'duplicate_row' });
    assert.ok(!encoded.includes('duplicate'));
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
          assert.equal(decodeAnswer(p.answer).mistake, mistake);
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
    const { buildRuleDay } = await import('../site/core/ruleday.js');
    for (const type of DEFECT_IDS) {
      for (const domain of domainsFor(type)) {
        for (let s = 0; s < 40; s++) {
          const previous = buildPuzzle({ seed: `d:${s}`, date: '2026-01-01', type, domain: domain.id });
          const prev = decodeAnswer(previous.answer);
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

describe('daily puzzles', () => {
  const dates = Array.from({ length: 400 }, (_, i) => addDays('2026-08-01', i));

  it('each date checks out against its key', () => {
    for (const d of dates) {
      const p = generatePuzzle(d);
      checkPuzzle(p, p.mode === 'rule' ? generatePuzzle(addDays(d, -1)) : undefined);
    }
  });

  it('the same date always gives the same puzzle', () => {
    for (const d of dates.slice(0, 30)) assert.deepEqual(generatePuzzle(d), generatePuzzle(d));
  });

  it('different dates give different puzzles', () => {
    const nonRule = dates.map(generatePuzzle).filter((p) => p.mode !== 'rule');
    assert.equal(new Set(nonRule.map((p) => JSON.stringify(p.rows))).size, nonRule.length);
  });

  it('a salt changes the puzzle', () => {
    assert.notDeepEqual(generatePuzzle('2026-11-12').rows, generatePuzzle('2026-11-12', { salt: 's' }).rows);
  });

  it('fits the size limits for a five-minute phone session', () => {
    for (const d of dates) {
      const p = generatePuzzle(d);
      assert.ok(p.rows.length >= 10 && p.rows.length <= 30, `${d}: ${p.rows.length} rows`);
      assert.ok(p.columns.length >= 3 && p.columns.length <= 6);
      for (const row of p.rows) assert.equal(row.length, p.columns.length);
    }
  });
});

describe('schedule', () => {
  it('every cycle has each puzzle type once, with rule day right after a defect day', () => {
    const firstCycle = Math.floor(20000 / CYCLE_DAYS);
    for (let c = 0; c < 60; c++) {
      const first = addDays('1970-01-01', (firstCycle + c) * CYCLE_DAYS);
      const types = Array.from({ length: CYCLE_DAYS }, (_, i) => planForDate(addDays(first, i)).type);
      assert.deepEqual([...types].sort(), [...DEFECT_IDS, 'clean', 'audit', 'rule'].sort(), `cycle at ${first}`);
      const r = types.indexOf('rule');
      assert.ok(r > 0 && DEFECT_IDS.includes(types[r - 1]), `cycle at ${first}: ${types.join(',')}`);
    }
  });
});
