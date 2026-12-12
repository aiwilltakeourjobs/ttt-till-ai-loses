// node test.mjs   (no dependencies)
// Checks: rules + twists, immediate wins, blocks, perfect play on 3x3 / 4x4, speed on 100x100.

import {
  createBoard, cloneBoard, place, applyMove, undoMove, resolveLanding, checkWinAt, winningLine, canLand, rng32,
  EMPTY, ROCK, STAR, T_BOMB, T_SURGE, T_DOWN, T_RIGHT,
  chooseMove, DIFFICULTY, levelConfig, playGame, paramsFor, skillFor, aiSkillFor, aiModeFor, twistsFor, isBoss, MODES, MAX_LEVEL,
} from '../../src/ai/index.js';
import { migrate, sanitize, SAVE_VERSION } from '../../src/save-schema.js';
import { BOARD3, transformBoard, symmetriesFor } from '../../src/ai/levels.js';
import { makeForcedWin } from './forced-win.mjs';

let failed = 0, passed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};
const SKILLS = Object.keys(DIFFICULTY);

// ------------------------------------------------- early boards ask something
{
  const rocksOf = (cfg) => { const r = []; cfg.board.cells.forEach((v, i) => v === ROCK && r.push(i)); return r; };
  // an open 4x4 (3 in a row) is a forced win on the 3rd stone: the reason board 3 has its own layouts
  const fw4 = makeForcedWin(4, 3);
  check('open 4x4 K3 is a 3-stone forced win (why board 3 needs rocks)', fw4([], 4) === 3);
  const depths = new Set();
  let bad = 0;
  for (let attempt = 0; attempt < BOARD3.length * 8; attempt++) {
    const cfg = levelConfig(3, attempt + 1);
    const d = fw4(rocksOf(cfg), 7);
    depths.add(d);
    if (!(d >= 4 && d <= 5) || cfg.winLength !== 3) bad++;
  }
  check(`board 3: every layout and copy needs 4-5 stones to force a win (${BOARD3.length * 8} boards)`, bad === 0, `depths seen: ${[...depths].join(', ')}`);
  for (const L of [4, 5]) {
    const n = L + 1, fw = makeForcedWin(n, 4);
    let quick = 0;
    for (let a = 0; a < 8; a++) if (fw(rocksOf(levelConfig(L, a + 1)), 4) <= 4) quick++;
    check(`board ${L} (${n}x${n}, 4 in a row): no forced win in 4 stones, all 8 copies`, quick === 0);
  }
  // retries: mirror / rotated copies, same features
  const count = (b, f) => { let k = 0; for (let i = 0; i < b.cells.length; i++) if (f(b, i)) k++; return k; };
  let same = true, differs = false;
  for (const L of [5, 12, 25, 47, 99]) {
    const a = levelConfig(L, 1).board, b = levelConfig(L, 2).board;
    for (const f of [(x, i) => x.cells[i] === ROCK, (x, i) => x.tiles[i] === T_BOMB, (x, i) => x.cells[i] === 1, (x, i) => x.tiles[i] >= T_DOWN]) if (count(a, f) !== count(b, f)) same = false;
    if (a.cells.some((v, i) => v !== b.cells[i]) || a.tiles.some((v, i) => v !== b.tiles[i])) differs = true;
  }
  check('a retry plays a mirror / rotated copy: same rocks, bombs, outposts and arrows', same && differs);
  // arrows turn with the board; boards 10-14 (all arrows down) only mirror left-right
  const g = createBoard(3);
  g.tiles[1] = T_DOWN;
  check('transformBoard turns slide arrows (swap x/y: down -> right)', transformBoard(g, 4).tiles[3] === T_RIGHT);
  let downOnly = true;
  for (let a = 1; a <= 4; a++) levelConfig(12, a).board.tiles.forEach((t) => { if (t > T_DOWN) downOnly = false; });
  check('boards 10-14 keep every arrow pointing down on retries', downOnly && symmetriesFor(12).length === 2);
}

