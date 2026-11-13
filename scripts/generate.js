#!/usr/bin/env node
// Usage: node scripts/generate.js [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out dir]
// Defaults to today only (UTC), written to ./puzzles. DATAFABLES_SALT, if set, is mixed into every seed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { addDays, dayNumber, isValidIsoDate } from '../site/core/dates.js';
import { generatePuzzle, puzzleNumber } from '../site/core/puzzle.js';
import { loadConfig } from './build.js';

const { values } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    out: { type: 'string', default: 'puzzles' },
  },
});

const today = new Date().toISOString().slice(0, 10);
const from = values.from ?? today;
const to = values.to ?? from;
for (const d of [from, to]) {
  if (!isValidIsoDate(d)) {
    console.error(`Invalid date: ${d}`);
    process.exit(1);
  }
}
if (dayNumber(to) < dayNumber(from)) {
  console.error('--to is before --from');
  process.exit(1);
}

const salt = process.env.DATAFABLES_SALT ?? '';
const config = loadConfig();
mkdirSync(values.out, { recursive: true });
let count = 0;
for (let d = from; dayNumber(d) <= dayNumber(to); d = addDays(d, 1)) {
  const puzzle = generatePuzzle(d, { salt, number: puzzleNumber(d, config.firstPuzzle), config });
  writeFileSync(join(values.out, `${d}.json`), `${JSON.stringify(puzzle, null, 2)}\n`);
  count++;
}
console.log(`Wrote ${count} puzzle(s) to ${values.out}/ (${from} to ${to})`);
