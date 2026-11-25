import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { checkTable, nearDefects } from '../site/core/checks.js';
import { addDays, dayNumber, fromDayNumber } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { CLEAN_MORALS, PHRASINGS, moralVariants } from '../site/core/phrasing.js';
import {
  generateDay, generateUnlimited, generatorVersionFor, puzzleNumber, unlimitedGeneratorVersion,
} from '../site/core/puzzle.js';
import { AUDIT_MISTAKE_IDS, DOMAIN_IDS } from '../site/core/schedule.js';

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
const tablesOf = (day) => day.tables ?? [day];
const day = (d) => generateDay(d, { config, number: puzzleNumber(d, config.firstPuzzle) });
const v2Days = Array.from({ length: 150 }, (_, i) => addDays(config.generatorV2From, i));

describe('quality gate', () => {
  it('passes every daily table from launch through five months of daily sets', () => {
    const failures = [];
    for (let d = config.firstPuzzle; dayNumber(d) < dayNumber(config.generatorV2From) + 150; d = addDays(d, 1)) {
      for (const t of tablesOf(day(d))) for (const e of checkTable(t)) failures.push(`${d} ${t.slot ?? t.mode}: ${e}`);
    }
    assert.deepEqual(failures, []);
  });

  it('passes every Unlimited puzzle in the pool', () => {
    const failures = [];
    for (let n = 1; n <= config.unlimitedPoolSize; n++) {
      for (const e of checkTable(generateUnlimited(n, { config }))) failures.push(`U-${n}: ${e}`);
    }
    assert.deepEqual(failures, []);
  });

  it('leaves no near-defects in version 2 tables', () => {
    const issues = [];
    for (const d of v2Days) for (const t of tablesOf(day(d))) for (const i of nearDefects(t)) issues.push(`${d} ${t.slot}: ${i}`);
    for (let n = config.unlimitedV2From; n <= config.unlimitedPoolSize; n++) {
      for (const i of nearDefects(generateUnlimited(n, { config }))) issues.push(`U-${n}: ${i}`);
    }
    assert.deepEqual(issues, []);
  });

  it('rejects a table whose rules and answer key disagree', () => {
    // Every find table of two weeks, whatever its domain: one row copied over another is one more
    // defect than the key claims, or hides the one it does.
    for (let i = 0; i < 14; i++) {
      const find = day(addDays(config.generatorV2From, i + 12)).tables[0];
      const used = (decodePuzzleAnswer(find).targets ?? []).map((t) => t.row);
      const [a, b] = find.rows.map((_, r) => r).filter((r) => !used.includes(r));
      const tampered = { ...find, rows: find.rows.map((r) => r.slice()) };
      tampered.rows[a] = tampered.rows[b].slice();
      assert.ok(checkTable(tampered).length > 0, find.seed);
    }
    const audit = day(config.generatorV2From).tables[1];
    assert.ok(checkTable({ ...audit, answer: 'not-an-answer' }).length > 0);
  });

  it('catches near-defects a careful player could flag', () => {
    const base = { columns: ['emp_id', 'name', 'dept', 'hire_date', 'age', 'manager_id'] };
    const young = { ...base, rows: [['E101', 'Ava Kim', 'Sales', '2012-03-01', '22', '']] };
    assert.match(nearDefects(young)[0], /hired at about age 8/);
    const twins = { ...base, rows: [['E101', 'Ava Kim', 'Sales', '2020-03-01', '40', ''], ['E102', 'Ava Kim', 'Sales', '2020-03-01', '40', '']] };
    assert.match(nearDefects(twins).join(), /match on everything but the ID/);
    const crowd = { columns: ['order_id', 'customer'], rows: Array.from({ length: 10 }, (_, i) => [`O-${i}`, i < 5 ? 'Mia Kim' : `C${i}`]) };
    assert.match(nearDefects(crowd)[0], /fills 5 of 10/);
  });
});

describe('generator versions', () => {
  it('switch to version 2 on the configured date and Unlimited number', () => {
    assert.equal(generatorVersionFor(addDays(config.generatorV2From, -1), config), 1);
    assert.equal(generatorVersionFor(config.generatorV2From, config), 2);
    assert.equal(unlimitedGeneratorVersion(config.unlimitedV2From - 1, config), 1);
    assert.equal(unlimitedGeneratorVersion(config.unlimitedV2From, config), 2);
  });

  it('record version, public seed and knobs in every table', () => {
    const samples = [
      ...tablesOf(day(config.firstPuzzle)),
      ...tablesOf(day(config.generatorV2From)),
      generateUnlimited(7, { config }),
      generateUnlimited(config.unlimitedV2From + 3, { config }),
    ];
    for (const t of samples) {
      assert.ok([1, 2].includes(t.generatorVersion), t.seed);
      assert.ok(typeof t.seed === 'string' && t.seed.length > 0);
      assert.equal(t.knobs.rows, t.rows.length);
      assert.equal(t.knobs.columns, t.columns.length);
      assert.ok('subtlety' in t.knobs && 'decoys' in t.knobs);
    }
  });

  it('never write the salt into a published seed', () => {
    const salt = 'S3CRET-salt-value';
    const set = generateDay(config.generatorV2From, { config, salt });
    const u = generateUnlimited(config.unlimitedV2From, { config, salt });
    for (const t of [...set.tables, u]) assert.ok(!JSON.stringify(t).includes(salt), t.seed);
  });

  it('let a salted puzzle be rebuilt exactly from the same inputs', () => {
    const salt = 'another-salt';
    assert.deepEqual(generateDay('2026-12-15', { config, salt, number: 34 }), generateDay('2026-12-15', { config, salt, number: 34 }));
    assert.notDeepEqual(generateDay('2026-12-15', { config, number: 34 }).tables[0].rows, generateDay('2026-12-15', { config, salt, number: 34 }).tables[0].rows);
  });

  it('use the difficulty knobs: Unlimited version 2 drops a column at the easiest levels', () => {
    let dropped = 0;
    for (let n = config.unlimitedV2From; n < config.unlimitedV2From + 100; n++) {
      const p = generateUnlimited(n, { config });
      if (p.tier <= 2 && p.knobs.columns < { employees: 6, orders: 6, readings: 5 }[p.domain]) dropped++;
      if (p.tier >= 3) assert.equal(p.knobs.columns, { employees: 6, orders: 6, readings: 5 }[p.domain]);
    }
    assert.ok(dropped > 20, `${dropped}`);
  });
});