// ---------------------------------------------------------------- outposts
{
  let bad = 0, pairs = 0;
  for (let level = 20; level <= 99; level++) {
    const cfg = levelConfig(level, 1), b = cfg.board, n = cfg.size;
    const xs = [], os = [];
    b.cells.forEach((v, i) => (v === 1 ? xs.push(i) : v === 2 ? os.push(i) : 0));
    if (xs.length !== os.length) bad++;
    for (const i of xs) {
      const x = i % n;
      const ok = (x + 2 < n && b.cells[i + 2] === 2) || (x - 2 >= 0 && b.cells[i - 2] === 2);
      if (!ok) bad++;
      pairs++;
    }
  }
  check('outposts: every X outpost has its O exactly two cells away (levels 20-99)', bad === 0 && pairs > 0, `${pairs} pairs`);
}

// ---------------------------------------------------------------- rules / twists
{
  const b = createBoard(5);
  const R = { winLength: 3, players: [1, 2] };
  place(b, 6, 2); place(b, 8, 2); b.tiles[7] = T_BOMB; place(b, 12, 1);
  const before = cloneBoard(b);
  const u = applyMove(b, 1, 7, R);
  check('bomb removes adjacent enemy pieces only', b.cells[6] === EMPTY && b.cells[8] === EMPTY && b.cells[12] === 1 && b.tiles[7] === 0);
  undoMove(b, u);
  check('undo restores bomb, pieces and order', b.cells.join() === before.cells.join() && b.tiles.join() === before.tiles.join()
    && JSON.stringify(b.order) === JSON.stringify(before.order));

  const g = createBoard(5);
  for (let y = 0; y < 5; y++) g.tiles[y * 5 + 2] = T_DOWN;
  check('slide: piece drops to the bottom of a chute', resolveLanding(g, 2) === 22);
  place(g, 22, 1);
  check('slide: stacks on the piece below', resolveLanding(g, 2) === 17 && canLand(g, 17) && !canLand(g, 12));
  g.tiles[0] = T_RIGHT; place(g, 1, ROCK);
  check('slide: arrow blocked by a rock stays put', resolveLanding(g, 0) === 0);

  const d = createBoard(9);
  const RD = { winLength: 5, players: [1, 2], decay: 3 };
  for (const i of [0, 2, 4]) applyMove(d, 1, i, RD);
  applyMove(d, 1, 6, RD);
  check('fading ink: oldest piece fades past the cap', d.cells[0] === EMPTY && d.order[1].join() === '2,4,6');

  const w = createBoard(9);
  const RW = { winLength: 5, players: [1, 2], decay: 4 };
  for (const i of [0, 1, 2, 3]) place(w, i, 1);
  const uw = applyMove(w, 1, 4, RW);
  check('fading ink: a win counts before your oldest piece fades', uw.won === true);

  // review repro: decay 4, K 4; the winning 5th piece must not fade the line's first piece
  const wf = createBoard(9);
  const RF = { winLength: 4, players: [1, 2], decay: 4 };
  for (const i of [0, 1, 2, 40]) applyMove(wf, 1, i, RF);
  const before5 = cloneBoard(wf);
  const uf = applyMove(wf, 1, 3, RF);
  check('fading ink: a winning move keeps its whole line', uf.won && wf.cells[0] === 1 && uf.removed.length === 0
    && winningLine(wf, 3, 1, 4)?.length >= 4);
  undoMove(wf, uf);
  check('fading ink: undo of a winning move restores the board', wf.cells.join() === before5.cells.join()
    && JSON.stringify(wf.order) === JSON.stringify(before5.order));

  const s = createBoard(7);
  place(s, 0, 1); place(s, 1, STAR); place(s, 2, 1);
  check('star stone counts for player 1', checkWinAt(s, 2, 1, 3));
  place(s, 8, 2); place(s, 15, 2);
  // (1,1)? star at index 1 = (1,0); player 2 line (1,0)-(1,1)-(1,2) = 1, 8, 15
  check('star stone counts for player 2 too', checkWinAt(s, 15, 2, 3));

  const sg = createBoard(5);
  sg.tiles[12] = T_SURGE;
  const us = applyMove(sg, 1, 12, { winLength: 4, players: [1, 2] });
  check('surge tile grants an extra placement once', us.extra === true && sg.tiles[12] === 0);
}

