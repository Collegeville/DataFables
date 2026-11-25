#!/usr/bin/env node
// Rebuilds published puzzles from their inputs and checks them against what was published.
//
//   node scripts/reproduce.js --number 47 [--slot b]      rebuild daily puzzle #47 and print it
//   node scripts/reproduce.js --date 2026-12-05           the same, by date
//   node scripts/reproduce.js --u 312                     rebuild Unlimited U-312
//   ... --against <dist dir or site URL>                  also diff it against the published file
//   node scripts/reproduce.js --check-live <site URL> [--sample 12] [--strict]
//       rebuild a sample of published daily and Unlimited puzzles and fail on any difference.
//       Network failures only warn, unless --strict.
//
// Uses DATAFABLES_SALT from the environment, exactly as the build does. Seeds stored in puzzle
// files are the public part only; without the salt they cannot reproduce a puzzle.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { addDays, dayNumber } from '../site/core/dates.js';
import { generateDay, generateUnlimited, puzzleNumber } from '../site/core/puzzle.js';
import { slotFromLetter } from '../site/core/sets.js';
import { loadConfig } from './build.js';

const CONTENT_KEYS = ['mode', 'slot', 'domain', 'columns', 'rows', 'decisions', 'options', 'reveal', 'tier', 'series'];

// What a player sees and is graded on; metadata such as seed, knobs or encoding may differ.
export function contentOf(table) {
  const out = {};
  for (const k of CONTENT_KEYS) if (table[k] !== undefined) out[k] = table[k];
  out.answer = decodePuzzleAnswer({ ...table, mode: table.mode ?? 'find' });
  return out;
}

const tablesOf = (file) => file.tables ?? [file];

// IDs are pinned once published. Files published before IDs existed have none; they get theirs
// at the next deploy, so a missing ID is not a difference.
const idProblem = (label, mine, theirs) => (theirs !== undefined && mine !== theirs ? [`${label}: id ${mine} vs published ${theirs}`] : []);

export function diffPublished(rebuilt, published) {
  const a = tablesOf(rebuilt);
  const b = tablesOf(published);
  if (a.length !== b.length) return [`table count ${a.length} vs published ${b.length}`];
  const problems = [...(rebuilt.tables ? idProblem('day', rebuilt.id, published.id) : [])];
  a.forEach((t, i) => {
    problems.push(...idProblem(t.slot ?? 'table', t.id, b[i].id));
    const mine = contentOf(t);
    const theirs = contentOf(b[i]);
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      if (JSON.stringify(mine[k]) !== JSON.stringify(theirs[k])) problems.push(`${t.slot ?? 'table'}: ${k} differs`);
    }
  });
  return problems;
}

async function fetchJson(base, path, attempts = 3) {
  if (!/^https?:/.test(base)) return JSON.parse(readFileSync(join(base, path), 'utf8'));
  let last;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(new URL(path, base.endsWith('/') ? base : `${base}/`), { cache: 'no-store' });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw new Error(`could not fetch ${path}: ${last.message}`);
}

function spread(list, count) {
  if (list.length <= count) return list;
  return Array.from({ length: count }, (_, i) => list[Math.round((i * (list.length - 1)) / (count - 1))]);
}

