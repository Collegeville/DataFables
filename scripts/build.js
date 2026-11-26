#!/usr/bin/env node
// Builds the deployable site into dist/: the browser modules only (never the generator),
// static assets, and puzzle files from config.firstPuzzle through today in config.timeZone.
// Usage: node scripts/build.js [--out dist] [--today YYYY-MM-DD]
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { addDays, dayNumber, isValidIsoDate } from '../site/core/dates.js';
import { checkTable, nearDefects } from '../site/core/checks.js';
import { generateDay, generateUnlimited, puzzleNumber, unlimitedIndex } from '../site/core/puzzle.js';

const ROOT = resolve(import.meta.dirname, '..');
const SITE = join(ROOT, 'site');
const GENERATOR_ONLY = ['audit.js', 'checks.js', 'defects.js', 'detectors.js', 'domain-tools.js', 'domains.js', 'packs.js', 'phrasing.js', 'puzzle.js', 'ramp.js', 'ruleday.js', 'rules.js', 'schedule.js'];

export const loadConfig = () => JSON.parse(readFileSync(join(ROOT, 'datafables.config.json'), 'utf8'));
const STATIC = ['index.html', 'styles.css', 'manifest.webmanifest', 'icons', 'fables-core'];
// FablesCore is a plain script loaded by index.html, not an import, so it is listed here.
const CORE_FILES = ['fables-core/fables.js', 'fables-core/fables.css'];

// FablesCore's build-site.js is a CommonJS file, and this package treats .js files as ES modules,
// so it is loaded the CommonJS way by hand: the shared file stays exactly as the core ships it.
function coreBuildSite() {
  const load = (file) => {
    const module = { exports: {} };
    const require = (name) => (name.startsWith('.') ? load(join(dirname(file), name)) : createRequire(file)(name));
    new Function('require', 'module', 'exports', '__dirname', readFileSync(file, 'utf8'))(require, module, module.exports, dirname(file));
    return module.exports;
  };
  return load(join(SITE, 'fables-core', 'build-site.js'));
}

export function todayIn(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// Every module the browser can load, found by following relative imports from the entry point.
export function browserModules(entry = join(SITE, 'app.js')) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      visit(resolve(dirname(file), m[1] ?? m[2]));
    }
  };
  visit(entry);
  return [...seen].map((f) => relative(SITE, f)).sort();
}

