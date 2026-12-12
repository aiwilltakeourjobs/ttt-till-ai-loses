// Deterministic level generator: level 1 = 2x2 ... level 99 = 100x100.
// Same level number + seed => same board, so a retry shows the same layout.
// DESIGN.md's level tables are printed from this file (node ai/print-levels.mjs).

import {
  createBoard, place, rng32, ROCK, STAR, EMPTY,
  T_PLAIN, T_BOMB, T_SURGE, T_DOWN, T_UP, T_LEFT, T_RIGHT,
} from './board.js';

export const PLAYER = 1;   // X, the human
export const AI = 2;       // O
export const WILDCARD = 3; // the third player (band 4 and some later levels)

export const MAX_LEVEL = 99;
// Band 0 is not plain tic-tac-toe after the first two boards: rocks from board 3, bombs from
// board 4 (see EARLY), so every band from 10 on brings a twist the player has not met yet.
export const BANDS = [
  { from: 1, name: 'Classic', twist: null },
  { from: 10, name: 'Slides', twist: 'slides' },
  { from: 20, name: 'Boulders', twist: 'rocks' },
  { from: 30, name: 'Bombs', twist: 'bombs' },
  { from: 40, name: 'Wildcard', twist: 'wildcard' },
  { from: 50, name: 'Surge', twist: 'surge' },
  { from: 60, name: 'Fading Ink', twist: 'fading' },
  { from: 70, name: 'Star Stones', twist: 'stars' },
  { from: 80, name: 'Remix', twist: 'remix2' },
  { from: 90, name: 'Grand Board', twist: 'remix3' },
];
// Boards 1-9: a taste of rocks and bombs, a few of each, placed by hand-tuned counts.
const EARLY = {
  3: { rocks: 2 }, 4: { bombs: 2 }, 5: { rocks: 3 }, 6: { bombs: 3 },
  7: { rocks: 3, bombs: 2 }, 8: { rocks: 4, bombs: 2 }, 9: { rocks: 4, bombs: 3 },
};
const REMIX_POOL = ['rocks', 'slides', 'bombs', 'surge', 'fading', 'stars'];
const FINAL_TWISTS = ['rocks', 'slides', 'bombs', 'surge', 'wildcard'];

export const sizeFor = (level) => level + 1;
/** Win length: 2 on 2x2, 3 on 3x3-4x4, 4 on 5x5-7x7, 5 from 8x8 up (cap). */
export const winLengthFor = (size) => (size <= 2 ? 2 : size <= 4 ? 3 : size <= 7 ? 4 : 5);
export const bandOf = (level) => (level < 10 ? 0 : Math.floor(level / 10));
export const isBoss = (level) => level % 10 === 9;
export const isIntro = (level) => level >= 10 && level % 10 === 0;
/** Moves each side gets before the board is called a draw (small boards just fill up). */
export const moveCapFor = (size) => (size <= 7 ? 0 : 35);

// 3x3 at 0: it still blocks every one-move win on Medium, but its quiet moves are a beginner's,
// so a fork can beat it (classic tic-tac-toe is a draw against perfect defence).
const EARLY_SKILL = [0, 0.05, 0, 0.15, 0.15, 0.25, 0.3, 0.28, 0.33, 0.38]; // dip at 8x8: first 5-in-a-row board

export { MODES } from './ai.js';
export const DEFAULT_MODE = 'medium';

/**
 * AI skill for a level and opponent mode, before dynamic difficulty (see ddaSkill).
 * The mode also changes what the AI is allowed to do (paramsFor in ai.js): pass it to chooseMove.
 */
export function aiSkillFor(level, twists = twistsFor(level), mode = DEFAULT_MODE) {
  const base = baseSkill(level, twists);
  mode = aiModeFor(level, mode);
  if (mode === 'easy') return Math.max(0, Math.round((base - 0.12) * 100) / 100);
  if (mode === 'hard') return Math.round(Math.min(0.92, base + 0.1) * 100) / 100;
  return base;
}

/**
 * The AI mode a board is really played with. The 2x2 and 3x3 warm-up boards play Hard as Medium:
 * 3x3 against an AI that defends forks is always a draw, and a draw never moves you on.
 */
export const aiModeFor = (level, mode = DEFAULT_MODE) => (mode === 'hard' && level <= 2 ? 'medium' : mode);

function baseSkill(level, twists) {
  if (level < 10) return EARLY_SKILL[level];
  const k = bandOf(level), j = level % 10;
  let s = 0.3 + 0.06 * k + 0.012 * j;
  if (isIntro(level)) s -= 0.05;
  // Bosses get no skill bonus: the AI moving first is already the boss difficulty.
  if (twists.includes('wildcard')) s -= 0.15; // you are outnumbered: go easier
  if (twists.includes('fading')) s -= 0.12;   // hard to read, so a gentler opponent
  return Math.round(Math.min(0.88, s) * 100) / 100;
}

