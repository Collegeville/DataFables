# DataFables

A daily data-cleaning puzzle. Each day brings a small set of tables: find what is wrong (or decide that nothing is), audit a cleaning script, and pick the rule that would have caught the problem. Short daily reps build the instinct needed to judge a machine's cleaning.

The full design is in [docs/SPEC.md](docs/SPEC.md).

> **Spoiler warning:** this repo holds the answers to every puzzle, including ones that haven't been published yet. If you'd like to play fair, [play DataFables](https://collegeville.github.io/DataFables/) and leave the puzzle files alone until you've played.

## Daily sets

Each date has three tables played in order, labeled #47a, #47b, #47c:

| Table | What the player does |
| --- | --- |
| a. Find | Locate one defect (duplicate row, format inconsistency, sentinel value, out-of-range value, referential break) and name its type, or answer "Data is clean". 4 guesses. |
| b. Audit | A cleaning script changed a table; find its one wrong decision. 2 guesses. |
| c. Rule | Back to table a: pick the validation rule that would have caught its defect. If table a was clean, pick the one rule that would not flag any of its good data. 2 guesses. |

Each table unlocks when the previous one is finished. A day counts toward the streak when all three tables are played, solved or not.

From Monday 2026-11-30 the **weekly ramp** applies (generator version 3, `gen/ramp.js`):

- Monday to Saturday climb from level 1 to 6: each level adds two rows and one decoy (an unusual but valid value), and from Thursday the defect is its subtler version. Sunday is a capstone at the hardest settings.
- Each week's Monday to Saturday holds every defect type once and one clean table, in a seeded shuffle, so the weekday never gives the answer away. The capstone revisits one of the week's defect types (never Saturday's); capstones rotate so each type gets its turn.
- Every day stores its `level`, `capstone`, and a `difficulty` score computed from its three tables (`difficultyInputs`), with the find table weighted most (0.6, audit and rule 0.2 each). The score climbs every day from Monday to Saturday by construction, and FablesCore checks it.

The difficulty log (Help) records guesses per table with these settings, to tune the scores against real play later.

## The puzzle bank

Like every Fables game, DataFables keeps its daily puzzles in one committed bank, `puzzles/bank.js`, built by `tools/build-bank.js`:

- **2026-11-12 to 2026-11-30** are exactly as they were published and played. Until then each day was made at publish time with a secret value mixed into its seed, so those days can't be made again from the code; `tools/freeze-live.js` copied them from the live site once, into `puzzles/past.json`, and the bank keeps them unchanged.
- **From 2026-12-01 through 2027-12-05**, one set a day comes from the generator in `gen/`. Every table is checked against the game's own rules before it is kept (below).
- Running `npm run bank` again keeps every day whose date has come exactly as it is (the dates are the record of what was played) and makes later days again. `Fables.versionPuzzles` raises the version of any day whose content changed, and a player partway through it starts it fresh.
- To add more days, raise `LAST_DAY` in `tools/build-bank.js` and run `npm run bank`. `test/bank.test.js` checks that rebuilding the bank changes nothing.

Answers are stored in plain text, as in every Fables game. IDs follow the family's form: day #47 is `df-d-0047`, its tables `df-d-0047a`, `df-d-0047b` and `df-d-0047c`.

## Unlimited

The Unlimited tab serves extra find tables, made on demand in the browser by the same generator (`gen/bank.js`, and `makeUnlimited` in `gen/puzzle.js`), numbered on their own sequence (U-1, U-2, …) without end. U-n is always the same table, so `?p=df-u-312` can be shared. Levels rotate 1 to 5. Within a level, each run of six holds every defect type and one clean table, and the data topic rotates through the general domains and each wave of domain packs in turn.

Unlimited offers FablesCore's two ways to play. **Run**, DataFables' default: a run is the number of Unlimited tables solved in a row, and every three solves raises the level (1 to 5): more rows, subtler defects, and more decoys, which are unusual but valid values that look suspicious. **Pick**: choose a level, or a random mix. The player gets the lowest-numbered unplayed table at the level. Runs are kept apart from the daily game: they never change the streak, but they count toward Skills.

Until 2026-11-30 Unlimited was a fixed pool of 3000 pre-made tables. Those are no longer served. Their results still count toward a player's runs and skills, under retired IDs (`df-u1-312`), so they never mix with the new tables of the same number (`game/legacy.js`).

## FablesCore

DataFables runs on [FablesCore](https://github.com/Collegeville/FablesCore), the shared framework for the Fables games. The core draws the page (tabs, the a, b, c steps, feedback, sharing, the streak, Stats with Skills, the Archive, Unlimited's Run and Pick, the problem-report link on every puzzle, and Help's daily reminder, Your data and difficulty log); DataFables supplies its puzzles, its table screens, its first-visit cards and rules, and its own Stats sections (days played and this week). `conceptOf` names each table's kind for Skills (the defect type, or audit or rule), and `logDetails` adds each table's settings to the difficulty log. The core's copy lives in `fables-core` (see its `VERSION`). The **Update FablesCore** workflow checks weekly for a new release and opens a pull request with it. One-time setup: **Settings > Actions > General > Workflow permissions**, tick **Allow GitHub Actions to create and approve pull requests**.

Saved data lives in FablesCore's storage (`fables:datafables:*`), like every game's. Until 2026-12-01 DataFables kept its own (`datafables:*`); the first visit after that moves it into the core's once (`game/legacy.js`): results, puzzles in progress, settings, the intro cards, the difficulty log and the Run or Pick choice. The old keys are left as they were. `test/legacy.test.js` checks that the move keeps every streak, run and total. Stats files exported before the move still import through Help's Your data.

Old links still work: `?p=df-47` and `?p=df-47b` open that day (now `df-d-0047`), `?u=312` opens Unlimited U-312, and `?n=47` or `?date=YYYY-MM-DD` for a past day opens it from the Archive as practice.

DataFables used a service worker for offline play until 2026-11-30. `sw.js` now replaces it, clears its caches and unregisters itself; keep it published for a few months.

## Development

Requires Node 20 or later. There are no dependencies.

```sh
npm test        # generator, bank, grading, stats, share text, calendar file, site build
npm run bank    # rebuild puzzles/bank.js
```

To see it working, open `index.html` from Finder (in GitHub Desktop, **Repository > Show in Finder**), as with every Fables game. The repo holds the full bank: add `?date=YYYY-MM-DD` to the address to see any day, or `?archive=YYYY-MM-DD` to play a past day as practice.

## Layout

- `index.html`, `game.js`, `game.css`: the page. `game.js` starts FablesCore with the bank and the Unlimited generator.
- `game/`: DataFables' pieces for the core: `render.js` (the tables and sheets), `sections.js` (the rules in Help, and Days played and This week in Stats), `legacy.js` (the one-time move from DataFables' own storage).
- `gen/`: the generator and the puzzle rules, as plain scripts that run in the browser and in Node, like every game's: each adds its functions to one shared object, `DataFables`, and in Node first loads the files it uses. `index.html` loads them in order. `bank.js` turns generated tables into bank puzzles and makes Unlimited ones; `config.js` holds the dates each generator change and domain pack took effect.
- `puzzles/bank.js`: the bank. `puzzles/past.json`: the days published before the bank.
- `tools/build-bank.js`, `tools/build-site.js` (FablesCore's site builder, which publishes daily puzzles only through today), `tools/freeze-live.js` (used once).
- `icon.json`: the icon, in the family style (a small table with one flagged cell). To redraw it, run `node tools/make-icon.js ../DataFables/icon.json` from FablesCore; it writes every size into `icons/`, plus `alt.txt`.

## Publishing

`.github/workflows/publish.yml` runs just after midnight US Central every day, on every push to `main`, and on demand. It runs the tests, builds `dist/` with `tools/build-site.js`, and deploys to GitHub Pages. Only daily puzzles through today are published to the site. One-time setup: in **Settings > Pages**, set the source to **GitHub Actions**.

## Generator quality controls

**Generator versions.** Every table records `generatorVersion` and `seed`. Version 1 made everything published before Phase 4; version 2 started on launch day; version 3 (the weekly ramp) on 2026-11-30. Version 2 and later:

- keep ages and hire dates consistent and spread order customers evenly, so tables don't contain things a careful player could defensibly flag;
- reject any table with a near-defect (`gen/checks.js`: a dominant customer or name, rows that match on everything but the ID, someone hired before 16) and make it again with the next seed (`…#1`, `…#2`);
- cycle audit mistakes through all four in four-day blocks, and domains in shuffled blocks;
- rotate five phrasings of each explanation and moral, so a type's text repeats only after five appearances.

**Domain packs.** `gen/packs.js` adds fifteen domains in five packs beside the general one (employees, orders, readings):

| Pack | Tables |
| --- | --- |
| Sensor data | Air quality log, sensor network, pump monitor |
| Survey data | Survey responses, survey panel, time-use diary |
| Health records | Clinic visits, medication orders, blood tests |
| Finance | Expense claims, chart of accounts, card payments |
| Lab experiments | Titration runs, sample register, culture plates |

Packs arrive in waves, listed as `packWaves` in `gen/config.js`. From 2026-11-30, find and audit tables rotate through all the domains in shuffled blocks. Each pack has a table with linked IDs. Placeholder codes and out-of-range values are kept apart, and every out-of-range value is impossible in itself (a negative amount, 101%, hour 25), so no player has to know where a plausible range ends.

**Difficulty knobs.** Each table records `knobs`: rows, columns, defect subtlety (easy / hard / column) and decoys. Unlimited levels set them. Players can turn on FablesCore's private difficulty log in Help; it keeps tries per table with its knobs on their device, and they can download it to share. Nothing is uploaded. Entries logged before the log moved into the core are kept.

**Quality gate.** Every table in the bank, and every Unlimited table, passes the game's own validation rules (`checkTable`) and is free of near-defects, or the generator makes it again (`test/bank.test.js` checks the whole bank and a sample of Unlimited): a find table must trigger exactly its claimed defect (a clean one, nothing); an audit table must have exactly one bad decision under an independent judge; a rule table must have exactly one option that catches the defect (or, after a clean table, exactly one that stays quiet).

## Player data

Everything a player has is in their browser's local storage, in FablesCore's store: results, puzzles in progress and settings. Nothing is sent anywhere. Players can download their results and import them on another device from Help (FablesCore's Your data).

## License

Code is under the [MIT License](LICENSE). Documents, written content, images, audio, and video are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see [LICENSE-CONTENT](LICENSE-CONTENT). © 2026 Michael A. Heroux.

## Image policy

No photos or likenesses of any real person, living or dead, appear in this repo or on anything built from it. All images are created together with Claude, so Michael A. Heroux owns them and they are licensed CC BY 4.0. The only exception is Michael himself: his standard professional portrait and an occasional informal photo. Any other exception needs Michael's explicit approval for that specific case. Future contributors, including AI coding sessions, must follow this policy.
