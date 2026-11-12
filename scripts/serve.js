#!/usr/bin/env node
// Dev server: serves site/ and generates /puzzles/<date>.json on demand.
// Production serves pre-generated files only; this shortcut is for local development.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { addDays, isValidIsoDate } from '../site/core/dates.js';
import { generatePuzzle } from '../site/core/puzzle.js';

const ROOT = resolve(import.meta.dirname, '../site');
const PORT = Number(process.env.PORT ?? 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ics': 'text/calendar; charset=utf-8',
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/puzzles/index.json') {
    res.writeHead(200, { 'content-type': TYPES['.json'] });
    res.end(JSON.stringify({ first: addDays(new Date().toISOString().slice(0, 10), -45) }));
    return;
  }
  const puzzleMatch = /^\/puzzles\/(\d{4}-\d{2}-\d{2})\.json$/.exec(pathname);
  if (puzzleMatch && isValidIsoDate(puzzleMatch[1])) {
    res.writeHead(200, { 'content-type': TYPES['.json'] });
    res.end(JSON.stringify(generatePuzzle(puzzleMatch[1], { salt: process.env.DATAFABLES_SALT ?? '' })));
    return;
  }
  const file = normalize(join(ROOT, pathname.endsWith('/') ? `${pathname}index.html` : pathname));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, () => console.log(`DataFables dev server: http://localhost:${PORT}/`));
