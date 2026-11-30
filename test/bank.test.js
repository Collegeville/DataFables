'use strict';
// The puzzle bank (puzzles/bank.js), Unlimited made on demand, and the published site: the same
// pattern as every Fables game.
const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join, relative, resolve } = require('node:path');
const { after, describe, it } = require('node:test');
const { unlimitedPuzzle } = require('../gen/bank.js');
const { checkTable, nearDefects } = require('../gen/checks.js');
const { CONFIG } = require('../gen/config.js');
const { DEFECT_TYPES } = require('../gen/defect-types.js');
const { DOMAINS, GENERAL } = require('../gen/domains.js');
const { LAST_DAY, buildBank, loadBank, pastDays } = require('../tools/build-bank.js');

const Fables = require('../fables-core/fables.js');
const ROOT = resolve(__dirname, '..');
const bank = loadBank();

describe('the committed bank', () => {
  it('is a valid Fables bank, with the weekly ramp from its first Monday', () => {
    assert.equal(bank.rampFrom, CONFIG.rampFrom);
    assert.deepEqual(Fables.validateBank(bank, { ramp: bank.rampFrom }), { ok: true, errors: [] });
  });

  it('runs every day from the first puzzle to LAST_DAY, numbered in order', () => {
    const days = bank.daily;
    assert.equal(days[0].date, CONFIG.firstPuzzle);
    assert.equal(days.at(-1).date, LAST_DAY);
    days.forEach((d, i) => {
      assert.equal(d.serial, i + 1);
      assert.equal(d.date, Fables.addDays(CONFIG.firstPuzzle, i));
      assert.equal(d.parts.length, 3);
    });
  });

  it('keeps every published day exactly as it was played', () => {
    const past = pastDays();
    assert.deepEqual(bank.daily.slice(0, past.length), past);
    assert.equal(past.at(-1).date, '2026-11-30');
  });

  it('is what the generator makes: rebuilding it changes nothing', () => {
    const rebuilt = buildBank({ today: '2026-11-30', committed: bank });
    assert.deepEqual(rebuilt.daily, bank.daily);
  });

  it('a day whose date has come is never made again', () => {
    const changed = { ...bank, daily: bank.daily.map((d) => (d.date === '2026-12-02' ? { ...d, parts: d.parts.map((p) => ({ ...p, title: 'Kept' })) } : d)) };
    const before = buildBank({ today: '2026-12-01', committed: changed });
    const after = buildBank({ today: '2026-12-02', committed: changed });
    assert.notEqual(before.daily.find((d) => d.date === '2026-12-02').parts[0].title, 'Kept');
    assert.equal(after.daily.find((d) => d.date === '2026-12-02').parts[0].title, 'Kept');
  });

  it('every generated table passes the game\'s own checks, with plain answers, explanations and morals', () => {
    for (const day of bank.daily.slice(pastDays().length)) {
      for (const p of day.parts) {
        const table = p;
        assert.deepEqual(checkTable(table), [], p.id);
        assert.deepEqual(nearDefects(table), [], p.id);
        assert.equal(typeof p.answer, 'object', p.id);
        assert.ok(p.explanation && p.moral, p.id);
      }
    }
  });

  it('each ramp week holds every defect type and one clean table from Monday to Saturday', () => {
    const types = [...DEFECT_TYPES.map((t) => t.id), 'clean'].sort();
    for (let i = bank.daily.findIndex((d) => d.date === '2026-12-07'); i + 6 < bank.daily.length; i += 7) {
      const week = bank.daily.slice(i, i + 6).map((d) => d.parts[0].answer.type).sort();
      assert.deepEqual(week, types, bank.daily[i].date);
    }
  });
});

describe('Unlimited, made on demand', () => {
  const puzzles = Array.from({ length: 180 }, (_, i) => unlimitedPuzzle(i + 1));

  it('U-n is always the same puzzle, with its own ID, serial and level', () => {
    assert.deepEqual(unlimitedPuzzle(77), puzzles[76]);
    puzzles.forEach((p, i) => {
      assert.equal(p.id, `df-u-${i + 1}`);
      assert.equal(p.serial, i + 1);
      assert.equal(p.level, (i % 5) + 1);
      assert.equal(p.concept, 'find');
    });
  });

  it('every table passes the game\'s own checks', () => {
    for (const p of puzzles) {
      assert.deepEqual(checkTable(p), [], p.id);
      assert.deepEqual(nearDefects(p), [], p.id);
    }
  });

  it('within a level, each run of six holds every defect type and one clean table', () => {
    const types = [...DEFECT_TYPES.map((t) => t.id), 'clean'].sort();
    for (let level = 1; level <= 5; level++) {
      const at = puzzles.filter((p) => p.level === level);
      for (let k = 0; k + 6 <= at.length; k += 6) assert.deepEqual(at.slice(k, k + 6).map((p) => p.answer.type).sort(), types, `level ${level}`);
    }
  });

  it('rotates through the general data and every domain pack', () => {
    const general = new Set(Object.values(GENERAL).map((d) => d.id));
    const used = new Set(puzzles.map((p) => p.domain));
    assert.ok([...used].some((d) => general.has(d)));
    for (const wave of CONFIG.packWaves) {
      for (const pack of wave.packs) assert.ok([...used].some((d) => DOMAINS[d].pack === pack), pack);
    }
  });

  it('never repeats a table from the retired pool', () => {
    assert.ok(puzzles.every((p) => p.seed.startsWith('datafables-u2:')));
  });
});

describe('the published site', () => {
  const out = mkdtempSync(join(tmpdir(), 'datafables-site-'));
  after(() => rmSync(out, { recursive: true, force: true }));

  it('publishes daily puzzles only through today, and every file the page loads', async () => {
    const { builder } = require('../tools/build-site.js');
    const r = builder.buildSite('2026-12-03', out);
    assert.equal(r.daily, 22);
    const sandbox = {};
    new Function('window', readFileSync(join(out, 'puzzles', 'bank.js'), 'utf8'))(sandbox);
    assert.equal(sandbox.DATAFABLES_BANK.daily.at(-1).date, '2026-12-03');
    // Every module reachable from game.js is published.
    const seen = new Set();
    const visit = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const m of readFileSync(file, 'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/g)) visit(resolve(dirname(file), m[1]));
    };
    visit(join(ROOT, 'game.js'));
    for (const f of seen) assert.ok(existsSync(join(out, relative(ROOT, f))), relative(ROOT, f));
    for (const f of ['index.html', 'sw.js', 'version.json', 'fables-core/fables.js', 'icons/icon.svg']) assert.ok(existsSync(join(out, f)), f);
    // The old service worker removes itself.
    assert.match(readFileSync(join(out, 'sw.js'), 'utf8'), /unregister/);
  });
});
