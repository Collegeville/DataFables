import { decodePuzzleAnswer } from './core/answer.js';
import { addDays, dayNumber, localToday } from './core/dates.js';
import { DEFECT_TYPES, typeLabel } from './core/defect-types.js';
import { gameStatus, grade, maxGuesses } from './core/grade.js';
import { reminderIcs } from './core/ics.js';
import { numberForDate, resolveRequest } from './core/locate.js';
import {
  SET_SLOTS, SLOT_LABELS, SLOT_LETTERS, nextSlot, parseClassCode, recordKey, setProgress, slotFromLetter,
} from './core/sets.js';
import {
  CATEGORY_LABELS, byCategory, currentStreak, puzzleName, puzzleTag, setShareText, shareText, strengths, summary, weekly,
} from './core/stats.js';
import { exportData, mergeData, parseImport } from './core/transfer.js';
import { isUnlimitedRecord, pickNext, runs, tierForRun, unlimitedKey } from './core/unlimited.js';
import {
  clearCalibration, hasSeenIntro, hasSeenUnlimitedIntro, markUnlimitedIntroSeen, loadCalibration, loadGame, loadHistory, loadSettings, logCalibration, markIntroSeen,
  readAll, runMigrations, saveGame, saveRecord, saveSettings, writeAll,
} from './store.js';

const PURPOSE = "You are building the instinct you will need to judge a machine's cleaning.";
const ARCHIVE_DAYS = 60;
const REMINDER_TIME = '08:00';
// Single-table files are version 1 or 2; daily-set files are version 3.
const SUPPORTED_PUZZLE_VERSION = 3;
const SITE_URL = `${location.origin}${location.pathname}`;
const REPO_URL = 'https://github.com/Collegeville/DataFables';

runMigrations();

const today = localToday();
const params = new URLSearchParams(location.search);

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const backdrop = document.getElementById('backdrop');
const pips = document.getElementById('pips');

let date = null;
let isPractice = false;
let requestError = null;
let day = null;
let tables = [];
let isSet = false;
// Which game is in memory: 'daily', 'unlimited', or null. Switching tabs reloads the other kind.
let loadedKind = null;
let unlimitedNotice = null;
let unlimitedIndexPromise = null;
let puzzle;
let answer;
let guesses = [];
let scored = true;
let selection = null;
let returnFocus = null;
let revealNow = false;
let indexPromise = null;

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function show(...children) {
  app.replaceChildren(...children.flat().filter((c) => c != null && c !== false));
}

function loadIndex() {
  indexPromise ??= fetch('puzzles/index.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  return indexPromise;
}

const categoryOf = (p, a) => (p.mode === 'find' ? a.type : p.mode);
const isUnlimited = () => puzzle?.series === 'unlimited';
const gameKey = () => (isUnlimited() ? unlimitedKey(puzzle.number) : recordKey(date, puzzle.slot));
const unlimitedRecords = () => Object.values(loadHistory()).filter(isUnlimitedRecord);

// Finished tables of the loaded set, from history: slot -> { solved }.
function setDone() {
  const history = loadHistory();
  return Object.fromEntries(SET_SLOTS.flatMap((slot) => {
    const r = history[recordKey(date, slot)];
    return r ? [[slot, { solved: r.solved }]] : [];
  }));
}

function recordIfDone() {
  const s = status();
  if (s === 'playing') return;
  const { classCode, calibrate } = loadSettings();
  if (calibrate) {
    logCalibration(gameKey(), {
      puzzle: puzzleTag(puzzle) || date,
      mode: puzzle.mode,
      generatorVersion: puzzle.generatorVersion ?? 1,
      knobs: puzzle.knobs ?? null,
      difficulty: puzzle.difficulty,
      tier: puzzle.tier ?? null,
      solved: s === 'won',
      guesses: guesses.length,
      max: limit(),
      at: new Date().toISOString(),
    });
  }
  if (isUnlimited()) {
    // Unlimited never counts toward the daily streak or points (scored: false); it feeds skill stats.
    saveRecord({
      series: 'unlimited',
      number: puzzle.number,
      tier: puzzle.tier,
      date: today,
      playedAt: new Date().toISOString(),
      ...(classCode && { classCode }),
      mode: puzzle.mode,
      category: categoryOf(puzzle, answer),
      solved: s === 'won',
      guesses: guesses.length,
      max: limit(),
      difficulty: puzzle.difficulty,
      scored: false,
    }, unlimitedKey(puzzle.number));
    return;
  }
  saveRecord({
    date,
    ...(Number.isInteger(puzzle.number) && { number: puzzle.number }),
    ...(puzzle.slot && { slot: puzzle.slot }),
    ...(classCode && { classCode }),
    mode: puzzle.mode,
    category: categoryOf(puzzle, answer),
    solved: s === 'won',
    guesses: guesses.length,
    max: limit(),
    difficulty: puzzle.difficulty,
    scored,
  });
}

const limit = () => maxGuesses(puzzle.mode);
const results = () => guesses.map((g) => grade(answer, g));
const status = () => gameStatus(results(), limit());
const sameTarget = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const shown = (v) => (v === '' ? 'blank' : v);

function describeTarget(target) {
  if (!target) return 'Whole table';
  const col = puzzle.columns[target.col];
  if (target.kind === 'cell') return `Row ${target.row + 1}, ${col}`;
  if (target.kind === 'row') return `Row ${target.row + 1}`;
  return `Column ${col}`;
}

function describeTargets(targets) {
  if (targets.length === 0) return '';
  if (targets.every((x) => x.kind === 'row')) return `rows ${targets.map((x) => x.row + 1).join(' and ')}`;
  return describeTarget(targets[0]).toLowerCase();
}

function describeDecision(d) {
  if (d.action === 'drop') return `Removed row ${d.row + 1}`;
  return `Row ${d.row + 1}, ${puzzle.columns[d.col]}: ${shown(d.before)} → ${shown(d.after)}`;
}

function locationMark(location, small = false) {
  return h('span', { class: `mark ${location}${small ? ' small' : ''}`, 'aria-hidden': 'true' });
}

const TYPE_GLYPHS = { right: '✓', close: '≈', wrong: '✗' };

function typeMark(type) {
  return h('span', { class: `tmark ${type}`, 'aria-hidden': 'true' }, TYPE_GLYPHS[type]);
}

function renderPips() {
  pips.replaceChildren(
    ...Array.from({ length: limit() }, (_, i) => h('span', { class: `pip${i < guesses.length ? ' used' : ''}` })),
  );
  pips.setAttribute('aria-label', `${guesses.length} of ${limit()} guesses used`);
}

function puzzleHead(kicker, prompt) {
  const where = puzzle.slot ? `Table ${SLOT_LETTERS[puzzle.slot]} of 3 · ` : '';
  return h('div', { class: 'puzzle-head' },
    h('p', { class: 'kicker' }, where, kicker),
    h('h2', {}, puzzleName(puzzle)),
    h('p', {}, prompt));
}

// Answer highlighting shared by every mode. `reveal` adds the one-time animation.
function highlightFor(targets) {
  const cells = new Set();
  const rows = new Set();
  const cols = new Set();
  for (const t of targets) {
    if (t.kind === 'cell') cells.add(`${t.row}:${t.col}`);
    else if (t.kind === 'row') rows.add(t.row);
    else if (t.kind === 'column') cols.add(t.col);
  }
  const reveal = revealNow ? ' reveal' : '';
  return {
    cell: (r, c) => (cells.has(`${r}:${c}`) || cols.has(c) ? `answer${reveal}` : ''),
    row: (r) => (rows.has(r) ? `answer-row${reveal}` : ''),
    col: (c) => (cols.has(c) ? 'answer-col' : ''),
  };
}

// Shared table renderer. `cell(r, c, value)` returns { content, class, onclick? }.
function renderGrid({ cell, rowClass = () => null, rowBadge = () => null, colBadge = () => null, colClass = () => null }) {
  const head = h('tr', {}, h('th', { class: 'rownum', scope: 'col' }, '#'),
    puzzle.columns.map((name, c) => h('th', { scope: 'col', class: colClass(c) || null }, name, ' ', colBadge(c))));
  const body = puzzle.rows.map((row, r) => h('tr', { class: rowClass(r) || null },
    h('th', { class: 'rownum', scope: 'row' }, r + 1, rowBadge(r)),
    row.map((value, c) => {
      const spec = cell(r, c, value);
      const content = spec.onclick
        ? h('button', { type: 'button', 'aria-label': `Row ${r + 1}, ${puzzle.columns[c]}: ${shown(value)}`, onclick: spec.onclick }, spec.content)
        : h('div', { class: 'cell' }, spec.content);
      return h('td', { class: spec.class || null }, content);
    })));
  const wrap = h('div', { class: 'table-wrap', onscroll: updateTableHints }, h('table', {}, h('thead', {}, head), h('tbody', {}, body)));
  const block = h('div', { class: 'table-block' }, h('p', { class: 'table-hint', hidden: true }), wrap);
  tableResize?.observe(wrap);
  return block;
}

// On a small screen the table may not fit: columns run off the side or rows run below the screen.
// A line above the table says so while part of it is out of view, so nobody mistakes the
// visible part for the whole table.
function updateTableHints() {
  for (const block of document.querySelectorAll('.table-block')) {
    const wrap = block.querySelector('.table-wrap');
    const hint = block.querySelector('.table-hint');
    if (!wrap || !hint) continue;
    const cols = block.querySelectorAll('thead th').length - 1;
    const rows = block.querySelectorAll('tbody tr').length;
    const sideways = wrap.scrollWidth - wrap.clientWidth - wrap.scrollLeft > 4;
    const below = wrap.getBoundingClientRect().bottom - window.innerHeight > 4;
    const parts = [];
    if (sideways) parts.push(`swipe the table sideways to see all ${cols} columns`);
    if (below) parts.push(`scroll down to see all ${rows} rows`);
    const text = parts.length ? `${parts.join(', and ')}.` : '';
    // Once shown, the line keeps its space and only fades, so the table never jumps mid-scroll.
    if (text) {
      hint.hidden = false;
      hint.textContent = `${text[0].toUpperCase()}${text.slice(1)}`;
    }
    hint.classList.toggle('done', !text);
  }
}

const tableResize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => updateTableHints()) : null;
addEventListener('scroll', updateTableHints, { passive: true });
addEventListener('resize', updateTableHints);

