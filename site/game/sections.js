// DataFables' own sections, given to FablesCore through its hooks: the first-visit cards, the
// extra Help sections (rules, habit, class code, difficulty log, your data) and the extra Stats
// sections (points, this week, skills, practice your weakest). Same content as before the move.
import { addDays } from '../core/dates.js';
import { reminderIcs } from '../core/ics.js';
import { CATEGORY_LABELS, byCategory, strengths, summary, weekly } from '../core/stats.js';
import { SLOT_LETTERS, recordKey } from '../core/sets.js';
import { exportData, mergeData, parseImport } from '../core/transfer.js';
import {
  clearCalibration, loadCalibration, loadGame, loadHistory, loadSettings, readAll, saveSettings, writeAll,
} from '../store.js';
import { h, locationMark, typeMark } from './render.js';

export const PURPOSE = "You are building the instinct you will need to judge a machine's cleaning.";
const REMINDER_TIME = '08:00';

export function download(filename, text, type) {
  const link = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function reminderButton(siteUrl, today) {
  return h('button', {
    type: 'button',
    class: 'link-button',
    onclick: () => download('datafables-daily-reminder.ics', reminderIcs({ url: siteUrl, startDate: addDays(today, 1), time: REMINDER_TIME }), 'text/calendar'),
  }, 'Add a daily 8:00 AM reminder to your calendar');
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

export function dailyHelp() {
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

export function unlimitedHelp() {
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
      h('li', {}, 'Runs never touch your daily streak or points, but they count toward your skills on the Stats page.')),
    h('p', { class: 'purpose' }, PURPOSE),
  ];
}

// The first-visit cards, built fresh each time they are asked for.
export const intro = () => ({ today: h('div', {}, dailyHelp()), unlimited: h('div', {}, unlimitedHelp()) });

// ---------- Help

export function helpSections({ siteUrl, today, rerender }) {
  const settings = loadSettings();
  const importMessage = h('p', { class: 'hint', role: 'status' });
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'import-file',
    onchange: (e) => {
      const input = e.currentTarget;
      const file = input.files?.[0];
      if (!file) return;
      file.text().then((text) => {
        const merged = mergeData(readAll(), parseImport(text));
        if (!writeAll(merged)) throw new Error('This browser would not save the imported stats.');
        importMessage.textContent = `Imported. ${merged.added} day${merged.added === 1 ? '' : 's'} added, ${merged.upgraded} upgraded to solved.`;
      }).catch((err) => {
        importMessage.textContent = err.message;
      }).finally(() => {
        input.value = '';
      });
    },
  });
  const calibrationCount = Object.keys(loadCalibration()).length;
  return [
    h('section', { class: 'fables-help' }, dailyHelp()),
    h('section', { class: 'fables-help' }, unlimitedHelp()),
    h('section', { class: 'fables-help' },
      h('h2', {}, 'Make it a habit'),
      h('p', {}, 'Install DataFables to your home screen from your browser menu (Share → Add to Home Screen on iPhone) so it opens like an app.'),
      h('p', {}, reminderButton(siteUrl, today))),
    settings.classCode && h('section', { class: 'fables-help' },
      h('h2', {}, 'Class code'),
      h('p', {}, 'Class code: ', h('strong', {}, settings.classCode),
        '. Your results are tagged with it so you can export them for your instructor.'),
      h('button', {
        type: 'button',
        class: 'fables-button secondary',
        onclick: () => {
          saveSettings({ ...loadSettings(), classCode: null });
          rerender();
        },
      }, 'Clear class code')),
    h('section', { class: 'fables-help' },
      h('h2', {}, 'Difficulty log'),
      h('label', { class: 'toggle' },
        h('input', {
          type: 'checkbox',
          checked: settings.calibrate,
          onchange: (e) => {
            saveSettings({ ...loadSettings(), calibrate: e.currentTarget.checked });
            rerender();
          },
        }),
        ' Keep a private log of how many guesses each puzzle took'),
      h('p', { class: 'hint' }, 'It records each finished table with its size and difficulty settings, to help tune future puzzles. ',
        'It stays on this device and is never sent anywhere; download it only if you choose to share it.'),
      (settings.calibrate || calibrationCount > 0) && h('div', { class: 'share-buttons' },
        h('button', {
          type: 'button',
          class: 'fables-button secondary',
          onclick: () => download(`datafables-difficulty-log-${today}.json`, JSON.stringify({
            format: 'datafables-difficulty-log', exportedAt: new Date().toISOString(), tables: Object.values(loadCalibration()),
          }, null, 2), 'application/json'),
        }, `Download log (${calibrationCount})`),
        h('button', {
          type: 'button',
          class: 'fables-button secondary',
          onclick: () => {
            clearCalibration();
            rerender();
          },
        }, 'Clear log'))),
    h('section', { class: 'fables-help' },
      h('h2', {}, 'Your data'),
      h('p', {}, 'Streaks and stats stay on this device. Nothing is sent anywhere, and there is no account.'),
      h('p', {}, 'Export your stats to keep a backup or move to another device. Importing merges by date and never replaces a solved day with an unsolved one.'),
      h('div', { class: 'share-buttons' },
        h('button', {
          type: 'button',
          class: 'fables-button secondary',
          onclick: () => download(`datafables-stats-${today}.json`, JSON.stringify(exportData({ ...readAll(), settings: loadSettings() }), null, 2), 'application/json'),
        }, 'Export my stats'),
        h('label', { class: 'fables-button secondary button-label', for: 'import-file' }, 'Import stats'),
        fileInput),
      importMessage),
  ].filter(Boolean);
}

