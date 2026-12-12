// Save data, schema v1 (docs/DESIGN.md §7), through cg.save/cg.load:
// SDK.data on CrazyGames, localStorage elsewhere. Unlocks are derived from
// best/stars, never stored, so they can't get out of sync.
import cg from '@cg';
import { MAX_LEVEL } from './ai/index.js';

export const SAVE_KEY = 'ttt-till-ai-loses.save';
export const SAVE_VERSION = 1;

const fresh = () => ({
  v: SAVE_VERSION,
  best: 0, // highest level won (biggest board = best + 1)
  next: 1, // level the Play/Continue button opens
  stars: '', // one char per level: '0'-'3', '-' = skipped, index = level - 1
  lossStreak: 0, // losses in a row on `next` (dynamic difficulty)
  attempt: 0, // finished attempts on `next` (for "first try")
  run: null, // { level, seed, moves: [[player, click], ...], undos, hints }
  cosmetics: { theme: 'paper', skin: 'classic' },
  daily: { last: null, streak: 0, best: 0, won: false },
  endless: { wins: 0 },
  seenIntros: [],
  settings: { music: 0.5, sfx: true, haptics: true, threatArrows: true, aimConfirm: 'auto' },
  stats: { games: 0, wins: 0, draws: 0, placed: 0, bombs: 0, playMs: 0 },
});

// migrations[v] turns a v-save into a (v+1)-save.
const migrations = {};

let data = null;

export function getSave() {
  if (data) return data;
  let s = cg.load(SAVE_KEY, null);
  if (!s || typeof s !== 'object' || !s.v) s = fresh();
  while (s.v < SAVE_VERSION && migrations[s.v]) s = migrations[s.v](s);
  const base = fresh();
  data = {
    ...base,
    ...s,
    cosmetics: { ...base.cosmetics, ...s.cosmetics },
    daily: { ...base.daily, ...s.daily },
    endless: { ...base.endless, ...s.endless },
    settings: { ...base.settings, ...s.settings },
    stats: { ...base.stats, ...s.stats },
    seenIntros: Array.isArray(s.seenIntros) ? s.seenIntros : [],
  };
  data.next = Math.max(1, Math.min(MAX_LEVEL, data.next | 0));
  return data;
}

export function persist() {
  cg.save(SAVE_KEY, data);
}

export function starsFor(level) {
  const c = getSave().stars[level - 1];
  return c && c !== '-' ? +c : 0;
}
export const isSkipped = (level) => getSave().stars[level - 1] === '-';

export function setStars(level, n) {
  const s = getSave();
  const arr = s.stars.padEnd(level, '0').split('');
  const old = arr[level - 1] === '-' ? 0 : +arr[level - 1];
  arr[level - 1] = String(Math.max(old, n));
  s.stars = arr.join('');
}
export function markSkipped(level) {
  const s = getSave();
  const arr = s.stars.padEnd(level, '0').split('');
  if (arr[level - 1] === '0') arr[level - 1] = '-';
  s.stars = arr.join('');
}

export function totalStars() {
  let t = 0;
  for (const c of getSave().stars) if (c >= '1' && c <= '3') t += +c;
  return t;
}

/** Highest level the player may open (beaten or skipped levels + the next one). */
export function maxOpenLevel() {
  const s = getSave();
  return Math.min(MAX_LEVEL, Math.max(s.next, s.best + 1, s.stars.length + 1));
}

export function resetSave() {
  data = fresh();
  persist();
}