const blankCell = (value) => (value === '' ? h('span', { class: 'empty-cell' }, '—') : value);
const join = (...classes) => classes.filter(Boolean).join(' ');

// ---------- find days ----------

function findTable(playing) {
  const badges = new Map();
  results().forEach((res, i) => {
    const t = guesses[i].target;
    if (t) badges.set(JSON.stringify(t), res.location);
  });
  const badgeFor = (target) => {
    const loc = badges.get(JSON.stringify(target));
    return loc ? h('span', { class: 'badge' }, locationMark(loc, true)) : null;
  };
  const hl = highlightFor(playing ? [] : answer.targets);
  return renderGrid({
    colClass: (c) => join(selection?.col === c && 'in-sel-col', hl.col(c)),
    colBadge: (c) => badgeFor({ kind: 'column', col: c }),
    rowBadge: (r) => badgeFor({ kind: 'row', row: r }),
    rowClass: (r) => join(selection?.row === r && 'in-sel-row', hl.row(r)),
    cell: (r, c, value) => ({
      content: [blankCell(value), badgeFor({ kind: 'cell', row: r, col: c })],
      class: join(
        selection?.row === r && selection?.col === c ? 'selected' : selection?.col === c && 'in-sel-col',
        hl.cell(r, c),
      ),
      onclick: playing ? (e) => openFlagSheet(r, c, e.currentTarget) : null,
    }),
  });
}

function legend() {
  return h('p', { class: 'hint legend' },
    h('span', {}, locationMark('exact'), ' exact'),
    h('span', {}, locationMark('near'), ' same row or column'),
    h('span', {}, locationMark('miss'), ' miss'),
    h('span', {}, typeMark('right'), ' right type'),
    h('span', {}, typeMark('close'), ' close: same family'),
    h('span', {}, typeMark('wrong'), ' wrong type'));
}

function findHistory() {
  if (guesses.length === 0) return null;
  const rs = results();
  return h('section', { 'aria-label': 'Your guesses' },
    legend(),
    h('ol', { class: 'history' }, guesses.map((g, i) => h('li', {},
      locationMark(rs[i].location), typeMark(rs[i].type),
      h('span', { class: 'what' }, `${describeTarget(g.target)} · ${typeLabel(g.type)}`),
      h('span', { class: 'visually-hidden' }, `Location ${rs[i].location}, type ${rs[i].type}`)))));
}

