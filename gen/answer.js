import { createRng } from './rng.js';

// Light obfuscation only: it stops casual peeking, not a determined player. Graded use needs server-side checking.
export const KEYED_ENCODING = 'xor1';

function toBase64(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

const fromBase64 = (encoded) => Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));

// Each table in a daily set gets its own key; single-table files (no slot) keep their original key.
function xorWithKey(bytes, date, number, slot) {
  const rng = createRng(`datafables-answer:${date}#${number}${slot ? `/${slot}` : ''}`);
  return bytes.map((b) => b ^ Math.floor(rng.next() * 256));
}

// Version 1 puzzle files: plain base64 of the JSON answer.
export function encodeAnswer(answer) {
  return toBase64(new TextEncoder().encode(JSON.stringify(answer)));
}

export function decodeAnswer(encoded) {
  return JSON.parse(new TextDecoder().decode(fromBase64(encoded)));
}

// Daily puzzles are keyed by date; Unlimited puzzles (no date) by their series name.
export function encodePuzzleAnswer(answer, { date, number, slot, series }) {
  return toBase64(xorWithKey(new TextEncoder().encode(JSON.stringify(answer)), series ?? date, number, slot));
}

export function decodePuzzleAnswer(puzzle) {
  // The puzzle bank stores answers in plain text (from 2026-11-30); generated tables still encode them.
  if (puzzle.answer && typeof puzzle.answer === 'object') return puzzle.answer;
  if (puzzle.answerEncoding !== KEYED_ENCODING) return decodeAnswer(puzzle.answer);
  const scope = puzzle.series ?? puzzle.date;
  return JSON.parse(new TextDecoder().decode(xorWithKey(fromBase64(puzzle.answer), scope, puzzle.number, puzzle.slot)));
}
