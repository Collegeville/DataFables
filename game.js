// DataFables on FablesCore, set up like every Fables game: the daily puzzles come from the bank in
// puzzles/bank.js (built by tools/build-bank.js), and Unlimited puzzles are made on demand by the
// same generator (gen/bank.js). This file connects them to the core with DataFables' saved data
// (store adapter), its table screens (render, check) and its own Stats and Help sections.
import { metaOf, unlimitedGenerator, unlimitedPuzzle } from './gen/bank.js';
import { localToday } from './gen/dates.js';
import { grade } from './gen/grade.js';
import { currentId } from './gen/ids.js';
import { CATEGORY_LABELS, puzzleTag } from './gen/stats.js';
import * as store from './game/store.js';
import { createAdapter, markFor } from './game/records.js';
import { h, renderPuzzle, verdictFor } from './game/render.js';
import { PURPOSE, helpSections, intro, statsSections } from './game/sections.js';

const Fables = window.Fables;
const bank = window.DATAFABLES_BANK;

store.runMigrations();
const today = localToday();

// DataFables used a service worker until 2026-11-30. sw.js now removes itself; this makes sure.
navigator.serviceWorker?.getRegistrations?.().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
// Class codes were removed on 2026-11-30: a stored code is dropped.
if ('classCode' in store.loadSettings()) {
  const { classCode, ...settings } = store.loadSettings();
  store.saveSettings(settings);
}

// ---------- what the game knows about each puzzle (saved with results, used for grading)

const known = new Map();
for (const day of bank?.daily ?? []) {
  for (const part of day.parts ?? [day]) {
    part.meta = metaOf(part, day);
    known.set(part.id, part.meta);
  }
}
const makeUnlimited = (n) => {
  const puzzle = unlimitedPuzzle(n);
  puzzle.meta = metaOf(puzzle);
  known.set(puzzle.id, puzzle.meta);
  return puzzle;
};
// A repeat (df-d-0005a@2) is the same puzzle as its first play.
const knownFor = (id) => known.get(id) ?? known.get(String(id).replace(/@\d+$/, '')) ?? null;

// ---------- old links keep working

function rewriteLegacyLinks() {
  const url = new URL(location.href);
  const p = url.searchParams;
  let changed = false;
  if (p.has('class')) {
    p.delete('class');
    changed = true;
  }
  // ?p=df-47a (an ID from before 2026-12-01) is now ?p=df-d-0047a.
  const id = p.get('p');
  if (id && currentId(id) !== id) {
    p.set('p', currentId(id));
    changed = true;
  }
  // ?u=312 (a shared Unlimited puzzle) is now ?p=df-u-312.
  if (/^\d+$/.test(p.get('u') ?? '')) {
    p.set('p', `df-u-${p.get('u')}`);
    p.delete('u');
    url.hash = '#unlimited';
    changed = true;
  }
  // ?n=47 (a puzzle by number) and ?date=YYYY-MM-DD (an archive day) open that day as practice.
  let date = p.get('date');
  if (/^\d+$/.test(p.get('n') ?? '')) {
    date = bank?.daily.find((d) => d.serial === Number(p.get('n')) && !d.of)?.date ?? null;
    p.delete('n');
    changed = true;
  }
  if (date && date < today) {
    p.set('archive', date);
    p.delete('date');
    changed = true;
  } else if (date === today) {
    p.delete('date');
    changed = true;
  }
  if (changed) history.replaceState(null, '', url);
}

// The opt-in difficulty log, kept on this device only.
function logCalibration(entry, meta) {
  if (!store.loadSettings().calibrate) return;
  store.logCalibration(entry.id, {
    puzzle: meta.series === 'unlimited' ? `U-${meta.number}` : puzzleTag({ number: meta.number, slot: meta.slot }) || meta.date,
    mode: meta.mode,
    generatorVersion: meta.generatorVersion ?? 1,
    knobs: meta.knobs ?? null,
    difficulty: meta.difficulty,
    tier: meta.tier ?? null,
    solved: entry.solved,
    guesses: entry.attempts,
    max: entry.maxAttempts,
    at: entry.at,
  });
}

// ---------- start

rewriteLegacyLinks();
const game = Fables.start({
  game: {
    id: 'datafables',
    name: 'DataFables',
    tagline: 'A daily data-cleaning puzzle',
    icon: 'icons/icon.svg',
    color: '#0e7c86',
    colorDark: '#4fc3cc',
    year: 2026,
    maxAttempts: 4,
    url: 'https://collegeville.github.io/DataFables/',
    feedbackUrl: 'https://github.com/Collegeville/DataFables/issues/new?title=Puzzle%20{id}%20({serial})',
    version: bank?.version, // stamped by the site builder
    weeklyRamp: { from: bank?.rampFrom ?? '2026-11-30' },
    unlimitedLevels: 'run',
    runLevels: { levels: 5, perLevel: 3 },
    conceptLabels: { find: 'Find', ...CATEGORY_LABELS }, // Skills (FablesCore) groups results by these
    about: `
      <h2>Why these puzzles</h2>
      <p>DataFables is a daily puzzle about data quality. Each day brings three small tables: find what is wrong with one, or decide that nothing is; judge a cleaning job someone else did; then pick the rule that would have caught the problem.</p>
      <h2>Why now</h2>
      <p>AI can clean a table in seconds. It can also delete real values, invent missing ones and misread dates, with the same confidence. Someone still has to certify that the result can be trusted. That takes a trained eye: the instinct to spot what is off, and the restraint to leave good data alone.</p>
      <p>A table is clean when someone has checked it, not when no one has looked.</p>
      <h2>What you'll learn</h2>
      <ol>
        <li><strong>The common defects:</strong> duplicate rows, inconsistent formats, placeholder codes, impossible values and broken references, and how each one distorts a result.</li>
        <li><strong>Placeholder or error:</strong> a code that means “unknown” has a known fix; an impossible value needs investigating.</li>
        <li><strong>When to leave data alone:</strong> unusual is not wrong, and over-cleaning is a defect too.</li>
        <li><strong>Auditing a cleaning:</strong> checking each decision that someone, or something, made, not just the final table.</li>
        <li><strong>Rules that last:</strong> turning one fix into a check that runs on every new batch.</li>
        <li><strong>Data from many fields:</strong> surveys, sensors, health records, finance and lab work each have their own habits and traps.</li>
      </ol>`,
  },
  bank,
  unlimitedGenerator: unlimitedGenerator(makeUnlimited),
  store: createAdapter({ store, known: knownFor, today, onFinished: logCalibration }),
  render: renderPuzzle,
  check(puzzle, guess) {
    const result = grade(puzzle.meta.answer, guess);
    return { correct: result.solved, mark: markFor(result) };
  },
  intro: intro(),
  resultNote: (puzzle) => [h('p', { class: 'df-verdict' }, verdictFor(puzzle)), h('p', { class: 'purpose' }, PURPOSE)],
  // Skills group tables by kind: the defect type of a find table, or audit or rule.
  conceptOf: (puzzle) => puzzle.meta?.category ?? null,
  stats: () => statsSections({ today }),
  help: () => helpSections({ today, rerender: () => game.rerender() }),
});