function renderFind(playing) {
  const kicker = isUnlimited() ? `Unlimited · Level ${puzzle.tier} · ${puzzle.title}` : `${puzzle.title} · Find`;
  return {
    head: puzzleHead(kicker, playing
      ? 'One thing in this table is wrong, or nothing is. Tap the cell where the problem is.'
      : isUnlimited() ? `Level ${puzzle.tier} of 5` : prettyDate(date)),
    table: findTable(playing),
    rest: [
      playing && h('div', { class: 'actions' },
        h('p', { class: 'hint' }, `${limit() - guesses.length} guesses left`),
        h('button', { type: 'button', class: 'secondary', onclick: (e) => openCleanSheet(e.currentTarget) }, 'Data is clean')),
      findHistory(),
    ],
  };
}

// ---------- audit and rule days (multiple choice) ----------

function choiceForm({ legend: legendText, options, submitLabel }) {
  const tried = new Map(guesses.map((g, i) => [g.choice, results()[i]]));
  const playing = status() === 'playing';
  const submitBtn = h('button', { type: 'submit', class: 'primary', disabled: true }, submitLabel);
  const form = h('form', {
    class: 'choices',
    onchange: () => { submitBtn.disabled = !new FormData(form).get('choice'); },
    onsubmit: (e) => {
      e.preventDefault();
      const choice = Number(new FormData(form).get('choice'));
      if (!Number.isNaN(choice) && !tried.has(choice)) submit({ choice });
    },
  },
  h('fieldset', { disabled: !playing },
    h('legend', {}, legendText),
    h('div', { class: 'types' }, options.map((opt, i) => {
      const result = tried.get(i);
      const isAnswer = !playing && i === answer.correct;
      return h('label', { class: `choice${result ? ' tried' : ''}${isAnswer ? ' is-answer' : ''}` },
        h('input', { type: 'radio', name: 'choice', value: i, disabled: !!result }),
        h('span', {}, result && typeMark(result.type), ' ', opt.title, opt.detail && h('small', {}, opt.detail)));
    }))),
  playing && h('div', { class: 'sheet-buttons' },
    h('p', { class: 'hint' }, `${limit() - guesses.length} ${limit() - guesses.length === 1 ? 'guess' : 'guesses'} left`),
    submitBtn));
  return form;
}

function renderAudit(playing) {
  const byCell = new Map();
  const byRow = new Map();
  for (const d of puzzle.decisions) {
    if (d.action === 'drop') byRow.set(d.row, d);
    else byCell.set(`${d.row}:${d.col}`, d);
  }
  const revealed = !playing ? puzzle.decisions[answer.correct] : null;
  const reveal = revealNow ? ' reveal' : '';
  const tag = (d) => h('span', { class: `dtag${revealed === d ? ' wrong' : ''}` }, `#${d.id + 1}`);
  const table = renderGrid({
    rowClass: (r) => (byRow.has(r) ? `dropped${revealed === byRow.get(r) ? ` answer-row${reveal}` : ''}` : null),
    rowBadge: (r) => byRow.has(r) && tag(byRow.get(r)),
    cell: (r, c, value) => {
      const d = byCell.get(`${r}:${c}`);
      if (!d) return { content: blankCell(value) };
      return {
        class: `changed${revealed === d ? ` answer${reveal}` : ''}`,
        content: [tag(d), ' ', h('s', {}, shown(d.before)), ' → ', h('strong', {}, shown(d.after))],
      };
    },
  });
  return {
    head: puzzleHead(`${puzzle.title} · Audit`, playing
      ? `A cleaning script made ${puzzle.decisions.length} changes to this table. Exactly one of them was a mistake. Which?`
      : prettyDate(date)),
    table,
    rest: [choiceForm({
      legend: 'The cleaning log',
      submitLabel: 'This one was wrong',
      options: puzzle.decisions.map((d) => ({ title: `#${d.id + 1} · ${describeDecision(d)}`, detail: d.note })),
    })],
  };
}

function renderRule(playing) {
  const hl = highlightFor(puzzle.reveal.targets);
  const table = renderGrid({
    rowClass: (r) => hl.row(r).replace(' reveal', ''),
    colClass: (c) => hl.col(c),
    cell: (r, c, value) => ({ content: blankCell(value), class: hl.cell(r, c).replace(' reveal', '') }),
  });
  let prompt;
  if (puzzle.previousSlot) {
    const earlier = `table ${SLOT_LETTERS[puzzle.previousSlot]} (${puzzleTag({ number: puzzle.number, slot: puzzle.previousSlot })})`;
    prompt = puzzle.reveal.type === 'clean'
      ? `This is ${earlier} again, and it was clean. Which validation rule could you run on it without flagging good data?`
      : `This is ${earlier} again. Its ${typeLabel(puzzle.reveal.type).toLowerCase()} is highlighted in ${describeTargets(puzzle.reveal.targets)}. Which validation rule would have caught it?`;
  } else {
    const earlier = Number.isInteger(puzzle.previousNumber)
      ? `DataFables #${puzzle.previousNumber} (${prettyDate(puzzle.previousDate)})`
      : prettyDate(puzzle.previousDate);
    prompt = `In ${earlier} this table had a ${typeLabel(puzzle.reveal.type).toLowerCase()} in ${describeTargets(puzzle.reveal.targets)} (highlighted). Which validation rule would have caught it?`;
  }
  return {
    head: puzzleHead(`${puzzle.title} · Rule`, playing ? prompt : prettyDate(date)),
    table,
    rest: [choiceForm({
      legend: 'Candidate rules',
      submitLabel: 'Choose this rule',
      options: puzzle.options.map((text) => ({ title: text })),
    })],
  };
}

// ---------- outcome ----------

function resultBanner() {
  const won = status() === 'won';
  const next = isSet && nextSlot(puzzle.slot);
  return h('section', { class: `result ${won ? 'won' : 'lost'}`, role: 'status', 'aria-live': 'polite', tabindex: '-1' },
    h('span', { class: 'result-icon', 'aria-hidden': 'true' }, won ? '✓' : '✗'),
    h('div', { class: 'result-body' },
      h('p', { class: 'result-verdict' }, won ? 'Solved' : 'Missed', h('span', { class: 'result-count' }, ` · ${guesses.length} of ${limit()}`)),
      h('p', { class: 'result-sub' }, won
        ? `${puzzleName(puzzle)} is done. The answer is highlighted in the table.`
        : `Out of guesses on ${puzzleName(puzzle)}. The answer is highlighted in the table.`)),
    next && h('button', { type: 'button', class: 'primary next-table', onclick: () => goToTable(next) },
      `Next table: ${SLOT_LETTERS[next]} →`),
    isUnlimited() && h('button', { type: 'button', class: 'primary next-table', onclick: nextUnlimited }, 'Next puzzle →'));
}

function playSolveSound() {
  try {
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    // Audio is optional.
  }
}

