import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { detectAll } from '../site/core/detectors.js';
import { DOMAINS } from '../site/core/domains.js';
import { decodeAnswer, encodeAnswer } from '../site/core/answer.js';
import { buildPuzzle, domainsFor, generatePuzzle } from '../site/core/puzzle.js';
import { createRng } from '../site/core/rng.js';
import { planForDate } from '../site/core/schedule.js';

const targetKey = (t) => (t.kind === 'row' ? `row:${t.row}` : `cell:${t.row}:${t.col}`);

function normalize(findings) {
  return findings
    .map((f) => ({ type: f.type, targets: f.targets.map(targetKey).sort() }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function assertExactlyTheClaimedDefect(puzzle) {
  const answer = decodeAnswer(puzzle.answer);
  const findings = detectAll(DOMAINS[puzzle.domain], puzzle.rows);
  const expected = answer.type === 'clean' ? [] : [{ type: answer.type, targets: answer.targets }];
  assert.deepEqual(normalize(findings), normalize(expected), `${puzzle.date} ${puzzle.domain} ${answer.type}`);
  assert.ok(answer.explanation.length > 0);
  assert.ok(answer.rule.length > 0);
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

describe('every defect type, domain and difficulty', () => {
  for (const type of [...DEFECT_TYPES.map((t) => t.id), 'clean']) {
    for (const domain of domainsFor(type)) {
      it(`${type} in ${domain.id}`, () => {
        for (const difficulty of [1, 2, 3]) {
          for (let s = 0; s < 60; s++) {
            const p = buildPuzzle({ seed: `t:${s}`, date: '2026-01-01', type, difficulty, domain: domain.id });
            assertExactlyTheClaimedDefect(p);
          }
        }
      });
    }
  }
});

describe('daily puzzles', () => {
  const dates = Array.from({ length: 400 }, (_, i) => addDays('2026-08-01', i));

  it('each date has exactly the defect its key claims', () => {
    for (const d of dates) assertExactlyTheClaimedDefect(generatePuzzle(d));
  });

  it('the same date always gives the same puzzle', () => {
    for (const d of dates.slice(0, 30)) assert.deepEqual(generatePuzzle(d), generatePuzzle(d));
  });

  it('different dates give different puzzles', () => {
    const seen = new Set(dates.map((d) => JSON.stringify(generatePuzzle(d).rows)));
    assert.equal(seen.size, dates.length);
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
  it('every Monday-to-Sunday week includes each defect type and one clean day', () => {
    for (let w = 0; w < 52; w++) {
      const monday = addDays('2026-08-03', 7 * w);
      const types = Array.from({ length: 7 }, (_, i) => planForDate(addDays(monday, i)).type);
      for (const t of DEFECT_TYPES) assert.ok(types.includes(t.id), `week of ${monday} lacks ${t.id}`);
      assert.equal(types.filter((t) => t === 'clean').length, 1, `week of ${monday}`);
    }
  });
});
