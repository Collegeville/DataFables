(function (DataFables) {
  'use strict';

const { DEFECT_TYPES } = DataFables;
const { dayNumber } = DataFables;
const { PACKS } = DataFables;
const { PHRASINGS } = DataFables;
const { createRng } = DataFables;

const SET_CYCLE_DAYS = DEFECT_TYPES.length + 1;

// Daily sets (placeholder until the semester-aware calendar exists): the find table's answer
// covers every defect type and one clean table per cycle, in a date-seeded order.
function planSetForDate(date) {
  const n = dayNumber(date);
  const cycle = Math.floor(n / SET_CYCLE_DAYS);
  const rng = createRng(`datafables-set-cycle:${cycle}`);
  const slots = rng.shuffle([...DEFECT_TYPES.map((t) => t.id), 'clean']);
  return { findType: slots[n - cycle * SET_CYCLE_DAYS], difficulty: 2 };
}

// ---------- generator version 2: distribution control ----------

const DOMAIN_IDS = ['employees', 'orders', 'readings'];
// Packs arrive in waves (config.packWaves): { packs, dailyFrom, unlimitedFrom }. From a wave's dates
// and numbers on, its domains join in; a wave never changes what was published before it.
const waveDomains = (wave) => wave.packs.flatMap((p) => PACKS[p]);
const dailyDomains = (date, config = {}) => [
  ...DOMAIN_IDS,
  ...(config.packWaves ?? []).filter((w) => dayNumber(date) >= dayNumber(w.dailyFrom)).flatMap(waveDomains),
];
const AUDIT_MISTAKE_IDS = ['drop_valid_outlier', 'wrong_imputation', 'bad_date_parse', 'over_merge'];

const cycleOrder = (name, block, items) => createRng(`${name}:${block}`).shuffle(items);
const phraseOffset = (name) => createRng(`datafables-phrasing:${name}`).int(0, PHRASINGS - 1);

// Domains rotate in shuffled blocks of three days, audit mistakes in blocks of four, and each
// type's phrasing advances once per cycle, so the same text comes back only after five cycles.
function planSetV2(date) {
  const n = dayNumber(date);
  const findCycle = Math.floor(n / SET_CYCLE_DAYS);
  const domainBlock = Math.floor(n / DOMAIN_IDS.length);
  const auditBlock = Math.floor(n / AUDIT_MISTAKE_IDS.length);
  return {
    ...planSetForDate(date),
    findDomain: cycleOrder('datafables-find-domains', domainBlock, DOMAIN_IDS)[n % DOMAIN_IDS.length],
    auditDomain: cycleOrder('datafables-audit-domains', domainBlock, DOMAIN_IDS)[n % DOMAIN_IDS.length],
    auditMistake: cycleOrder('datafables-audit-mistakes', auditBlock, AUDIT_MISTAKE_IDS)[n % AUDIT_MISTAKE_IDS.length],
    findVariant: (findCycle + phraseOffset('find')) % PHRASINGS,
    auditVariant: (auditBlock + phraseOffset('audit')) % PHRASINGS,
  };
}

// With domain packs on, find and audit tables rotate through all the domains in shuffled blocks, as
// many days as there are domains, so each pack has an equal share. The audit's order is shifted by one if a day would
// show the same kind of table twice.
function planPackDomains(date, domains = DOMAIN_IDS) {
  const n = dayNumber(date);
  const size = domains.length;
  const block = Math.floor(n / size);
  const find = cycleOrder('datafables-pack-find', block, domains);
  const audit = cycleOrder('datafables-pack-audit', block, domains);
  let shift = 0;
  while (shift < size && find.some((id, i) => id === audit[(i + shift) % size])) shift++;
  // A shuffle can meet the other at every shift; then the find order itself, moved along by one, never does.
  const auditOrder = shift < size ? audit.map((_, i) => audit[(i + shift) % size]) : find.map((_, i) => find[(i + 1) % size]);
  return { findDomain: find[n % size], auditDomain: auditOrder[n % size] };
}

// Unlimited puzzles of one wave (counted from 0): its domains in shuffled blocks.
function planUnlimitedPack(tier, k, wave, waveNumber) {
  const ids = waveDomains(wave);
  const name = `datafables-unlimited-packs${waveNumber ? `:wave${waveNumber + 1}` : ''}:${tier}`;
  return cycleOrder(name, Math.floor(k / ids.length), ids)[k % ids.length];
}

// Unlimited puzzle k within its level: the same kind of rotation, counted in puzzles instead of days.
function planUnlimitedV2(tier, k) {
  return {
    domain: cycleOrder(`datafables-unlimited-domains:${tier}`, Math.floor(k / DOMAIN_IDS.length), DOMAIN_IDS)[k % DOMAIN_IDS.length],
    variant: (Math.floor(k / SET_CYCLE_DAYS) + phraseOffset(`unlimited:${tier}`)) % PHRASINGS,
  };
}

Object.assign(DataFables, { SET_CYCLE_DAYS, planSetForDate, DOMAIN_IDS, waveDomains, dailyDomains, AUDIT_MISTAKE_IDS, planSetV2, planPackDomains, planUnlimitedPack, planUnlimitedV2 });
})(typeof module === 'object' && module.exports
  ? (require('./defect-types.js'), require('./dates.js'), require('./packs.js'), require('./phrasing.js'), require('./rng.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
