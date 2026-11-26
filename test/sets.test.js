import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { addDays, dayNumber, fromDayNumber } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { detectAll } from '../site/core/detectors.js';
import { DOMAINS, domainOf } from '../site/core/domains.js';
import { generateDay, generatePuzzle, generateSet, puzzleNumber } from '../site/core/puzzle.js';
import { QUIET_RULE_MORALS } from '../site/core/phrasing.js';
import { applyRule, overlaps, ruleText } from '../site/core/rules.js';
import { SET_CYCLE_DAYS, planSetForDate } from '../site/core/schedule.js';
import {
  SET_SLOTS, nextSlot, parseClassCode, recordKey, setProgress, slotFromLetter,
} from '../site/core/sets.js';
import {
  currentStreak, maxStreak, setShareText, setsCompleted, summary, weekly,
} from '../site/core/stats.js';
import { withIds } from '../site/core/ids.js';

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
const setDates = Array.from({ length: 120 }, (_, i) => addDays(config.dailySetFrom, i));

describe('daily set files', () => {
  it('hold three tables in order: find, audit, rule', () => {
    for (const d of setDates) {
      const set = generateDay(d, { number: puzzleNumber(d, config.firstPuzzle), config });
      assert.equal(set.kind, 'set');
      assert.equal(set.version, 3);
      assert.deepEqual(set.tables.map((t) => t.slot), SET_SLOTS);
      assert.deepEqual(set.tables.map((t) => t.mode), ['find', 'audit', 'rule']);
      for (const t of set.tables) {
        assert.equal(t.date, d);
        assert.equal(t.number, set.number);
      }
    }
  });

  it('build the rule table from that same day\'s find table', () => {
    for (const d of setDates) {
      const { tables: [find, , rule] } = generateSet(d, { number: 9, config });
      const findAnswer = decodePuzzleAnswer(find);
      const ruleAnswer = decodePuzzleAnswer(rule);
      assert.deepEqual(rule.rows, find.rows);
      assert.equal(rule.previousSlot, 'find');
      assert.equal(rule.previousDate, d);
      assert.deepEqual(rule.reveal, { type: findAnswer.type, targets: findAnswer.targets });
      if (findAnswer.type === 'clean') {
        assert.ok(QUIET_RULE_MORALS.includes(ruleAnswer.rule), ruleAnswer.rule);
      } else {
        assert.equal(rule.options[ruleAnswer.correct], ruleText(findAnswer.ruleSpec));
      }
    }
  });

  it('keeps every find table exactly as its key claims', () => {
    for (const d of setDates) {
      const { tables: [find] } = generateSet(d, { config });
      const answer = decodePuzzleAnswer(find);
      const findings = detectAll(domainOf(find), find.rows);
      if (answer.type === 'clean') assert.deepEqual(findings, [], d);
      else assert.equal(findings.length, 1, d);
    }
  });

  it('keys each table\'s answer separately', () => {
    const { tables } = generateSet(config.dailySetFrom, { number: 20, config });
    for (const t of tables) assert.ok(decodePuzzleAnswer(t).type);
    const swapped = { ...tables[1], slot: 'find' };
    assert.throws(() => decodePuzzleAnswer(swapped));
  });

  it('are published only from the configured date; earlier dates stay single tables', () => {
    const before = addDays(config.dailySetFrom, -1);
    const { puzzleVersion, ...day } = generateDay(before, { number: 5, config });
    assert.deepEqual(day, withIds(generatePuzzle(before, { number: 5, config })));
    assert.ok(puzzleVersion >= 1);
    assert.equal(generateDay(config.dailySetFrom, { config }).kind, 'set');
  });

  it('cycle the find table through every defect type and one clean table', () => {
    const firstCycle = Math.ceil(dayNumber(config.dailySetFrom) / SET_CYCLE_DAYS);
    for (let c = 0; c < 30; c++) {
      const start = fromDayNumber((firstCycle + c) * SET_CYCLE_DAYS);
      const types = Array.from({ length: SET_CYCLE_DAYS }, (_, i) => planSetForDate(addDays(start, i)).findType);
      assert.deepEqual([...types].sort(), [...DEFECT_TYPES.map((t) => t.id), 'clean'].sort(), start);
    }
  });
});

