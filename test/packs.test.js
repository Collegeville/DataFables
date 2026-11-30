'use strict';
// Domain packs: they join on their date and number, change nothing before that, share the rotation
// evenly, and every table in them passes the same gate as the general ones.
const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { checkTable, nearDefects } = require('../gen/checks.js');
const { addDays, dayNumber } = require('../gen/dates.js');
const { DEFECT_TYPES } = require('../gen/defect-types.js');
const { DOMAINS, GENERAL } = require('../gen/domains.js');
const { PACKS, PACK_DOMAINS } = require('../gen/packs.js');
const { UNLIMITED_TIERS, buildPuzzle, domainsFor, generateDay, makeUnlimited, packsOn } = require('../gen/puzzle.js');
const { config, puzzleNumber } = require('./helpers/days.js');
const { AUDIT_MISTAKE_IDS, DOMAIN_IDS, dailyDomains, planPackDomains, waveDomains } = require('../gen/schedule.js');


const without = { ...config, packWaves: undefined };
const firstDaily = config.packWaves[0].dailyFrom;
const day = (d, c = config) => generateDay(d, { config: c, number: puzzleNumber(d) });

describe('domain packs', () => {
  it('list every pack domain once, each with its pack', () => {
    assert.deepEqual(Object.values(PACKS).flat().sort(), Object.keys(PACK_DOMAINS).sort());
    for (const [pack, ids] of Object.entries(PACKS)) for (const id of ids) assert.equal(DOMAINS[id].pack, pack);
    assert.deepEqual(Object.keys(GENERAL), DOMAIN_IDS);
    for (const ids of Object.values(PACKS)) {
      for (const { id: type } of DEFECT_TYPES) assert.ok(domainsFor(type).some((d) => ids.includes(d.id)), `${ids}: ${type}`);
    }
  });

  it('keep placeholder codes, impossible values, rare values and ordinary values apart', () => {
    for (const d of Object.values(PACK_DOMAINS)) for (const c of d.columns.filter((x) => x.range)) {
      const label = `${d.id}.${c.name}`;
      const codes = [...c.sentinels.easy, ...c.sentinels.hard].map(Number);
      const impossible = [...c.outliers.easy, ...c.outliers.hard].map(Number);
      const inside = (v, [lo, hi]) => v >= lo && v <= hi;
      for (const v of codes) assert.ok(!inside(v, c.range) && !inside(v, c.rare), `${label}: code ${v}`);
      for (const v of impossible) assert.ok(!inside(v, c.valid) && !codes.includes(v), `${label}: impossible ${v}`);
      for (const v of [...codes, ...impossible]) assert.ok(![0, -1].includes(v), `${label}: ${v} could be either`);
      for (const r of [c.range, c.rare]) for (const v of r) assert.ok(inside(v, c.valid), `${label}: ${v} is not valid`);
      assert.ok(c.rare[0] > c.range[1] || c.rare[1] < c.range[0], `${label}: rare values are ordinary`);
    }
  });

  it('change nothing before they start', () => {
    for (let d = config.firstPuzzle; dayNumber(d) < dayNumber(firstDaily); d = addDays(d, 1)) assert.deepEqual(day(d, config), day(d, without), d);
    assert.equal(packsOn(addDays(firstDaily, -1), config), false);
    assert.equal(packsOn(firstDaily, config), true);
  });

  it('keep the climb, the find types and the audit mistakes of every day as they were', () => {
    for (let i = 0; i < 60; i++) {
      const d = addDays(firstDaily, i);
      const [a, b] = [day(d), day(d, without)];
      assert.deepEqual([a.level, a.capstone], [b.level, b.capstone], d);
      assert.equal(a.tables[0].answer.type, b.tables[0].answer.type, d);
      assert.equal(a.tables[1].answer.mistake, b.tables[1].answer.mistake, d);
    }
  });

  it('rotate all the domains evenly, and never show one domain twice in a day by plan', () => {
    const ids = dailyDomains(firstDaily, config);
    assert.equal(new Set(ids).size, ids.length);
    const size = ids.length;
    const first = Math.ceil(dayNumber(firstDaily) / size) * size;
    const iso = (n) => addDays('1970-01-01', n);
    for (let block = 0; block < 300; block++) {
      const plans = Array.from({ length: size }, (_, i) => planPackDomains(iso(first + block * size + i), ids));
      assert.deepEqual(plans.map((p) => p.findDomain).sort(), [...ids].sort());
      assert.deepEqual(plans.map((p) => p.auditDomain).sort(), [...ids].sort());
      for (const p of plans) assert.notEqual(p.findDomain, p.auditDomain);
    }
  });

  it('come in waves that share no packs, each starting on a Monday', () => {
    const packs = config.packWaves.flatMap((w) => w.packs);
    assert.deepEqual([...packs].sort(), Object.keys(PACKS).sort());
    config.packWaves.forEach((w) => {
      assert.equal(new Date(`${w.dailyFrom}T12:00:00Z`).getUTCDay(), 1, 'a Monday');
    });
  });


  // No player has to know where a plausible range ends.
  it('use only impossible values as out-of-range ones', () => {
    const impossible = {
      percent: (v) => v < 0 || v > 100,
      amount: (v) => v < 0,
      hour: (v) => v < 0 || v > 24,
      'body temperature': (v) => v < 13 || v > 50,
      'hours in a day': (v) => v < 0 || v > 24,
      'minutes in a day': (v) => v < 0 || v > 1440,
      '1 to 7': (v) => v < 1 || v > 7,
      age: (v) => v < 0 || v > 130,
      'signal strength': (v) => v > 0 || v < -200, // a received signal is always below 0 dB
    };
    for (const id of Object.keys(PACK_DOMAINS)) for (const c of DOMAINS[id].columns.filter((x) => x.range)) {
      assert.ok(impossible[c.limits], `${id}.${c.name} says no limits`);
      for (const v of [...c.outliers.easy, ...c.outliers.hard]) assert.ok(impossible[c.limits](Number(v)), `${id}.${c.name}: ${v} is possible`);
    }
  });

  it('never show the same kind of table in Find and Audit', () => {
    for (let i = 0; i < 365; i++) {
      const [find, audit] = day(addDays(firstDaily, i)).tables;
      assert.notEqual(find.domain, audit.domain, find.date);
    }
  });

  it('pass the quality gate every day for a year, with no near-defects', () => {
    const problems = [];
    for (let i = 0; i < 365; i++) {
      const d = addDays(firstDaily, i);
      for (const t of day(d).tables) for (const p of [...checkTable(t), ...nearDefects(t)]) problems.push(`${d} ${t.slot} ${t.domain}: ${p}`);
    }
    assert.deepEqual(problems, []);
  });

  it('host every defect, audit mistake and clean table, at every difficulty', () => {
    for (const domain of Object.keys(PACK_DOMAINS)) {
      for (const type of [...DEFECT_TYPES.map((t) => t.id), 'clean']) {
        if (type !== 'clean' && !domainsFor(type).some((d) => d.id === domain)) continue;
        for (let s = 0; s < 12; s++) {
          const t = buildPuzzle({ seed: `pk:${s}`, date: '2027-01-01', type, domain, difficulty: 1 + (s % 3), decoys: s % 4, version: 2, features: { columnWideFormat: true } });
          assert.deepEqual([...checkTable(t), ...nearDefects(t)], [], `${domain} ${type} ${s}`);
        }
      }
      for (const mistake of AUDIT_MISTAKE_IDS) for (let s = 0; s < 12; s++) {
        const t = buildPuzzle({ seed: `pa:${s}`, date: '2027-01-01', type: 'audit', domain, mistake, version: 2 });
        assert.deepEqual(checkTable(t), [], `${domain} ${mistake} ${s}`);
        const { explanation } = t.answer;
        assert.ok(!explanation.includes('org chart'), `${domain}: ${explanation}`);
      }
    }
  });

  it('reject a table a careful player could flag', () => {
    const panel = { columns: ['member_id', 'name', 'contact_by', 'joined', 'surveys_done', 'invited_by'], rows: [['M301', 'Ava Kim', 'Mail', '2022-01-01', '3', ''], ['M302', 'Omar Ito', 'Mail', '2018-01-01', '3', 'M301']] };
    assert.match(nearDefects(panel)[0], /came later/);
    const diary = { columns: ['entry_id', 'sleep_hours', 'travel_minutes'], rows: [['D-001', '15.0', '700']] };
    assert.match(nearDefects(diary)[0], /more than 24 hours/);
    const meds = { columns: ['order_id', 'drug', 'ordered_on', 'amount_mg', 'replaces_id'], rows: [['M-101', 'Alvorin', '2025-01-01', '20', ''], ['M-102', 'Betamex', '2025-02-01', '30', 'M-101'], ['M-103', 'Alvorin', '2025-03-01', '40', 'M-101']] };
    assert.deepEqual(nearDefects(meds).map((x) => x.replace(/^.*?(follows|both follow)/, '$1')), ['follows M-101, of another drug', 'both follow M-101']);
  });

  it('take turns in Unlimited with the general tables, with every domain of each wave at every level', () => {
    const levels = Object.keys(UNLIMITED_TIERS).length;
    const groups = config.packWaves.length + 1;
    const seen = new Map();
    for (let n = 1; n <= 1200; n++) {
      const p = makeUnlimited(n, config);
      const group = Math.floor((n - 1) / levels) % groups;
      const expected = group === 0 ? domainsFor('clean', GENERAL).map((d) => d.id) : waveDomains(config.packWaves[group - 1]);
      assert.ok(expected.includes(p.domain), `U-${n}: ${p.domain}`);
      const key = `${group}:${p.tier}`;
      seen.set(key, (seen.get(key) ?? new Set()).add(p.domain));
    }
    config.packWaves.forEach((wave, i) => {
      for (let tier = 1; tier <= levels; tier++) assert.equal(seen.get(`${i + 1}:${tier}`).size, waveDomains(wave).length, `wave ${i + 1}, level ${tier}`);
    });
  });
});
