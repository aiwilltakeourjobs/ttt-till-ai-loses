// Board state and rules for the growing-grid tic-tac-toe game.
// Plain JS, no dependencies, no engine: the Phaser scene owns one of these
// and calls applyMove(); the AI reads it and returns an index.
//
// Cells (Int8Array):  0 empty, 1..3 players, STAR (counts for everyone), ROCK (nobody).
// Tiles (Uint8Array): what sits *under* a cell: plain, bomb, surge, or a slide arrow.

export const EMPTY = 0;
export const STAR = 8; // "star stone": part of every player's line
export const ROCK = 9; // blocked cell

export const T_PLAIN = 0;
export const T_BOMB = 1;  // landing here removes adjacent enemy pieces, then the bomb is used up
export const T_SURGE = 2; // landing here gives the mover one extra placement this turn, then it is used up
export const T_DOWN = 3;  // slide arrows: a piece on an arrow keeps moving that way
export const T_UP = 4;    // while the next cell is free, then stops
export const T_LEFT = 5;
export const T_RIGHT = 6;

const ARROW = { [T_DOWN]: [0, 1], [T_UP]: [0, -1], [T_LEFT]: [-1, 0], [T_RIGHT]: [1, 0] };
export const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

export function createBoard(w, h = w) {
  return {
    w, h,
    cells: new Int8Array(w * h),
    tiles: new Uint8Array(w * h),
    order: [[], [], [], []], // per player: cell indices in placement order (for Fading Ink)
  };
}

export function cloneBoard(b) {
  return {
    w: b.w, h: b.h,
    cells: b.cells.slice(),
    tiles: b.tiles.slice(),
    order: b.order.map((a) => a.slice()),
  };
}

export const isPlayer = (v) => v >= 1 && v <= 3;
export const isStone = (v) => (v >= 1 && v <= 3) || v === STAR;

/** Put a piece down during level setup (no rules applied). */
export function place(b, i, v) {
  b.cells[i] = v;
  if (isPlayer(v)) b.order[v].push(i);
}

/** Next cell along the arrow on tile i, or -1 when that is off the board. */
function arrowNext(b, i, t) {
  const d = ARROW[t];
  const x = (i % b.w) + d[0];
  const y = ((i / b.w) | 0) + d[1];
  if (x < 0 || y < 0 || x >= b.w || y >= b.h) return -1;
  return y * b.w + x;
}

/** Where a piece clicked at `i` comes to rest, or -1 if `i` is not empty. */
export function resolveLanding(b, i) {
  if (b.cells[i] !== EMPTY) return -1;
  let cur = i;
  for (let guard = b.w * b.h; guard > 0; guard--) {
    const t = b.tiles[cur];
    if (t < T_DOWN) return cur;
    const nx = arrowNext(b, cur, t);
    if (nx < 0 || b.cells[nx] !== EMPTY) return cur;
    cur = nx;
  }
  return cur; // arrow loop: level generator must not make these
}

/**
 * True if a piece can come to rest exactly on `i` (clicking `i` lands on `i`).
 * `occ` is an extra cell to treat as occupied (a stone the AI is imagining).
 */
export function canLand(b, i, occ = -1) {
  if (i === occ || b.cells[i] !== EMPTY) return false;
  const t = b.tiles[i];
  if (t < T_DOWN) return true;
  const nx = arrowNext(b, i, t);
  return nx < 0 || nx === occ || b.cells[nx] !== EMPTY;
}

const own = (v, p) => v === p || v === STAR;

/** Does the piece of player p at i make a line of K? (pieces + stars) */
export function checkWinAt(b, i, p, K) {
  return winningLine(b, i, p, K) !== null;
}

/** The cells of the winning line through i (for the win animation), or null. */
export function winningLine(b, i, p, K) {
  const { w, h, cells } = b;
  const x0 = i % w, y0 = (i / w) | 0;
  for (const [dx, dy] of DIRS) {
    const line = [i];
    for (const s of [1, -1]) {
      let x = x0 + dx * s, y = y0 + dy * s;
      while (x >= 0 && y >= 0 && x < w && y < h && own(cells[y * w + x], p)) {
        line.push(y * w + x);
        x += dx * s; y += dy * s;
      }
    }
    if (line.length >= K) return line;
  }
  return null;
}

/**
 * Place a piece for player p at click cell `click`.
 * Order of effects: land -> check win -> bomb -> Fading Ink.
 * (So a win is decided first, and a winning move never fades a piece.)
 * Returns an undo record { land, won, extra, removed, ... } or null if illegal.
 * rules: { winLength, decay }  decay = max pieces per player (Fading Ink), 0/undefined = off.
 */
export function applyMove(b, p, click, rules) {
  const land = resolveLanding(b, click);
  if (land < 0) return null;
  const tile = b.tiles[land];
  const u = { p, land, tile, won: false, extra: false, removed: [] };
  b.cells[land] = p;
  b.order[p].push(land);
  u.won = checkWinAt(b, land, p, rules.winLength);
  if (tile === T_BOMB) {
    b.tiles[land] = T_PLAIN;
    const x0 = land % b.w, y0 = (land / b.w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = x0 + dx, y = y0 + dy;
        if ((dx || dy) && x >= 0 && y >= 0 && x < b.w && y < b.h) {
          const j = y * b.w + x, v = b.cells[j];
          if (isPlayer(v) && v !== p) removePiece(b, j, u);
        }
      }
    }
  } else if (tile === T_SURGE) {
    b.tiles[land] = T_PLAIN;
    u.extra = true;
  }
  // a winning move ends the game, so its line must stay whole: no fade on a win
  if (rules.decay && !u.won && b.order[p].length > rules.decay) removePiece(b, b.order[p][0], u);
  return u;
}

function removePiece(b, i, u) {
  const v = b.cells[i];
  const arr = b.order[v];
  const pos = arr.indexOf(i);
  arr.splice(pos, 1);
  b.cells[i] = EMPTY;
  u.removed.push(i, v, pos);
}

export function undoMove(b, u) {
  for (let k = u.removed.length - 3; k >= 0; k -= 3) {
    const i = u.removed[k], v = u.removed[k + 1], pos = u.removed[k + 2];
    b.cells[i] = v;
    b.order[v].splice(pos, 0, i);
  }
  b.tiles[u.land] = u.tile;
  b.order[u.p].pop();
  b.cells[u.land] = EMPTY;
}

/** Full-board scan: first player in `players` with a line of K, else 0. */
export function findWinner(b, K, players) {
  for (let i = 0; i < b.cells.length; i++) {
    const v = b.cells[i];
    if (isPlayer(v) && players.includes(v) && checkWinAt(b, i, v, K)) return v;
  }
  return 0;
}

export function hasEmpty(b) {
  return b.cells.indexOf(EMPTY) !== -1;
}

/** Tiny seeded PRNG (mulberry32) so levels and AI play are reproducible. */
export function rng32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
