#!/usr/bin/env node
// One-time tool, run on 2026-11-30 when DataFables moved to a committed puzzle bank like the other
// Fables games. Until then each day was generated at publish time with a secret value mixed into
// the seeds, so past days can't be made again from the code. This copies every published day from
// the live site into puzzles/past.json exactly as it was played (answers decoded, IDs in the common
// form). tools/build-bank.js keeps those days unchanged forever.
// Usage: node tools/freeze-live.js [site URL]
'use strict';
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { toBankDay } = require('../gen/bank.js');

const SITE = process.argv[2] ?? 'https://collegeville.github.io/DataFables/';
const ROOT = join(__dirname, '..');

const get = async (path) => {
  const res = await fetch(new URL(path, SITE));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

(async () => {
  const index = await get('puzzles/index.json');
  const days = [];
  for (const [number, date] of Object.entries(index.numbers).sort((a, b) => a[0] - b[0])) {
    const file = await get(`puzzles/${date}.json`);
    if (file.number !== Number(number) || file.date !== date) throw new Error(`${date}: index and file disagree`);
    days.push(toBankDay(file));
  }
  writeFileSync(join(ROOT, 'puzzles', 'past.json'), `${JSON.stringify({ frozen: new Date().toISOString(), from: SITE, daily: days }, null, 1)}\n`);
  console.log(`Froze ${days.length} published days, ${days[0].date} to ${days.at(-1).date}, into puzzles/past.json`);
})();
