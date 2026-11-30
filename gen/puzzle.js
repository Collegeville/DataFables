import { KEYED_ENCODING, encodePuzzleAnswer } from './answer.js';
import { buildAudit, rareValue } from './audit.js';
import { checkTable, nearDefects } from './checks.js';
import { addDays, dayNumber } from './dates.js';
import { DEFECT_TYPES } from './defect-types.js';
import { INJECTORS, cleanResult, columnsOf, isNumeric } from './defects.js';
import { DOMAINS, GENERAL, domainOf, projectDomain } from './domains.js';
import { createRng } from './rng.js';
import { buildRuleDay } from './ruleday.js';
import { dailyDomains, planForDate, planPackDomains, planSetForDate, planSetV2, planUnlimitedPack, planUnlimitedV2 } from './schedule.js';
import { SET_SLOTS } from './sets.js';
import { withIds } from './ids.js';
import { isRampDay, rampPlan, setScore } from './ramp.js';
import { PHRASINGS } from './phrasing.js';

export const PUZZLE_VERSION = 2;
export const SET_FILE_VERSION = 3;
const MIN_ROWS = 10;
const MAX_ROWS = 12;
const MAX_ATTEMPTS = 25;

// Generator versions. Version 1 is everything published before Phase 4 and must never change.
// Version 2 adds consistent ages and hire dates, evenly spread customers, rejection of tables with
// near-defects, distribution cycles for domains and audit mistakes, and varied explanation text.
// Version 3 (from config.rampFrom) adds the weekly ramp: see ramp.js.
export const LATEST_GENERATOR = 3;

export function generatorVersionFor(date, config = {}) {
  if (isRampDay(date, config)) return 3;
  return config.generatorV2From && dayNumber(date) >= dayNumber(config.generatorV2From) ? 2 : 1;
}

export const unlimitedGeneratorVersion = (number, config = {}) => (config.unlimitedV2From && number >= config.unlimitedV2From ? 2 : 1);

export function domainsFor(type, domains = DOMAINS) {
  if (type === 'clean' || type === 'audit') return Object.values(domains);
  return Object.values(domains).filter((d) => INJECTORS[type].supports(d));
}

// Domain packs (packs.js) join the daily rotation on a date and Unlimited at a number, so nothing
// published before them changes.
export const packsOn = (date, config = {}) => (config.packWaves ?? []).some((w) => dayNumber(date) >= dayNumber(w.dailyFrom));
// How many times an Unlimited number has been reissued (config.unlimitedReissues); 0 for nearly all.
export const reissueOf = (number, config = {}) => (config.unlimitedReissues ?? []).filter((r) => number >= r.from && number <= r.through).length;
// The wave an Unlimited number belongs to, counted from 0, or -1 for the general puzzles.
export const unlimitedWave = (number, config = {}) => (config.packWaves ?? []).findLastIndex((w) => number >= w.unlimitedFrom);

// Generator changes switch on by date, so puzzles that are already published never change.
export function featuresFor(date, config = {}) {
  const on = (from) => !!from && dayNumber(date) >= dayNumber(from);
  return { columnWideFormat: on(config.columnWideFormatFrom) };
}

function finish(fields, answer) {
  return {
    version: PUZZLE_VERSION,
    answerEncoding: KEYED_ENCODING,
    ...fields,
    answer: encodePuzzleAnswer(answer, fields),
  };
}

function base(date, number, dom, mode, difficulty, slot) {
  return {
    mode,
    date,
    number,
    ...(slot && { slot }),
    domain: dom.id,
    title: dom.title,
    difficulty,
    columns: dom.columns.map((c) => c.name),
  };
}

// Decoys are unusual but valid values (age 74, humidity 96) that look suspicious and are not defects.
function addDecoys(rng, dom, rows, count) {
  const candidates = columnsOf(dom, (c) => isNumeric(c) && c.rare);
  for (let i = 0; i < count; i++) {
    const col = rng.pick(candidates);
    rows[rng.int(0, rows.length - 1)][col.index] = rareValue(rng, col);
  }
}

// Drops up to `count` droppable columns, keeping only drops that still let the defect type appear.
function dropColumns(rng, dom, rows, count, type) {
  let current = dom;
  for (const col of rng.shuffle(columnsOf(dom, (c) => c.droppable))) {
    if (dom.columns.length - current.columns.length >= count) break;
    const next = projectDomain(dom, current.columns.filter((c) => c.name !== col.name).map((c) => c.name));
    if (type === 'clean' || INJECTORS[type].supports(next)) current = next;
  }
  const keep = current.columns.map((c) => dom.columns.indexOf(c));
  return { dom: current, rows: rows.map((r) => keep.map((i) => r[i])) };
}