// ------------------------------------------------ random tactical positions
// Build a position where `owner` has exactly one way to complete a line now.
function tacticalPosition(size, K, owner, other, r) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const b = createBoard(size);
    const R = { winLength: K, players: [1, 2] };
    // noise stones, kept sparse
    const noise = Math.min(size * size * 0.15, 40);
    for (let k = 0; k < noise; k++) {
      const i = Math.floor(r() * size * size);
      if (b.cells[i] === EMPTY) place(b, i, r() < 0.5 ? 1 : 2);
    }
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    const [dx, dy] = dirs[Math.floor(r() * 4)];
    const x0 = Math.floor(r() * size), y0 = Math.floor(r() * size);
    const x1 = x0 + dx * (K - 1), y1 = y0 + dy * (K - 1);
    if (x1 < 0 || y1 < 0 || x1 >= size || y1 >= size) continue;
    const gapK = Math.floor(r() * K);
    let gap = -1;
    for (let k = 0; k < K; k++) {
      const i = (y0 + dy * k) * size + (x0 + dx * k);
      if (k === gapK) { b.cells[i] = EMPTY; gap = i; } else { b.cells[i] = owner; }
    }
    for (let p = 1; p <= 2; p++) { b.order[p] = []; }
    for (let i = 0; i < b.cells.length; i++) if (b.cells[i] === 1 || b.cells[i] === 2) b.order[b.cells[i]].push(i);
    // exactly one winning cell for owner, none for `other`
    const winsFor = (p) => {
      const out = [];
      for (let i = 0; i < b.cells.length; i++) {
        if (b.cells[i] !== EMPTY) continue;
        b.cells[i] = p; if (checkWinAt(b, i, p, K)) out.push(i); b.cells[i] = EMPTY;
      }
      return out;
    };
    // nobody may have already won
    let already = false;
    for (let i = 0; i < b.cells.length && !already; i++) {
      const v = b.cells[i];
      if ((v === 1 || v === 2) && checkWinAt(b, i, v, K)) already = true;
    }
    if (already) continue;
    const ow = winsFor(owner), tw = winsFor(other);
    if (ow.length === 1 && ow[0] === gap && tw.length === 0) return { b, R, gap };
  }
  return null;
}

{
  const r = rng32(42);
  const sizes = [[3, 3], [5, 4], [9, 5], [15, 5], [40, 5], [100, 5]];
  // Takes an immediate win (even when the opponent also threatens one).
  for (const skill of SKILLS) {
    let ok = 0, total = 0;
    for (const [size, K] of sizes) {
      for (let t = 0; t < 10; t++) {
        const pos = tacticalPosition(size, K, 2, 1, r);
        if (!pos) continue;
        total++;
        const m = chooseMove(pos.b, pos.R, 2, { difficulty: skill, rng: r });
        if (m && m.index === pos.gap) ok++;
      }
    }
    check(`takes immediate wins [${skill}]`, ok === total, `${ok}/${total}`);
  }
  // Blocks an immediate loss (skill >= easy; novice blocks only ~70% by design).
  for (const skill of SKILLS) {
    let ok = 0, total = 0;
    for (const [size, K] of sizes) {
      for (let t = 0; t < 10; t++) {
        const pos = tacticalPosition(size, K, 1, 2, r);
        if (!pos) continue;
        total++;
        const m = chooseMove(pos.b, pos.R, 2, { difficulty: skill, rng: r });
        if (m && m.index === pos.gap) ok++;
      }
    }
    if (skill === 'novice') console.log(`info  blocks immediate losses [novice] ${ok}/${total} (by design it sometimes misses)`);
    else check(`blocks immediate losses [${skill}]`, ok === total, `${ok}/${total}`);
  }
}