describe('distribution control (version 2)', () => {
  const aligned = (size) => {
    const first = Math.ceil(dayNumber(config.generatorV2From) / size) * size;
    return Array.from({ length: 20 }, (_, b) => Array.from({ length: size }, (_, i) => fromDayNumber(first + b * size + i)));
  };

  // Domain packs replace the three-day blocks from config.packWaves (see packs.test.js).
  const beforePacks = (block) => block.every((d) => dayNumber(d) < dayNumber(config.packWaves[0].dailyFrom));

  it('cycles find-table domains through all three in every three-day block', () => {
    const blocks = aligned(3).filter(beforePacks);
    assert.ok(blocks.length >= 5);
    for (const block of blocks) {
      const finds = block.map((d) => day(d).tables[0]);
      const domains = finds.map((t) => t.domain);
      const forced = finds.some((t) => decodePuzzleAnswer(t).type === 'referential_break');
      if (!forced) assert.deepEqual([...domains].sort(), [...DOMAIN_IDS].sort(), block[0]);
    }
  });

  it('cycles audit domains and audit mistakes', () => {
    for (const block of aligned(3).filter(beforePacks)) {
      assert.deepEqual(block.map((d) => day(d).tables[1].domain).sort(), [...DOMAIN_IDS].sort(), block[0]);
    }
    for (const block of aligned(4)) {
      const mistakes = block.map((d) => decodePuzzleAnswer(day(d).tables[1]).mistake);
      assert.deepEqual(mistakes.sort(), [...AUDIT_MISTAKE_IDS].sort(), block[0]);
    }
  });
});

describe('varied text (version 2)', () => {
  it('has five distinct phrasings for every moral', () => {
    const specs = [
      { kind: 'unique', col: 'id' }, { kind: 'range', col: 'age', lo: 16, hi: 80 },
      { kind: 'notIn', col: 'age', values: ['999'] }, { kind: 'isoDate', col: 'd' },
      { kind: 'oneOf', col: 's', values: ['A', 'B'] }, { kind: 'plainNumber', col: 'p', decimals: 2 },
      { kind: 'refExists', col: 'm', refersTo: 'id' },
    ];
    for (const s of specs) assert.equal(new Set(moralVariants(s)).size, PHRASINGS, s.kind);
    assert.equal(new Set(CLEAN_MORALS).size, PHRASINGS);
  });

  // Each type appears once per six-day cycle at a varying position, and its phrasing advances once
  // per cycle, so it cannot repeat within five appearances: at least 25 days, usually a month.
  it('does not repeat a find type\'s moral within five appearances (about four weeks)', () => {
    const byType = new Map();
    for (const d of v2Days) {
      const find = day(d).tables[0];
      const a = decodePuzzleAnswer(find);
      const index = a.type === 'clean' ? CLEAN_MORALS.indexOf(a.rule) : moralVariants(a.ruleSpec).indexOf(a.rule);
      assert.ok(index >= 0, `${d}: unknown moral "${a.rule}"`);
      const list = byType.get(a.type) ?? [];
      list.push({ day: dayNumber(d), index, explanation: a.explanation });
      byType.set(a.type, list);
    }
    for (const t of [...DEFECT_TYPES.map((x) => x.id), 'clean']) {
      const list = byType.get(t) ?? [];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < Math.min(list.length, i + PHRASINGS); j++) {
          assert.notEqual(list[j].index, list[i].index, `${t}: same phrasing ${list[j].day - list[i].day} days apart`);
        }
        const nextSame = list.slice(i + 1).find((x) => x.index === list[i].index);
        // Before the weekly ramp a type came round every six days, so five appearances took 25 or
        // more. On ramp days a type comes once a week (sometimes twice, with the capstone) at a
        // shuffled weekday, so five appearances take about three weeks: at least 20 days across
        // the switch to the ramp, and 23 over a year of ramp days. The rule that matters, no
        // repeat within five appearances, is checked above for every day.
        const minGap = config.rampFrom && nextSame && nextSame.day >= dayNumber(config.rampFrom) ? 20 : 25;
        if (nextSame) assert.ok(nextSame.day - list[i].day >= minGap, `${t}: repeats after ${nextSame.day - list[i].day} days`);
      }
      assert.ok(new Set(list.map((x) => x.index)).size >= Math.min(PHRASINGS, list.length));
    }
  });
});
