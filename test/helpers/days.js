'use strict';
// Shared by the generator tests: the generator's settings, and a day's number (#1 is the first puzzle).
const { CONFIG } = require('../../gen/config.js');
const { dayNumber } = require('../../gen/dates.js');

const config = CONFIG;
const puzzleNumber = (date, first = CONFIG.firstPuzzle) => dayNumber(date) - dayNumber(first) + 1;

module.exports = { config, puzzleNumber };