// ------------------------------------------------ opponent modes: honest losses
{
  // Medium and Hard never skip a one-move block, at any skill the game can reach
  // (every level, every loss streak of the dynamic difficulty, plus the raw extremes).
  let bad = 0;
  for (const mode of ['medium', 'hard']) {
    for (let L = 1; L <= MAX_LEVEL; L++) {
      for (const losses of [0, 1, 3, 10, 50]) if (paramsFor(skillFor(L, mode, losses), aiModeFor(L, mode)).blockChance !== 1) bad++;
    }
    for (const sk of [0, 0.01, 0.1, 0.5, 1]) if (paramsFor(sk, mode).blockChance !== 1) bad++;
  }
  check('Medium / Hard: block chance is 1 on every level and loss streak', bad === 0, `${bad} misses`);

  const r = rng32(1234);
  const sizes = [[3, 3], [4, 3], [5, 4], [6, 4], [7, 4], [9, 5], [15, 5], [40, 5]];
  for (const mode of ['medium', 'hard']) {
    let ok = 0, total = 0;
    for (const sk of [0, 0.05, 0.1, 0.3, 0.6, 0.92]) {
      for (const [size, K] of sizes) {
        for (let t = 0; t < 6; t++) {
          const pos = tacticalPosition(size, K, 1, 2, r);
          if (!pos) continue;
          total++;
          const m = chooseMove(pos.b, pos.R, 2, { skill: sk, mode, rng: r });
          if (m && m.index === pos.gap) ok++;
        }
      }
    }
    check(`never skips a 1-move block [${mode}, skills 0-0.92]`, ok === total, `${ok}/${total}`);
  }
  {
    // Easy is allowed to miss: it should, sometimes, but not most of the time
    let ok = 0, total = 0;
    for (let t = 0; t < 200; t++) {
      const pos = tacticalPosition(7, 4, 1, 2, r);
      if (!pos) continue;
      total++;
      const m = chooseMove(pos.b, pos.R, 2, { skill: skillFor(6, 'easy'), mode: 'easy', rng: r });
      if (m && m.index === pos.gap) ok++;
    }
    check('Easy blocks most threats but misses some', ok < total && ok > total * 0.5, `${ok}/${total} blocked`);
  }
  {
    let order = 0, floor = 0;
    for (let L = 1; L <= MAX_LEVEL; L++) {
      const e = aiSkillFor(L, undefined, 'easy'), m = aiSkillFor(L, undefined, 'medium'), h = aiSkillFor(L, undefined, 'hard');
      if (!(e <= m && m <= h)) order++;
      if (skillFor(L, 'hard', 20) < skillFor(L, 'medium', 0)) floor++;
    }
    check('skill: Easy <= Medium <= Hard on every level; Hard never drops below Medium', order === 0 && floor === 0, `${order} / ${floor}`);
    check('the 2x2 and 3x3 warm-ups play Hard as Medium', aiModeFor(2, 'hard') === 'medium' && aiModeFor(3, 'hard') === 'hard' && MODES.join() === 'easy,medium,hard');
  }
}

// --------------------------------------------------------------- level order
{
  const first = [...Array(MAX_LEVEL).keys()].map((k) => k + 1).find((L) => twistsFor(L).some((t) => t === 'rocks' || t === 'bombs'));
  let plain = 0;
  for (let L = 3; L <= 10; L++) if (!twistsFor(L).filter((t) => t !== 'scatter').length) plain++;
  check('first twist board (rocks or bombs) by board 4; boards 3-10 all have a twist', first <= 4 && plain === 0, `first ${first}`);
  let bosses = 0;
  for (let L = 1; L <= MAX_LEVEL; L++) if (isBoss(L) !== (L % 10 === 9) || (isBoss(L) && levelConfig(L).first !== 2)) bosses++;
  check('a boss (AI first) on every 10th board', bosses === 0);
  let bad = 0;
  // board 3 is the exception: its rocks sit in the middle on purpose (to break the 3-move fork, above)
  for (let L = 4; L <= 9; L++) {
    const c = levelConfig(L), n = c.size, b = c.board;
    const lo = Math.floor((n - 1) / 2), hi = Math.ceil((n - 1) / 2);
    let features = 0;
    for (let i = 0; i < b.cells.length; i++) {
      const has = b.cells[i] === ROCK || b.tiles[i] === T_BOMB;
      if (!has) continue;
      features++;
      const x = i % n, y = (i / n) | 0;
      if (x >= lo && x <= hi && y >= lo && y <= hi) bad++;
    }
    if (!features) bad++;
  }
  check('boards 4-9: a few rocks / bombs, never on the centre cells (board 3 has its own layouts)', bad === 0 && levelConfig(3).board.cells.includes(ROCK));
}