function feedbackLink() {
  const number = puzzleTag(puzzle) || date;
  const query = new URLSearchParams({
    template: 'puzzle-fairness.yml',
    title: `Puzzle ${number} (${puzzle.mode}): was it fair?`,
    puzzle: number,
    date: isUnlimited() ? 'Unlimited' : date,
    mode: puzzle.mode,
  });
  return h('a', { class: 'feedback-link', href: `${REPO_URL}/issues/new?${query}`, target: '_blank', rel: 'noopener' }, 'Was this puzzle fair?');
}

function renderCoach() {
  const won = status() === 'won';
  let verdict;
  if (puzzle.mode === 'audit') verdict = `The mistake: #${answer.correct + 1} (${describeDecision(puzzle.decisions[answer.correct])}).`;
  else if (puzzle.mode === 'rule') verdict = 'The rule that catches it is marked above.';
  else verdict = `The answer: ${typeLabel(answer.type)}${answer.targets.length ? ` at ${describeTargets(answer.targets)}` : ''}.`;
  return h('section', { class: 'coach' },
    h('div', { class: 'coach-head' },
      h('h3', {}, `${won ? 'Solved' : 'Missed'} · ${puzzleName(puzzle)}`),
      feedbackLink()),
    h('p', { class: 'verdict' }, verdict),
    h('p', {}, answer.explanation),
    h('p', { class: 'purpose' }, PURPOSE),
    h('figure', { class: 'moral' },
      h('figcaption', {}, 'The moral'),
      h('blockquote', {}, answer.rule)));
}

// ---------- shared ----------

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Select the text above to copy';
  }
}

function setShareInput() {
  const history = loadHistory();
  return SET_SLOTS.map((slot) => {
    const r = history[recordKey(date, slot)];
    return { slot, solved: r.solved, guesses: r.guesses, max: r.max };
  });
}

function renderShare() {
  // A daily set is shared once, after its last table.
  if (isSet && !setProgress(setDone()).complete) return null;
  const streak = currentStreak(Object.values(loadHistory()), today);
  const run = runs(unlimitedRecords()).current;
  const text = isSet
    ? setShareText({ date, number: day.number, tables: setShareInput(), streak, scored, url: SITE_URL })
    : shareText({
      puzzle,
      results: results(),
      solved: status() === 'won',
      max: limit(),
      streak,
      scored,
      run,
      url: isUnlimited() ? `${SITE_URL}?u=${puzzle.number}` : SITE_URL,
    });
  const copyBtn = h('button', { type: 'button', class: 'primary', onclick: (e) => copyText(text, e.currentTarget) }, 'Copy result');
  return h('section', { class: 'share', 'aria-label': 'Share your result' },
    scored && h('p', { class: 'streak' }, `Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`),
    isUnlimited() && h('p', { class: 'streak' }, `Run: ${run}`),
    h('pre', { class: 'share-text' }, text),
    h('div', { class: 'share-buttons' },
      copyBtn,
      navigator.share && h('button', {
        type: 'button',
        class: 'secondary',
        onclick: async (e) => {
          try {
            await navigator.share({ text });
          } catch (err) {
            // AbortError means the player dismissed the share panel themselves; anything else
            // (some iPadOS versions silently fail to open it at all) falls back to copying.
            if (err?.name !== 'AbortError') await copyText(text, e.currentTarget);
          }
        },
      }, 'Share…')),
    h('p', { class: 'hint' }, 'No spoilers: the result shows how your guesses went, not the answer.'),
    h('p', { class: 'hint' }, 'A new table arrives every day. ', reminderButton()));
}

function download(filename, text, type) {
  const link = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function downloadReminder() {
  download('datafables-daily-reminder.ics', reminderIcs({ url: SITE_URL, startDate: addDays(today, 1), time: REMINDER_TIME }), 'text/calendar');
}

function reminderButton() {
  return h('button', { type: 'button', class: 'link-button', onclick: downloadReminder }, 'Add a daily 8:00 AM reminder to your calendar');
}

// How a find table works; both Today (table a) and Unlimited use it.
function findRules() {
  return h('ul', { class: 'how' },
    h('li', {}, 'Tap the cell where the problem is. Say whether it is that cell, its row or its whole column, and what kind of problem it is.'),
    h('li', {}, 'If nothing is wrong, press ', h('strong', {}, 'Data is clean'), '. Leaving good data alone is a skill too.'),
    h('li', {}, 'You get 4 guesses. Each one shows where you were (',
      locationMark('exact'), ' exact, ', locationMark('near'), ' same row or column, ', locationMark('miss'), ' miss) and how close the kind was (',
      typeMark('right'), ' right, ', typeMark('close'), ' same family, ', typeMark('wrong'), ' wrong).'),
    h('li', {}, 'Families: ', h('em', {}, 'values'), ' (sentinel, out of range), ', h('em', {}, 'rows and keys'),
      ' (duplicate row, referential break), and ', h('em', {}, 'formatting'), '.'));
}

function dailyHelp() {
  return [
    h('p', {}, 'Each day brings three small tables, played in order. Each one is a small fable, ',
      'and the moral is the rule that would have saved it. Play all three to keep your streak.'),
    h('ol', { class: 'how' },
      h('li', {}, h('strong', {}, 'a. Find:'), ' one thing in the table is wrong, or nothing is. Find it.'),
      h('li', {}, h('strong', {}, 'b. Audit:'), ' a cleaning script already changed a table. Find its one bad decision. 2 guesses.'),
      h('li', {}, h('strong', {}, 'c. Rule:'), ' back to table a. Pick the validation rule that would have caught its problem ',
        '(if it was clean, the one rule that leaves its good data alone). 2 guesses.')),
    h('h3', { class: 'section' }, 'Finding a problem (table a)'),
    findRules(),
    h('p', {}, h('strong', {}, 'Archive:'), ' past days are practice. They build skill but never change your streak.'),
  ];
}

function unlimitedHelp() {
  return [
    h('p', {}, 'As many extra tables as you like, numbered U-1, U-2 and so on. ',
      'One thing in each table is wrong, or nothing is. Find it.'),
    findRules(),
    h('h3', { class: 'section' }, 'Runs and levels'),
    h('ul', { class: 'how' },
      h('li', {}, 'Solve tables in a row to build a run. A miss starts a new run.'),
      h('li', {}, 'Every three solves in a run raises the level, up to 5: bigger tables, subtler problems, and more decoys ',
        '(unusual values that are still valid).'),
      h('li', {}, 'Runs never touch your daily streak or points, but they count toward your skills on the Stats page.')),
  ];
}

const helpFor = (kind) => [...(kind === 'unlimited' ? unlimitedHelp() : dailyHelp()), h('p', { class: 'purpose' }, PURPOSE)];

// First-visit card for the tab being played; Today and Unlimited each show theirs once.
function introCard(kind) {
  const seen = kind === 'unlimited' ? hasSeenUnlimitedIntro : hasSeenIntro;
  const mark = kind === 'unlimited' ? markUnlimitedIntroSeen : markIntroSeen;
  if (seen()) return null;
  const card = h('section', { class: 'intro', 'aria-label': 'How to play' },
    h('h2', {}, kind === 'unlimited' ? 'How Unlimited works' : 'How to play'),
    helpFor(kind),
    h('button', {
      type: 'button',
      class: 'secondary',
      onclick: () => {
        mark();
        card.remove();
      },
    }, 'Got it'));
  return card;
}

// The Help page shows one game's instructions at a time, starting with the tab the player came from.
function helpSwitcher() {
  let kind = loadedKind === 'unlimited' ? 'unlimited' : 'daily';
  const body = h('div', {});
  const buttons = {};
  const pick = (k) => {
    kind = k;
    for (const [id, b] of Object.entries(buttons)) b.setAttribute('aria-pressed', String(id === k));
    body.replaceChildren(...helpFor(k));
  };
  for (const [id, label] of [['daily', 'Today'], ['unlimited', 'Unlimited']]) {
    buttons[id] = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(id) }, label);
  }
  pick(kind);
  return [h('div', { class: 'help-switch', role: 'group', 'aria-label': 'Instructions for' }, Object.values(buttons)), body];
}