/**
 * After losses on the same level the AI quietly gets weaker. Resets on a win.
 * floor: never below this (Hard keeps at least the Medium skill, so a Hard badge means Hard).
 * Medium and Hard still block every one-move win whatever the skill (paramsFor).
 */
export const ddaSkill = (skill, lossesInARow, floor = 0.1) =>
  Math.max(Math.min(floor, skill), Math.round((skill - 0.07 * lossesInARow) * 100) / 100);

/** The skill a board is played at: mode + dynamic difficulty. */
export function skillFor(level, mode = DEFAULT_MODE, lossesInARow = 0, twists = twistsFor(level)) {
  const s = aiSkillFor(level, twists, mode);
  return ddaSkill(s, lossesInARow, mode === 'hard' ? aiSkillFor(level, twists, 'medium') : 0.1);
}

export function twistsFor(level) {
  const band = BANDS[bandOf(level)];
  const t = [];
  if (band.twist === 'remix2' || band.twist === 'remix3') {
    if (level === MAX_LEVEL) return FINAL_TWISTS.slice();
    const pool = band.twist === 'remix3' ? [...REMIX_POOL, 'wildcard'] : REMIX_POOL.slice();
    const r = rng32(level * 7919);
    const n = band.twist === 'remix3' ? 3 : 2;
    while (t.length < n) {
      const pick = pool.splice(Math.floor(r() * pool.length), 1)[0];
      // Star stones + the Wildcard's 4-in-a-row make 3-stone lines: too swingy, never together.
      if ((pick === 'stars' && t.includes('wildcard')) || (pick === 'wildcard' && t.includes('stars'))) continue;
      t.push(pick);
    }
    return t;
  }
  if (level < 10) {
    const e = EARLY[level];
    if (e?.rocks) t.push('rocks');
    if (e?.bombs) t.push('bombs');
    return t;
  }
  if (band.twist) t.push(band.twist);
  if (level >= 20 && !t.includes('rocks')) t.push('scatter'); // a few background rocks from band 2 on
  return t;
}

export function levelConfig(level, seed = 1) {
  if (level < 1 || level > MAX_LEVEL) throw new RangeError('level 1..99');
  const size = sizeFor(level);
  const twists = twistsFor(level);
  // Three players blocking each other almost never get 5 in a row (tested: ~85% move-cap draws),
  // so Wildcard boards play 4 in a row.
  const K = twists.includes('wildcard') ? Math.min(4, winLengthFor(size)) : winLengthFor(size);
  const j = level % 10;
  const first = isBoss(level) ? AI : PLAYER;
  const second = first === PLAYER ? AI : PLAYER;
  const players = twists.includes('wildcard') ? [first, second, WILDCARD] : [first, second];
  const decay = twists.includes('fading') ? 9 - Math.floor(j / 5) : 0; // 9 on x0-x4, 8 on x5-x9
  const rules = { winLength: K, players, decay };
  const board = buildBoard(level, size, twists, seed);
  return {
    level, size, winLength: K, twists, first, players, rules, board,
    boss: isBoss(level), intro: isIntro(level),
    band: BANDS[bandOf(level)].name,
    aiSkill: aiSkillFor(level, twists),
    wildcardSkill: 0.3,
    wildcardStyle: 'selfish', // pass as chooseMove(..., { style }) for player 3
    moveCap: moveCapFor(size),
  };
}

// ----------------------------------------------------------- board building

