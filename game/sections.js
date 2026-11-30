// DataFables' own sections, given to FablesCore through its hooks: the first-visit cards, the
// extra Help sections (the rules) and the extra Stats
// sections (days played, this week). Skills come from FablesCore.
(function (DataFables) {
  'use strict';

const { h, locationMark, typeMark } = DataFables;

const PURPOSE = "You are building the instinct you will need to judge a machine's cleaning.";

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
    h('h2', {}, 'How to play'),
    h('p', {}, 'Each day brings three small tables, played in order. Each one is a small fable, ',
      'and the moral is the rule that would have saved it. Play all three to keep your streak.'),
    h('p', {}, 'The week climbs: Monday is the gentlest, each day adds rows and decoys (unusual values that are still valid), ',
      'from Thursday the problems hide better, and Sunday is a capstone that revisits one of the week’s problems at its hardest.'),
    h('ol', { class: 'how' },
      h('li', {}, h('strong', {}, 'a. Find:'), ' one thing in the table is wrong, or nothing is. Find it.'),
      h('li', {}, h('strong', {}, 'b. Audit:'), ' a cleaning script already changed a table. Find its one bad decision. 2 guesses.'),
      h('li', {}, h('strong', {}, 'c. Rule:'), ' back to table a. Pick the validation rule that would have caught its problem ',
        '(if it was clean, the one rule that leaves its good data alone). 2 guesses.')),
    h('h3', { class: 'section' }, 'Finding a problem (table a)'),
    findRules(),
    h('p', {}, h('strong', {}, 'Archive:'), ' past days are practice. They build skill but never change your streak.'),
    h('p', { class: 'purpose' }, PURPOSE),
  ];
}

function unlimitedHelp() {
  return [
    h('h2', {}, 'How Unlimited works'),
    h('p', {}, 'As many extra tables as you like, numbered U-1, U-2 and so on. ',
      'One thing in each table is wrong, or nothing is. Find it.'),
    findRules(),
    h('h3', { class: 'section' }, 'Runs and levels'),
    h('ul', { class: 'how' },
      h('li', {}, 'Solve tables in a row to build a run. A miss starts a new run.'),
      h('li', {}, 'Every three solves in a run raises the level, up to 5: bigger tables, subtler problems, and more decoys ',
        '(unusual values that are still valid).'),
      h('li', {}, 'Runs never touch your daily streak, but they count toward your skills on the Stats page.')),
    h('p', { class: 'purpose' }, PURPOSE),
  ];
}

// The first-visit cards, built fresh each time they are asked for.
const intro = () => ({ today: h('div', {}, dailyHelp()), unlimited: h('div', {}, unlimitedHelp()) });

// ---------- Help

const helpSections = () => [
  h('section', { class: 'fables-help' }, dailyHelp()),
  h('section', { class: 'fables-help' }, unlimitedHelp()),
];

// ---------- Stats

// `records` are FablesCore's (from the stats hook). A day counts once all three of its tables
// were finished on the day, solved or not, as for the streak.
function statsSections({ records, day }) {
  if (!records.length) return [];
  const Fables = window.Fables;
  const days = Fables.streakDays(records);
  const from = Fables.dayNumber(day) - 6;
  const inWeek = (date) => date && Fables.dayNumber(date) >= from && Fables.dayNumber(date) <= Fables.dayNumber(day);
  const week = records.filter((r) => inWeek(r.date));
  const onTime = week.filter((r) => r.track === 'daily' && r.onTime !== false);
  return [
    h('h2', {}, 'Daily sets'),
    h('div', { class: 'fables-tiles' },
      h('div', { class: 'fables-tile' }, h('span', { class: 'fables-tile-value' }, String(days.size)), h('span', { class: 'fables-tile-label' }, 'Days played'))),
    h('p', { class: 'fables-notice' },
      h('strong', {}, 'Your streak'), ' counts days you play all three tables of the daily set, solved or not.'),
    h('h2', {}, 'This week'),
    h('p', {}, `${[...days].filter(inWeek).length} of 7 daily sets completed. `,
      `${onTime.filter((r) => r.solved).length} of ${onTime.length} tables solved${week.length > onTime.length ? `, plus ${week.length - onTime.length} practice` : ''}.`),
  ];
}

Object.assign(DataFables, { PURPOSE, dailyHelp, unlimitedHelp, intro, helpSections, statsSections });
})(typeof module === 'object' && module.exports
  ? (require('./render.js'), (module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
