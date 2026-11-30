// Shared by the generator tests: the generator's settings, and a day's number (#1 is the first puzzle).
import { CONFIG } from '../../gen/config.js';
import { dayNumber } from '../../gen/dates.js';

export const config = CONFIG;
export const puzzleNumber = (date, first = CONFIG.firstPuzzle) => dayNumber(date) - dayNumber(first) + 1;
