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