// ---------- Stats

const bar = (fraction, label) => {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return h('span', { class: 'bar-track', title: label, role: 'img', 'aria-label': label },
    pct > 0 && h('span', { class: 'bar-fill', style: `width: ${pct}%` }));
};

// Finds an unplayed archive table of the player's weakest kind and opens it as practice.
async function practiceWeakSpot(category, button, { provider, today }) {
  button.disabled = true;
  button.textContent = 'Finding a puzzle…';
  const history = loadHistory();
  const dates = (await provider.dates()).filter((d) => d < today).reverse().slice(0, 60);
  for (const d of dates) {
    const day = await provider.daily(d).catch(() => null);
    for (const part of day?.parts ?? (day ? [day] : [])) {
      const key = recordKey(d, part.slot);
      if (history[key] || loadGame(key)?.guesses?.length) continue;
      if (part.meta.category === category) {
        location.href = `./?archive=${d}${part.slot ? `&t=${SLOT_LETTERS[part.slot]}` : ''}`;
        return;
      }
    }
  }
  button.textContent = 'No unplayed puzzle of that kind in the archive yet';
}

export function statsSections({ today, provider }) {
  const records = Object.values(loadHistory());
  if (!records.length) return [];
  const s = summary(records, today);
  const week = weekly(records, today);
  const skills = byCategory(records);
  const { reliable, needsWork, weakest } = strengths(records);
  const names = (list) => list.map((c) => c.label).join(', ');
  const { classCode } = loadSettings();
  return [
    h('h2', {}, 'Points'),
    h('div', { class: 'fables-tiles' },
      h('div', { class: 'fables-tile' }, h('span', { class: 'fables-tile-value' }, String(s.points)), h('span', { class: 'fables-tile-label' }, 'Points')),
      h('div', { class: 'fables-tile' }, h('span', { class: 'fables-tile-value' }, String(s.setsCompleted)), h('span', { class: 'fables-tile-label' }, 'Days played'))),
    h('p', { class: 'fables-notice' },
      h('strong', {}, 'Your streak'), ' counts days you play all three tables of the daily set, solved or not. ',
      h('strong', {}, 'Points'), ' count solves: fewer guesses earn more.'),
    classCode && h('p', { class: 'class-code' }, 'Class code: ', h('strong', {}, classCode),
      '. It is saved with your results and included when you export your stats.'),
    h('h2', {}, 'This week'),
    h('p', {}, `${week.setsCompleted} of 7 daily sets completed. `,
      `${week.solved} of ${week.played} tables solved${week.practice ? `, plus ${week.practice} practice` : ''}.`),
    h('h2', {}, 'Skills'),
    reliable.length > 0 && h('p', {}, h('strong', {}, 'Catches reliably: '), names(reliable)),
    needsWork.length > 0 && h('p', {}, h('strong', {}, 'Needs work: '), names(needsWork)),
    h('table', { class: 'skills' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Kind'), h('th', { scope: 'col' }, 'Solved'), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Share solved')))),
      h('tbody', {}, skills.map((c) => h('tr', {},
        h('th', { scope: 'row' }, c.label),
        h('td', { class: 'num' }, `${c.solved}/${c.attempts}`),
        h('td', { class: 'bar-cell' }, bar(c.accuracy, `${Math.round(c.accuracy * 100)}% solved`)))))),
    weakest && weakest.accuracy < 1 && h('p', { class: 'actions' },
      h('span', { class: 'hint' }, `Weakest so far: ${CATEGORY_LABELS[weakest.category] ?? weakest.category}`),
      h('button', { type: 'button', class: 'fables-button secondary', onclick: (e) => practiceWeakSpot(weakest.category, e.currentTarget, { provider, today }) }, 'Practice it')),
  ].filter(Boolean);
}
