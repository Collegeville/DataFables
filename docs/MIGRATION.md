# Moving DataFables onto FablesCore

**Done, and kept for the record.** This plan was carried out from 2026-11-23. On 2026-11-30 DataFables moved further, to a committed puzzle bank and Unlimited made on demand like the other Fables games, and its class codes were removed, so the parts below about the provider, puzzle files, the Unlimited pool and class codes no longer describe the code. The [README](../README.md) describes the game as it is now.

**Decided by Mike, 2026-11-23:** rebuild DataFables on the full FablesCore shell (`Fables.start`), so it looks and works like the rest of the family, rather than borrowing a few core pieces. Players' streaks and saved progress must come through untouched.

This plan lists everything DataFables does today, where each piece lives after the move, the decisions that shape it, and the order of work. Nothing changes for players until the last phase is merged.

## What DataFables does today, and where it goes

| Today | After the move | Core work needed |
| --- | --- | --- |
| Page header, tabs (Today, Unlimited, Archive, Stats, Help), About dialog | Core shell: header with icon, tabs, standard footer (replaces About) | Archive tab (below) |
| Daily set of three tables (a. Find 4 guesses, b. Audit 2, c. Rule 2), each unlocking after the last, with a/b/c steps | Core **multi-part days**: a daily puzzle with `parts`, each part with its own guess limit | **0.3.0 slice 1** |
| Find table: tap a cell, bottom sheet to choose cell/row/column and defect type; "Data is clean" | DataFables' `render` (game code, unchanged behavior) | None |
| Per-guess marks: location (exact, near, miss) and type (right, close, wrong) | Kept in the game's guess history; each guess also maps to a share mark: exact + right type = 🟩, partly right = 🟨, otherwise 🟥 | None |
| Result banner, scroll to it, focus, solve chime | Core feedback: calm "Not yet, N guesses left" on each miss, then the solved/missed moment | None |
| Coach panel: verdict, explanation, purpose line, moral, "Was this puzzle fair?" link | Core result: explanation and moral; the verdict and purpose line come from the game; the fairness link becomes the core's report link with DataFables' issue template | Report-link query parameters (small) |
| Share: text lines per table, Copy, Share… | Core share: one emoji row per table, the header line, Copy, Share…, Save picture | **0.3.0 slice 1** (rows per part) |
| Streak: a day counts when all three tables are played, solved or not | Same rule; core 0.2.0 already counts played days, and slice 1 adds "all parts played" | **0.3.0 slice 1** |
| Points (fewer guesses earn more), win %, guess distribution, this week, skills by defect kind, "practice your weakest" | Core Stats plus a game stats section for points, this week and skills | Stats section hook |
| Archive: last 60 days, status per day, played as practice (never touches the streak) | Core **Archive** tab, off unless a game turns it on | Archive tab |
| Unlimited: 1,000 pre-built tables, runs, level rises every three solves, resumes an unfinished puzzle, `?u=312` links | Core Unlimited with a **run-based level** option and lazy loading of puzzle files | Unlimited progression hook, async loading |
| Puzzles fetched one file per day (`puzzles/YYYY-MM-DD.json`) and per Unlimited number, published only through today | Same files; core asks the game for a day's puzzle instead of holding one big bank | Async puzzle provider |
| Class codes (`?class=CODE`), tagging every record, shown on Stats, cleared on Help | Core Help section hook plus a record-tagging hook | Hooks |
| Difficulty log (opt-in), stats export and import, calendar reminder, home-screen install tip, sound setting | Game Help sections through the hook; sound uses the core setting | Help section hook |
| First-visit "How to play" cards for Today and Unlimited | Core intro card, shown once per tab | Intro hook |
| Storage: `datafables:*` keys, schema version, migrations with backups | **Unchanged.** DataFables plugs its own storage into the core (see Decision 1) | **0.3.0 slice 1** (store adapter) |
| Service worker: hashed shell cache, puzzle cache, update notice | Kept as is; the core files join the precached shell, and the build's hash changes so every player gets a fresh cache | None |
| Generator, build, daily publish Action, reproduce check, salt | Kept. The build adds an `id` to every table (Decision 2) | Build change |

