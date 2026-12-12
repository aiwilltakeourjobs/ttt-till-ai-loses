// AI opponent for the growing-grid tic-tac-toe game. Plain JS, no dependencies.
//
//   chooseMove(board, rules, me, { difficulty | skill, mode, rng, timeBudgetMs, movesLeft, oppMovesNext, focus, style })
//   mode: 'easy' | 'medium' | 'hard' (the player's chosen opponent, see paramsFor); none = raw skill only
//   focus: a cell (usually the opponent's last move); quiet moves near it get a small bonus,
//          so on big boards the AI answers where the player is playing instead of wandering off.
//     -> { index, x, y, reason, ms }   (index is the landing cell; clicking it lands there)
//
// How it stays fast on 100x100:
//   - only empty cells within 2 of an existing stone are considered;
//   - each candidate gets a "window" score: every K-long window through the cell that no
//     enemy/rock blocks adds 10^(stones-1), for the AI (attack) and for each opponent (defence);
//     the same pass finds wins, "fours" (one cell from winning) and double threats;
//   - a threat-space search (VCF: chains of fours) runs only over cells that can make a four;
//   - exact alpha-beta only on boards with <= 16 empty cells (3x3, 4x4, endgames), "perfect" only.
// Difficulty is a skill number 0..1 that switches these layers on/off and adds noise.

import {
  EMPTY, STAR, T_BOMB, T_SURGE, DIRS,
  canLand, applyMove, undoMove, isStone, isPlayer,
} from './board.js';

const now = globalThis.performance?.now ? () => performance.now() : () => Date.now();
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const DIFFICULTY = { novice: 0.1, easy: 0.3, medium: 0.5, hard: 0.7, expert: 0.88, perfect: 1 };

export const MODES = ['easy', 'medium', 'hard'];

/**
 * What each skill level is allowed to do. Exported so the design doc and tests can show it.
 * mode shapes the AI on top of the skill number:
 *   easy   - makes regular mistakes and often misses your threats (it may skip a block);
 *   medium - always blocks a move that would win you the game, but can be out-planned;
 *   hard   - always blocks, sees forks and forcing lines, rarely slips.
 * Medium and hard never skip a one-move block, whatever the skill (dynamic difficulty included):
 * they lose because the board gets too big to defend, not by throwing.
 */
export function paramsFor(skill, mode) {
  const s = clamp01(skill);
  const P = {
    skill: s,
    blockChance: Math.min(1, 0.55 + 1.5 * s), // block an immediate loss (1.0 from skill 0.3)
    forkSense: clamp01((s - 0.1) / 0.5),       // make a double threat when one exists
    threatSense: clamp01((s - 0.2) / 0.6),     // see the opponent's double threats / open threes
    vcfDepth: s >= 0.85 ? 10 : s >= 0.7 ? 6 : s >= 0.55 ? 3 : 0, // own forcing wins (fours chain)
    oppVcfDepth: s >= 0.9 ? 6 : s >= 0.75 ? 3 : 0,                // spot the opponent's forcing wins
    defenseWeight: 0.5 + 0.5 * s,              // how much it values blocking vs building
    pBest: 0.3 + 0.7 * s,                      // chance to take the best-scored quiet move...
    topM: 1 + Math.round((1 - s) * 5),         // ...otherwise slip down to one of the top M
    solve: s >= 1,                             // exact search on small boards
    press: 0,                                  // chance to make a threat of its own when nothing is urgent
    attack: 1,                                 // weight of its own lines in quiet moves
  };
  if (mode === 'easy') {
    P.blockChance = Math.min(P.blockChance, 0.6 + 0.3 * s);
    P.threatSense *= 0.5;
    P.vcfDepth = 0;
    P.oppVcfDepth = 0;
  } else if (mode === 'medium') {
    P.blockChance = 1;
    P.press = 0.35 + 0.4 * s;
    P.attack = 1.25;
  } else if (mode === 'hard') {
    P.blockChance = 1;
    P.forkSense = 1;
    P.threatSense = Math.max(P.threatSense, 0.75);
    P.vcfDepth = Math.max(P.vcfDepth, 6);
    P.pBest = Math.max(P.pBest, 0.8);
    P.topM = Math.min(P.topM, 3);
    P.press = 0.6;
    P.attack = 1.15;
  }
  return P;
}

