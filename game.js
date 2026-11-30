// DataFables on FablesCore, set up like every Fables game: the daily puzzles come from the bank in
// puzzles/bank.js (built by tools/build-bank.js), and Unlimited puzzles are made on demand by the
// same generator (gen/bank.js). Results are saved in FablesCore's storage, like every game's. This
// file connects DataFables' table screens (render, check) and its own Stats and Help sections.
import { metaOf, unlimitedGenerator, unlimitedPuzzle } from './gen/bank.js';
import { localToday } from './gen/dates.js';
import { grade, markFor } from './gen/grade.js';
import { currentId } from './gen/ids.js';
import { CATEGORY_LABELS } from './gen/stats.js';
import { fromLegacy, isLegacyFile, readLegacy } from './game/legacy.js';
import { h, renderPuzzle, verdictFor } from './game/render.js';
import { PURPOSE, helpSections, intro, statsSections } from './game/sections.js';

const Fables = window.Fables;
const bank = window.DATAFABLES_BANK;

const today = localToday();

// DataFables used a service worker until 2026-11-30. sw.js now removes itself; this makes sure.
navigator.serviceWorker?.getRegistrations?.().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
// ---------- what the game knows about each puzzle (saved with results, used for grading)

for (const day of bank?.daily ?? []) {
  for (const part of day.parts ?? [day]) part.meta = metaOf(part, day);
}
const makeUnlimited = (n) => {
  const puzzle = unlimitedPuzzle(n);
  puzzle.meta = metaOf(puzzle);
  return puzzle;
};

// ---------- saved data: FablesCore's storage, once moved from DataFables' own

const store = Fables.createStore('datafables');
const puzzles = { dayOn: (date) => bank?.daily.find((d) => d.date === date && !d.of) ?? null, unlimited: makeUnlimited };
// Until 2026-12-01 DataFables kept its own storage (datafables:* keys). The first visit after that
// moves it into the core's, once; the old keys stay as they were.
if (!store.read('moved', null)) {
  try {
    const legacy = readLegacy();
    if (legacy) store.importData(fromLegacy(legacy, puzzles));
    store.write('moved', new Date().toISOString());
  } catch (err) {
    console.error('DataFables: could not move saved data', err);
  }
}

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

// ---------- start

rewriteLegacyLinks();
Fables.start({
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
  // "Your data" also takes stats files exported before the move.
  store: { ...store, importData: (data) => store.importData(isLegacyFile(data) ? fromLegacy(data, puzzles) : data) },
  // The difficulty log (FablesCore, opt-in under Help) also notes each table's settings.
  logDetails: (p) => ({ mode: p.mode, generatorVersion: p.generatorVersion, knobs: p.knobs, ...(p.tier && { tier: p.tier }) }),
  render: renderPuzzle,
  check(puzzle, guess) {
    const result = grade(puzzle.meta.answer, guess);
    return { correct: result.solved, mark: markFor(result) };
  },
  intro: intro(),
  resultNote: (puzzle) => [h('p', { class: 'df-verdict' }, verdictFor(puzzle)), h('p', { class: 'purpose' }, PURPOSE)],
  // Skills group tables by kind: the defect type of a find table, or audit or rule.
  conceptOf: (puzzle) => puzzle.meta?.category ?? null,
  stats: statsSections,
  help: helpSections,
});