function shellList(swSource) {
  const block = /const SHELL = \[([\s\S]*?)\];/.exec(swSource);
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

export function build({ outDir = join(ROOT, 'dist'), today, salt = '' } = {}) {
  const config = loadConfig();
  const day = today ?? todayIn(config.timeZone);
  if (!isValidIsoDate(day)) throw new Error(`Bad date: ${day}`);

  const modules = browserModules();
  const leaked = modules.filter((m) => GENERATOR_ONLY.includes(m.split('/').pop()));
  if (leaked.length) throw new Error(`Generator code would ship to the browser: ${leaked.join(', ')}`);

  const swSource = readFileSync(join(SITE, 'sw.js'), 'utf8');
  const cached = shellList(swSource);
  const uncached = [...modules, ...CORE_FILES].filter((m) => !cached.includes(m));
  if (uncached.length) throw new Error(`sw.js SHELL is missing: ${uncached.join(', ')}`);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const file of [...STATIC, ...modules]) {
    mkdirSync(dirname(join(outDir, file)), { recursive: true });
    cpSync(join(SITE, file), join(outDir, file), { recursive: true });
  }

  const hash = createHash('sha256');
  for (const file of [...modules, ...CORE_FILES, 'index.html', 'styles.css', 'manifest.webmanifest', 'sw.js']) hash.update(readFileSync(join(SITE, file)));
  const version = hash.digest('hex').slice(0, 12);
  writeFileSync(join(outDir, 'sw.js'), swSource.replace('__BUILD_VERSION__', version));
  // Stamp the release onto the page's own scripts and styles. A service worker from an earlier
  // release serves cached files by exact address, so it fetches these fresh instead of pairing the
  // new page with its old cached app. The current service worker ignores the stamp when it looks
  // in its cache, so offline play keeps working.
  const page = readFileSync(join(SITE, 'index.html'), 'utf8')
    .replace(/(src|href)="(app\.js|styles\.css|fables-core\/fables\.(?:js|css))"/g, `$1="$2?v=${version}"`);
  if (!page.includes(`app.js?v=${version}`)) throw new Error('index.html: could not stamp app.js with the release version');
  writeFileSync(join(outDir, 'index.html'), page);
  // Every file the service worker precaches must exist, or installing it fails and offline play breaks.
  const missing = cached.filter((f) => f !== './' && !existsSync(join(outDir, f)));
  if (missing.length) throw new Error(`sw.js SHELL lists files the build does not produce: ${missing.join(', ')}`);

  // Quality gate: every published table must agree with the game's own rules, and version 2
  // tables must be free of near-defects. Version 1 tables are already published and frozen, so
  // their near-defects are counted but cannot be fixed.
  const rejections = [];
  let frozenNearDefects = 0;
  const gate = (label, table) => {
    for (const e of checkTable(table)) rejections.push(`${label}: ${e}`);
    const near = nearDefects(table);
    if ((table.generatorVersion ?? 1) >= 2) for (const n of near) rejections.push(`${label}: near-defect: ${n}`);
    else frozenNearDefects += near.length;
  };

  const puzzleDir = join(outDir, 'puzzles');
  mkdirSync(puzzleDir, { recursive: true });
  const numbers = {};
  for (let d = config.firstPuzzle; dayNumber(d) <= dayNumber(day); d = addDays(d, 1)) {
    const number = puzzleNumber(d, config.firstPuzzle);
    const published = generateDay(d, { salt, number, config });
    for (const t of published.tables ?? [published]) gate(`${d}${t.slot ? ` ${t.slot}` : ''}`, t);
    writeFileSync(join(puzzleDir, `${d}.json`), JSON.stringify(published));
    numbers[number] = d;
  }
  // The game version: the date of the change being published and which change of that day it is,
  // computed as for every Fables game (FablesCore's build-site.js).
  const gameVersion = coreBuildSite().gameVersion(ROOT, config.timeZone);
  writeFileSync(join(puzzleDir, 'index.json'), JSON.stringify({ first: config.firstPuzzle, last: day, numbers, ...(config.rampFrom && { rampFrom: config.rampFrom }), ...(gameVersion && { gameVersion }) }));

  // Open pages read this to learn about a new day or a new release (FablesCore does the looking).
  writeFileSync(join(outDir, 'version.json'), `${JSON.stringify({ build: `${version}-${day}`, day, ...(gameVersion && { version: gameVersion }) })}\n`);

  // Unlimited puzzles don't belong to a date, so the whole pool is published at once.
  const unlimitedDir = join(puzzleDir, 'unlimited');
  mkdirSync(unlimitedDir, { recursive: true });
  const poolSize = config.unlimitedPoolSize ?? 0;
  for (let n = 1; n <= poolSize; n++) {
    const p = generateUnlimited(n, { salt, config });
    gate(`U-${n}`, p);
    writeFileSync(join(unlimitedDir, `U-${n}.json`), JSON.stringify(p));
  }
  writeFileSync(join(unlimitedDir, 'index.json'), JSON.stringify(unlimitedIndex(poolSize, config)));

  if (rejections.length) {
    throw new Error(`Quality gate rejected ${rejections.length} table(s):\n  ${rejections.slice(0, 30).join('\n  ')}`);
  }
  return { outDir, today: day, puzzles: Object.keys(numbers).length, unlimited: poolSize, version, modules, frozenNearDefects };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, today: { type: 'string' } } });
  const result = build({
    outDir: values.out ? resolve(values.out) : undefined,
    today: values.today,
    salt: process.env.DATAFABLES_SALT ?? '',
  });
  console.log(`Built ${result.outDir}: ${result.puzzles} daily puzzle(s) through ${result.today}, ${result.unlimited} Unlimited, shell ${result.version}`);
  console.log(`Quality gate passed. Frozen version 1 tables carry ${result.frozenNearDefects} known near-defect(s).`);
}
