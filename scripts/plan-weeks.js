#!/usr/bin/env node
// Prints the weekly ramp for the coming weeks: each day's level, find type and difficulty score.
//   node scripts/plan-weeks.js [--weeks 6] [--from YYYY-MM-DD]
// Uses DATAFABLES_SALT like the build; without it the types shown differ from the live ones.
import { parseArgs } from 'node:util';
import { decodePuzzleAnswer } from '../site/core/answer.js';
import { addDays, dayNumber, localToday } from '../site/core/dates.js';
import { typeLabel } from '../site/core/defect-types.js';
import { generateDay, puzzleNumber } from '../site/core/puzzle.js';
import { mondayOf } from '../site/core/ramp.js';
import { loadConfig } from './build.js';

const { values } = parseArgs({ options: { weeks: { type: 'string', default: '6' }, from: { type: 'string' } } });
const config = loadConfig();
const salt = process.env.DATAFABLES_SALT ?? '';
if (!config.rampFrom) throw new Error('config.rampFrom is not set');
const start = values.from ?? localToday();
let monday = mondayOf(dayNumber(start) < dayNumber(config.rampFrom) ? config.rampFrom : start);
for (let w = 0; w < Number(values.weeks); w++, monday = addDays(monday, 7)) {
  console.log(`\nWeek of ${monday}`);
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const file = generateDay(date, { salt, number: puzzleNumber(date, config.firstPuzzle), config });
    const type = decodePuzzleAnswer(file.tables[0]).type;
    console.log(`  ${date}  #${String(file.number).padEnd(4)} ${String(file.level).padEnd(9)} ${String(file.difficultyScore).padEnd(5)}  ${typeLabel(type)}`);
  }
}
