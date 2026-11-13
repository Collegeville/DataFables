# DataFables

A daily data-cleaning puzzle. Each day brings a small set of tables: find what is wrong (or decide that nothing is), audit a cleaning script, and pick the rule that would have caught the problem. Short daily reps build the instinct needed to judge a machine's cleaning.

The full design is in [docs/SPEC.md](docs/SPEC.md).

## Daily sets

From `dailySetFrom` in `datafables.config.json` (2026-12-01), each date publishes three tables played in order, labeled #47a, #47b, #47c:

| Table | What the player does |
| --- | --- |
| a. Find | Locate one defect (duplicate row, format inconsistency, sentinel value, out-of-range value, referential break) and name its type, or answer "Data is clean". 4 guesses. |
| b. Audit | A cleaning script changed a table; find its one wrong decision. 2 guesses. |
| c. Rule | Back to table a: pick the validation rule that would have caught its defect. If table a was clean, pick the one rule that would not flag any of its good data. 2 guesses. |

Each table unlocks when the previous one is finished. A day counts toward the streak when all three tables are played, solved or not; points count solves. Days from before daily sets keep the rule they had: a solved puzzle counts.

Table a's answer cycles through every defect type plus one clean table per six days, in a date-seeded order. This is a placeholder until a semester-aware schedule replaces `planSetForDate` in `site/core/schedule.js`.

Before `dailySetFrom`, each date has a single table (find, clean, audit or rule) on an 8-day cycle; those files never change.

## Unlimited

The Unlimited tab serves extra find tables on demand, numbered on their own sequence (U-1, U-2, …). The build pre-generates a pool of `unlimitedPoolSize` puzzles into `puzzles/unlimited/U-n.json`, plus an `index.json` grouping numbers by level, so `?u=312` always shows the same table and can be shared. The browser never generates puzzles; when a level runs low the page says so, and new puzzles arrive by raising `unlimitedPoolSize`.

A run is the number of Unlimited tables solved in a row. Every three solves raises the level (1 to 5): more rows, subtler defects, and more decoys, which are unusual but valid values that look suspicious. The player gets the lowest-numbered unplayed puzzle at their level. Runs are kept apart from the daily game: they never change the streak or points, but they count toward skill stats. `test/fixtures/unlimited-v1.json` pins a sample of the pool so stored puzzles never change.

An instructor can share a link with `?class=CODE`. The code is stored on the player's device, tagged onto their results, shown on Stats and included in exported stats. Players clear it on the Help page. Nothing is sent to a server.

## Development

Requires Node 20 or later. There are no dependencies.

```sh
npm test        # generator, grading, stats, share text, calendar file, build
npm run dev     # http://localhost:8080 (puzzles generated on demand)
```

Add `?date=YYYY-MM-DD` to the URL to play another day. The service worker is not registered on localhost unless you add `?sw=1`.

## Layout

- `site/`: the static app. `site/core/` holds pure ES modules: some run in the browser (`answer`, `dates`, `defect-types`, `grade`, `ics`, `stats`), the rest are the generator and are never shipped.
- `scripts/build.js`: builds `dist/` with the browser modules, static assets, and puzzle files from `firstPuzzle` through today.
- `scripts/serve.js`: dev server.
- `scripts/make-icons.js`: regenerates `site/icons/`.
- `datafables.config.json`: launch date and the course time zone that decides when a day's puzzle goes live.

## Publishing

`.github/workflows/publish.yml` runs just after midnight US Central every day, on every push to `main`, and on demand. It tests, builds and deploys to GitHub Pages. Only puzzles through today (in the configured time zone) are published, so tomorrow's puzzle cannot be fetched from the site.

One-time setup:

1. In the repository settings under **Pages**, set the source to **GitHub Actions**.
2. Under **Secrets and variables > Actions**, add a `DATAFABLES_SALT` secret with a long random value. It is mixed into every puzzle seed so the generator code alone cannot reproduce future puzzles.

Set the salt before launch and never change it afterwards: changing it changes every puzzle, past ones included, and breaks players' archives and history.

## Puzzle numbers and published puzzles

Each puzzle file carries an integer `number` (DataFables #1 is 2026-11-12), and `puzzles/index.json` maps numbers to dates so `?n=47` works. The app never computes numbers from dates.

Puzzles that are already published must never change, because players have saved guesses and history against them. A generator change that would alter output is switched on by date in `datafables.config.json` (for example `columnWideFormatFrom` and `dailySetFrom`), and `test/fixtures/published-v1.json` fails the build if any earlier date's table or answer moves. When you add such a feature, set its start date after the day the change ships.

## Answers and graded use

The answer to each puzzle ships inside its file, lightly obfuscated (XOR with a key from the date and number, then base64). That only stops casual peeking: anyone who reads the code can decode it. Fine for a daily habit game; any graded classroom use would need answers checked on a server instead.

## Player data

Everything a player has is in their browser's local storage: history, in-progress games and settings. `site/core/migrate.js` upgrades stored data one schema version at a time at startup; every future storage change belongs there as one new step. It never renames or clears an existing key and keeps a backup copy before writing. Players can export and import their stats from the Help page.
