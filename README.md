# DataFables

A daily data-cleaning puzzle. Each day brings one small table: find the one thing that is wrong, or decide that nothing is. Short daily reps build the instinct needed to judge a machine's cleaning.

The full design is in [docs/SPEC.md](docs/SPEC.md).

## Puzzle types

| Day | What the player does |
| --- | --- |
| Find | Locate one defect (duplicate row, format inconsistency, sentinel value, out-of-range value, referential break) and name its type. 4 guesses. |
| Clean | Same table view, but nothing is wrong; the answer is "Data is clean". |
| Audit | A cleaning script changed the table; find its one wrong decision. 2 guesses. |
| Rule | Pick the validation rule that would have caught yesterday's defect. 2 guesses. |

Every 8-day cycle contains each type once, in a date-seeded order. This is a placeholder until a semester-aware schedule replaces `site/core/schedule.js`.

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

Puzzles that are already published must never change, because players have saved guesses and history against them. A generator change that would alter output is switched on by date in `datafables.config.json` (for example `columnWideFormatFrom`), and `test/fixtures/published-v1.json` fails the build if any earlier date's table or answer moves. When you add such a feature, set its start date after the day the change ships.

## Answers and graded use

The answer to each puzzle ships inside its file, lightly obfuscated (XOR with a key from the date and number, then base64). That only stops casual peeking: anyone who reads the code can decode it. Fine for a daily habit game; any graded classroom use would need answers checked on a server instead.

## Player data

Everything a player has is in their browser's local storage: history, in-progress games and settings. `site/core/migrate.js` upgrades stored data one schema version at a time at startup; every future storage change belongs there as one new step. It never renames or clears an existing key and keeps a backup copy before writing. Players can export and import their stats from the Help page.
