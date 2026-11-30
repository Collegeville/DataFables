// The generator's settings: when each generator change and domain pack took effect. They only
// matter for making puzzles, so past days in puzzles/bank.js never depend on them.
(function (DataFables) {
  'use strict';

const CONFIG = {
  firstPuzzle: '2026-11-12',
  timeZone: 'America/Chicago',
  columnWideFormatFrom: '2026-11-12',
  dailySetFrom: '2026-11-12',
  generatorV2From: '2026-11-12',
  packWaves: [
    { packs: ['sensor', 'survey'], dailyFrom: '2026-11-30' },
    { packs: ['health', 'finance', 'lab'], dailyFrom: '2026-11-30' },
  ],
  // The Monday the weekly ramp (generator version 3) started.
  rampFrom: '2026-11-30',
};

Object.assign(DataFables, { CONFIG });
})(typeof module === 'object' && module.exports
  ? ((module.exports = globalThis.DataFables ??= {}))
  : (globalThis.DataFables ??= {}));