function exportStats() {
  const data = readAll();
  download(`datafables-stats-${today}.json`, JSON.stringify(exportData({ ...data, settings: loadSettings() }), null, 2), 'application/json');
}

function importStats(input, message) {
  const file = input.files?.[0];
  if (!file) return;
  file.text().then((text) => {
    const merged = mergeData(readAll(), parseImport(text));
    if (!writeAll(merged)) throw new Error('This browser would not save the imported stats.');
    message.textContent = `Imported. ${merged.added} day${merged.added === 1 ? '' : 's'} added, ${merged.upgraded} upgraded to solved.`;
  }).catch((err) => {
    message.textContent = err.message;
  }).finally(() => {
    input.value = '';
  });
}

function renderHelp() {
  pips.replaceChildren();
  const settings = loadSettings();
  const importMessage = h('p', { class: 'hint', role: 'status' });
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'import-file',
    onchange: (e) => importStats(e.currentTarget, importMessage),
  });
  show(
    h('div', { class: 'puzzle-head' }, h('h2', {}, 'How to play')),
    helpSwitcher(),
    h('h3', { class: 'section' }, 'Make it a habit'),
    h('p', {}, 'Install DataFables to your home screen from your browser menu (Share → Add to Home Screen on iPhone) so it opens like an app.'),
    h('p', {}, reminderButton()),
    h('h3', { class: 'section' }, 'Settings'),
    h('label', { class: 'toggle' },
      h('input', {
        type: 'checkbox',
        checked: settings.sound,
        onchange: (e) => saveSettings({ ...loadSettings(), sound: e.currentTarget.checked }),
      }),
      ' Play a short sound when I solve a puzzle'),
    settings.classCode && [
      h('p', {}, 'Class code: ', h('strong', {}, settings.classCode),
        '. Your results are tagged with it so you can export them for your instructor.'),
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: () => {
          saveSettings({ ...loadSettings(), classCode: null });
          const url = new URL(location.href);
          url.searchParams.delete('class');
          history.replaceState(null, '', url);
          renderHelp();
        },
      }, 'Clear class code'),
    ],
    h('h3', { class: 'section' }, 'Difficulty log'),
    h('label', { class: 'toggle' },
      h('input', {
        type: 'checkbox',
        checked: settings.calibrate,
        onchange: (e) => {
          saveSettings({ ...loadSettings(), calibrate: e.currentTarget.checked });
          renderHelp();
        },
      }),
      ' Keep a private log of how many guesses each puzzle took'),
    h('p', { class: 'hint' }, 'It records each finished table with its size and difficulty settings, to help tune future puzzles. ',
      'It stays on this device and is never sent anywhere; download it only if you choose to share it.'),
    (settings.calibrate || Object.keys(loadCalibration()).length > 0) && h('div', { class: 'share-buttons' },
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: () => download(`datafables-difficulty-log-${today}.json`, JSON.stringify({
          format: 'datafables-difficulty-log', exportedAt: new Date().toISOString(), tables: Object.values(loadCalibration()),
        }, null, 2), 'application/json'),
      }, `Download log (${Object.keys(loadCalibration()).length})`),
      h('button', {
        type: 'button',
        class: 'secondary',
        onclick: () => {
          clearCalibration();
          renderHelp();
        },
      }, 'Clear log')),
    h('h3', { class: 'section' }, 'Your data'),
    h('p', {}, 'Streaks and stats stay on this device. Nothing is sent anywhere, and there is no account.'),
    h('p', {}, 'Export your stats to keep a backup or move to another device. Importing merges by date and never replaces a solved day with an unsolved one.'),
    h('div', { class: 'share-buttons' },
      h('button', { type: 'button', class: 'secondary', onclick: exportStats }, 'Export my stats'),
      h('label', { class: 'secondary button-label', for: 'import-file' }, 'Import stats'),
      fileInput),
    importMessage,
  );
}

// Progress through the daily set, shown in the tab bar: a, b, c with solved / missed / current / locked.
function renderSteps() {
  document.getElementById('set-steps')?.remove();
  if (!isSet) return;
  const { steps } = setProgress(setDone());
  const STATE_TEXT = { solved: 'solved', missed: 'missed', current: 'playing now', locked: 'locked until the previous table is done' };
  const GLYPH = { solved: '✓', missed: '✗', current: '•', locked: '' };
  document.querySelector('.tabs').append(h('ol', { class: 'set-steps', id: 'set-steps', 'aria-label': `${puzzleName({ number: day.number })} tables` },
    steps.map((s) => h('li', {},
      h('button', {
        type: 'button',
        class: `step ${s.state}${s.slot === puzzle.slot ? ' viewing' : ''}`,
        disabled: !s.open,
        'aria-current': s.slot === puzzle.slot ? 'step' : null,
        'aria-label': `Table ${s.letter}, ${s.label}: ${STATE_TEXT[s.state]}`,
        onclick: () => goToTable(s.slot),
      }, h('span', { class: 'step-letter' }, s.letter), h('span', { class: 'step-glyph', 'aria-hidden': 'true' }, GLYPH[s.state]))))));
}

