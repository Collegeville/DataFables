import { decodeAnswer } from './core/answer.js';
import { addDays, dayNumber, isValidIsoDate, localToday } from './core/dates.js';
import { DEFECT_TYPES, typeLabel } from './core/defect-types.js';
import { gameStatus, grade, maxGuesses } from './core/grade.js';
import { reminderIcs } from './core/ics.js';
import { CATEGORY_LABELS, byCategory, currentStreak, shareText, strengths, summary, weekly } from './core/stats.js';
import { hasSeenIntro, loadGame, loadHistory, markIntroSeen, saveGame, saveRecord } from './store.js';

const PURPOSE = "You are building the instinct you will need to judge a machine's cleaning.";
const ARCHIVE_DAYS = 60;
const REMINDER_TIME = '08:00';
const SITE_URL = `${location.origin}${location.pathname}`;

const today = localToday();
const params = new URLSearchParams(location.search);
const requested = params.get('date');
const date = requested && isValidIsoDate(requested) ? requested : today;
const isPractice = date !== today;

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const backdrop = document.getElementById('backdrop');
const pips = document.getElementById('pips');

let puzzle;
let answer;
let guesses = [];
let scored = !isPractice;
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

function show(...children) {
  app.replaceChildren(...children.flat().filter((c) => c != null && c !== false));
}

const categoryOf = (p, a) => (p.mode === 'find' ? a.type : p.mode);

function recordIfDone() {
  const s = status();
  if (s === 'playing') return;
  saveRecord({
    date,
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

function typeMark(type) {
  return h('span', { class: `tmark ${type}`, 'aria-hidden': 'true' }, type === 'right' ? '✓' : '✗');
}

function renderPips() {
  pips.replaceChildren(
    ...Array.from({ length: limit() }, (_, i) => h('span', { class: `pip${i < guesses.length ? ' used' : ''}` })),
  );
  pips.setAttribute('aria-label', `${guesses.length} of ${limit()} guesses used`);
}

// Shared table renderer. `cell(r, c, value)` returns { content, class, onclick? }.
function renderGrid({ cell, rowClass = () => null, rowBadge = () => null, colBadge = () => null, colClass = () => null }) {
  const head = h('tr', {}, h('th', { class: 'rownum', scope: 'col' }, '#'),
    puzzle.columns.map((name, c) => h('th', { scope: 'col', class: colClass(c) }, name, ' ', colBadge(c))));
  const body = puzzle.rows.map((row, r) => h('tr', { class: rowClass(r) },
    h('th', { class: 'rownum', scope: 'row' }, r + 1, rowBadge(r)),
    row.map((value, c) => {
      const spec = cell(r, c, value);
      const content = spec.onclick
        ? h('button', { type: 'button', 'aria-label': `Row ${r + 1}, ${puzzle.columns[c]}: ${shown(value)}`, onclick: spec.onclick }, spec.content)
        : h('div', { class: 'cell' }, spec.content);
      return h('td', { class: spec.class || null }, content);
    })));
  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, head), h('tbody', {}, body)));
}

const blankCell = (value) => (value === '' ? h('span', { class: 'empty-cell' }, '—') : value);

// ---------- find days ----------

function findTable() {
  const playing = status() === 'playing';
  const badges = new Map();
  results().forEach((res, i) => {
    const t = guesses[i].target;
    if (t) badges.set(JSON.stringify(t), res.location);
  });
  const badgeFor = (target) => {
    const loc = badges.get(JSON.stringify(target));
    return loc ? h('span', { class: 'badge' }, locationMark(loc, true)) : null;
  };
  const answerCells = new Set();
  const answerRows = new Set();
  if (!playing) {
    for (const t of answer.targets) {
      if (t.kind === 'cell') answerCells.add(`${t.row}:${t.col}`);
      else answerRows.add(t.row);
    }
  }
  return renderGrid({
    colClass: (c) => (selection?.col === c ? 'in-sel-col' : null),
    colBadge: (c) => badgeFor({ kind: 'column', col: c }),
    rowBadge: (r) => badgeFor({ kind: 'row', row: r }),
    rowClass: (r) => [selection?.row === r ? 'in-sel-row' : '', answerRows.has(r) ? 'answer-row' : ''].join(' ').trim() || null,
    cell: (r, c, value) => {
      const classes = [];
      if (selection?.row === r && selection?.col === c) classes.push('selected');
      else if (selection?.col === c) classes.push('in-sel-col');
      if (answerCells.has(`${r}:${c}`)) classes.push('answer');
      return {
        content: [blankCell(value), badgeFor({ kind: 'cell', row: r, col: c })],
        class: classes.join(' '),
        onclick: playing ? (e) => openFlagSheet(r, c, e.currentTarget) : null,
      };
    },
  });
}

