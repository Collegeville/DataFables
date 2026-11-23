// DataFables on FablesCore. The core runs the page (tabs, the a/b/c steps, feedback, sharing,
// streaks, stats, Archive, Unlimited runs); this file connects DataFables to it: its puzzle
// files (provider), its saved data (store adapter), its puzzle screens (render, check) and its
// own Stats and Help sections. See docs/MIGRATION.md.
import { grade } from './core/grade.js';
import { localToday } from './core/dates.js';
import { parseClassCode } from './core/sets.js';
import { puzzleTag } from './core/stats.js';
import * as store from './store.js';
import { createAdapter, markFor } from './game/records.js';
import { NeedsUpdate, createProvider } from './game/provider.js';
import { h, renderPuzzle, verdictFor } from './game/render.js';
import { PURPOSE, helpSections, intro, statsSections } from './game/sections.js';

const Fables = window.Fables;
const SITE_URL = `${location.origin}${location.pathname}`;
const REPO_URL = 'https://github.com/Collegeville/DataFables';

store.runMigrations();
const today = localToday();

// ---------- old links keep working

async function rewriteLegacyLinks(provider) {
  const url = new URL(location.href);
  const p = url.searchParams;
  let changed = false;
  // ?class=CODE from an instructor's link tags every later record until cleared on Help.
  const classCode = parseClassCode(p.get('class'));
  if (classCode) store.saveSettings({ ...store.loadSettings(), classCode });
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
    date = (await provider.index())?.numbers?.[Number(p.get('n'))] ?? null;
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

const fetchJson = (path) => fetch(path, { cache: 'no-cache' })
  .then((res) => (res.ok ? res.json() : null))
  .catch(() => null);

const provider = createProvider({ fetchJson });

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

function showUpdateNotice(text = 'New version available.') {
  if (document.querySelector('.update-notice')) return;
  document.body.append(h('div', { class: 'update-notice', role: 'status' },
    h('span', {}, text),
    h('button', { type: 'button', class: 'fables-button', onclick: () => location.reload() }, 'Refresh')));
}

async function main() {
  await rewriteLegacyLinks(provider);
  // The weekly ramp starts on the date the published index names (config.rampFrom).
  const rampFrom = (await provider.index())?.rampFrom;
  let game;
  game = Fables.start({
    game: {
      id: 'datafables',
      name: 'DataFables',
      tagline: 'A daily data-cleaning puzzle',
      icon: 'icons/icon.svg',
      color: '#0e7c86',
      colorDark: '#4fc3cc',
      year: 2026,
      maxAttempts: 4,
      url: SITE_URL,
      feedbackUrl: `${REPO_URL}/issues/new?template=puzzle-fairness.yml&title=Puzzle%20{serial}%3A%20was%20it%20fair%3F&puzzle={serial}`,
      weeklyRamp: rampFrom ? { from: rampFrom } : false,
      archive: { days: 60 },
      unlimitedLevels: 'run',
      runLevels: { levels: 5, perLevel: 3 },
      conceptLabels: { find: 'Find' },
    },
    provider: {
      ...provider,
      daily: (date) => provider.daily(date).catch((err) => {
        if (err instanceof NeedsUpdate) showUpdateNotice('This puzzle needs a newer version of DataFables. Refresh to update; your progress is saved.');
        return null;
      }),
    },
    store: createAdapter({ store, known: provider.known, today, onFinished: logCalibration }),
    render: renderPuzzle,
    check(puzzle, guess) {
      const result = grade(puzzle.meta.answer, guess);
      return { correct: result.solved, mark: markFor(result) };
    },
    intro: intro(),
    resultNote: (puzzle) => [h('p', { class: 'df-verdict' }, verdictFor(puzzle)), h('p', { class: 'purpose' }, PURPOSE)],
    stats: () => statsSections({ today, provider }),
    help: () => helpSections({ siteUrl: SITE_URL, today, rerender: () => game.rerender() }),
  });
}

main();

// ---------- service worker and updates

// The dev server regenerates puzzles on demand; a service worker there would only serve stale code.
const isDevHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !new URLSearchParams(location.search).has('sw');
if ('serviceWorker' in navigator && !isDevHost) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) showUpdateNotice();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && hadController) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      showUpdateNotice();
    }
  }).catch(() => {});
}
