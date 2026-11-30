# DataFables

A daily data-cleaning puzzle. Each day brings a small set of tables: find what is wrong (or decide that nothing is), audit a cleaning script, and pick the rule that would have caught the problem. Short daily reps build the instinct needed to judge a machine's cleaning.

The full design is in [docs/SPEC.md](docs/SPEC.md).

> **Spoiler warning:** this repo holds the code that makes and checks every puzzle, and the answers to puzzles already published. Future puzzles depend on a secret value kept outside the repo, so they can't be read here. If you'd like to play fair, [play DataFables](https://collegeville.github.io/DataFables/) first and browse here afterward.

## Daily sets

From `dailySetFrom` in `datafables.config.json` (launch day, 2026-11-12), each date publishes three tables played in order, labeled #47a, #47b, #47c:

| Table | What the player does |
| --- | --- |
| a. Find | Locate one defect (duplicate row, format inconsistency, sentinel value, out-of-range value, referential break) and name its type, or answer "Data is clean". 4 guesses. |
| b. Audit | A cleaning script changed a table; find its one wrong decision. 2 guesses. |
| c. Rule | Back to table a: pick the validation rule that would have caught its defect. If table a was clean, pick the one rule that would not flag any of its good data. 2 guesses. |

Each table unlocks when the previous one is finished. A day counts toward the streak when all three tables are played, solved or not; points count solves.

#1 and #2 were first published as single tables and reissued as daily sets on 2026-11-13 (`dailyV1RetiredThrough`), so sets apply from launch. A player's old single-table result for those days still counts toward their streak until they play that day's set; after that only the set counts (`currentRecords` in `site/core/stats.js`), so nothing is counted twice. `test/fixtures/published-v1.json` keeps the retired single tables; `published-v2.json` pins the live sets.

Until `rampFrom` in `datafables.config.json` (Monday 2026-11-30), table a's answer cycles through every defect type plus one clean table per six days, in a date-seeded order. From then on the **weekly ramp** (generator version 3, `site/core/ramp.js`) takes over:

- Monday to Saturday climb from level 1 to 6: each level adds two rows and one decoy (an unusual but valid value), and from Thursday the defect is its subtler version. Sunday is a capstone at the hardest settings.
- Each week's Monday to Saturday holds every defect type once and one clean table, in a seeded shuffle, so the weekday never gives the answer away. The capstone revisits one of the week's defect types (never Saturday's); capstones rotate so each type gets its turn.
- Every set stores its `level`, `capstone`, and a `difficultyScore` computed from its three tables (`difficultyInputs`), with the find table weighted most (0.6, audit and rule 0.2 each). The score climbs every day from Monday to Saturday by construction, and FablesCore checks it.
- Domains, audit mistakes and wording keep their version 2 rotations; each find type's wording advances once per appearance, continuing straight on from before the ramp.
- `node scripts/plan-weeks.js --weeks 6` prints the coming weeks: level, score and find type per day (with `DATAFABLES_SALT` set, the live types).

The difficulty log (Help) records guesses per table with these settings, to tune the scores against real play later.

## Unlimited

The Unlimited tab serves extra find tables on demand, numbered on their own sequence (U-1, U-2, …). The build pre-generates a pool of `unlimitedPoolSize` puzzles into `puzzles/unlimited/U-n.json`, plus an `index.json` grouping numbers by level, so `?u=312` always shows the same table and can be shared. The browser never generates puzzles; when a level runs low the page says so, and new puzzles arrive by raising `unlimitedPoolSize`.

A run is the number of Unlimited tables solved in a row. Every three solves raises the level (1 to 5): more rows, subtler defects, and more decoys, which are unusual but valid values that look suspicious. The player gets the lowest-numbered unplayed puzzle at their level. Runs are kept apart from the daily game: they never change the streak or points, but they count toward skill stats. `test/fixtures/unlimited-v2.json` pins a sample of the pool so stored puzzles never change.

An instructor can share a link with `?class=CODE`. The code is stored on the player's device, tagged onto their results, shown on Stats and included in exported stats. Players clear it on the Help page. Nothing is sent to a server.

## FablesCore

DataFables runs on [FablesCore](https://github.com/Collegeville/FablesCore), the shared framework for the Fables games. The core draws the page (tabs, the a, b, c steps, feedback, sharing, the streak, Stats, Archive and Unlimited runs); DataFables supplies its puzzles, its table screens and its own Stats and Help sections. The core's copy lives in `site/fables-core` (see its `VERSION`). The **Update FablesCore** workflow checks weekly for a new release and opens a pull request with it. One-time setup: **Settings > Actions > General > Workflow permissions**, tick **Allow GitHub Actions to create and approve pull requests**.

Saved data did not move: the core reads and writes DataFables' existing storage through `site/game/records.js`, so streaks, points, history and saved games carry over. `test/records.test.js` checks that the core sees exactly the same streaks, runs and totals as before. See [docs/MIGRATION.md](docs/MIGRATION.md).

Old links still work: `?u=312` opens that Unlimited puzzle, and `?n=47` or `?date=YYYY-MM-DD` for a past day opens it from the Archive as practice. Shared links now look like `?p=df-47` (a day) or `?p=df-u-312`.

## Development

Requires Node 20 or later. There are no dependencies.

```sh
npm test        # generator, grading, stats, share text, calendar file, build
npm run dev     # http://localhost:8080 (puzzles generated on demand)
```

Add `?archive=YYYY-MM-DD` to play a past day as practice, or `?date=YYYY-MM-DD` with a future date to preview it (the dev server generates a week ahead). The service worker is not registered on localhost unless you add `?sw=1`.

## Layout

- `site/`: the static app. `site/app.js` starts FablesCore; `site/game/` connects DataFables to it (`provider.js` loads puzzle files, `records.js` is the storage adapter, `render.js` draws the tables and sheets, `sections.js` adds DataFables' Stats and Help sections). `site/core/` holds pure ES modules: some run in the browser (`answer`, `dates`, `defect-types`, `grade`, `ics`, `ids`, `stats`, `transfer`, `unlimited`), the rest are the generator and are never shipped.
- `scripts/build.js`: builds `dist/` with the browser modules, static assets, and puzzle files from `firstPuzzle` through today.
- `scripts/serve.js`: dev server.
- `scripts/reproduce.js`: rebuilds published puzzles and diffs them against the site (see below).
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

## Generator quality controls

**Generator versions.** Every puzzle file records `generatorVersion` and `seed`. Version 1 produced everything published before Phase 4 and is frozen. Version 2 starts at `generatorV2From` for daily puzzles (launch day, after the reissue) and `unlimitedV2From` for Unlimited (U-1; the pool was then 1000). U-1 to U-500 were first published with version 1 on 2026-11-12 and reissued with version 2 a day later, before many people had played them, to remove impossible hire ages; `unlimitedV1RetiredThrough` records that one-time break. `test/fixtures/unlimited-v1.json` keeps the retired tables. A player who had one of them half played starts it fresh (saved Unlimited games now record their generator version); finished results are kept as they were. Version 2:

- keeps ages and hire dates consistent and spreads order customers evenly, so tables no longer contain things a careful player could defensibly flag;
- rejects any table with a near-defect (`site/core/checks.js`: a dominant customer or name, rows that match on everything but the ID, someone hired before 16) and regenerates it with the next seed (`…#1`, `…#2`);
- cycles find-table and audit domains through all three in shuffled three-day blocks (until domain packs, below), and audit mistakes through all four in four-day blocks (the find answer already cycled through every type plus clean every six days);
- rotates five phrasings of each explanation and moral, advancing once per cycle, so a type's text repeats only after five appearances (about four weeks).

**Domain packs.** `site/core/packs.js` adds fifteen domains in five packs beside the general one (employees, orders, readings):

| Pack | Tables |
| --- | --- |
| Sensor data | Air quality log, sensor network, pump monitor |
| Survey data | Survey responses, survey panel, time-use diary |
| Health records | Clinic visits, medication orders, blood tests |
| Finance | Expense claims, chart of accounts, card payments |
| Lab experiments | Titration runs, sample register, culture plates |

Packs arrive in waves, listed as `packWaves` in `datafables.config.json`: the packs, the Monday they join daily puzzles (`dailyFrom`), and the first Unlimited number that uses them (`unlimitedFrom`). From 2026-11-30, find and audit tables rotate through all the domains in shuffled blocks, as many days as there are domains. In Unlimited, the general puzzles and each wave are offered in turn. A wave never changes what was published before it, or an earlier wave's Unlimited puzzles (`test/packs.test.js`), and the weekly climb, find types and audit mistakes of every day stay as planned. To add packs, add a new wave; never add to one that is published.

Each pack has a table with linked IDs. Placeholder codes and out-of-range values are kept apart, and every out-of-range value is impossible in itself (a negative amount, 101%, hour 25), so no player has to know where a plausible range ends. U-1001 to U-2000 were first published on 2026-11-25 with some values that were only unusual, and reissued the same day (`unlimitedReissues`); a half-played one starts fresh, finished results are kept, and the live check compares only copies of the same issue.

**Difficulty knobs.** Each table records `knobs`: rows, columns, defect subtlety (easy / hard / column) and decoys. Unlimited levels set them (version 2 also drops a column at levels 1–2). Players can turn on a private difficulty log on the Help page; it keeps guess counts per table with its knobs on their device, and they can download it to share. Nothing is uploaded.

**Quality gate.** `scripts/build.js` checks every table it publishes with the game's own validation rules (`checkTable`): a find table must trigger exactly its claimed defect (a clean one, nothing); an audit table must have exactly one bad decision under an independent judge; a rule table must have exactly one option that catches the defect (or, after a clean table, exactly one that stays quiet). Version 2 tables must also be free of near-defects. Any rejection fails the build, so CI never publishes it. Nothing live uses version 1 any more; the build still reports any version 1 near-defects it would publish.

**Reproducing a puzzle.** With the production salt in `DATAFABLES_SALT`:

```sh
node scripts/reproduce.js --number 47 --slot b            # rebuild and print #47b, with its answer
node scripts/reproduce.js --u 312 --against https://collegeville.github.io/DataFables/
node scripts/reproduce.js --check-live https://collegeville.github.io/DataFables/ --sample 15
```

The publish workflow runs the `--check-live` form before every deploy: it rebuilds a sample of daily and Unlimited puzzles that are already live and fails if the new code would change any of them. A live copy of a retired version 1 table (`dailyV1RetiredThrough`, `unlimitedV1RetiredThrough`) is reported and replaced rather than failing. Puzzle-fairness reports carry the puzzle number, which is all `reproduce.js` needs.

## Answers and graded use

The answer to each puzzle ships inside its file, lightly obfuscated (XOR with a key from the date and number, then base64). That only stops casual peeking: anyone who reads the code can decode it. Fine for a daily habit game; any graded classroom use would need answers checked on a server instead.

## Player data

Everything a player has is in their browser's local storage: history, in-progress games and settings. `site/core/migrate.js` upgrades stored data one schema version at a time at startup; every future storage change belongs there as one new step. It never renames or clears an existing key and keeps a backup copy before writing. Players can export and import their stats from the Help page.

## License

Code is under the [MIT License](LICENSE). Documents, written content, images, audio, and video are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see [LICENSE-CONTENT](LICENSE-CONTENT). © 2026 Michael A. Heroux.

## Image policy

No photos or likenesses of any real person, living or dead, appear in this repo or on anything built from it. All images are created together with Claude, so Michael A. Heroux owns them and they are licensed CC BY 4.0. The only exception is Michael himself: his standard professional portrait and an occasional informal photo. Any other exception needs Michael's explicit approval for that specific case. Future contributors, including AI coding sessions, must follow this policy.
