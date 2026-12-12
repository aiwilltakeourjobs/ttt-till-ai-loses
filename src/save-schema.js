// Save schema (docs/DESIGN.md §7): the fresh save, migrations between versions and a
// field-by-field check. No SDK import, so tools/ai/test.mjs can run it in Node.
import { MAX_LEVEL } from './ai/levels.js';

export const SAVE_VERSION = 3;
export const MODES = ['easy', 'medium', 'hard'];

export const fresh = () => ({
  v: SAVE_VERSION,
  best: 0, // highest level won (biggest board = best + 1)
  next: 1, // level the Play/Continue button opens
  stars: '', // one char per level: '0'-'3', '-' = skipped, index = level - 1
  hard: '', // one char per level: '1' = won with the opponent on Hard (a bonus star + badge)
  mode: 'medium', // opponent: easy | medium | hard (applies from the next board)
  lossStreak: 0, // losses in a row on `next` (dynamic difficulty)
  attempt: 0, // finished attempts on `next` (for "first try")
  run: null, // { level, gen, seed, moves: [[player, click], ...], undos, hints }
  cosmetics: { theme: 'paper', skin: 'classic' },
  daily: { last: null, streak: 0, best: 0, won: false },
  endless: { wins: 0 },
  seenIntros: [],
  // threatArrows: highlight the AI's winning cells; myThreats: also highlight your own
  // ('auto' = on for boards 1-2 and on Easy, off otherwise; true / false once you set it yourself)
  settings: { music: 0.5, sfx: true, haptics: true, threatArrows: true, myThreats: 'auto', aimConfirm: 'auto' },
  stats: { games: 0, wins: 0, draws: 0, placed: 0, bombs: 0, playMs: 0 },
});

// migrations[v] turns a v-save into a (v+1)-save.
export const migrations = {
  // v2: opponent modes. Players from v1 get Medium (the old AI was closest to it), no Hard wins yet,
  // and "Show threats" now means the AI's threats only, with your own as a separate setting (off).
  1: (s) => ({ ...s, v: 2, mode: 'medium', hard: '', settings: { ...obj(s.settings), myThreats: false } }),
  // v3: "Show my winning moves" gets an automatic default (boards 1-2 and Easy). Off was the old
  // default, so an off becomes 'auto'; an on that someone chose stays on.
  2: (s) => ({ ...s, v: 3, settings: { ...obj(s.settings), myThreats: obj(s.settings).myThreats === true ? true : 'auto' } }),
};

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
  const run = { level: r.level, gen: isInt(r.gen) ? r.gen : 0, seed: intIn(r.seed, 1, 1e6, 1), moves: r.moves, undos: intIn(r.undos, 0, 1e6, 0), hints: intIn(r.hints, 0, 1e6, 0) };
  // the opponent a board in progress was started with (a mode change applies from the next board)
  if (MODES.includes(r.mode)) run.mode = r.mode;
  return run;
}

/** Field-by-field check: anything of the wrong type falls back to its default. */
export function sanitize(s) {
  const base = fresh();
  const out = { ...s }; // unknown keys from a newer version are kept, not dropped
  // a save written by a newer build: read what we understand, never downgrade its version
  out.v = isInt(s.v) && s.v > SAVE_VERSION ? s.v : SAVE_VERSION;
  out.best = intIn(s.best, 0, MAX_LEVEL, 0);
  out.stars = typeof s.stars === 'string' && /^[0-3-]*$/.test(s.stars) ? s.stars.slice(0, MAX_LEVEL) : '';
  out.hard = typeof s.hard === 'string' && /^[01]*$/.test(s.hard) ? s.hard.slice(0, MAX_LEVEL) : '';
  out.mode = MODES.includes(s.mode) ? s.mode : base.mode;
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
  const bool = (k) => (typeof st[k] === 'boolean' ? st[k] : base.settings[k]);
  out.settings = {
    music: typeof st.music === 'number' && st.music >= 0 && st.music <= 1 ? st.music : base.settings.music,
    sfx: bool('sfx'),
    haptics: bool('haptics'),
    threatArrows: bool('threatArrows'),
    myThreats: typeof st.myThreats === 'boolean' || st.myThreats === 'auto' ? st.myThreats : base.settings.myThreats,
    aimConfirm: ['auto', 'always', 'off'].includes(st.aimConfirm) ? st.aimConfirm : base.settings.aimConfirm,
  };
  const ss = obj(s.stats);
  out.stats = {};
  for (const k of Object.keys(base.stats)) out.stats[k] = intIn(ss[k], 0, Number.MAX_SAFE_INTEGER, 0);
  return out;
}

/** Whatever was stored (or nothing) -> a current, checked save. */
export function migrate(raw) {
  let s = raw;
  if (!s || typeof s !== 'object' || Array.isArray(s) || !isInt(s.v) || s.v < 1) s = fresh();
  while (s.v < SAVE_VERSION && migrations[s.v]) s = migrations[s.v](s);
  return sanitize(s);
}