function findHistory() {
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

function renderFind(playing) {
  return [
    h('div', { class: 'puzzle-head' },
      h('h2', {}, puzzle.title),
      h('p', {}, playing ? 'One thing in this table is wrong, or nothing is. Tap the cell where the problem is.' : date)),
    findTable(),
    playing && h('div', { class: 'actions' },
      h('p', { class: 'hint' }, `${limit() - guesses.length} guesses left`),
      h('button', { type: 'button', class: 'secondary', onclick: (e) => openCleanSheet(e.currentTarget) }, 'Data is clean')),
    findHistory(),
  ];
}

// ---------- audit and rule days (multiple choice) ----------

function choiceForm({ legend, options, submitLabel }) {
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
    h('legend', {}, legend),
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
  return [
    h('div', { class: 'puzzle-head' },
      h('h2', {}, `Audit: ${puzzle.title}`),
      h('p', {}, playing
        ? `A cleaning script made ${puzzle.decisions.length} changes to this table. Exactly one of them was a mistake. Which?`
        : date)),
    table,
    choiceForm({
      legend: 'The cleaning log',
      submitLabel: 'This one was wrong',
      options: puzzle.decisions.map((d) => ({ title: `#${d.id + 1} · ${describeDecision(d)}`, detail: d.note })),
    }),
  ];
}

function renderRule(playing) {
  const cells = new Set();
  const rows = new Set();
  for (const t of puzzle.reveal.targets) {
    if (t.kind === 'cell') cells.add(`${t.row}:${t.col}`);
    else rows.add(t.row);
  }
  const table = renderGrid({
    rowClass: (r) => (rows.has(r) ? 'answer-row' : null),
    cell: (r, c, value) => ({ content: blankCell(value), class: cells.has(`${r}:${c}`) ? 'answer' : null }),
  });
  return [
    h('div', { class: 'puzzle-head' },
      h('h2', {}, `Rule day: ${puzzle.title}`),
      h('p', {}, playing
        ? `On ${puzzle.previousDate} this table had a ${typeLabel(puzzle.reveal.type).toLowerCase()} in ${describeTargets(puzzle.reveal.targets)} (highlighted). Which validation rule would have caught it?`
        : date)),
    table,
    choiceForm({
      legend: 'Candidate rules',
      submitLabel: 'Choose this rule',
      options: puzzle.options.map((text) => ({ title: text })),
    }),
  ];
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

function renderShare() {
  const streak = currentStreak(Object.values(loadHistory()), today);
  const text = shareText({
    puzzle,
    results: results(),
    solved: status() === 'won',
    max: limit(),
    streak,
    scored,
    url: SITE_URL,
  });
  const copyBtn = h('button', { type: 'button', class: 'primary', onclick: (e) => copyText(text, e.currentTarget) }, 'Copy result');
  return h('section', { class: 'share', 'aria-label': 'Share your result' },
    scored && h('p', { class: 'streak' }, `Streak: ${streak} ${streak === 1 ? 'day' : 'days'}`),
    h('pre', { class: 'share-text' }, text),
    h('div', { class: 'share-buttons' },
      copyBtn,
      navigator.share && h('button', {
        type: 'button', class: 'secondary', onclick: () => navigator.share({ text }).catch(() => {}),
      }, 'Share…')),
    h('p', { class: 'hint' }, 'No spoilers: the result shows how your guesses went, not the answer.'),
    h('p', { class: 'hint' }, 'A new table arrives every day. ', reminderButton()));
}

function downloadReminder() {
  const ics = reminderIcs({ url: SITE_URL, startDate: addDays(today, 1), time: REMINDER_TIME });
  const link = h('a', {
    href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })),
    download: 'datafables-daily-reminder.ics',
  });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function reminderButton() {
  return h('button', { type: 'button', class: 'link-button', onclick: downloadReminder }, 'Add a daily 8:00 AM reminder to your calendar');
}