// -------------------------------------------------------------------- saves
{
  const v1 = { v: 1, best: 12, next: 13, stars: '332211', settings: { music: 0.3, sfx: false, threatArrows: true, aimConfirm: 'off' } };
  const m = migrate(v1);
  check('save v1 -> v3: Medium, no Hard wins, own threats auto, old settings kept', m.v === SAVE_VERSION && SAVE_VERSION === 3 && m.mode === 'medium' && m.hard === ''
    && m.settings.myThreats === 'auto' && m.settings.threatArrows === true && m.settings.sfx === false && m.settings.aimConfirm === 'off' && m.best === 12);
  const f = migrate(null);
  check('fresh save: Medium, AI threats on, own threats auto (boards 1-2 and Easy)', f.mode === 'medium' && f.settings.threatArrows && f.settings.myThreats === 'auto');
  const on2 = migrate({ v: 2, settings: { myThreats: true } }), off2 = migrate({ v: 2, settings: { myThreats: false } });
  check('save v2 -> v3: a chosen "on" stays on, the old default "off" becomes auto', on2.settings.myThreats === true && off2.settings.myThreats === 'auto');
  const bad2 = sanitize({ v: 2, mode: 'nightmare', hard: '1x1', run: { level: 3, moves: [], mode: 'hard' } });
  check('save: unknown mode -> Medium, broken Hard marks dropped, a run keeps its mode', bad2.mode === 'medium' && bad2.hard === '' && bad2.run.mode === 'hard');
}

// --------------------------------------------- perfect play: exhaustive trees
function exhaustive(size, K, aiFirst, seed) {
  const b = createBoard(size);
  const R = { winLength: K, players: aiFirst ? [2, 1] : [1, 2] };
  const rng = rng32(seed);
  const res = { games: 0, aiWins: 0, draws: 0, aiLosses: 0 };
  const full = () => b.cells.indexOf(EMPTY) === -1;
  function aiTurn() {
    const m = chooseMove(b, R, 2, { difficulty: 'perfect', rng });
    const u = applyMove(b, 2, m.index, R);
    if (u.won) { res.games++; res.aiWins++; } else if (full()) { res.games++; res.draws++; } else humanTurn();
    undoMove(b, u);
  }
  function humanTurn() {
    for (let i = 0; i < b.cells.length; i++) {
      if (b.cells[i] !== EMPTY) continue;
      const u = applyMove(b, 1, i, R);
      if (u.won) { res.games++; res.aiLosses++; } else if (full()) { res.games++; res.draws++; } else aiTurn();
      undoMove(b, u);
    }
  }
  if (aiFirst) aiTurn(); else humanTurn();
  return res;
}

for (const aiFirst of [false, true]) {
  let agg = { games: 0, aiWins: 0, draws: 0, aiLosses: 0 };
  for (const seed of [1, 2, 3]) {
    const r = exhaustive(3, 3, aiFirst, seed);
    for (const k in agg) agg[k] += r[k];
  }
  check(`perfect never loses on 3x3, AI ${aiFirst ? 'first' : 'second'} (every opponent line, 3 seeds)`,
    agg.aiLosses === 0, JSON.stringify(agg));
}
{
  const t = performance.now();
  const r = exhaustive(4, 3, true, 7);
  check('perfect always wins 4x4 / 3-in-a-row going first (every opponent line)',
    r.aiLosses === 0 && r.draws === 0, `${JSON.stringify(r)} in ${Math.round(performance.now() - t)} ms`);
}
{
  const b = createBoard(3);
  const g = playGame({ board: b, rules: { winLength: 3, players: [1, 2] } }, {
    1: (bb, R, p) => chooseMove(bb, R, p, { difficulty: 'perfect', rng: rng32(5) }).index,
    2: (bb, R, p) => chooseMove(bb, R, p, { difficulty: 'perfect', rng: rng32(6) }).index,
  });
  check('perfect vs perfect on 3x3 is a draw', g.winner === 0);
}
{
  // 2x2 tutorial: the player (first) always wins on their 2nd move whatever the AI does.
  let ok = true;
  for (let a = 0; a < 4; a++) for (let o = 0; o < 4; o++) {
    if (o === a) continue;
    for (let c = 0; c < 4; c++) {
      if (c === a || c === o) continue;
      const b = createBoard(2); const R = { winLength: 2, players: [1, 2] };
      applyMove(b, 1, a, R); applyMove(b, 2, o, R);
      if (!applyMove(b, 1, c, R).won) ok = false;
    }
  }
  check('2x2 / 2-in-a-row: the first player wins on move 2, always', ok);
}