function weights(K) {
  const W = new Array(K + 1).fill(0);
  for (let n = 1; n <= K; n++) W[n] = Math.pow(10, n - 1);
  return W;
}

const ghostOf = (b, rules, p) =>
  rules.decay && b.order[p].length >= rules.decay ? b.order[p][0] : -1;

/**
 * Score cell c for player p, as if p placed there.
 * ghost: p's piece that fades when p places (Fading Ink); counts for a win now, not later.
 * Returns { score, win, wins } where wins = distinct landable cells that would then win.
 */
function lineInfo(b, c, p, K, W, ghost) {
  const { w, h, cells } = b;
  const cx = c % w, cy = (c / w) | 0;
  const L = 2 * K - 1;
  const code = CODE, at = AT;
  let score = 0, win = false;
  const wins = [];
  for (let d = 0; d < 4; d++) {
    const dx = DIRS[d][0], dy = DIRS[d][1];
    for (let k = 0; k < L; k++) {
      const off = k - (K - 1);
      if (off === 0) { code[k] = 1; at[k] = c; continue; }
      const x = cx + dx * off, y = cy + dy * off;
      if (x < 0 || y < 0 || x >= w || y >= h) { code[k] = -1; continue; }
      const j = y * w + x, v = cells[j];
      at[k] = j;
      if (j === ghost) code[k] = 2;
      else if (v === EMPTY) code[k] = 0;
      else if (v === p || v === STAR) code[k] = 1;
      else code[k] = -1;
    }
    for (let s = 0; s < K; s++) {
      let n = 0, real = 0, gaps = 0, gap = -1, blocked = false;
      for (let k = s; k < s + K; k++) {
        const cd = code[k];
        if (cd < 0) { blocked = true; break; }
        if (cd === 1) { n++; real++; } else { if (cd === 2) real++; gaps++; gap = at[k]; }
      }
      if (blocked) continue;
      if (real === K) win = true;
      score += W[n];
      if (n === K - 1 && gaps === 1 && (gap === ghost || canLand(b, gap, c)) && !wins.includes(gap)) {
        wins.push(gap);
      }
    }
  }
  return { score, win, wins };
}
const CODE = new Int8Array(64);
const AT = new Int32Array(64);

/** Landable empty cells within Chebyshev distance r of any stone. */
function candidates(b, r) {
  const { w, h, cells } = b;
  const mark = new Uint8Array(w * h);
  const out = [];
  let stones = 0;
  for (let i = 0; i < cells.length; i++) {
    if (!isStone(cells[i])) continue;
    stones++;
    const x0 = i % w, y0 = (i / w) | 0;
    const ya = Math.max(0, y0 - r), yb = Math.min(h - 1, y0 + r);
    const xa = Math.max(0, x0 - r), xb = Math.min(w - 1, x0 + r);
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const j = y * w + x;
        if (mark[j]) continue;
        mark[j] = 1;
        if (cells[j] === EMPTY && canLand(b, j)) out.push(j);
      }
    }
  }
  return { cands: out, stones };
}

function allLandable(b) {
  const out = [];
  for (let i = 0; i < b.cells.length; i++) if (canLand(b, i)) out.push(i);
  return out;
}