function helpContent() {
  return [
    h('p', {}, 'Each day brings one small table. One thing in it is wrong, or nothing is.'),
    h('ul', { class: 'how' },
      h('li', {}, 'Tap the cell where the problem is. Say whether it is that cell, its row or its column, and what kind of problem it is.'),
      h('li', {}, 'If nothing is wrong, press ', h('strong', {}, 'Data is clean'), '. Leaving good data alone is a skill too.'),
      h('li', {}, 'You get 4 guesses. Each one shows where you were (',
        locationMark('exact'), ' exact, ', locationMark('near'), ' same row or column, ', locationMark('miss'), ' miss) and whether the kind was right (',
        typeMark('right'), ').'),
      h('li', {}, h('strong', {}, 'Audit days:'), ' a cleaning script already changed the table. Find its one bad decision.'),
      h('li', {}, h('strong', {}, 'Rule days:'), " pick the validation rule that would have caught yesterday's problem.")),
    h('p', { class: 'purpose' }, PURPOSE),
  ];
}

function introCard() {
  if (hasSeenIntro()) return null;
  const card = h('section', { class: 'intro', 'aria-label': 'How to play' },
    h('h2', {}, 'How to play'),
    helpContent(),
    h('button', {
      type: 'button',
      class: 'secondary',
      onclick: () => {
        markIntroSeen();
        card.remove();
      },
    }, 'Got it'));
  return card;
}

function renderHelp() {
  pips.replaceChildren();
  show(
    h('div', { class: 'puzzle-head' }, h('h2', {}, 'How to play')),
    helpContent(),
    h('h3', { class: 'section' }, 'Make it a habit'),
    h('p', {}, 'Install DataFables to your home screen from your browser menu (Share → Add to Home Screen on iPhone) so it opens like an app.'),
    h('p', {}, reminderButton()),
    h('h3', { class: 'section' }, 'Your data'),
    h('p', {}, 'Streaks and stats stay on this device. Nothing is sent anywhere, and there is no account.'),
  );
}

function renderCoach() {
  const won = status() === 'won';
  const n = guesses.length;
  let verdict;
  if (puzzle.mode === 'audit') verdict = `The mistake: #${answer.correct + 1} (${describeDecision(puzzle.decisions[answer.correct])}).`;
  else if (puzzle.mode === 'rule') verdict = 'The rule that catches it is marked above.';
  else verdict = `The answer: ${typeLabel(answer.type)}${answer.targets.length ? ` at ${describeTargets(answer.targets)}` : ''}.`;
  return h('section', { class: 'coach', 'aria-live': 'polite' },
    h('h3', {}, won ? `Solved in ${n} of ${limit()}` : 'Out of guesses'),
    h('p', { class: 'verdict' }, verdict),
    h('p', {}, answer.explanation),
    puzzle.mode !== 'rule' && [
      h('p', { class: 'hint' }, answer.type === 'clean' ? 'The habit:' : 'The rule that would have caught it:'),
      h('div', { class: 'rule' }, answer.rule),
    ],
    h('p', { class: 'purpose' }, PURPOSE));
}