// ------------------------------------------------------------------ timing
function midgame(size, stones, r, lvl = null) {
  const cfg = lvl ? levelConfig(lvl) : null;
  const b = cfg ? cloneBoard(cfg.board) : createBoard(size);
  const R = cfg ? cfg.rules : { winLength: 5, players: [1, 2] };
  // clustered, game-like stones: several fronts, alternating colours, no finished lines
  const fronts = 1 + Math.floor(stones / 40);
  const centres = Array.from({ length: fronts }, () => [8 + Math.floor(r() * (size - 16)), 8 + Math.floor(r() * (size - 16))]);
  let placed = 0, p = 1, guard = 0;
  while (placed < stones && guard++ < stones * 50) {
    const [cx, cy] = centres[Math.floor(r() * fronts)];
    const x = cx + Math.round((r() - 0.5) * 12), y = cy + Math.round((r() - 0.5) * 12);
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    const i = y * size + x;
    if (b.cells[i] !== EMPTY || !canLand(b, i)) continue;
    b.cells[i] = p;
    if (checkWinAt(b, i, p, R.winLength)) { b.cells[i] = EMPTY; continue; }
    b.order[p].push(i);
    placed++; p = 3 - p;
  }
  return { b, R };
}

{
  const r = rng32(99);
  // warm up the JIT the way a real game does (first move of a session)
  const w = midgame(100, 60, r);
  for (let k = 0; k < 5; k++) chooseMove(w.b, w.R, 2, { difficulty: 'expert', rng: r });

  const rows = [];
  for (const [label, stones, lvl] of [['100x100, 30 stones', 30], ['100x100, 120 stones', 120],
    ['100x100, 400 stones', 400], ['level 99 board (all twists) + 120 stones', 120, 99],
    ['level 69 board (fading ink) + 60 stones', 60, 69]]) {
    for (const skill of ['medium', 'expert', 'perfect']) {
      const times = [];
      for (let k = 0; k < 25; k++) {
        const { b, R } = midgame(100, stones, r, lvl);
        const me = R.players.includes(3) ? 2 : 2;
        const t = performance.now();
        chooseMove(b, R, me, { difficulty: skill, rng: r });
        times.push(performance.now() - t);
      }
      times.sort((a, c) => a - c);
      rows.push({ label, skill, median: times[12], p95: times[23], max: times[24] });
    }
  }
  console.log('\nTiming (ms per move, 25 positions each, Node ' + process.version + ')');
  console.log('position'.padEnd(44) + 'skill'.padEnd(9) + 'median   p95     max');
  for (const x of rows) {
    console.log(x.label.padEnd(44) + x.skill.padEnd(9) + x.median.toFixed(1).padStart(6) + x.p95.toFixed(1).padStart(8) + x.max.toFixed(1).padStart(8));
  }
  // small boards where 'perfect' tries the exact solver (it must give up in time)
  for (const [size, K, stones] of [[4, 3, 1], [5, 4, 9], [5, 4, 10], [7, 4, 33]]) {
    const times = [];
    for (let k = 0; k < 25; k++) {
      const b = createBoard(size);
      let p = 1, n = 0;
      while (n < stones) { const i = Math.floor(r() * size * size); if (!b.cells[i]) { place(b, i, p); p = 3 - p; n++; } }
      const t = performance.now();
      chooseMove(b, { winLength: K, players: [1, 2] }, p, { difficulty: 'perfect', rng: r });
      times.push(performance.now() - t);
    }
    times.sort((a, c) => a - c);
    rows.push({ label: `${size}x${size} K${K}, ${stones} random stones (solver)`, skill: 'perfect', median: times[12], p95: times[23], max: times[24] });
  }
  console.log('');
  for (const x of rows.slice(-4)) {
    console.log(x.label.padEnd(44) + x.skill.padEnd(9) + x.median.toFixed(1).padStart(6) + x.p95.toFixed(1).padStart(8) + x.max.toFixed(1).padStart(8));
  }
  const worst = Math.max(...rows.map((x) => x.max));
  check('every move under 50 ms (100x100 boards and solver boards)', worst < 50, `worst ${worst.toFixed(1)} ms`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
