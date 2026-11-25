import { DEFECT_TYPES } from './defect-types.js';
import { dayNumber } from './dates.js';
import { PACKS } from './packs.js';
import { PHRASINGS } from './phrasing.js';
import { createRng } from './rng.js';

export const CYCLE_DAYS = 8;
export const SET_CYCLE_DAYS = DEFECT_TYPES.length + 1;

// Daily sets (placeholder until the semester-aware calendar exists): the find table's answer
// covers every defect type and one clean table per cycle, in a date-seeded order.
export function planSetForDate(date, salt = '') {
  const n = dayNumber(date);
  const cycle = Math.floor(n / SET_CYCLE_DAYS);
  const rng = createRng(`${salt}datafables-set-cycle:${cycle}`);
  const slots = rng.shuffle([...DEFECT_TYPES.map((t) => t.id), 'clean']);
  return { findType: slots[n - cycle * SET_CYCLE_DAYS], difficulty: 2 };
}

// ---------- generator version 2: distribution control ----------

export const DOMAIN_IDS = ['employees', 'orders', 'readings'];
// With domain packs on, the rotation also holds every pack's domains.
export const PACK_DOMAIN_IDS = Object.values(PACKS).flat();
export const ALL_DOMAIN_IDS = [...DOMAIN_IDS, ...PACK_DOMAIN_IDS];
export const AUDIT_MISTAKE_IDS = ['drop_valid_outlier', 'wrong_imputation', 'bad_date_parse', 'over_merge'];

const cycleOrder = (salt, name, block, items) => createRng(`${salt}${name}:${block}`).shuffle(items);
const phraseOffset = (salt, name) => createRng(`${salt}datafables-phrasing:${name}`).int(0, PHRASINGS - 1);

// Domains rotate in shuffled blocks of three days, audit mistakes in blocks of four, and each
// type's phrasing advances once per cycle, so the same text comes back only after five cycles.
export function planSetV2(date, salt = '') {
  const n = dayNumber(date);
  const findCycle = Math.floor(n / SET_CYCLE_DAYS);
  const domainBlock = Math.floor(n / DOMAIN_IDS.length);
  const auditBlock = Math.floor(n / AUDIT_MISTAKE_IDS.length);
  return {
    ...planSetForDate(date, salt),
    findDomain: cycleOrder(salt, 'datafables-find-domains', domainBlock, DOMAIN_IDS)[n % DOMAIN_IDS.length],
    auditDomain: cycleOrder(salt, 'datafables-audit-domains', domainBlock, DOMAIN_IDS)[n % DOMAIN_IDS.length],
    auditMistake: cycleOrder(salt, 'datafables-audit-mistakes', auditBlock, AUDIT_MISTAKE_IDS)[n % AUDIT_MISTAKE_IDS.length],
    findVariant: (findCycle + phraseOffset(salt, 'find')) % PHRASINGS,
    auditVariant: (auditBlock + phraseOffset(salt, 'audit')) % PHRASINGS,
  };
}

// With domain packs on, find and audit tables rotate through all the domains in shuffled blocks of
// nine days, so each pack has a third of them. The audit's order is shifted by one if a day would
// show the same kind of table twice.
export function planPackDomains(date, salt = '') {
  const n = dayNumber(date);
  const size = ALL_DOMAIN_IDS.length;
  const block = Math.floor(n / size);
  const find = cycleOrder(salt, 'datafables-pack-find', block, ALL_DOMAIN_IDS);
  const audit = cycleOrder(salt, 'datafables-pack-audit', block, ALL_DOMAIN_IDS);
  let shift = 0;
  while (shift < size && find.some((id, i) => id === audit[(i + shift) % size])) shift++;
  // A shuffle can meet the other at every shift; then the find order itself, moved along by one, never does.
  const auditOrder = shift < size ? audit.map((_, i) => audit[(i + shift) % size]) : find.map((_, i) => find[(i + 1) % size]);
  return { findDomain: find[n % size], auditDomain: auditOrder[n % size] };
}

// Unlimited puzzles of the packs: their domains in shuffled blocks.
export function planUnlimitedPack(tier, k, salt = '') {
  const size = PACK_DOMAIN_IDS.length;
  return cycleOrder(salt, `datafables-unlimited-packs:${tier}`, Math.floor(k / size), PACK_DOMAIN_IDS)[k % size];
}

// Unlimited puzzle k within its level: the same kind of rotation, counted in puzzles instead of days.
export function planUnlimitedV2(tier, k, salt = '') {
  return {
    domain: cycleOrder(salt, `datafables-unlimited-domains:${tier}`, Math.floor(k / DOMAIN_IDS.length), DOMAIN_IDS)[k % DOMAIN_IDS.length],
    variant: (Math.floor(k / SET_CYCLE_DAYS) + phraseOffset(salt, `unlimited:${tier}`)) % PHRASINGS,
  };
}

// Placeholder until the semester-aware calendar exists: every 8-day cycle holds each puzzle
// type once in a date-seeded order, so the weekday predicts nothing. Rule day always
// directly follows a defect day, since it asks about that day's defect.
export function planForDate(date, salt = '') {
  const n = dayNumber(date);
  const cycle = Math.floor(n / CYCLE_DAYS);
  const rng = createRng(`${salt}datafables-cycle:${cycle}`);
  const defects = DEFECT_TYPES.map((t) => t.id);
  const slots = rng.shuffle([...defects, 'clean', 'audit']);
  const defectSlots = slots.flatMap((t, i) => (defects.includes(t) ? [i] : []));
  slots.splice(rng.pick(defectSlots) + 1, 0, 'rule');
  return { type: slots[n - cycle * CYCLE_DAYS], difficulty: 2 };
}
