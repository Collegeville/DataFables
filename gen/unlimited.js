// Unlimited mode: numbered puzzles (U-1, U-2, …) played as a run of consecutive solves.
// Runs never touch the daily streak or points; results feed skill stats like practice does.

export const isUnlimitedRecord = (r) => r.series === 'unlimited';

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