function openingMove(b, rng, s) {
  const cx = (b.w - 1) / 2, cy = (b.h - 1) / 2;
  const spread = s >= 0.7 ? 0 : 1;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < b.cells.length; i++) {
    if (!canLand(b, i)) continue;
    const d = Math.abs((i % b.w) - cx) + Math.abs(((i / b.w) | 0) - cy) + rng() * spread * 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// ---------------------------------------------------------------- main entry

export function chooseMove(b, rules, me, opts = {}) {
  const t0 = now();
  const K = rules.winLength;
  const players = rules.players || [1, 2];
  const skill = typeof opts.difficulty === 'string'
    ? DIFFICULTY[opts.difficulty] ?? 0.5
    : opts.skill ?? opts.difficulty ?? 0.5;
  const P = paramsFor(skill, opts.mode);
  if (opts.style === 'selfish') { // the Wildcard: builds its own lines, rarely blocks anyone
    P.blockChance = 0.25; P.threatSense = 0; P.oppVcfDepth = 0; P.defenseWeight = 0.15;
  }
  const rng = opts.rng || Math.random;
  const deadline = t0 + (opts.timeBudgetMs ?? 35);
  const movesLeft = opts.movesLeft ?? 1;
  const W = weights(K);
  const me0 = players.indexOf(me);
  const opps = [];
  for (let k = 1; k < players.length; k++) opps.push(players[(me0 + k) % players.length]);
  const done = (i, reason) => ({ index: i, x: i % b.w, y: (i / b.w) | 0, reason, ms: now() - t0 });

  let { cands, stones } = candidates(b, 2);
  if (stones === 0) {
    const i = openingMove(b, rng, P.skill);
    return i < 0 ? null : done(i, 'opening');
  }
  if (!cands.length) cands = allLandable(b);
  if (!cands.length) return null; // board full

  // Exact play on small boards ("perfect" only).
  if (P.solve && players.length === 2) {
    let empties = 0;
    for (let i = 0; i < b.cells.length; i++) if (b.cells[i] === EMPTY) empties++;
    if (empties <= 16) {
      const m = solveSmall(b, rules, me, opps[0], rng, t0 + 0.6 * (deadline - t0));
      if (m >= 0) return done(m, 'solved');
    }
  }

  const n = cands.length;
  const gMe = ghostOf(b, rules, me);
  const mine = new Array(n);
  const theirs = opps.map(() => new Array(n));
  for (let i = 0; i < n; i++) {
    mine[i] = lineInfo(b, cands[i], me, K, W, gMe);
    for (let o = 0; o < opps.length; o++) {
      theirs[o][i] = lineInfo(b, cands[i], opps[o], K, W, ghostOf(b, rules, opps[o]));
    }
  }

  // Total score for quiet moves (also used to break ties everywhere below).
  const bombUnit = 0.5 * W[Math.max(1, K - 2)];
  // the "answer where the player plays" bonus is for big boards only: on a small board it made
  // the AI shadow the player's last move instead of building lines of its own
  const focus = b.w > 12 ? opts.focus ?? -1 : -1;
  const fx = focus % b.w, fy = (focus / b.w) | 0;
  const total = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = cands[i];
    let def = 0;
    for (let o = 0; o < opps.length; o++) def += theirs[o][i].score * (o === 0 ? 1 : 0.8);
    let t = P.attack * mine[i].score + P.defenseWeight * def;
    const tile = b.tiles[c];
    if (focus >= 0) {
      const d = Math.max(Math.abs((c % b.w) - fx), Math.abs(((c / b.w) | 0) - fy));
      if (d <= 3) t += 12 * (4 - d);
    }
    if (tile === T_BOMB) t += bombUnit * enemiesAround(b, c, me);
    else if (tile === T_SURGE) t += bombUnit;
    total[i] = t + rng() * 0.01;
  }
  const bestOf = (idxs) => idxs.reduce((a, i) => (total[i] > total[a] ? i : a), idxs[0]);

  // 1. Win now.
  for (let i = 0; i < n; i++) if (mine[i].win) return done(cands[i], 'win');

  // 1b. Two placements this turn (surge turn, or a surge tile): make a four, then finish it.
  {
    const setups = [];
    for (let i = 0; i < n; i++) {
      if (mine[i].wins.length >= 1 && (movesLeft >= 2 || b.tiles[cands[i]] === T_SURGE)) setups.push(i);
    }
    if (setups.length) return done(cands[bestOf(setups)], 'surge-setup');
  }

  // 2. Block an immediate loss, nearest opponent in turn order first.
  for (let o = 0; o < opps.length; o++) {
    const blocks = [];
    for (let i = 0; i < n; i++) if (theirs[o][i].win) blocks.push(i);
    if (blocks.length) {
      if (rng() < P.blockChance) return done(cands[bestOf(blocks)], 'block');
      break; // missed it (low skill)
    }
  }

  // 3. Make a double threat (two winning cells at once).
  if (rng() < P.forkSense) {
    const forks = [];
    for (let i = 0; i < n; i++) if (mine[i].wins.length >= 2) forks.push(i);
    if (forks.length) return done(cands[bestOf(forks)], 'fork');
  }

  // 4. Forcing win by a chain of fours.
  if (P.vcfDepth && players.length === 2) {
    const vc = [];
    for (let i = 0; i < n; i++) if (mine[i].score >= W[K - 1]) vc.push(cands[i]);
    const m = vcf(b, rules, me, opps[0], vc, P.vcfDepth, deadline, W);
    if (m >= 0) return done(m, 'vcf');
  }

  // 5. Defend against the opponent's double threats / open threes / forcing wins.
  if (rng() < P.threatSense) {
    const threats = [];
    for (let i = 0; i < n; i++) {
      for (let o = 0; o < opps.length; o++) {
        const t = theirs[o][i];
        if (t.wins.length >= 2 ||
            (t.wins.length >= 1 && (b.tiles[cands[i]] === T_SURGE || (o === 0 && (opts.oppMovesNext ?? 1) >= 2)))) {
          threats.push(i); break;
        }
      }
    }
    if (threats.length) return done(cands[bestOf(threats)], 'defend');

    if (P.oppVcfDepth && players.length === 2) {
      const opp = opps[0];
      const vc = [];
      for (let i = 0; i < n; i++) if (theirs[0][i].score >= W[K - 1]) vc.push(cands[i]);
      const m = vcf(b, rules, opp, me, vc, P.oppVcfDepth, deadline, W);
      if (m >= 0) {
        // Try the opponent's key cell first, then the best defensive cells.
        const tries = [m];
        const byDef = [...Array(n).keys()].sort((a, c) => theirs[0][c].score - theirs[0][a].score);
        for (const i of byDef.slice(0, 8)) if (cands[i] !== m) tries.push(cands[i]);
        for (const d of tries) {
          if (now() > deadline) break;
          const u = applyMove(b, me, d, rules);
          if (!u) continue;
          const still = vcf(b, rules, opp, me, vc.filter((c) => b.cells[c] === EMPTY), P.oppVcfDepth, deadline, W);
          undoMove(b, u);
          if (still < 0) return done(d, 'defend-vcf');
        }
        return done(m, 'defend-vcf');
      }
    }
  }

  // 5b. Nothing urgent: sometimes go on the attack and make a threat the player has to answer.
  if (P.press && rng() < P.press) {
    const threats = [];
    for (let i = 0; i < n; i++) if (mine[i].wins.length >= 1) threats.push(i);
    if (threats.length) return done(cands[bestOf(threats)], 'press');
  }

  // 6. Quiet move: best total, with skill-based slips down the list.
  const order = [...Array(n).keys()].sort((a, c) => total[c] - total[a]);
  let k = 0;
  while (k < Math.min(P.topM, n) - 1 && rng() > P.pBest) k++;
  return done(cands[order[k]], 'score');
}