function render() {
  renderPips();
  recordIfDone();
  const playing = status() === 'playing';
  const body = puzzle.mode === 'audit' ? renderAudit(playing)
    : puzzle.mode === 'rule' ? renderRule(playing)
      : renderFind(playing);
  const banner = !scored && h('p', { class: 'practice-banner' },
    `Practice: this is the puzzle from ${prettyDate(date)}. It doesn't affect your streak.`);
  show(introCard(), banner, body, !playing && renderCoach(), !playing && renderShare());
}

function prettyDate(iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
}

// ---------- archive ----------

async function firstPuzzleDate() {
  try {
    const res = await fetch('puzzles/index.json', { cache: 'no-cache' });
    if (res.ok) return (await res.json()).first;
  } catch {
    // fall through
  }
  return addDays(today, -30);
}

async function pastDates() {
  const first = await firstPuzzleDate();
  const dates = [];
  for (let d = addDays(today, -1); dayNumber(d) >= dayNumber(first) && dates.length < ARCHIVE_DAYS; d = addDays(d, -1)) {
    dates.push(d);
  }
  return dates;
}

async function renderArchive() {
  pips.replaceChildren();
  const history = loadHistory();
  const dates = await pastDates();
  const statusOf = (d) => {
    const r = history[d];
    if (r) return r.solved ? { text: `Solved ${r.guesses}/${r.max}`, cls: 'won' } : { text: 'Missed', cls: 'lost' };
    if (loadGame(d)?.guesses?.length) return { text: 'In progress', cls: 'progress' };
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
        return h('li', {}, h('a', { href: `./?date=${d}` },
          h('span', {}, prettyDate(d)),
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
    if (history[d] || loadGame(d)?.guesses?.length) continue;
    try {
      const res = await fetch(`puzzles/${d}.json`);
      if (!res.ok) continue;
      const p = await res.json();
      p.mode ??= 'find';
      if (categoryOf(p, decodeAnswer(p.answer)) === category) {
        location.href = `./?date=${d}`;
        return;
      }
    } catch {
      // skip unreadable days
    }
  }
  button.textContent = 'No unplayed puzzle of that kind in the archive yet';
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
    ['Played', s.played], ['Win %', s.winRate], ['Streak', s.currentStreak], ['Best', s.maxStreak], ['Points', s.points],
  ];

  show(
    h('div', { class: 'puzzle-head' }, h('h2', {}, 'Stats'),
      h('p', {}, 'Daily puzzles count toward these totals. Practice games count toward skills only.')),
    h('div', { class: 'tiles' }, tiles.map(([label, value]) => h('div', { class: 'tile' },
      h('span', { class: 'tile-value' }, value), h('span', { class: 'tile-label' }, label)))),

    h('h3', { class: 'section' }, 'This week'),
    h('p', {}, `${week.solved} of ${week.played} daily puzzles solved${week.practice ? `, plus ${week.practice} practice` : ''}.`),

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
  saveGame(date, { guesses, scored });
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
  if (e.key === 'Escape' && !sheet.hidden) closeSheet();
});

async function startGame() {
  if (!puzzle) {
    try {
      const res = await fetch(`puzzles/${date}.json`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      puzzle = await res.json();
    } catch {
      show(h('p', { class: 'notice' }, `No puzzle is published for ${date} yet. Check back soon.`));
      return;
    }
    puzzle.mode ??= 'find';
    answer = decodeAnswer(puzzle.answer);
    const saved = loadGame(date);
    guesses = saved?.guesses ?? [];
    scored = saved?.scored ?? !isPractice;
  }
  render();
}

function route() {
  const view = { '#archive': 'archive', '#stats': 'stats', '#help': 'help' }[location.hash] ?? 'game';
  for (const link of document.querySelectorAll('.tabs a')) {
    const current = link.dataset.view === view && (view !== 'game' || !isPractice);
    if (current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (view === 'archive') renderArchive();
  else if (view === 'stats') renderStats();
  else if (view === 'help') renderHelp();
  else startGame();
}

window.addEventListener('hashchange', route);
route();

// The dev server regenerates puzzles on demand; a service worker there would only serve stale code.
const isDevHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !params.has('sw');
if ('serviceWorker' in navigator && !isDevHost) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