function selectTable(slot) {
  puzzle = tables.find((t) => t.slot === slot) ?? tables[0];
  answer = decodePuzzleAnswer(puzzle);
  const saved = loadGame(gameKey());
  guesses = saved?.guesses ?? [];
  scored = saved?.scored ?? !isPractice;
  selection = null;
}

function goToTable(slot) {
  selectTable(slot);
  const url = new URL(location.href);
  url.searchParams.set('t', SLOT_LETTERS[slot]);
  history.replaceState(null, '', url);
  render();
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  app.querySelector('.puzzle-head h2')?.focus?.();
}

function render() {
  renderPips();
  recordIfDone();
  renderSteps();
  const playing = status() === 'playing';
  const view = puzzle.mode === 'audit' ? renderAudit(playing)
    : puzzle.mode === 'rule' ? renderRule(playing)
      : renderFind(playing);
  let practice = null;
  if (isUnlimited()) {
    const r = runs(unlimitedRecords());
    practice = h('div', { class: 'practice-banner unlimited-banner' },
      h('p', {}, h('strong', {}, `Run ${r.current}`), ` · best ${r.best} · level ${tierForRun(r.current)} of 5. `,
        'Unlimited runs are separate from your daily streak and points.'),
      unlimitedNotice && h('p', { class: 'hint' }, unlimitedNotice));
  } else if (!scored) {
    practice = h('p', { class: 'practice-banner' },
      `Practice: ${puzzleName(puzzle)} from ${prettyDate(date)}. It doesn't affect your streak.`);
  }
  show(
    introCard(isUnlimited() ? 'unlimited' : 'daily'),
    practice,
    view.head,
    !playing && resultBanner(),
    view.table,
    view.rest,
    !playing && renderCoach(),
    !playing && renderShare(),
  );
}

function prettyDate(iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
}

// ---------- archive ----------

async function pastDates() {
  const index = await loadIndex();
  const first = index?.first ?? addDays(today, -30);
  const dates = [];
  for (let d = addDays(today, -1); dayNumber(d) >= dayNumber(first) && dates.length < ARCHIVE_DAYS; d = addDays(d, -1)) {
    dates.push(d);
  }
  return dates;
}

async function renderArchive() {
  pips.replaceChildren();
  const history = loadHistory();
  const index = await loadIndex();
  const dates = await pastDates();
  const statusOf = (d) => {
    const done = SET_SLOTS.map((s) => history[recordKey(d, s)]).filter(Boolean);
    if (done.length === SET_SLOTS.length) {
      const solved = done.filter((x) => x.solved).length;
      return { text: `Set played · ${solved} of 3 solved`, cls: solved ? 'won' : 'lost' };
    }
    if (done.length) return { text: `${done.length} of 3 played`, cls: 'progress' };
    const r = history[d];
    if (r) return r.solved ? { text: `Solved ${r.guesses}/${r.max}`, cls: 'won' } : { text: 'Missed', cls: 'lost' };
    const started = [d, ...SET_SLOTS.map((s) => recordKey(d, s))].some((k) => loadGame(k)?.guesses?.length);
    if (started) return { text: 'In progress', cls: 'progress' };
    return { text: 'Not played', cls: 'unplayed' };
  };
  show(
    h('div', { class: 'puzzle-head' },
      h('h2', {}, 'Archive'),
      h('p', {}, 'Past puzzles are practice. They build skill but never change your streak.')),
    dates.length === 0
      ? h('p', { class: 'notice' }, 'No past puzzles yet.')
      : h('ol', { class: 'archive' }, dates.map((d) => {
        const s = statusOf(d);
        const n = numberForDate(index, d);
        return h('li', {}, h('a', { href: n ? `./?n=${n}` : `./?date=${d}` },
          h('span', {}, n && h('strong', { class: 'archive-number' }, `#${n}`), prettyDate(d)),
          h('span', { class: `status ${s.cls}` }, s.text)));
      })),
  );
}

// ---------- stats ----------

function bar(fraction, label) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return h('span', { class: 'bar-track', title: label, role: 'img', 'aria-label': label },
    pct > 0 && h('span', { class: 'bar-fill', style: `width: ${pct}%` }));
}

async function practiceWeakSpot(category, button) {
  button.disabled = true;
  button.textContent = 'Finding a puzzle…';
  const history = loadHistory();
  for (const d of await pastDates()) {
    try {
      const res = await fetch(`puzzles/${d}.json`);
      if (!res.ok) continue;
      const file = await res.json();
      for (const t of file.kind === 'set' ? file.tables : [file]) {
        const key = recordKey(d, t.slot);
        if (history[key] || loadGame(key)?.guesses?.length) continue;
        t.mode ??= 'find';
        if (categoryOf(t, decodePuzzleAnswer(t)) === category) {
          location.href = t.slot ? `./?date=${d}&t=${SLOT_LETTERS[t.slot]}` : `./?date=${d}`;
          return;
        }
      }
    } catch {
      // skip unreadable days
    }
  }
  button.textContent = 'No unplayed puzzle of that kind in the archive yet';
}

function unlimitedStats() {
  const r = runs(unlimitedRecords());
  if (r.played === 0) return null;
  return [
    h('h3', { class: 'section' }, 'Unlimited'),
    h('div', { class: 'tiles tiles-3' }, [['Current run', r.current], ['Best run', r.best], ['Played', r.played]]
      .map(([label, value]) => h('div', { class: 'tile' },
        h('span', { class: 'tile-value' }, value), h('span', { class: 'tile-label' }, label)))),
    h('p', { class: 'rules-of-play' }, `A run counts Unlimited puzzles solved in a row; you are at level ${tierForRun(r.current)} of 5. `,
      'Runs are separate from your daily streak and points, but they do count toward your skills below.'),
  ];
}