function enemiesAround(b, c, me) {
  let e = 0;
  const x0 = c % b.w, y0 = (c / b.w) | 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if ((dx || dy) && x >= 0 && y >= 0 && x < b.w && y < b.h) {
        const v = b.cells[y * b.w + x];
        if (isPlayer(v) && v !== me) e++;
      }
    }
  }
  return e;
}

// ------------------------------------------------------- threat-space search

/**
 * Victory by Continuous Fours: can p force a win if every move makes a four
 * (opponent must block the single winning cell) and the last move makes two?
 * Returns p's first move, or -1. `cands` = cells that could make a four now;
 * cells on lines through new stones are added as the search goes.
 */
function vcf(b, rules, p, opp, cands, depth, deadline, W) {
  const K = rules.winLength;
  if (now() > deadline) return -1;
  const g = ghostOf(b, rules, p);
  const fours = [];
  for (const c of cands) {
    if (!canLand(b, c)) continue;
    const inf = lineInfo(b, c, p, K, W, g);
    if (inf.win || inf.wins.length >= 2) return c;
    if (inf.wins.length === 1) fours.push([c, inf.wins[0], inf.score]);
  }
  if (depth <= 1) return -1;
  fours.sort((a, c) => c[2] - a[2]);
  for (const [c, wcell] of fours) {
    if (now() > deadline) return -1;
    const u1 = applyMove(b, p, c, rules);
    if (!u1) continue;
    // If the forced block also wins or makes a four for the opponent, this line fails.
    const oi = lineInfo(b, wcell, opp, K, W, ghostOf(b, rules, opp));
    if (oi.win || oi.wins.length > 0 || b.cells[wcell] !== EMPTY) { undoMove(b, u1); continue; }
    const u2 = applyMove(b, opp, wcell, rules);
    if (!u2) { undoMove(b, u1); continue; }
    const next = extend(b, cands, [u1.land], K);
    const r = vcf(b, rules, p, opp, next, depth - 1, deadline, W);
    undoMove(b, u2);
    undoMove(b, u1);
    if (r >= 0) return c;
  }
  return -1;
}

