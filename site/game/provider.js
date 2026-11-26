// FablesCore's puzzle provider for DataFables: fetches the published files one day (or one
// Unlimited number) at a time, exactly as before, and hands them to the core in its shape.
import { decodePuzzleAnswer } from '../core/answer.js';
import { addDays, dayNumber } from '../core/dates.js';
import { maxGuesses } from '../core/grade.js';
import { dayId, unlimitedId } from '../core/ids.js';
import { SET_SLOTS, SLOT_LABELS } from '../core/sets.js';
import { MAX_TIER, LOW_POOL } from '../core/unlimited.js';

// Single-table files are version 1 or 2; daily-set files are version 3.
export const SUPPORTED_PUZZLE_VERSION = 3;

export const categoryOf = (mode, answer) => (mode === 'find' ? answer.type : mode);

// What the store adapter needs to know about a puzzle to save it the way DataFables always has.
const metaOf = (t, answer) => ({
  mode: t.mode, category: categoryOf(t.mode, answer), difficulty: t.difficulty, date: t.date ?? null, number: t.number,
  slot: t.slot ?? null, series: t.series ?? null, tier: t.tier ?? null, generatorVersion: t.generatorVersion ?? 1, reissue: t.reissue ?? 0, puzzleVersion: t.puzzleVersion ?? 1,
  knobs: t.knobs ?? null, answer,
});

// One published table as a core puzzle: its own guess limit, the decoded answer kept for grading,
// and the explanation and moral the core shows when it's done.
export function toCorePuzzle(table) {
  const t = { ...table, mode: table.mode ?? 'find' };
  const answer = decodePuzzleAnswer(t);
  return {
    ...t,
    label: t.slot ? SLOT_LABELS[t.slot] : undefined,
    maxAttempts: maxGuesses(t.mode),
    explanation: answer.explanation,
    moral: answer.rule,
    answer: t.answer, // still encoded; the decoded copy is kept out of sight below
    meta: metaOf(t, answer),
  };
}

// A published day file as a core daily puzzle: a set becomes a multi-part day.
export function toCoreDay(file) {
  if (file.kind === 'set') {
    const parts = file.tables.map((t) => toCorePuzzle({ ...t, date: file.date, number: file.number }));
    return {
      id: file.id ?? dayId(file.number), serial: file.number, date: file.date,
      // Days from the weekly ramp carry a score computed from their three tables, and Sundays a
      // capstone flag; earlier days fall back to the average of the tables' settings.
      difficulty: file.difficultyScore ?? parts.reduce((sum, p) => sum + (p.difficulty ?? 0), 0) / parts.length,
      capstone: !!file.capstone,
      puzzleVersion: file.puzzleVersion ?? 1,
      parts: parts.map((p) => ({ ...p, id: p.id ?? `${dayId(file.number)}${{ find: 'a', audit: 'b', rule: 'c' }[p.slot]}` })),
    };
  }
  const p = toCorePuzzle(file);
  return { ...p, id: file.id ?? dayId(file.number), serial: file.number, date: file.date, difficulty: file.difficulty ?? 2 };
}

export function toCoreUnlimited(file) {
  const p = toCorePuzzle(file);
  return { ...p, id: file.id ?? unlimitedId(file.number), serial: file.number, level: file.tier, concept: 'find', difficulty: file.difficulty ?? file.tier };
}

// Next unplayed Unlimited number at a level, falling back to the nearest level that still has
// some (as DataFables always did). `index` is puzzles/unlimited/index.json: the numbers of each
// level, and `waves`, the first number of each wave of domain packs. The general puzzles and each
// wave are offered in turn, so a player meets them all from the start.
export function pickAtLevel(index, played, want) {
  const starts = [1, ...(index?.waves ?? (index?.packsFrom ? [index.packsFrom] : []))];
  const groupOf = (n) => starts.findLastIndex((s) => n >= s);
  const unplayed = (tier) => {
    const left = (index?.tiers?.[tier] ?? []).filter((n) => !played.has(n));
    const all = index?.tiers?.[tier] ?? [];
    // Whichever group has been played least at this level comes next; the earlier one on a tie.
    const seen = starts.map((_, g) => all.filter((n) => groupOf(n) === g && played.has(n)).length);
    return [...left].sort((a, b) => seen[groupOf(a)] - seen[groupOf(b)] || groupOf(a) - groupOf(b) || a - b);
  };
  const order = [want];
  for (let d = 1; d < MAX_TIER; d++) order.push(want - d, want + d);
  for (const tier of order.filter((t) => t >= 1 && t <= MAX_TIER)) {
    const left = unplayed(tier);
    if (!left.length) continue;
    let notice = null;
    if (tier !== want) notice = `Level ${want} is used up for now, so this one is level ${tier}. More arrive with the next update.`;
    else if (left.length - 1 <= LOW_POOL) notice = `Only ${left.length - 1} more new puzzles at this level. More arrive with the next update.`;
    return { number: left[0], notice };
  }
  return null;
}

export class NeedsUpdate extends Error {}

export function createProvider({ fetchJson }) {
  const known = new Map(); // puzzle ID -> meta, for the store adapter
  const remember = (puzzle) => {
    for (const p of puzzle.parts ?? [puzzle]) known.set(p.id, p.meta);
    return puzzle;
  };
  let indexPromise = null;
  let unlimitedIndexPromise = null;
  const index = () => (indexPromise ??= fetchJson('puzzles/index.json'));
  const unlimitedIndex = () => (unlimitedIndexPromise ??= fetchJson('puzzles/unlimited/index.json'));
  const days = new Map();

  async function daily(date) {
    if (!days.has(date)) {
      days.set(date, fetchJson(`puzzles/${date}.json`).then((file) => {
        if (!file) return null;
        if ((file.version ?? 1) > SUPPORTED_PUZZLE_VERSION) throw new NeedsUpdate('newer puzzle format');
        return remember(toCoreDay(file));
      }));
    }
    return days.get(date);
  }

  async function unlimitedNumber(n) {
    const file = await fetchJson(`puzzles/unlimited/U-${n}.json`);
    return file ? remember(toCoreUnlimited(file)) : null;
  }

  return {
    known: (id) => known.get(id) ?? null,
    index,
    daily,
    async byId(id) {
      const u = /^df-u-(\d+)$/.exec(id);
      if (u) {
        const puzzle = await unlimitedNumber(Number(u[1]));
        return puzzle && { puzzle, track: 'unlimited' };
      }
      const d = /^df-(\d+)([abc])?$/.exec(id);
      if (!d) return null;
      const date = (await index())?.numbers?.[Number(d[1])];
      const day = date && (await daily(date));
      if (!day) return null;
      const part = d[2] && day.parts ? day.parts.findIndex((p) => p.id === id) : undefined;
      return { puzzle: day, track: 'daily', ...(part !== undefined && part >= 0 && { part }) };
    },
    async dates() {
      const idx = await index();
      if (!idx?.first || !idx?.last) return [];
      const out = [];
      for (let d = idx.first; dayNumber(d) <= dayNumber(idx.last); d = addDays(d, 1)) out.push(d);
      return out;
    },
    async unlimited({ level, avoid }) {
      const played = new Set([...avoid].map((id) => Number(/^df-u-(\d+)$/.exec(id)?.[1])).filter(Boolean));
      const pick = pickAtLevel(await unlimitedIndex(), played, level ?? 1);
      if (!pick) return null;
      const puzzle = await unlimitedNumber(pick.number);
      return puzzle && { puzzle, notice: pick.notice };
    },
  };
}

export { SET_SLOTS };