// `label` is the public part of the seed, stored in the file; the salt never is.
function buildOnce(o, label) {
  const rng = createRng(`${o.salt ?? ''}${label}`);
  const version = o.version ?? 1;
  const difficulty = o.difficulty ?? 2;
  const variant = o.variant ?? 0;
  const meta = (dom, rows, subtlety) => ({
    generatorVersion: version,
    seed: label,
    knobs: { rows: rows.length, columns: dom.columns.length, subtlety, decoys: o.decoys ?? 0 },
  });

  if (o.type === 'rule') {
    const { answer, optionSpecs, ...rest } = buildRuleDay({ rng, previous: o.previous, variant });
    const dom = domainOf(o.previous);
    return finish({
      ...base(o.date, o.number ?? 0, dom, 'rule', difficulty, o.slot),
      ...meta(dom, rest.rows, o.previous.knobs?.subtlety ?? null),
      ...rest,
    }, answer);
  }

  const pool = domainsFor(o.type);
  // With no domain named (generator version 1), the choice is among the general ones, as it always was.
  let dom = o.domain ? DOMAINS[o.domain] : rng.pick(domainsFor(o.type, GENERAL));
  if (!dom || !pool.includes(dom)) throw new Error(`Domain ${o.domain} cannot host ${o.type}`);

  if (o.type === 'audit') {
    const { rows, decisions, answer } = buildAudit({ rng, domain: dom, mistake: o.mistake, version, variant });
    return finish({ ...base(o.date, o.number ?? 0, dom, 'audit', difficulty, o.slot), ...meta(dom, rows, null), rows, decisions }, answer);
  }

  if (o.type !== 'clean' && !INJECTORS[o.type]) throw new Error(`Unknown puzzle type: ${o.type}`);
  const [lo, hi] = o.rowRange ?? [MIN_ROWS, MAX_ROWS];
  let rows = dom.generate(rng, rng.int(lo, hi), { version });
  if (version >= 2 && o.dropColumns) ({ dom, rows } = dropColumns(rng, dom, rows, o.dropColumns, o.type));
  addDecoys(rng, dom, rows, o.decoys ?? 0);
  const result = o.type === 'clean'
    ? { rows, ...cleanResult(variant) }
    : INJECTORS[o.type].inject({ rng, domain: dom, rows, difficulty, features: o.features ?? {}, variant });
  const fields = {
    ...base(o.date, o.number ?? 0, dom, 'find', difficulty, o.slot),
    ...(o.series && { series: o.series, tier: o.tier, decoys: o.decoys ?? 0 }),
    ...meta(dom, result.rows, result.level),
    rows: result.rows,
  };
  return finish(fields, {
    type: o.type,
    targets: result.targets,
    explanation: result.explanation,
    rule: result.rule,
    ruleSpec: result.ruleSpec,
  });
}

// Options: seed (public label), salt, date, number, slot, series, tier, type, difficulty, domain,
// previous (rule tables), mistake (audit), features, rowRange, decoys, dropColumns, variant, version.
// Version 2 tables that fail the quality gate or show a near-defect are regenerated with a new seed.
export function buildPuzzle(options) {
  if ((options.version ?? 1) < 2) return buildOnce(options, options.seed);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const table = buildOnce(options, attempt ? `${options.seed}#${attempt}` : options.seed);
    if (checkTable(table).length === 0 && nearDefects(table).length === 0) return table;
  }
  throw new Error(`No acceptable table for ${options.seed} after ${MAX_ATTEMPTS} attempts`);
}

// Single-table days (before daily sets). Always generator version 1: these are all published.
// `number` is the puzzle's public sequence number, assigned by whoever publishes (see scripts/build.js).
export function generatePuzzle(date, { salt = '', number = 0, config = {} } = {}) {
  const plan = planForDate(date, salt);
  const previous = plan.type === 'rule'
    ? generatePuzzle(addDays(date, -1), { salt, number: number - 1, config })
    : undefined;
  return buildPuzzle({
    salt, seed: `datafables:${date}`, date, number, ...plan, previous, features: featuresFor(date, config),
  });
}

export function isSetDay(date, config = {}) {
  return !!config.dailySetFrom && dayNumber(date) >= dayNumber(config.dailySetFrom);
}