async function checkLive(base, sample, strict, salt, config) {
  let index;
  let unlimited;
  try {
    index = await fetchJson(base, 'puzzles/index.json');
    unlimited = await fetchJson(base, 'puzzles/unlimited/index.json');
  } catch (err) {
    console.warn(`warning: ${err.message}; skipping the live reproducibility check`);
    return strict ? 1 : 0;
  }
  const targets = [
    ...spread(Object.entries(index?.numbers ?? {}), sample).map(([n, date]) => ({ label: `#${n} (${date})`, path: `puzzles/${date}.json`, build: () => generateDay(date, { salt, number: Number(n), config }), retired: !!config.dailyV1RetiredThrough && date <= config.dailyV1RetiredThrough })),
    ...spread(Array.from({ length: unlimited?.count ?? 0 }, (_, i) => i + 1), sample).map((n) => ({ label: `U-${n}`, path: `puzzles/unlimited/U-${n}.json`, build: () => generateUnlimited(n, { salt, config }), retired: n <= (config.unlimitedV1RetiredThrough ?? 0) })),
  ];
  let failures = 0;
  let replaced = 0;
  for (const t of targets) {
    let published;
    try {
      published = await fetchJson(base, t.path);
    } catch (err) {
      console.warn(`warning: ${err.message}`);
      if (strict) failures++;
      continue;
    }
    if (!published) continue;
    const rebuilt = t.build();
    if (t.retired && (published.generatorVersion ?? 1) < (rebuilt.generatorVersion ?? 1)) {
      console.log(`${t.label}: live copy is the retired version ${published.generatorVersion ?? 1}; this deploy replaces it`);
      replaced++;
      continue;
    }
    if ((published.reissue ?? 0) < (rebuilt.reissue ?? 0)) {
      console.log(`${t.label}: live copy is from before reissue ${rebuilt.reissue}; this deploy replaces it`);
      replaced++;
      continue;
    }
    const problems = diffPublished(rebuilt, published);
    if (problems.length) {
      failures++;
      console.error(`CHANGED ${t.label}: ${problems.join('; ')}`);
    }
  }
  const checked = targets.length - replaced;
  console.log(`Reproducibility: ${checked - failures} of ${checked} sampled puzzles rebuild exactly${replaced ? ` (${replaced} retired copies being replaced)` : ''}.`);
  return failures ? 1 : 0;
}

function describe(file) {
  for (const t of tablesOf(file)) {
    const a = decodePuzzleAnswer({ ...t, mode: t.mode ?? 'find' });
    console.log(`${t.slot ?? t.mode} · generator v${t.generatorVersion ?? 1} · seed ${t.seed ?? '(none)'} · ${t.domain} · ${t.rows.length} rows`);
    console.log(`  answer: ${a.type}${a.targets ? ` ${JSON.stringify(a.targets)}` : ` (option ${a.correct + 1})`}`);
    console.log(`  moral: ${a.rule}`);
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      number: { type: 'string' }, date: { type: 'string' }, u: { type: 'string' }, slot: { type: 'string' },
      against: { type: 'string' }, 'check-live': { type: 'string' }, sample: { type: 'string', default: '12' },
      strict: { type: 'boolean', default: false },
    },
  });
  const config = loadConfig();
  const salt = process.env.DATAFABLES_SALT ?? '';
  if (values['check-live']) return checkLive(values['check-live'], Number(values.sample), values.strict, salt, config);

  let file;
  let path;
  if (values.u) {
    file = generateUnlimited(Number(values.u), { salt, config });
    path = `puzzles/unlimited/U-${values.u}.json`;
  } else {
    const date = values.date ?? (values.number && addDays(config.firstPuzzle, Number(values.number) - 1));
    if (!date) throw new Error('Give --number, --date or --u');
    file = generateDay(date, { salt, number: puzzleNumber(date, config.firstPuzzle), config });
    path = `puzzles/${date}.json`;
    if (dayNumber(date) < dayNumber(config.firstPuzzle)) throw new Error('That date is before the first puzzle');
  }
  const slot = slotFromLetter(values.slot) ?? values.slot;
  const shown = slot && file.tables ? { ...file, tables: file.tables.filter((t) => t.slot === slot) } : file;
  describe(shown);
  if (!values.against) return 0;
  const published = await fetchJson(values.against, path);
  if (!published) {
    console.error(`${path} is not published at ${values.against}`);
    return 1;
  }
  const problems = diffPublished(file, published);
  console.log(problems.length ? `DIFFERS from the published file: ${problems.join('; ')}` : 'Matches the published file exactly.');
  return problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
