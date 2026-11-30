#!/usr/bin/env node
// Builds the published site into dist/: node tools/build-site.js [YYYY-MM-DD]
// The work is FablesCore's (fables-core/build-site.js): only daily puzzles through today, in the
// game's time zone, are published, plus the game's files. The repo itself keeps the full bank.
// gen/ is published too: the browser makes Unlimited puzzles on demand.
'use strict';
const { join } = require('node:path');
const { siteBuilder } = require('../fables-core/build-site.js');

const builder = siteBuilder({
  root: join(__dirname, '..'),
  bank: 'DATAFABLES_BANK',
  files: ['index.html', 'game.js', 'game.css', 'sw.js', 'icons', 'fables-core', 'gen', 'game'],
});

module.exports = { builder };

if (require.main === module) {
  const r = builder.buildSite(process.argv[2]);
  console.log(`dist/ built for ${r.today}: ${r.daily} daily puzzles and ${r.repeats} repeats published; Unlimited is made on demand.`);
}
