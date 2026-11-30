# DataFables — Daily Data-Cleaning Puzzle Spec

The original design for DataFables, kept as its design record. Where the game has since changed, the [README](../README.md) describes it as it is now. Every Fables game also follows the [Fables standards](https://collegeville.github.io/games/build/#standards).

## Purpose

A daily puzzle that builds the skill of certifying data quality: spotting defects, exercising judgment about ambiguous values, and auditing cleaning done by a machine. The goal is trust-building instinct through short, spaced, daily reps rather than a single large cleaning project.

## Core loop

1. Each day presents one small table (10–30 rows, 3–6 columns), generic domain (people, orders, readings).
2. The player has a limited number of guesses (e.g., 4) to identify the hidden issue by clicking a cell, a row, or a column, and choosing a defect type.
3. Feedback after each guess: correct / wrong location / wrong type, shown with distinct colors or icons for each outcome.
4. After solving or exhausting guesses, a short coach explanation: what the defect was, why it matters, and the rule that would have caught it.
5. A shareable result (a grid of colored squares summarizing the guesses, plus streak), no spoilers.

## Puzzle types (rotate through the week)

- Duplicate row
- Format inconsistency (dates, capitalization, units)
- Sentinel value (e.g., 999, -1) masquerading as data
- Out-of-range value
- Referential break (ID with no match)
- Decoy day: nothing is wrong; the correct answer is "this data is clean" — penalizes over-cleaning
- Audit day: raw and cleaned versions shown; find the one cleaning decision that was wrong
- Rule day: write or select the validation rule that would have caught yesterday's defect

## Scoring and difficulty

- Fewer guesses = higher score; subtle defects worth more.
- Streaks for consecutive solved days.
- Adaptive difficulty: track per-defect-type accuracy and bias generation toward weak spots.
- Weekly summary: which defect types the player catches reliably, which need work.

## Puzzle generation

- Generator produces a clean synthetic table, then injects exactly one defect (or none on decoy days) from a template library.
- Each puzzle stores: table, defect location, defect type, explanation, and catching rule.
- Optional: an LLM writes the coach explanation and proposes candidate rules; a deterministic generator handles the data and the answer key so the ground truth is never hallucinated.
- Seed by date so everyone gets the same puzzle each day.

## Minimal tech

- Static single-page web app (HTML/JS), no backend.
- Puzzles pre-generated into one committed puzzle bank, like every Fables game.
- Local storage for streaks and stats, on the player's device only. No shared leaderboards.

## Daily workflow and delivery

The website is the destination; reminders are just doors to it.

- One fixed URL that always shows today's puzzle. No per-day links, no login.
- The day rolls over at midnight in the player's local time. Everyone gets the same puzzle for a given date.
- One scored puzzle per day. Earlier puzzles are playable from an archive as practice and do not affect the streak.
- Reminders need no backend: the link can be posted wherever a course or team already meets, and the site offers a downloadable recurring calendar reminder (.ics) containing the link. No email or push notifications.
- First visit shows a short onboarding screen: how to play, and why the game exists (see the purpose line below).

## Honor system and cheating resistance

Design principle: playing must be cheaper than cheating. The game relies on design, not detection.

- Fast: a session fits in five minutes on a phone. Treat this as a hard requirement when choosing table size and guess count.
- Near-zero stakes: nothing in the app grades correctness. Fables games are for fun and for practice, not for grading.
- Explicit purpose: the onboarding screen and each coach explanation carry one plain line, along the lines of "You are building the instinct you will need to judge a machine's cleaning."
- The streak and personal stats are the reward. They live in local storage and belong to the player.
- Sharing is the player's choice: the share text (colored grid plus streak, no spoilers) is copied or sent from the phone's share sheet. Nothing is sent anywhere else.
- No login, no lockdown, no monitoring, no cheat detection in v1.
- The puzzles and their answers are open content in the game's public repo, so a determined player can read them. Accept this. The README carries a plain spoiler notice; do not build anything stronger.
- Do not expose future puzzles: a daily scheduled job (for example a GitHub Action) publishes that day's puzzle file, so tomorrow's is not on the site today.

## Build order for Claude Code

1. Generator: clean synthetic table, one injected defect or none, answer key, explanation, catching rule. Unit tests confirm each puzzle has exactly the defect its key claims.
2. Game UI for one defect type end to end: table, guess input, feedback, coach explanation.
3. Remaining defect types, then decoy day, audit day and rule day.
4. Streak, stats and share text in local storage; archive of past puzzles.
5. Onboarding screen and calendar reminder file.
6. Scheduled daily publish of the puzzle file.

## Acceptance criteria

- Opening the URL on a phone shows today's puzzle with no sign-in and no extra taps.
- A first-time player can finish a puzzle, including reading the explanation, in under five minutes.
- The same date gives the same puzzle on any device.
- Tomorrow's puzzle cannot be fetched from the site today.
- Streak and stats survive closing and reopening the app.
- The share text reveals nothing about the answer.
- Decoy days can be solved by answering that the data is clean.

## Stretch ideas

- Adversarial mode: players craft a dirty table to fool each other or the AI.
- Multi-defect "hard mode."
- Domain packs once the generic version works. (Added, November 2026: sensor data, survey data, health records, finance and lab experiments.)

## Open questions

- Guess interface: cell click vs. row/column highlight vs. free-text?
- How to make "nothing is wrong" feel like a satisfying answer rather than a trick?
- Right number of guesses and table size for a five-minute session?