function buildBoard(level, size, twists, seed) {
  const b = createBoard(size);
  if (size < 11 && !twists.length) return b;
  const r = rng32((level * 1000003) ^ seed);
  if (level < 10) return buildEarly(b, EARLY[level], r);
  const j = level % 10;
  const N = size * size;
  const c = (size - 1) >> 1;
  const nearCentre = (i) => Math.abs((i % size) - c) <= 2 && Math.abs(((i / size) | 0) - c) <= 2;
  const free = (i) => b.cells[i] === EMPTY && b.tiles[i] === T_PLAIN && !nearCentre(i);
  const randFree = () => {
    for (let t = 0; t < 200; t++) {
      const i = Math.floor(r() * N);
      if (free(i)) return i;
    }
    return -1;
  };
  const around = (i, fn) => {
    const x0 = i % size, y0 = (i / size) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x >= 0 && y >= 0 && x < size && y < size) fn(y * size + x);
    }
  };

  // Rocks: small boulder clusters (the Boulders band grows from 5% to ~8% of the board).
  let rockDensity = 0;
  if (twists.includes('rocks')) rockDensity = level < 30 ? 0.05 + 0.003 * j : 0.06;
  else if (twists.includes('scatter')) rockDensity = 0.02;
  let rocks = Math.round(N * rockDensity);
  while (rocks > 0) {
    let i = randFree();
    if (i < 0) break;
    const clump = 1 + Math.floor(r() * 3);
    for (let k = 0; k < clump && i >= 0 && rocks > 0; k++) {
      place(b, i, ROCK); rocks--;
      const nb = [];
      around(i, (q) => { if (free(q)) nb.push(q); });
      i = nb.length ? nb[Math.floor(r() * nb.length)] : -1;
    }
  }

  // Slides: short arrow strips that end on a rock "bumper".
  if (twists.includes('slides')) {
    const strips = Math.max(4, Math.round(N / 110));
    const dirs = level < 15 && level >= 10 ? [T_DOWN] : [T_DOWN, T_DOWN, T_UP, T_LEFT, T_RIGHT];
    const step = { [T_DOWN]: [0, 1], [T_UP]: [0, -1], [T_LEFT]: [-1, 0], [T_RIGHT]: [1, 0] };
    for (let s = 0, made = 0; made < strips && s < strips * 6; s++) {
      const t = dirs[Math.floor(r() * dirs.length)];
      const len = 3 + Math.floor(r() * 4);
      const start = randFree();
      if (start < 0) continue;
      let x = start % size, y = (start / size) | 0;
      const cells = [];
      for (let k = 0; k <= len; k++) {
        if (x < 0 || y < 0 || x >= size || y >= size) break;
        const i = y * size + x;
        if (!free(i)) break;
        cells.push(i);
        x += step[t][0]; y += step[t][1];
      }
      if (cells.length < 3) continue;
      const bumper = cells.pop();
      place(b, bumper, ROCK);
      for (const i of cells) b.tiles[i] = t;
      made++;
    }
  }

  const sprinkle = (count, apply) => {
    for (let k = 0; k < count; k++) {
      const i = randFree();
      if (i < 0) break;
      let ok = true;
      around(i, (q) => { if (q !== i && (b.tiles[q] !== T_PLAIN || b.cells[q] === STAR)) ok = false; });
      if (ok) apply(i);
    }
  };
  // Densities are per cell, so the ~15x15 area where a fight happens always holds a few of each,
  // however big the board is. sprinkle() skips spots next to another feature, so real counts are lower.
  if (twists.includes('bombs')) sprinkle(Math.max(3, Math.round(N * (0.016 + 0.001 * j))), (i) => { b.tiles[i] = T_BOMB; });
  if (twists.includes('surge')) sprinkle(Math.max(3, Math.round(N * 0.012)), (i) => { b.tiles[i] = T_SURGE; });
  if (twists.includes('stars')) sprinkle(Math.max(3, Math.round(N * 0.008)), (i) => { place(b, i, STAR); });

  // Outposts on big boards: one X and one O, two cells apart, away from the centre,
  // so the board has more than one front.
  if (size >= 21) {
    const pairs = Math.floor(size / 12);
    for (let k = 0, tries = 0; k < pairs && tries < 500; k++, tries++) {
      const i = randFree();
      if (i < 0) break;
      const x = i % size, y = (i / size) | 0;
      if (Math.abs(x - c) < 7 && Math.abs(y - c) < 7) { k--; continue; }
      // always exactly two cells apart: go left when there is no room on the right
      const j2 = y * size + (x + 2 < size ? x + 2 : x - 2);
      if (!free(j2)) { k--; continue; }
      place(b, i, 1);
      place(b, j2, 2);
    }
  }
  return b;
}

/**
 * Boards 1-9: a few single rocks / bombs. Never on the centre cells (the first move stays free),
 * never two features side by side, and rocks never cut the board so no line of K can be made.
 */
function buildEarly(b, e, r) {
  const n = b.w, N = n * n;
  const lo = Math.floor((n - 1) / 2), hi = Math.ceil((n - 1) / 2);
  const centre = (i) => { const x = i % n, y = (i / n) | 0; return x >= lo && x <= hi && y >= lo && y <= hi; };
  const taken = new Set();
  const ok = (i) => {
    if (centre(i) || taken.has(i)) return false;
    const x0 = i % n, y0 = (i / n) | 0;
    for (const q of taken) if (Math.max(Math.abs((q % n) - x0), Math.abs(((q / n) | 0) - y0)) <= 1) return false;
    return true;
  };
  const pick = () => {
    for (let t = 0; t < 400; t++) {
      const i = Math.floor(r() * N);
      if (ok(i)) return i;
    }
    return -1;
  };
  for (let k = 0; k < (e.rocks || 0); k++) {
    const i = pick();
    if (i < 0) break;
    taken.add(i);
    place(b, i, ROCK);
  }
  for (let k = 0; k < (e.bombs || 0); k++) {
    const i = pick();
    if (i < 0) break;
    taken.add(i);
    b.tiles[i] = T_BOMB;
  }
  return b;
}