describe('clean rule tables', () => {
  const cleanDays = setDates
    .map((d) => generateSet(d, { config }))
    .filter((s) => decodePuzzleAnswer(s.tables[0]).type === 'clean');

  it('exist in the sample', () => assert.ok(cleanDays.length >= 10, `${cleanDays.length}`));

  it('have exactly one rule that stays quiet on the clean table', async () => {
    const { buildRuleDay } = await import('../site/core/ruleday.js');
    const { createRng } = await import('../site/core/rng.js');
    for (const [i, set] of cleanDays.entries()) {
      const find = set.tables[0];
      const built = buildRuleDay({ rng: createRng(`clean-rule:${i}`), previous: find });
      built.optionSpecs.forEach((spec, j) => {
        const flagged = applyRule(spec, find.columns, find.rows).length;
        if (j === built.answer.correct) assert.equal(flagged, 0, ruleText(spec));
        else assert.ok(flagged > 0, `${find.domain}: "${ruleText(spec)}" should flag good data`);
      });
      assert.equal(new Set(built.options).size, 4);
    }
  });
});

describe('defect rule tables in a set', () => {
  it('have exactly one rule that catches the find defect', async () => {
    const { buildRuleDay } = await import('../site/core/ruleday.js');
    const { createRng } = await import('../site/core/rng.js');
    for (const [i, d] of setDates.entries()) {
      const find = generateSet(d, { config }).tables[0];
      const prev = decodePuzzleAnswer(find);
      if (prev.type === 'clean') continue;
      const built = buildRuleDay({ rng: createRng(`set-rule:${i}`), previous: find });
      built.optionSpecs.forEach((spec, j) => {
        assert.equal(overlaps(applyRule(spec, find.columns, find.rows), prev.targets), j === built.answer.correct);
      });
    }
  });
});

describe('set navigation', () => {
  it('starts on table a with b and c locked', () => {
    const p = setProgress({});
    assert.equal(p.current, 'find');
    assert.deepEqual(p.steps.map((s) => s.state), ['current', 'locked', 'locked']);
    assert.deepEqual(p.steps.map((s) => s.letter), ['a', 'b', 'c']);
  });

  it('unlocks the next table only after the previous one is finished', () => {
    const p = setProgress({ find: { solved: false } });
    assert.equal(p.current, 'audit');
    assert.deepEqual(p.steps.map((s) => s.state), ['missed', 'current', 'locked']);
    assert.deepEqual(p.steps.map((s) => s.open), [true, true, false]);
  });

  it('is complete when all three are finished, solved or not', () => {
    const p = setProgress({ find: { solved: true }, audit: { solved: false }, rule: { solved: true } });
    assert.equal(p.complete, true);
    assert.equal(p.current, null);
    assert.deepEqual(p.steps.map((s) => s.state), ['solved', 'missed', 'solved']);
  });

  it('maps letters and next tables', () => {
    assert.equal(slotFromLetter('b'), 'audit');
    assert.equal(slotFromLetter('z'), null);
    assert.equal(nextSlot('find'), 'audit');
    assert.equal(nextSlot('rule'), null);
    assert.equal(recordKey('2026-12-01', 'rule'), '2026-12-01/rule');
    assert.equal(recordKey('2026-11-12'), '2026-11-12');
  });
});

describe('class codes', () => {
  it('accept short letter-and-number codes only', () => {
    assert.equal(parseClassCode('DS101-fall'), 'DS101-fall');
    assert.equal(parseClassCode('  CS_2 '), 'CS_2');
    assert.equal(parseClassCode(''), null);
    assert.equal(parseClassCode('<script>'), null);
    assert.equal(parseClassCode('a'.repeat(33)), null);
    assert.equal(parseClassCode(null), null);
  });
});