// Where each find type's wording continues on ramp days: one past its last appearance before the
// ramp, so the rotation runs straight through the switch and no wording comes back early.
function phraseStart(salt, type, rampFrom) {
  for (let d = addDays(rampFrom, -1), i = 0; i < 60; d = addDays(d, -1), i++) {
    const plan = planSetV2(d, salt);
    if (plan.findType === type) return plan.findVariant + 1;
  }
  return 0;
}

// The planned domain, or one that can host the type: from the same pack.
function supporting(type, domainId) {
  if (type === 'clean' || INJECTORS[type].supports(DOMAINS[domainId])) return domainId;
  const { pack } = DOMAINS[domainId];
  return domainsFor(type).find((d) => d.pack === pack).id;
}

// On days with domain packs: the same, but never the audit table's domain. The plan keeps the two
// apart, so they can only meet when the find type needs another domain (one with linked IDs); then
// another pack's takes its place, in turn by date.
function findDomainFor(type, plan, date, config) {
  const planned = supporting(type, plan.findDomain);
  if (!packsOn(date, config) || planned !== plan.auditDomain) return planned;
  const active = dailyDomains(date, config);
  const others = domainsFor(type).map((d) => d.id).filter((id) => active.includes(id) && id !== plan.auditDomain);
  return others[dayNumber(date) % others.length];
}

// One file per date holding three tables in order: find, audit, then a rule table about the find table.
export function generateSet(date, { salt = '', number = 0, config = {} } = {}) {
  const version = generatorVersionFor(date, config);
  // Version 3 keeps version 2's rotations of domains, audit mistakes and wording, and takes the
  // find type and its settings from the weekly ramp.
  const ramp = version >= 3 ? rampPlan(date, salt, config.rampFrom, PHRASINGS) : null;
  const v2 = version >= 2 ? planSetV2(date, salt) : null;
  // On ramp days each find type's wording advances once per appearance of that type.
  const plan = v2 ? { ...v2, ...(packsOn(date, config) && planPackDomains(date, salt, dailyDomains(date, config))), ...(ramp && { findType: ramp.findType, findVariant: (ramp.phrasing + phraseStart(salt, ramp.findType, config.rampFrom)) % PHRASINGS }) } : planSetForDate(date, salt);
  const seed = (slot) => `datafables:${date}:${slot}`;
  const common = { salt, date, number, difficulty: plan.difficulty, version };
  const find = buildPuzzle({
    ...common,
    seed: seed('find'),
    slot: 'find',
    type: plan.findType,
    features: featuresFor(date, config),
    ...(version >= 2 && { domain: findDomainFor(plan.findType, plan, date, config), variant: plan.findVariant }),
    ...(ramp && { difficulty: ramp.difficulty, rowRange: [ramp.rows, ramp.rows], decoys: ramp.decoys }),
  });
  const audit = buildPuzzle({
    ...common,
    seed: seed('audit'),
    slot: 'audit',
    type: 'audit',
    ...(version >= 2 && { domain: plan.auditDomain, mistake: plan.auditMistake, variant: plan.auditVariant }),
  });
  const rule = buildPuzzle({
    ...common,
    seed: seed('rule'),
    slot: 'rule',
    type: 'rule',
    previous: find,
    ...(version >= 2 && { variant: plan.findVariant }),
  });
  const tables = [find, audit, rule];
  if (tables.map((t) => t.slot).join() !== SET_SLOTS.join()) throw new Error('Set tables out of order');
  const rampFields = ramp ? { level: ramp.capstone ? 'capstone' : ramp.level, capstone: ramp.capstone, ...setScore(find, audit, rule, plan.findType) } : {};
  return { version: SET_FILE_VERSION, kind: 'set', date, number, generatorVersion: version, ...rampFields, tables };
}

// What gets published for a date: a daily set from config.dailySetFrom on, a single table before.
// Every published file carries permanent IDs (see ids.js).
export function generateDay(date, options = {}) {
  const file = isSetDay(date, options.config) ? generateSet(date, options) : generatePuzzle(date, options);
  // Days published first as single tables and reissued as sets are on their second version.
  const retired = options.config?.dailyV1RetiredThrough && dayNumber(date) <= dayNumber(options.config.dailyV1RetiredThrough);
  const puzzleVersion = retired ? 2 : 1;
  return withIds({ ...file, puzzleVersion, ...(file.tables && { tables: file.tables.map((t) => ({ ...t, puzzleVersion })) }) });
}

// ---------- Unlimited ----------