function renderStats() {
  pips.replaceChildren();
  const records = Object.values(loadHistory());
  if (records.length === 0) {
    show(
      h('div', { class: 'puzzle-head' }, h('h2', {}, 'Stats')),
      h('p', { class: 'notice' }, 'Finish a puzzle and your stats will start here. They stay on this device and belong to you.'),
    );
    return;
  }
  const s = summary(records, today);
  const week = weekly(records, today);
  const skills = byCategory(records);
  const { reliable, needsWork, weakest } = strengths(records);
  const maxCount = Math.max(1, ...Object.values(s.distribution));
  const names = (list) => list.map((c) => c.label).join(', ');

  const tiles = [
    ['Tables played', s.played], ['Win %', s.winRate], ['Streak', s.currentStreak], ['Best', s.maxStreak], ['Points', s.points],
  ];
  const { classCode } = loadSettings();

  show(
    h('div', { class: 'puzzle-head' }, h('h2', {}, 'Stats'),
      h('p', {}, 'Daily puzzles count toward these totals. Practice games count toward skills only.')),
    classCode && h('p', { class: 'class-code' }, 'Class code: ', h('strong', {}, classCode),
      '. It is saved with your results and included when you export your stats.'),
    h('div', { class: 'tiles' }, tiles.map(([label, value]) => h('div', { class: 'tile' },
      h('span', { class: 'tile-value' }, value), h('span', { class: 'tile-label' }, label)))),
    h('p', { class: 'rules-of-play' },
      h('strong', {}, 'Your streak'), ' counts days you play all three tables of the daily set, solved or not. ',
      h('strong', {}, 'Points'), ' count solves: fewer guesses earn more. A day you played before daily sets keeps its result until you play that day’s set.'),

    h('h3', { class: 'section' }, 'This week'),
    h('p', {}, `${week.setsCompleted} of 7 daily sets completed. `,
      `${week.solved} of ${week.played} tables solved${week.practice ? `, plus ${week.practice} practice` : ''}.`),

    unlimitedStats(),

    h('h3', { class: 'section' }, 'Guesses to solve'),
    h('ol', { class: 'dist' }, [1, 2, 3, 4].map((n) => {
      const count = s.distribution[n] ?? 0;
      return h('li', {}, h('span', { class: 'dist-n' }, n), bar(count / maxCount, `${count} solved in ${n}`), h('span', { class: 'dist-count' }, count));
    })),

    h('h3', { class: 'section' }, 'Skills'),
    reliable.length > 0 && h('p', {}, h('strong', {}, 'Catches reliably: '), names(reliable)),
    needsWork.length > 0 && h('p', {}, h('strong', {}, 'Needs work: '), names(needsWork)),
    h('table', { class: 'skills' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kind'), h('th', { scope: 'col' }, 'Solved'), h('th', { scope: 'col' }, ''))),
      h('tbody', {}, skills.map((c) => h('tr', {},
        h('th', { scope: 'row' }, c.label),
        h('td', { class: 'num' }, `${c.solved}/${c.attempts}`),
        h('td', { class: 'bar-cell' }, bar(c.accuracy, `${Math.round(c.accuracy * 100)}% solved`)))))),
    weakest && weakest.accuracy < 1 && h('p', { class: 'actions' },
      h('span', { class: 'hint' }, `Weakest so far: ${CATEGORY_LABELS[weakest.category] ?? weakest.category}`),
      h('button', { type: 'button', class: 'secondary', onclick: (e) => practiceWeakSpot(weakest.category, e.currentTarget) }, 'Practice it')),
  );
}

// ---------- guessing ----------

function openSheet(content, trigger) {
  returnFocus = trigger;
  sheet.replaceChildren(...content);
  sheet.hidden = false;
  backdrop.hidden = false;
  sheet.querySelector('input, button')?.focus();
}

function closeSheet() {
  sheet.hidden = true;
  backdrop.hidden = true;
  selection = null;
  render();
  if (returnFocus?.isConnected) returnFocus.focus();
}

function submit(guess) {
  guesses.push(guess);
  saveGame(gameKey(), { guesses, scored, ...(isUnlimited() && { generatorVersion: puzzle.generatorVersion ?? 1 }) });
  returnFocus = null;
  const finished = status() !== 'playing';
  revealNow = finished;
  closeSheet();
  revealNow = false;
  if (!finished) return;
  if (status() === 'won' && loadSettings().sound) playSolveSound();
  const banner = app.querySelector('.result');
  banner?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  banner?.focus?.();
}

function alreadyTried(guess) {
  return guesses.some((g) => g.type === guess.type && sameTarget(g.target, guess.target));
}

function openFlagSheet(row, col, trigger) {
  selection = { row, col };
  render();
  const rowLabel = `Row ${row + 1}`;
  const colName = puzzle.columns[col];
  const value = puzzle.rows[row][col];
  const scopes = [
    { id: 'cell', label: 'This cell', target: { kind: 'cell', row, col } },
    { id: 'row', label: rowLabel, target: { kind: 'row', row } },
    { id: 'column', label: `Column ${colName}`, target: { kind: 'column', col } },
  ];

  const submitBtn = h('button', { type: 'submit', class: 'primary', disabled: true }, 'Submit guess');
  const note = h('p', { class: 'hint', hidden: true }, 'You already tried that guess.');

  const form = h('form', {
    onchange: () => {
      const guess = currentGuess();
      const repeat = guess && alreadyTried(guess);
      submitBtn.disabled = !guess || repeat;
      note.hidden = !repeat;
    },
    onsubmit: (e) => {
      e.preventDefault();
      const guess = currentGuess();
      if (guess && !alreadyTried(guess)) submit(guess);
    },
  },
  h('fieldset', {},
    h('legend', {}, 'Where is the problem?'),
    h('div', { class: 'chips' }, scopes.map((s, i) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'scope', value: s.id, checked: i === 0 }),
      h('span', {}, s.label))))),
  h('fieldset', {},
    h('legend', {}, 'What kind of problem?'),
    h('div', { class: 'types' }, DEFECT_TYPES.map((t) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'type', value: t.id }),
      h('span', {}, t.label, h('small', {}, t.hint)))))),
  note,
  h('div', { class: 'sheet-buttons' },
    h('button', { type: 'button', class: 'secondary', onclick: closeSheet }, 'Cancel'),
    submitBtn));

  function currentGuess() {
    const data = new FormData(form);
    const type = data.get('type');
    if (!type) return null;
    return { type, target: scopes.find((s) => s.id === data.get('scope')).target };
  }

  openSheet([
    h('h2', { id: 'sheet-title' }, 'Flag a problem'),
    h('p', { class: 'sub' }, `${rowLabel}, ${colName}: `, h('strong', {}, shown(value))),
    form,
  ], trigger);
}

function openCleanSheet(trigger) {
  const guess = { type: 'clean', target: null };
  const repeat = alreadyTried(guess);
  openSheet([
    h('h2', { id: 'sheet-title' }, 'Call it clean?'),
    h('p', { class: 'sub' }, repeat
      ? 'You already called this table clean.'
      : "You're saying nothing in this table needs fixing. This uses one guess."),
    h('div', { class: 'sheet-buttons' },
      h('button', { type: 'button', class: 'secondary', onclick: closeSheet }, 'Cancel'),
      h('button', { type: 'button', class: 'primary', disabled: repeat, onclick: () => submit(guess) }, "Yes, it's clean")),
  ], trigger);
}

backdrop.addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !sheet.hidden && !document.getElementById('about').open) closeSheet();
});