const legacy = (date, solved, extra = {}) => ({
  date, mode: 'find', category: 'sentinel_value', solved, guesses: solved ? 2 : 4, max: 4, difficulty: 2, scored: true, ...extra,
});
const table = (date, slot, solved, extra = {}) => ({
  date, slot, mode: slot, category: slot === 'find' ? 'out_of_range' : slot, solved, guesses: solved ? 1 : 2, max: slot === 'find' ? 4 : 2, difficulty: 2, scored: true, ...extra,
});
const fullSet = (date, solved = [true, true, true]) => SET_SLOTS.map((s, i) => table(date, s, solved[i]));

describe('streaks across the switch to daily sets', () => {
  it('leaves a pre-Phase-2 history with an active streak unchanged', () => {
    // Exactly what Phase 1 stored: no slot field, including a loss that broke an earlier run.
    const history = [
      legacy('2026-11-20', true), legacy('2026-11-21', false),
      legacy('2026-11-22', true), legacy('2026-11-23', true), legacy('2026-11-24', true),
    ];
    // Values Phase 1 computes for this history: four solved days at (4 - 2 + 1) * 2 points each.
    const phase1Streak = 3;
    const phase1Points = 24;
    assert.equal(currentStreak(history, '2026-11-25'), phase1Streak);
    assert.equal(currentStreak(history, '2026-11-24'), phase1Streak);
    assert.equal(maxStreak(history), 3);
    assert.equal(summary(history, '2026-11-25').points, phase1Points);
  });

  it('continues a legacy streak into daily sets', () => {
    const history = [legacy('2026-11-29', true), legacy('2026-11-30', true), ...fullSet('2026-12-01')];
    assert.equal(currentStreak(history, '2026-12-01'), 3);
  });

  it('counts a set day when all three tables were played, solved or not', () => {
    const history = [...fullSet('2026-12-01', [false, false, false]), ...fullSet('2026-12-02', [true, false, true])];
    assert.equal(currentStreak(history, '2026-12-02'), 2);
    assert.equal(summary(history, '2026-12-02').points, 0 + 8 + 4);
  });

  it('does not count a set day with a table left unplayed', () => {
    const history = [...fullSet('2026-12-01'), table('2026-12-02', 'find', true), table('2026-12-02', 'audit', true)];
    assert.equal(currentStreak(history, '2026-12-03'), 0);
    assert.equal(currentStreak(history, '2026-12-02'), 1, 'today is still pending');
  });

  it('ignores practice tables', () => {
    const history = fullSet('2026-12-01').map((r) => ({ ...r, scored: false }));
    assert.equal(currentStreak(history, '2026-12-01'), 0);
  });

  it('reports sets completed this week', () => {
    const history = [legacy('2026-11-30', true), ...fullSet('2026-12-01'), ...fullSet('2026-12-02'), table('2026-12-03', 'find', true)];
    assert.equal(setsCompleted(history), 2);
    assert.equal(weekly(history, '2026-12-03').setsCompleted, 2);
  });
});

describe('set share text', () => {
  const text = setShareText({
    date: '2026-12-01',
    number: 20,
    tables: [
      { slot: 'find', solved: true, guesses: 2, max: 4 },
      { slot: 'audit', solved: false, guesses: 2, max: 2 },
      { slot: 'rule', solved: true, guesses: 1, max: 2 },
    ],
    streak: 4,
    scored: true,
    url: 'https://example.org/df/',
  });

  it('has a header, one line per table, then the streak', () => {
    assert.deepEqual(text.split('\n'), [
      'DataFables #20 · Dec 1 · Daily set',
      '  20a  Find   solved in 2/4',
      '  20b  Audit  missed (2/2)',
      '  20c  Rule   solved in 1/2',
      'Streak: 4 days',
      'https://example.org/df/',
    ]);
  });

  it('names no defect types', () => {
    for (const t of DEFECT_TYPES) assert.ok(!text.toLowerCase().includes(t.label.toLowerCase()));
  });
});
