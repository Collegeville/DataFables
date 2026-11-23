import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { browserModules, build, todayIn } from '../scripts/build.js';

const config = JSON.parse(readFileSync(new URL('../datafables.config.json', import.meta.url), 'utf8'));

describe('build', () => {
  const out = mkdtempSync(join(tmpdir(), 'datafables-build-'));
  after(() => rmSync(out, { recursive: true, force: true }));
  const result = build({ outDir: out, today: '2026-11-20' });

  it('ships no generator code to the browser', () => {
    const shipped = readdirSync(join(out, 'core'));
    for (const file of ['puzzle.js', 'domains.js', 'defects.js', 'schedule.js', 'audit.js', 'rules.js', 'ruleday.js', 'detectors.js', 'checks.js', 'phrasing.js']) {
      assert.ok(!shipped.includes(file), `${file} must not ship`);
    }
    assert.ok(browserModules().every((m) => existsSync(join(out, m))));
  });

  it("publishes puzzles through today and never tomorrow's", () => {
    const files = readdirSync(join(out, 'puzzles')).filter((f) => f.endsWith('.json'));
    assert.ok(files.includes(`${config.firstPuzzle}.json`));
    assert.ok(files.includes('2026-11-20.json'));
    assert.ok(!files.includes('2026-11-21.json'));
    assert.equal(result.puzzles, files.length - 1);
    const index = JSON.parse(readFileSync(join(out, 'puzzles/index.json'), 'utf8'));
    assert.equal(index.first, config.firstPuzzle);
    assert.equal(index.last, '2026-11-20');
  });

  it('numbers every puzzle from 1 and maps numbers to dates', () => {
    const { numbers } = JSON.parse(readFileSync(join(out, 'puzzles/index.json'), 'utf8'));
    assert.equal(numbers[1], config.firstPuzzle);
    for (const [n, date] of Object.entries(numbers)) {
      const p = JSON.parse(readFileSync(join(out, `puzzles/${date}.json`), 'utf8'));
      assert.equal(p.number, Number(n), date);
      assert.equal(p.version, p.kind === 'set' ? 3 : 2);
    }
    assert.equal(numbers[9], '2026-11-20');
  });

  it('publishes the whole Unlimited pool with an index by level', () => {
    const dir = join(out, 'puzzles/unlimited');
    const files = readdirSync(dir).filter((f) => /^U-\d+\.json$/.test(f));
    assert.equal(files.length, config.unlimitedPoolSize);
    const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
    assert.equal(index.count, config.unlimitedPoolSize);
    const p = JSON.parse(readFileSync(join(dir, 'U-312.json'), 'utf8'));
    assert.equal(p.number, 312);
    assert.equal(p.series, 'unlimited');
  });

  it('stamps the service worker with a shell version', () => {
    const sw = readFileSync(join(out, 'sw.js'), 'utf8');
    assert.ok(!sw.includes('__BUILD_VERSION__'));
    assert.ok(sw.includes(result.version));
  });

  it('stamps the page\'s scripts and styles with the release, so an older service worker fetches them fresh', () => {
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    const sw = readFileSync(join(out, 'sw.js'), 'utf8');
    const version = /const VERSION = '([0-9a-f]+)'/.exec(sw)[1];
    for (const file of ['app.js', 'styles.css', 'fables-core/fables.js', 'fables-core/fables.css']) {
      assert.ok(page.includes(`${file}?v=${version}`), file);
    }
    assert.match(sw, /caches\.match\(request, \{ ignoreSearch: true \}\)/, 'the new worker must ignore the stamp when using its cache');
  });

  it('includes the PWA assets', () => {
    for (const f of ['index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg']) {
      assert.ok(existsSync(join(out, f)), f);
    }
  });
});

describe('course time zone', () => {
  it('rolls over at local midnight in the configured zone', () => {
    // 05:30 UTC on Nov 13 is 23:30 Nov 12 in Chicago (CST, UTC-6).
    assert.equal(todayIn('America/Chicago', new Date(Date.UTC(2026, 10, 13, 5, 30))), '2026-11-12');
    assert.equal(todayIn('America/Chicago', new Date(Date.UTC(2026, 10, 13, 6, 30))), '2026-11-13');
  });
});
