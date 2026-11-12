import { decodeAnswer } from './core/answer.js';
import { isValidIsoDate, localToday } from './core/dates.js';
import { DEFECT_TYPES, typeLabel } from './core/defect-types.js';
import { MAX_GUESSES, gameStatus, grade } from './core/grade.js';

const PURPOSE = "You are building the instinct you will need to judge a machine's cleaning.";

const params = new URLSearchParams(location.search);
const requested = params.get('date');
const date = requested && isValidIsoDate(requested) ? requested : localToday();
const storeKey = `datafables:game:${date}`;

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const backdrop = document.getElementById('backdrop');
const pips = document.getElementById('pips');

let puzzle;
let answer;
let guesses = [];
let selection = null;
let returnFocus = null;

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

function loadGuesses() {
  try {
    return JSON.parse(localStorage.getItem(storeKey))?.guesses ?? [];
  } catch {
    return [];
  }
}

function saveGuesses() {
  try {
    localStorage.setItem(storeKey, JSON.stringify({ guesses }));
  } catch {
    // Storage can be unavailable (private mode); the game still works for this visit.
  }
}

const results = () => guesses.map((g) => grade(answer, g));
const status = () => gameStatus(results());
const sameTarget = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function describeTarget(target) {
  if (!target) return 'Whole table';
  const col = puzzle.columns[target.col];
  if (target.kind === 'cell') return `Row ${target.row + 1}, ${col}`;
  if (target.kind === 'row') return `Row ${target.row + 1}`;
  return `Column ${col}`;
}

function describeAnswerLocation() {
  const t = answer.targets;
  if (t.length === 0) return '';
  if (t.every((x) => x.kind === 'row')) return ` in rows ${t.map((x) => x.row + 1).join(' and ')}`;
  return ` at ${describeTarget(t[0]).toLowerCase()}`;
}

function locationMark(location, small = false) {
  return h('span', { class: `mark ${location}${small ? ' small' : ''}`, 'aria-hidden': 'true' });
}

function typeMark(type) {
  return h('span', { class: `tmark ${type}`, 'aria-hidden': 'true' }, type === 'right' ? '✓' : '✗');
}

function renderPips() {
  pips.replaceChildren(
    ...Array.from({ length: MAX_GUESSES }, (_, i) => h('span', { class: `pip${i < guesses.length ? ' used' : ''}` })),
  );
  pips.setAttribute('aria-label', `${guesses.length} of ${MAX_GUESSES} guesses used`);
}

function latestBadges() {
  const badges = new Map();
  results().forEach((r, i) => {
    const t = guesses[i].target;
    if (t) badges.set(JSON.stringify(t), r.location);
  });
  return badges;
}

function renderTable() {
  const done = status() !== 'playing';
  const badges = latestBadges();
  const badgeFor = (target) => {
    const loc = badges.get(JSON.stringify(target));
    return loc ? h('span', { class: 'badge' }, locationMark(loc, true)) : null;
  };
  const answerCells = new Set();
  const answerRows = new Set();
  if (done) {
    for (const t of answer.targets) {
      if (t.kind === 'cell') answerCells.add(`${t.row}:${t.col}`);
      else if (t.kind === 'row') answerRows.add(t.row);
    }
  }

  const head = h('tr', {}, h('th', { class: 'rownum', scope: 'col' }, '#'),
    puzzle.columns.map((name, c) => h('th', {
      scope: 'col',
      class: selection?.col === c ? 'in-sel-col' : null,
    }, name, ' ', badgeFor({ kind: 'column', col: c }))));

  const body = puzzle.rows.map((row, r) => h('tr', {
    class: [selection?.row === r ? 'in-sel-row' : '', answerRows.has(r) ? 'answer-row' : ''].join(' ').trim() || null,
  },
  h('th', { class: 'rownum', scope: 'row' }, r + 1, badgeFor({ kind: 'row', row: r })),
  row.map((value, c) => {
    const classes = [];
    if (selection?.row === r && selection?.col === c) classes.push('selected');
    else if (selection?.col === c) classes.push('in-sel-col');
    if (answerCells.has(`${r}:${c}`)) classes.push('answer');
    return h('td', { class: classes.join(' ') || null },
      h('button', {
        type: 'button',
        disabled: done,
        'aria-label': `Row ${r + 1}, ${puzzle.columns[c]}: ${value || 'blank'}`,
        onclick: (e) => openFlagSheet(r, c, e.currentTarget),
      }, value === '' ? h('span', { class: 'empty-cell' }, '—') : value, badgeFor({ kind: 'cell', row: r, col: c })));
  })));

  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, head), h('tbody', {}, body)));
}

function renderHistory() {
  if (guesses.length === 0) return null;
  const rs = results();
  return h('section', { 'aria-label': 'Your guesses' },
    h('p', { class: 'hint legend' },
      locationMark('exact'), ' exact  ', locationMark('near'), ' same row or column  ', locationMark('miss'), ' miss   ',
      typeMark('right'), ' right type'),
    h('ol', { class: 'history' }, guesses.map((g, i) => h('li', {},
      locationMark(rs[i].location), typeMark(rs[i].type),
      h('span', { class: 'what' }, `${describeTarget(g.target)} · ${typeLabel(g.type)}`),
      h('span', { class: 'visually-hidden' }, `Location ${rs[i].location}, type ${rs[i].type}`)))));
}

function renderCoach() {
  const s = status();
  const n = guesses.length;
  return h('section', { class: 'coach', 'aria-live': 'polite' },
    h('h3', {}, s === 'won' ? `Solved in ${n} of ${MAX_GUESSES}` : 'Out of guesses'),
    h('p', { class: 'verdict' }, `The answer: ${typeLabel(answer.type)}${describeAnswerLocation()}.`),
    h('p', {}, answer.explanation),
    h('p', { class: 'hint' }, answer.type === 'clean' ? 'The habit:' : 'The rule that would have caught it:'),
    h('div', { class: 'rule' }, answer.rule),
    h('p', { class: 'purpose' }, PURPOSE));
}

function render() {
  renderPips();
  const playing = status() === 'playing';
  app.replaceChildren(...[
    h('div', { class: 'puzzle-head' },
      h('h2', {}, puzzle.title),
      h('p', {}, playing
        ? 'One thing in this table is wrong, or nothing is. Tap the cell where the problem is.'
        : date)),
    renderTable(),
    playing && h('div', { class: 'actions' },
      h('p', { class: 'hint' }, `${MAX_GUESSES - guesses.length} guesses left`),
      h('button', { type: 'button', class: 'secondary', onclick: (e) => openCleanSheet(e.currentTarget) }, 'Data is clean')),
    renderHistory(),
    !playing && renderCoach(),
  ].filter(Boolean));
}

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
  returnFocus?.isConnected && returnFocus.focus();
}

function submit(guess) {
  guesses.push(guess);
  saveGuesses();
  returnFocus = null;
  closeSheet();
  if (status() !== 'playing') app.querySelector('.coach')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    h('p', { class: 'sub' }, `${rowLabel}, ${colName}: `, h('strong', {}, value === '' ? '(blank)' : value)),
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
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
});

async function start() {
  try {
    const res = await fetch(`puzzles/${date}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    puzzle = await res.json();
  } catch {
    app.replaceChildren(h('p', { class: 'notice' }, `No puzzle is published for ${date} yet. Check back soon.`));
    return;
  }
  answer = decodeAnswer(puzzle.answer);
  guesses = loadGuesses();
  render();
}

start();