// ---------- about ----------

// A separate native dialog: opening or closing it never touches the game, the sheet or storage.
const about = document.getElementById('about');
document.getElementById('about-open').addEventListener('click', () => about.showModal());
document.getElementById('about-close').addEventListener('click', () => about.close());
about.addEventListener('click', (e) => { if (e.target === about) about.close(); });

// ---------- startup and routing ----------

function needsUpdate(message) {
  show(h('div', { class: 'notice' },
    h('p', {}, message),
    h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Refresh')));
}

async function startGame() {
  if (requestError) {
    show(h('p', { class: 'notice' }, requestError, ' ', h('a', { href: './' }, "Play today's puzzle.")));
    return;
  }
  if (loadedKind !== 'daily') {
    loadedKind = null;
    let loaded;
    try {
      const res = await fetch(`puzzles/${date}.json`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      loaded = await res.json();
    } catch {
      show(h('p', { class: 'notice' }, `No puzzle is published for ${prettyDate(date)} yet. Check back soon.`));
      return;
    }
    try {
      if ((loaded.version ?? 1) > SUPPORTED_PUZZLE_VERSION) throw new Error('newer puzzle format');
      day = loaded;
      isSet = loaded.kind === 'set';
      tables = isSet ? loaded.tables : [loaded];
      for (const t of tables) {
        t.mode ??= 'find';
        decodePuzzleAnswer(t);
      }
    } catch {
      needsUpdate('This puzzle needs a newer version of DataFables. Refresh to update; your progress is saved.');
      return;
    }
    // Open the table the URL asks for if it is unlocked, else the first unfinished one.
    let slot = null;
    if (isSet) {
      const progress = setProgress(setDone());
      const asked = slotFromLetter(params.get('t'));
      const open = progress.steps.filter((s) => s.open).map((s) => s.slot);
      slot = open.includes(asked) ? asked : progress.current ?? SET_SLOTS[SET_SLOTS.length - 1];
    }
    selectTable(slot);
    loadedKind = 'daily';
  }
  render();
}

// ---------- Unlimited ----------

function loadUnlimitedIndex() {
  unlimitedIndexPromise ??= fetch('puzzles/unlimited/index.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  return unlimitedIndexPromise;
}

// An Unlimited puzzle that was started but not finished, if any, so a reload resumes it.
function unfinishedUnlimited(finished) {
  const numbers = Object.keys(readAll().games)
    .map((k) => /^U-(\d+)$/.exec(k)?.[1])
    .filter(Boolean)
    .map(Number)
    .filter((n) => !finished.has(n) && loadGame(unlimitedKey(n))?.guesses?.length);
  return numbers.length ? Math.min(...numbers) : null;
}

async function startUnlimited({ next = false } = {}) {
  pips.replaceChildren();
  document.getElementById('set-steps')?.remove();
  const asked = !next && /^\d+$/.test(params.get('u') ?? '') ? Number(params.get('u')) : null;
  if (!next && loadedKind === 'unlimited' && (asked === null || asked === puzzle.number)) {
    render();
    return;
  }
  const index = await loadUnlimitedIndex();
  const records = unlimitedRecords();
  const finished = new Set(records.map((r) => r.number));
  let number = asked;
  unlimitedNotice = null;
  if (number === null) number = unfinishedUnlimited(finished);
  if (number === null) {
    const pick = pickNext(index, finished, runs(records).current);
    if (pick.number === null) {
      show(h('p', { class: 'notice' }, "You've played every Unlimited puzzle there is. New ones arrive with the next update."));
      return;
    }
    number = pick.number;
    if (pick.tier !== pick.wantedTier) unlimitedNotice = `Level ${pick.wantedTier} is used up for now, so this one is level ${pick.tier}. More arrive with the next update.`;
    else if (pick.low) unlimitedNotice = `Only ${pick.remaining} more new puzzles at this level. More arrive with the next update.`;
  }
  let file;
  try {
    const res = await fetch(`puzzles/unlimited/U-${number}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    file = await res.json();
    decodePuzzleAnswer(file);
  } catch {
    show(h('p', { class: 'notice' }, `There is no DataFables U-${number}. `, h('a', { href: './#unlimited' }, 'Play the next Unlimited puzzle.')));
    return;
  }
  day = file;
  isSet = false;
  tables = [file];
  puzzle = file;
  answer = decodePuzzleAnswer(file);
  // U-1 to U-500 were reissued with generator version 2; guesses saved against an older table
  // no longer point at the same rows, so that puzzle starts fresh (the stored game is left alone).
  const saved = loadGame(unlimitedKey(number));
  const sameTable = (saved?.generatorVersion ?? 1) === (file.generatorVersion ?? 1);
  guesses = sameTable ? saved?.guesses ?? [] : [];
  scored = false;
  selection = null;
  loadedKind = 'unlimited';
  render();
}

function nextUnlimited() {
  // Drop a shared ?u= so the next pick follows the player's own run.
  if (params.has('u')) {
    location.href = './#unlimited';
    return;
  }
  startUnlimited({ next: true }).then(() => window.scrollTo({ top: 0 }));
}

function route() {
  const hashView = { '#archive': 'archive', '#stats': 'stats', '#help': 'help', '#unlimited': 'unlimited' }[location.hash];
  const view = hashView ?? (params.has('u') ? 'unlimited' : 'game');
  if (view !== 'game') document.getElementById('set-steps')?.remove();
  for (const link of document.querySelectorAll('.tabs a')) {
    const current = link.dataset.view === view && (view !== 'game' || !isPractice);
    if (current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (view === 'archive') renderArchive();
  else if (view === 'stats') renderStats();
  else if (view === 'help') renderHelp();
  else if (view === 'unlimited') startUnlimited();
  else startGame();
}

async function init() {
  // ?class=CODE from an instructor's link tags every later record until cleared on Help.
  const classCode = parseClassCode(params.get('class'));
  if (classCode) saveSettings({ ...loadSettings(), classCode });
  const resolved = resolveRequest(params, params.has('n') ? await loadIndex() : null, today);
  date = resolved.date ?? today;
  requestError = resolved.error ?? null;
  isPractice = date !== today;
  window.addEventListener('hashchange', route);
  route();
}

init();

// ---------- service worker and updates ----------

function showUpdateNotice() {
  if (document.querySelector('.update-notice')) return;
  document.body.append(h('div', { class: 'update-notice', role: 'status' },
    h('span', {}, 'New version available.'),
    h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Refresh')));
}

// The dev server regenerates puzzles on demand; a service worker there would only serve stale code.
const isDevHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !params.has('sw');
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