function extend(b, cands, stones, K) {
  const set = new Set();
  const out = [];
  for (const c of cands) if (b.cells[c] === EMPTY && !set.has(c)) { set.add(c); out.push(c); }
  for (const s of stones) {
    const x0 = s % b.w, y0 = (s / b.w) | 0;
    for (const [dx, dy] of DIRS) {
      for (let off = -(K - 1); off <= K - 1; off++) {
        const x = x0 + dx * off, y = y0 + dy * off;
        if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
        const j = y * b.w + x;
        if (b.cells[j] === EMPTY && !set.has(j)) { set.add(j); out.push(j); }
      }
    }
  }
  return out;
}

// ------------------------------------------------------ exact small-board solver

const ABORT = {};
const EXACT = 0, LOWER = 1, UPPER = 2;

/**
 * Negamax + alpha-beta + transposition table. Win = 1 + empty cells left (faster wins score higher).
 * Gives up (returns -1) at `deadline`; 3x3 and 4x4 finish in well under a millisecond to a few ms.
 */
function solveSmall(b, rules, me, opp, rng, deadline) {
  const cells = b.cells;
  const tt = new Map();
  let nodes = 0;
  const key = (p) => {
    let s = String(p);
    for (let i = 0; i < cells.length; i++) s += cells[i];
    return s;
  };
  const moves = () => {
    const out = [];
    for (let i = 0; i < cells.length; i++) if (canLand(b, i)) out.push(i);
    return out;
  };
  const empties0 = () => { let e = 0; for (let i = 0; i < cells.length; i++) if (cells[i] === EMPTY) e++; return e; };

  function nega(p, q, alpha, beta, empties) {
    if ((++nodes & 255) === 0 && now() > deadline) throw ABORT; // too big: fall back to heuristics
    const k = key(p);
    const e = tt.get(k);
    if (e) {
      if (e.f === EXACT) return e.v;
      if (e.f === LOWER) alpha = Math.max(alpha, e.v);
      else beta = Math.min(beta, e.v);
      if (alpha >= beta) return e.v;
    }
    const a0 = alpha;
    const ms = moves();
    if (!ms.length) return 0;
    let best = -Infinity;
    for (const m of ms) {
      const u = applyMove(b, p, m, rules);
      let v;
      try { v = u.won ? 1 + empties : -nega(q, p, -beta, -alpha, empties - 1); } finally { undoMove(b, u); }
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    tt.set(k, { v: best, f: best <= a0 ? UPPER : best >= beta ? LOWER : EXACT });
    return best;
  }

  try {
    const E = empties0();
    const ms = moves();
    let best = -Infinity, bestMoves = [];
    for (const m of ms) {
      const u = applyMove(b, me, m, rules);
      let v;
      try { v = u.won ? 1 + E : -nega(opp, me, -Infinity, Infinity, E - 1); } finally { undoMove(b, u); }
      if (v > best) { best = v; bestMoves = [m]; } else if (v === best) bestMoves.push(m);
    }
    return bestMoves[Math.floor(rng() * bestMoves.length)];
  } catch (err) {
    if (err === ABORT) return -1;
    throw err;
  }
}
