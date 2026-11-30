// Unlimited mode: stored, numbered puzzles (U-1, U-2, …) played as a run of consecutive solves.
// Runs never touch the daily streak or points; results feed skill stats like practice does.

export const MAX_TIER = 5;
export const LOW_POOL = 10;

export const unlimitedKey = (number) => `U-${number}`;
export const isUnlimitedRecord = (r) => r.series === 'unlimited';

// The level a run has earned: one level up for every three consecutive solves.
export const tierForRun = (run) => Math.min(MAX_TIER, 1 + Math.floor(run / 3));

// Unlimited records in the order they were played.
function played(records) {
  return records.filter(isUnlimitedRecord).sort((a, b) => (a.playedAt ?? '').localeCompare(b.playedAt ?? ''));
}

export function runs(records) {
  const list = played(records);
  let best = 0;
  let current = 0;
  for (const r of list) {
    current = r.solved ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best, played: list.length, solved: list.filter((r) => r.solved).length };
}

// Next unplayed puzzle at the run's level, falling back to the nearest level that still has some.
// `index` is puzzles/unlimited/index.json: { count, tiers: { 1: [numbers], … } }.
export function pickNext(index, playedNumbers, run) {
  const want = tierForRun(run);
  const unplayed = (tier) => (index?.tiers?.[tier] ?? []).filter((n) => !playedNumbers.has(n));
  const order = [want];
  for (let d = 1; d < MAX_TIER; d++) order.push(want - d, want + d);
  for (const tier of order.filter((t) => t >= 1 && t <= MAX_TIER)) {
    const left = unplayed(tier);
    if (left.length) {
      return { number: left[0], tier, wantedTier: want, remaining: left.length - 1, low: tier !== want || left.length <= LOW_POOL };
    }
  }
  return { number: null, tier: want, wantedTier: want, remaining: 0, low: true };
}
