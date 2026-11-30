#!/usr/bin/env node
// Builds the published site into dist/: node tools/build-site.js [YYYY-MM-DD]
// The work is FablesCore's (fables-core/build-site.js): only daily puzzles through today, in the
// game's time zone, are published, plus the game's files. The repo itself keeps the full bank.
// gen/ is published too: the browser makes Unlimited puzzles on demand.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

// FablesCore's build-site.js is a CommonJS file, and this package treats .js files as ES modules,
// so it is loaded the CommonJS way by hand: the shared file stays exactly as the core ships it.
function loadCommonJs(file) {
  const module = { exports: {} };
  const require = (name) => (name.startsWith('.') ? loadCommonJs(join(dirname(file), name)) : createRequire(file)(name));
  new Function('require', 'module', 'exports', '__dirname', readFileSync(file, 'utf8'))(require, module, module.exports, dirname(file));
  return module.exports;
}

const { siteBuilder } = loadCommonJs(join(ROOT, 'fables-core', 'build-site.js'));

export const builder = siteBuilder({
  root: ROOT,
  bank: 'DATAFABLES_BANK',
  files: ['index.html', 'game.js', 'game.css', 'manifest.webmanifest', 'sw.js', 'icons', 'fables-core', 'gen', 'game'],
});

if (process.argv[1] === import.meta.filename) {
  const r = builder.buildSite(process.argv[2]);
  console.log(`dist/ built for ${r.today}: ${r.daily} daily puzzles and ${r.repeats} repeats published; Unlimited is made on demand.`);
}