## Decisions

1. **Storage stays where it is.** The core takes a *store adapter*, and DataFables supplies one that reads and writes its existing `datafables:*` keys and records. No data is copied or converted, so no streak can be lost in a conversion. (The alternative, converting to the core's `fables:datafables:*` layout, would need a migration with backups and has more ways to go wrong.)
2. **Puzzle IDs are added to the data.** The spec requires a permanent ID on every puzzle. The build writes `df-47a`, `df-47b`, `df-47c` for daily tables and `df-u-312` for Unlimited into each file. They look like the numbers players already see, but they are stored, not worked out, and the reproduce check pins them like any other field. Already-published days get their IDs when the next build republishes them; the reproduce check is told this one field may be added.
3. **The look becomes the family look,** in DataFables' own teal, with its table and sheet styles kept for the puzzle itself.
4. **No feature is dropped.** Everything in the table above survives, through core features where they are useful to other games (multi-part days, Archive, run-based levels, async puzzles) and through hooks where they are DataFables' own (points, skills, class codes, the difficulty log, export and import, the reminder).
5. **The weekly ramp is not part of this move.** It needs the generator to make sets at a requested difficulty, which is its own later phase, as the spec says.

## Order of work

Each step is its own branch and pull request, reviewed before the next.

1. **FablesCore 0.3.0, slice 1:** multi-part days, a guess limit per puzzle, the all-parts streak rule, share rows per part, and the store adapter. *Done.*
2. **FablesCore 0.3.0, slice 2:** async puzzle provider, Archive tab, run-based Unlimited levels, and the Help, Stats, intro and record-tagging hooks. Release 0.3.0. *Done.*
3. **DataFables build:** add IDs to every table file; teach the reproduce check about the added field. *Done:* `site/core/ids.js`, stamped by the generator, pinned by the reproduce check once published. The app does not use them yet, so publishing this step changes nothing players see.
4. **DataFables on the core:** replace the page shell in `site/app.js` with `Fables.start`, keeping the puzzle rendering, sheets, generator and storage. Vendor the core at `site/fables-core` with the update workflow. *Done:* `site/game/` (provider, store adapter, render, sections), the service worker precaches the core, and the build checks every precached file exists. Needed FablesCore 0.3.1 (daily stats leave out archive practice; a readable practice-banner link).
5. **Safety checks before merging:** every existing test still passes; a test that loads stored data saved by today's DataFables (from the fixtures) and confirms the same streak, points and history appear; the service worker serves the new shell; browser checks at phone and desktop width in both themes. *Done on the branch:* 193 tests pass, including `test/records.test.js` (same streaks, best streak, runs and totals as the old app); a browser run with saved data from the old app played a full day, kept the streak going, saved records in the old format with the class code, and showed the same Archive, Stats and Unlimited run; old `?u=`, `?n=`, `?date=` and `?class=` links work; no accessibility violations at phone width in either theme.
6. **Generator phase:** sets at a requested difficulty, then the Monday-to-Saturday ramp with a Sunday capstone. *Done:* generator version 3 (`site/core/ramp.js`) from `rampFrom` 2026-11-30 (first planned for 2026-12-07), the first Monday after every pinned published set; days before it are unchanged (tested). Needed FablesCore 0.4.0 (a ramp that starts on a date). Scores are structural for now; tuning against real guesses waits for player data from the difficulty log.

## Risks and how they are covered

- **Lost streaks or history:** avoided by Decision 1, and checked by the stored-data test in step 5.
- **A player mid-way through a set when the update lands:** saved games keep their keys, so the set resumes where it was.
- **Old cached app after the update:** the shell cache name is a hash of the app files, so the new version installs a fresh cache and shows the existing "New version available" notice.
- **Published puzzles changing:** the reproduce check still compares every live puzzle, field by field, apart from the new `id`.