// Each level is larger, subtler and has more decoys than the one before. Version 2 also drops a
// column at the easiest levels.
export const UNLIMITED_TIERS = {
  1: { rowRange: [10, 12], difficulty: 1, decoys: 0, dropColumns: 1 },
  2: { rowRange: [12, 14], difficulty: 2, decoys: 1, dropColumns: 1 },
  3: { rowRange: [14, 17], difficulty: 3, decoys: 2, dropColumns: 0 },
  4: { rowRange: [17, 20], difficulty: 3, decoys: 3, dropColumns: 0 },
  5: { rowRange: [20, 24], difficulty: 3, decoys: 4, dropColumns: 0 },
};
const TIER_COUNT = Object.keys(UNLIMITED_TIERS).length;

export const unlimitedTier = (number) => ((number - 1) % TIER_COUNT) + 1;

// U-1, U-2, … rotate through the levels; within a level, every defect type and one clean
// table appear once per six puzzles. A number always produces the same table.
export function generateUnlimited(number, { salt = '', config = {} } = {}) {
  const tier = unlimitedTier(number);
  const k = Math.floor((number - 1) / TIER_COUNT);
  const types = [...DEFECT_TYPES.map((t) => t.id), 'clean'];
  const cycle = createRng(`${salt}datafables-unlimited-cycle:${tier}:${Math.floor(k / types.length)}`).shuffle(types);
  const type = cycle[k % types.length];
  const version = unlimitedGeneratorVersion(number, config);
  const plan = version >= 2 ? planUnlimitedV2(tier, k, salt) : null;
  const wave = unlimitedWave(number, config);
  const reissue = reissueOf(number, config);
  const table = buildPuzzle({
    salt,
    seed: `datafables-unlimited:${number}`,
    date: null,
    number,
    series: 'unlimited',
    tier,
    type,
    features: { columnWideFormat: true },
    version,
    ...UNLIMITED_TIERS[tier],
    ...(plan && { domain: supporting(type, wave >= 0 ? planUnlimitedPack(tier, k, salt, config.packWaves[wave], wave) : plan.domain), variant: plan.variant }),
  });
  // Each reissue is a new version: U-1 to U-500 once when generator version 2 came, and any listed reissue.
  const puzzleVersion = 1 + (version >= 2 && number <= (config.unlimitedV1RetiredThrough ?? 0) ? 1 : 0) + reissue;
  return withIds({ ...(reissue ? { ...table, reissue } : table), puzzleVersion });
}

// Unlimited puzzles made on demand, in the browser, from 2026-12-01: U-1, U-2, … without end.
// Levels rotate 1 to 5 as before. Within a level, each run of six holds every defect type and one
// clean table, and the data topic rotates through the general domains and each wave of domain
// packs in turn. The seeds are new, so no table repeats one from the retired pool.
export function makeUnlimited(number, config = {}) {
  const tier = unlimitedTier(number);
  const k = Math.floor((number - 1) / TIER_COUNT);
  const types = [...DEFECT_TYPES.map((t) => t.id), 'clean'];
  const type = createRng(`datafables-u2-cycle:${tier}:${Math.floor(k / types.length)}`).shuffle(types)[k % types.length];
  const waves = config.packWaves ?? [];
  const group = k % (waves.length + 1); // 0: the general domains; 1, 2, …: a wave of packs
  const kg = Math.floor(k / (waves.length + 1));
  const planned = group === 0 ? planUnlimitedV2(tier, kg).domain : planUnlimitedPack(tier, kg, '', waves[group - 1], group - 1);
  const table = buildPuzzle({
    seed: `datafables-u2:${number}`,
    date: null,
    number,
    series: 'unlimited',
    tier,
    type,
    features: { columnWideFormat: true },
    version: 2,
    ...UNLIMITED_TIERS[tier],
    domain: supporting(type, planned),
    variant: planUnlimitedV2(tier, k).variant,
  });
  return withIds({ ...table, puzzleVersion: 1 });
}

export function unlimitedIndex(count, config = {}) {
  const tiers = Object.fromEntries(Object.keys(UNLIMITED_TIERS).map((t) => [t, []]));
  for (let n = 1; n <= count; n++) tiers[unlimitedTier(n)].push(n);
  return { count, ...(config.packWaves?.length && { waves: config.packWaves.map((w) => w.unlimitedFrom), packsFrom: config.packWaves[0].unlimitedFrom }), tiers };
}

// Numbers run 1, 2, 3, … from the configured first puzzle date.
export function puzzleNumber(date, firstPuzzle) {
  return dayNumber(date) - dayNumber(firstPuzzle) + 1;
}
