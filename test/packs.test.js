// Domain packs: they join on their date and number, change nothing before that, share the rotation
// evenly, and every table in them passes the same gate as the general ones.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { checkTable, nearDefects } from '../site/core/checks.js';
import { addDays, dayNumber } from '../site/core/dates.js';
import { DEFECT_TYPES } from '../site/core/defect-types.js';
import { DOMAINS, GENERAL } from '../site/core/domains.js';
import { PACKS, PACK_DOMAINS } from '../site/core/packs.js';
import { buildPuzzle, domainsFor, generateDay, generateUnlimited, packsOn, puzzleNumber, unlimitedIndex, unlimitedWave } from '../site/core/puzzle.js';
import { AUDIT_MISTAKE_IDS, DOMAIN_IDS, dailyDomains, planPackDomains, waveDomains } from '../site/core/schedule.js';
import { pickAtLevel } from '../site/game/provider.js';

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));
const without = { ...config, packWaves: undefined };
const firstDaily = config.packWaves[0].dailyFrom;
const firstUnlimited = config.packWaves[0].unlimitedFrom;
const day = (d, c = config, salt = '') => generateDay(d, { config: c, salt, number: puzzleNumber(d, config.firstPuzzle) });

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
    for (const salt of ['', 's']) {
      for (let d = config.firstPuzzle; dayNumber(d) < dayNumber(firstDaily); d = addDays(d, 1)) assert.deepEqual(day(d, config, salt), day(d, without, salt), d);
    }
    for (let n = 1; n < firstUnlimited; n += 7) assert.deepEqual(generateUnlimited(n, { config }), generateUnlimited(n, { config: without }));
    assert.equal(packsOn(addDays(firstDaily, -1), config), false);
    assert.equal(packsOn(firstDaily, config), true);
  });

  it('keep the climb, the find types and the audit mistakes of every day as they were', () => {
    for (let i = 0; i < 60; i++) {
      const d = addDays(firstDaily, i);
      const [a, b] = [day(d), day(d, without)];
      assert.deepEqual([a.level, a.capstone], [b.level, b.capstone], d);
      assert.equal(decodePuzzleAnswer(a.tables[0]).type, decodePuzzleAnswer(b.tables[0]).type, d);
      assert.equal(decodePuzzleAnswer(a.tables[1]).mistake, decodePuzzleAnswer(b.tables[1]).mistake, d);
    }
  });

  it('rotate all the domains evenly, and never show one domain twice in a day by plan', () => {
    const ids = dailyDomains(firstDaily, config);
    assert.equal(new Set(ids).size, ids.length);
    const size = ids.length;
    const first = Math.ceil(dayNumber(firstDaily) / size) * size;
    const iso = (n) => addDays('1970-01-01', n);
    for (const salt of ['', 'a', 'b', 'c', 'd']) for (let block = 0; block < 60; block++) {
      const plans = Array.from({ length: size }, (_, i) => planPackDomains(iso(first + block * size + i), salt, ids));
      assert.deepEqual(plans.map((p) => p.findDomain).sort(), [...ids].sort());
      assert.deepEqual(plans.map((p) => p.auditDomain).sort(), [...ids].sort());
      for (const p of plans) assert.notEqual(p.findDomain, p.auditDomain);
    }
  });

  it('come in waves that share no packs, follow each other and fill the pool', () => {
    const packs = config.packWaves.flatMap((w) => w.packs);
    assert.deepEqual([...packs].sort(), Object.keys(PACKS).sort());
    config.packWaves.forEach((w, i) => {
      assert.equal(new Date(`${w.dailyFrom}T12:00:00Z`).getUTCDay(), 1, 'a Monday');
      assert.equal(unlimitedWave(w.unlimitedFrom, config), i);
      assert.equal(unlimitedWave(w.unlimitedFrom - 1, config), i - 1);
    });
  });

  // The first wave is published: its Unlimited puzzles must not depend on the waves after it.
  it('give every puzzle a version: one more for each reissue', () => {
    assert.equal(generateUnlimited(1, { config }).puzzleVersion, 2); // U-1 to U-500: generator version 2
    assert.equal(generateUnlimited(501, { config }).puzzleVersion, 1);
    assert.equal(generateUnlimited(1500, { config }).puzzleVersion, 2); // reissued 2026-11-25
    assert.equal(generateUnlimited(2500, { config }).puzzleVersion, 1);
    assert.equal(day(config.firstPuzzle).puzzleVersion, 2); // first a single table, then a set
    const later = day(firstDaily);
    assert.deepEqual([later.puzzleVersion, ...later.tables.map((t) => t.puzzleVersion)], [1, 1, 1, 1]);
  });

  it('mark the reissued numbers, and only those', () => {
    const { from, through } = config.unlimitedReissues[0];
    for (const n of [from, through]) assert.equal(generateUnlimited(n, { config }).reissue, 1);
    for (const n of [1, from - 1, through + 1]) assert.equal(generateUnlimited(n, { config }).reissue, undefined);
  });

  it('never change an earlier wave', () => {
    const firstOnly = { ...config, packWaves: config.packWaves.slice(0, 1) };
    for (let n = firstUnlimited; n < config.packWaves[1].unlimitedFrom; n += 3) assert.deepEqual(generateUnlimited(n, { config }), generateUnlimited(n, { config: firstOnly }));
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
    for (const salt of ['', 'a', 'b', 'c']) for (let i = 0; i < 365; i++) {
      const [find, audit] = day(addDays(firstDaily, i), config, salt).tables;
      assert.notEqual(find.domain, audit.domain, `${find.date} "${salt}"`);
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
        const { explanation } = decodePuzzleAnswer(t);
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

  it('fill Unlimited from their first number on, with every domain of the wave at every level', () => {
    config.packWaves.forEach((wave) => {
      const seen = new Map();
      for (let n = wave.unlimitedFrom; n < wave.unlimitedFrom + 400; n++) {
        const p = generateUnlimited(n, { config });
        assert.ok(waveDomains(wave).includes(p.domain), `U-${n}: ${p.domain}`);
        seen.set(`${p.tier}`, (seen.get(`${p.tier}`) ?? new Set()).add(p.domain));
      }
      for (const [tier, domains] of seen) assert.equal(domains.size, waveDomains(wave).length, `level ${tier}`);
    });
  });

  it('are offered in turn with the general puzzles, until a group runs out', () => {
    const index = unlimitedIndex(config.unlimitedPoolSize, config);
    const played = new Set();
    const order = [];
    for (let i = 0; i < 6; i++) {
      const { number } = pickAtLevel(index, played, 1);
      order.push(number);
      played.add(number);
    }
    assert.deepEqual(order, [1, 1001, 2001, 6, 1006, 2006]);
    const all = index.tiers[1];
    assert.equal(pickAtLevel(index, new Set(all.filter((n) => n < 1001)), 1).number, 1001);
    assert.equal(pickAtLevel(index, new Set(all.filter((n) => n >= 1001)), 1).number, 1);
    // A player partway through meets the new groups at once.
    assert.equal(pickAtLevel(index, new Set([1, 6, 11, 1001, 1006]), 1).number, 2001);
    // Indexes from before waves, and from before packs, still work.
    assert.equal(pickAtLevel({ packsFrom: 1001, tiers: { 1: [1, 6, 1001] } }, new Set([1]), 1).number, 1001);
    assert.equal(pickAtLevel({ tiers: { 1: [1, 6] } }, new Set([1]), 1).number, 6);
  });
});
