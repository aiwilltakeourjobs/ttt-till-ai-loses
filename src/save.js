// Save data, schema v2 (docs/DESIGN.md §7), through cg.save/cg.load:
// SDK.data on CrazyGames, localStorage elsewhere. Unlocks are derived from
// best/stars, never stored, so they can't get out of sync.
// The schema itself (fresh / migrate / sanitize) lives in save-schema.js, with no SDK import,
// so the tests can run it in Node.
import cg from '@cg';
import { MAX_LEVEL } from './ai/index.js';
import { SAVE_VERSION, fresh, migrate, sanitize } from './save-schema.js';

export { SAVE_VERSION };
export const SAVE_KEY = 'ttt-till-ai-loses.save';

let data = null;

export function getSave() {
  if (data) return data;
  data = migrate(cg.load(SAVE_KEY, null));
  return data;
}

/** For tests: run a raw value through the same checks getSave() uses. */
export const sanitizeSave = (raw) => sanitize(raw && typeof raw === 'object' ? raw : fresh());

let frozen = false;
/** Dev-only capture modes: play with the save in memory and never write it back. */
export const freezeSave = () => (frozen = true);

export function persist() {
  if (frozen) return;
  cg.save(SAVE_KEY, data);
}

export function starsFor(level) {
  const c = getSave().stars[level - 1];
  return c && c !== '-' ? +c : 0;
}
export const isSkipped = (level) => getSave().stars[level - 1] === '-';
/** Won this board with the opponent on Hard (worth one bonus star). */
/** "Show my winning moves" for a board: the 'auto' default is on for boards 1-2 and on Easy. */
export function myThreatsOn(level, mode) {
  const v = getSave().settings.myThreats;
  return v === 'auto' ? level <= 2 || mode === 'easy' : !!v;
}

export const wonOnHard = (level) => getSave().hard[level - 1] === '1';
export const hardWins = () => getSave().hard.split('').filter((c) => c === '1').length;

export function setStars(level, n) {
  const s = getSave();
  const arr = s.stars.padEnd(level, '0').split('');
  const old = arr[level - 1] === '-' ? 0 : +arr[level - 1];
  arr[level - 1] = String(Math.max(old, n));
  s.stars = arr.join('');
}
/** Returns true the first time this board is won on Hard (the bonus star is new). */
export function setHardWin(level) {
  const s = getSave();
  const arr = s.hard.padEnd(level, '0').split('');
  const first = arr[level - 1] !== '1';
  arr[level - 1] = '1';
  s.hard = arr.join('');
  return first;
}
export function markSkipped(level) {
  const s = getSave();
  const arr = s.stars.padEnd(level, '0').split('');
  if (arr[level - 1] === '0') arr[level - 1] = '-';
  s.stars = arr.join('');
}

/** Board stars plus one bonus star for every board won on Hard. */
export function totalStars() {
  let t = 0;
  for (const c of getSave().stars) if (c >= '1' && c <= '3') t += +c;
  return t + hardWins();
}
export const MAX_STARS = MAX_LEVEL * 4;

/** Highest level the player may open (beaten or skipped levels + the next one). */
export function maxOpenLevel() {
  const s = getSave();
  return Math.min(MAX_LEVEL, Math.max(s.next, s.best + 1, s.stars.length + 1));
}

export function resetSave() {
  data = fresh();
  persist();
}
