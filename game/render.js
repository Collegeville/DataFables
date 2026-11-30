// DataFables' puzzle screens, drawn for FablesCore: the find table with its flag sheet, and the
// audit and rule tables with their multiple-choice forms. Ported from the pre-core app with the
// same behavior; the core does everything around them (steps, feedback, sharing, stats).
(function (DataFables) {
  'use strict';

const { DEFECT_TYPES, typeLabel } = DataFables;
const { grade } = DataFables;
const { SLOT_LETTERS } = DataFables;
const { puzzleTag } = DataFables;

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

const join = (...classes) => classes.filter(Boolean).join(' ');
const shown = (v) => (v === '' ? 'blank' : v);
const blankCell = (value) => (value === '' ? h('span', { class: 'empty-cell' }, '—') : value);

function describeTarget(puzzle, target) {
  if (!target) return 'Whole table';
  const col = puzzle.columns[target.col];
  if (target.kind === 'cell') return `Row ${target.row + 1}, ${col}`;
  if (target.kind === 'row') return `Row ${target.row + 1}`;
  return `Column ${col}`;
}

function describeTargets(puzzle, targets) {
  if (targets.length === 0) return '';
  if (targets.every((x) => x.kind === 'row')) return `rows ${targets.map((x) => x.row + 1).join(' and ')}`;
  return describeTarget(puzzle, targets[0]).toLowerCase();
}

function describeDecision(puzzle, d) {
  if (d.action === 'drop') return `Removed row ${d.row + 1}`;
  return `Row ${d.row + 1}, ${puzzle.columns[d.col]}: ${shown(d.before)} → ${shown(d.after)}`;
}

const locationMark = (location, small = false) => h('span', { class: `mark ${location}${small ? ' small' : ''}`, 'aria-hidden': 'true' });
const TYPE_GLYPHS = { right: '✓', close: '≈', wrong: '✗' };
const typeMark = (type) => h('span', { class: `tmark ${type}`, 'aria-hidden': 'true' }, TYPE_GLYPHS[type]);

// ---------- table hints on small screens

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

// ---------- the bottom sheet (flag a problem, call it clean)

let sheet = null;
let backdrop = null;
let returnFocus = null;
let onClose = null;

function ensureSheet() {
  if (sheet?.isConnected) return;
  backdrop = h('div', { class: 'sheet-backdrop', hidden: true, onclick: () => closeSheet() });
  sheet = h('section', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title', hidden: true });
  document.body.append(backdrop, sheet);
}

function openSheet(content, trigger, close) {
  ensureSheet();
  returnFocus = trigger;
  onClose = close;
  sheet.replaceChildren(...content);
  sheet.hidden = false;
  backdrop.hidden = false;
  sheet.querySelector('input, button')?.focus();
}

function closeSheet({ submitted = false } = {}) {
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  backdrop.hidden = true;
  const close = onClose;
  onClose = null;
  close?.();
  if (!submitted && returnFocus?.isConnected) returnFocus.focus();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheet && !sheet.hidden) closeSheet();
});

// ---------- the puzzle renderer the core calls

// `play` comes from the core: { answers (the guesses so far), done, solved, attemptsLeft, submit }.
function renderPuzzle(puzzle, area, play) {
  const answer = puzzle.meta.answer;
  const results = play.answers.map((g) => grade(answer, g));
  const state = { selection: null };
  const redraw = () => {
    area.replaceChildren();
    draw();
    updateTableHints();
  };

  function highlightFor(targets) {
    const cells = new Set();
    const rows = new Set();
    const cols = new Set();
    for (const t of targets) {
      if (t.kind === 'cell') cells.add(`${t.row}:${t.col}`);
      else if (t.kind === 'row') rows.add(t.row);
      else if (t.kind === 'column') cols.add(t.col);
    }
    return {
      cell: (r, c) => (cells.has(`${r}:${c}`) || cols.has(c) ? 'answer' : ''),
      row: (r) => (rows.has(r) ? 'answer-row' : ''),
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

  const prompt = (text) => h('p', { class: 'df-prompt' }, text);
  // DOM append would print false and null as text, so absent pieces are dropped first.
  const add = (...nodes) => area.append(...nodes.flat().filter((n) => n != null && n !== false));
  const guessesLeft = () => {
    const n = play.attemptsLeft;
    return `${n} ${n === 1 ? 'guess' : 'guesses'} left`;
  };

  // ---------- find

  function findTable() {
    const badges = new Map();
    results.forEach((res, i) => {
      const t = play.answers[i].target;
      if (t) badges.set(JSON.stringify(t), res.location);
    });
    const badgeFor = (target) => {
      const loc = badges.get(JSON.stringify(target));
      return loc ? h('span', { class: 'badge' }, locationMark(loc, true)) : null;
    };
    const hl = highlightFor(play.done ? answer.targets : []);
    const sel = state.selection;
    return renderGrid({
      colClass: (c) => join(sel?.col === c && 'in-sel-col', hl.col(c)),
      colBadge: (c) => badgeFor({ kind: 'column', col: c }),
      rowBadge: (r) => badgeFor({ kind: 'row', row: r }),
      rowClass: (r) => join(sel?.row === r && 'in-sel-row', hl.row(r)),
      cell: (r, c, value) => ({
        content: [blankCell(value), badgeFor({ kind: 'cell', row: r, col: c })],
        class: join(sel?.row === r && sel?.col === c ? 'selected' : sel?.col === c && 'in-sel-col', hl.cell(r, c)),
        onclick: play.done ? null : (e) => openFlagSheet(r, c, e.currentTarget),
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
    if (!play.answers.length) return null;
    return h('section', { 'aria-label': 'Your guesses' },
      legend(),
      h('ol', { class: 'history' }, play.answers.map((g, i) => h('li', {},
        locationMark(results[i].location), typeMark(results[i].type),
        h('span', { class: 'what' }, `${describeTarget(puzzle, g.target)} · ${typeLabel(g.type)}`),
        h('span', { class: 'visually-hidden' }, `Location ${results[i].location}, type ${results[i].type}`)))));
  }

  const alreadyTried = (guess) => play.answers.some((g) => g.type === guess.type && JSON.stringify(g.target) === JSON.stringify(guess.target));

  function submit(guess) {
    closeSheet({ submitted: true });
    play.submit(guess);
  }

  function openFlagSheet(row, col, trigger) {
    state.selection = { row, col };
    redraw();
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
      h('button', { type: 'button', class: 'secondary', onclick: () => closeSheet() }, 'Cancel'),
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
    ], trigger, () => {
      state.selection = null;
      if (area.isConnected && !play.done) redraw();
    });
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
        h('button', { type: 'button', class: 'secondary', onclick: () => closeSheet() }, 'Cancel'),
        h('button', { type: 'button', class: 'primary', disabled: repeat, onclick: () => submit(guess) }, "Yes, it's clean")),
    ], trigger);
  }

  function drawFind() {
    add(
      !play.done && prompt('One thing in this table is wrong, or nothing is. Tap the cell where the problem is.'),
      findTable(),
      !play.done && h('div', { class: 'actions' },
        h('p', { class: 'hint' }, guessesLeft()),
        h('button', { type: 'button', class: 'secondary', onclick: (e) => openCleanSheet(e.currentTarget) }, 'Data is clean')),
      findHistory());
  }

  // ---------- audit and rule (multiple choice)

  function choiceForm({ legend: legendText, options, submitLabel }) {
    const tried = new Map(play.answers.map((g, i) => [g.choice, results[i]]));
    const submitBtn = h('button', { type: 'submit', class: 'primary', disabled: true }, submitLabel);
    const form = h('form', {
      class: 'choices',
      onchange: () => { submitBtn.disabled = !new FormData(form).get('choice'); },
      onsubmit: (e) => {
        e.preventDefault();
        const choice = Number(new FormData(form).get('choice'));
        if (!Number.isNaN(choice) && !tried.has(choice)) play.submit({ choice });
      },
    },
    h('fieldset', { disabled: play.done },
      h('legend', {}, legendText),
      h('div', { class: 'types' }, options.map((opt, i) => {
        const result = tried.get(i);
        const isAnswer = play.done && i === answer.correct;
        return h('label', { class: `choice${result ? ' tried' : ''}${isAnswer ? ' is-answer' : ''}` },
          h('input', { type: 'radio', name: 'choice', value: i, disabled: !!result }),
          h('span', {}, result && typeMark(result.type), ' ', opt.title, opt.detail && h('small', {}, opt.detail)));
      }))),
    !play.done && h('div', { class: 'sheet-buttons' }, h('p', { class: 'hint' }, guessesLeft()), submitBtn));
    return form;
  }

  function drawAudit() {
    const byCell = new Map();
    const byRow = new Map();
    for (const d of puzzle.decisions) {
      if (d.action === 'drop') byRow.set(d.row, d);
      else byCell.set(`${d.row}:${d.col}`, d);
    }
    const revealed = play.done ? puzzle.decisions[answer.correct] : null;
    const tag = (d) => h('span', { class: `dtag${revealed === d ? ' wrong' : ''}` }, `#${d.id + 1}`);
    const table = renderGrid({
      rowClass: (r) => (byRow.has(r) ? `dropped${revealed === byRow.get(r) ? ' answer-row' : ''}` : null),
      rowBadge: (r) => byRow.has(r) && tag(byRow.get(r)),
      cell: (r, c, value) => {
        const d = byCell.get(`${r}:${c}`);
        if (!d) return { content: blankCell(value) };
        return {
          class: `changed${revealed === d ? ' answer' : ''}`,
          content: [tag(d), ' ', h('s', {}, shown(d.before)), ' → ', h('strong', {}, shown(d.after))],
        };
      },
    });
    add(
      prompt(`A cleaning script made ${puzzle.decisions.length} changes to this table. Exactly one of them was a mistake. Which?`),
      table,
      choiceForm({
        legend: 'The cleaning log',
        submitLabel: 'This one was wrong',
        options: puzzle.decisions.map((d) => ({ title: `#${d.id + 1} · ${describeDecision(puzzle, d)}`, detail: d.note })),
      }));
  }

  function drawRule() {
    const hl = highlightFor(puzzle.reveal.targets);
    const table = renderGrid({
      rowClass: (r) => hl.row(r),
      colClass: (c) => hl.col(c),
      cell: (r, c, value) => ({ content: blankCell(value), class: hl.cell(r, c) }),
    });
    let text;
    if (puzzle.previousSlot) {
      const earlier = `table ${SLOT_LETTERS[puzzle.previousSlot]} (${puzzleTag({ number: puzzle.number, slot: puzzle.previousSlot })})`;
      text = puzzle.reveal.type === 'clean'
        ? `This is ${earlier} again, and it was clean. Which validation rule could you run on it without flagging good data?`
        : `This is ${earlier} again. Its ${typeLabel(puzzle.reveal.type).toLowerCase()} is highlighted in ${describeTargets(puzzle, puzzle.reveal.targets)}. Which validation rule would have caught it?`;
    } else {
      text = `In an earlier puzzle this table had a ${typeLabel(puzzle.reveal.type).toLowerCase()} in ${describeTargets(puzzle, puzzle.reveal.targets)} (highlighted). Which validation rule would have caught it?`;
    }
    add(prompt(text), table, choiceForm({
      legend: 'Candidate rules',
      submitLabel: 'Choose this rule',
      options: puzzle.options.map((t) => ({ title: t })),
    }));
  }

  function draw() {
    if (puzzle.mode === 'audit') drawAudit();
    else if (puzzle.mode === 'rule') drawRule();
    else drawFind();
  }

  draw();
  requestAnimationFrame(updateTableHints);
}

// The game's own line in the result: what the answer was (the core adds the explanation and moral).
function verdictFor(puzzle) {
  const answer = puzzle.meta.answer;
  if (puzzle.mode === 'audit') return `The mistake: #${answer.correct + 1} (${describeDecision(puzzle, puzzle.decisions[answer.correct])}).`;
  if (puzzle.mode === 'rule') return 'The rule that catches it is marked on the puzzle.';
  return `The answer: ${typeLabel(answer.type)}${answer.targets.length ? ` at ${describeTargets(puzzle, answer.targets)}` : ''}.`;
}

Object.assign(DataFables, { h, shown, describeTarget, describeTargets, describeDecision, locationMark, typeMark, renderPuzzle, verdictFor });
})(typeof module === 'object' && module.exports
  ? (require('../gen/defect-types.js'), require('../gen/grade.js'), require('../gen/sets.js'), require('../gen/stats.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
