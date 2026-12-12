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
  run: null, // { level, gen, seed, moves: [[player, click], ...], undos, hints }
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

const isInt = (v) => Number.isInteger(v);
const intIn = (v, lo, hi, dflt) => (isInt(v) && v >= lo && v <= hi ? v : dflt);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const THEME_KEYS = /^[a-z]{2,16}$/;

/** A saved board in progress, or null when anything about it is off. */
function cleanRun(r) {
  if (!r || typeof r !== 'object') return null;
  if (!intIn(r.level, 1, MAX_LEVEL, 0) || !Array.isArray(r.moves) || r.moves.length > 20000) return null;
  for (const m of r.moves) {
    if (!Array.isArray(m) || m.length !== 2 || ![1, 2, 3].includes(m[0]) || !isInt(m[1]) || m[1] < 0 || m[1] >= 10000) return null;
  }
  // gen: generator version the run was played on; Game drops runs from another one
  return { level: r.level, gen: isInt(r.gen) ? r.gen : 0, seed: 1, moves: r.moves, undos: intIn(r.undos, 0, 1e6, 0), hints: intIn(r.hints, 0, 1e6, 0) };
}

/** Field-by-field check: anything of the wrong type falls back to its default. */
function sanitize(s) {
  const base = fresh();
  const out = { ...s }; // unknown keys from a newer version are kept, not dropped
  // a save written by a newer build: read what we understand, never downgrade its version
  out.v = isInt(s.v) && s.v > SAVE_VERSION ? s.v : SAVE_VERSION;
  out.best = intIn(s.best, 0, MAX_LEVEL, 0);
  out.stars = typeof s.stars === 'string' && /^[0-3-]*$/.test(s.stars) ? s.stars.slice(0, MAX_LEVEL) : '';
  out.next = intIn(s.next, 1, MAX_LEVEL, Math.min(MAX_LEVEL, out.best + 1));
  out.lossStreak = intIn(s.lossStreak, 0, 1e6, 0);
  out.attempt = intIn(s.attempt, 0, 1e6, 0);
  out.run = cleanRun(s.run);
  const c = obj(s.cosmetics);
  out.cosmetics = {
    theme: typeof c.theme === 'string' && THEME_KEYS.test(c.theme) ? c.theme : base.cosmetics.theme,
    skin: typeof c.skin === 'string' && THEME_KEYS.test(c.skin) ? c.skin : base.cosmetics.skin,
  };
  out.daily = { ...base.daily, ...obj(s.daily) };
  out.endless = { wins: intIn(obj(s.endless).wins, 0, 1e9, 0) };
  out.seenIntros = Array.isArray(s.seenIntros) ? s.seenIntros.filter((k) => typeof k === 'string') : [];
  const st = obj(s.settings);
  out.settings = {
    music: typeof st.music === 'number' && st.music >= 0 && st.music <= 1 ? st.music : base.settings.music,
    sfx: typeof st.sfx === 'boolean' ? st.sfx : base.settings.sfx,
    haptics: typeof st.haptics === 'boolean' ? st.haptics : base.settings.haptics,
    threatArrows: typeof st.threatArrows === 'boolean' ? st.threatArrows : base.settings.threatArrows,
    aimConfirm: ['auto', 'always', 'off'].includes(st.aimConfirm) ? st.aimConfirm : base.settings.aimConfirm,
  };
  const ss = obj(s.stats);
  out.stats = {};
  for (const k of Object.keys(base.stats)) out.stats[k] = intIn(ss[k], 0, Number.MAX_SAFE_INTEGER, 0);
  return out;
}

export function getSave() {
  if (data) return data;
  let s = cg.load(SAVE_KEY, null);
  if (!s || typeof s !== 'object' || Array.isArray(s) || !isInt(s.v) || s.v < 1) s = fresh();
  while (s.v < SAVE_VERSION && migrations[s.v]) s = migrations[s.v](s);
  data = sanitize(s);
  return data;
}

/** For tests: run a raw value through the same checks getSave() uses. */
export const sanitizeSave = (raw) => sanitize(raw && typeof raw === 'object' ? raw : fresh());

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
