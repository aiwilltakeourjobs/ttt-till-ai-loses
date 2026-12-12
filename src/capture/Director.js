import Phaser from 'phaser';
import { getSave, freezeSave } from '../save.js';
import { layout } from '../layout.js';
import { buildBoardTextures } from '../theme.js';
import { CELL } from '../config.js';
import { RUN_GEN } from '../scenes/Game.js';
import { levelConfig, applyMove, undoMove, cloneBoard, chooseMove, resolveLanding, EMPTY, T_PLAIN, T_BOMB, PLAYER, AI, DIRS } from '../ai/index.js';

// Dev-only preview-video director (CrazyGames listing): /?capture=video&concept=final&w=1920&h=1080&set=landscape
//
// It plays a scripted highlight reel through the real Game, Hud and Overlay scenes and saves every
// frame. The game loop is put to sleep and stepped by hand at exactly 30 fps, so the result doesn't
// depend on tab throttling: each step renders one frame, which is POSTed to the dev server and saved
// as videos/frames/<set>/f00000.png (vite.config.js). tools/video/encode.sh turns the frames into the MP4.
//
// The reel (18 s): the cover (0.7 s), a 2x2 win, the board growing to 3x3 and a win there,
// a bomb blasting open a line on 5x5, a boss win with confetti and the win card on 10x10, then a
// huge late board in another theme and skin, with the camera pulling back to show all of it.
// Cuts jump straight into set-up positions (a saved run, replayed) and play at normal speed.
// The AI's replies in the scripted parts are queued; elsewhere the real AI plays.

const FPS = 30;
const DT = 1000 / FPS;
const COVER_S = 0.7;
// the late board: 39x39 Minefield. Much bigger and the zoomed-out board turns to a moire of lines.
const BIG = 38;

const inLine = (n, i, j) => Math.max(Math.abs((i % n) - (j % n)), Math.abs(((i / n) | 0) - ((j / n) | 0)));
const near = (n, i, j) => i !== j && inLine(n, i, j) === 1;

/** Every run of k cells in a straight line on an n x n board. */
function lines(n, k) {
  const out = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      for (const [dx, dy] of DIRS) {
        const ex = x + dx * (k - 1), ey = y + dy * (k - 1);
        if (ex < 0 || ey < 0 || ex >= n || ey >= n) continue;
        out.push(Array.from({ length: k }, (_, t) => (y + dy * t) * n + (x + dx * t)));
      }
    }
  }
  return out;
}

/** Play setup moves on a copy (alternating in turn order), then the live script; true if it all works out. */
function check(cfg, setup, live) {
  const b = cloneBoard(cfg.board);
  for (const [p, i] of setup) {
    const u = applyMove(b, p, i, cfg.rules);
    if (!u || u.won || u.land !== i || u.removed.length) return false;
  }
  for (let t = 0; t < live.length; t++) {
    const [p, i, expect] = live[t];
    if (resolveLanding(b, i) !== i) return false;
    const u = applyMove(b, p, i, cfg.rules);
    if (!u || u.won !== (expect === 'win') || (expect === 'blast' && !u.removed.length)) return false;
  }
  return true;
}

/** Interleave the two sides' setup stones in turn order (who moves first decides the shape). */
function interleave(order, xs, os) {
  const q = { [PLAYER]: [...xs], [AI]: [...os] }, out = [];
  for (let t = 0; q[PLAYER].length || q[AI].length; t++) {
    const p = order[t % order.length];
    if (!q[p].length) return null;
    out.push([p, q[p].shift()]);
  }
  return out;
}

export class DirectorScene extends Phaser.Scene {
  constructor() {
    super('Director');
  }

  create() {
    const q = new URLSearchParams(location.search);
    this.set = q.get('set') || 'landscape';
    // &only=0,5 plays just those parts of the reel (for working on one shot; the full reel is the default)
    this.only = q.get('only') ? q.get('only').split(',').map(Number) : null;
    this.frame = 0;
    this.inflight = [];
    this.aiQueue = [];
    this.T = performance.now() + 1000;
    // play with a throwaway copy of the save: silent, default look, no tutorial cards
    freezeSave();
    const s = getSave();
    Object.assign(s.settings, { sfx: false, music: 0, haptics: false, myThreats: false, aimConfirm: false });
    s.cosmetics = { theme: 'paper', skin: 'classic' };
    s.mode = 'medium';
    s.run = null;
    // the HUD at the size it has on the game's usual 720 px short side, so it looks as it does on a screen
    layout.uiMin = Math.min(this.scale.width, this.scale.height) / 720;
    window.videoDone = null;
    Promise.resolve().then(() => this.run()).catch((e) => {
      console.error(e);
      window.videoDone = `error: ${e.message}`;
    });
  }

  // ------------------------------------------------------------------ frames

  /** Step the game one frame and save it (a few uploads in flight at once). */
  async tick() {
    this.T += DT;
    this.game.step(this.T, DT);
    const i = this.frame++;
    const up = new Promise((res, rej) => {
      // toBlob copies the canvas now; the encoding and upload finish in the background
      this.game.canvas.toBlob((blob) => {
        fetch(`__frame?set=${this.set}&i=${i}`, { method: 'POST', body: blob }).then((r) => (r.ok ? res() : rej(new Error(`frame ${i}: ${r.status}`))), rej);
      }, 'image/png');
    });
    this.inflight.push(up);
    if (this.inflight.length >= 6) await this.inflight.shift();
  }

  async wait(s) {
    for (let k = Math.round(s * FPS); k > 0; k--) await this.tick();
  }

  async until(pred, maxS = 4) {
    for (let k = 0; k < maxS * FPS && !pred(); k++) await this.tick();
    if (!pred()) throw new Error(`timed out waiting (frame ${this.frame})`);
  }

  get G() {
    return this.scene.get('Game');
  }

  /** The player's move as a player makes it: the hover ghost on the cell for a moment, then the tap. */
  async play(i, hoverS = 0.22) {
    const G = this.G;
    await this.until(() => G.state === 'player');
    const c = G.cellXY(i);
    G.ghost.setTexture('pX').setDisplaySize(CELL, CELL).setPosition(c.x, c.y).setVisible(true);
    await this.wait(hoverS);
    G.tryPlace(i);
  }

  /** Start a board: fresh (optionally with the grow moment) or from a saved run (setup moves). */
  async start(level, { grew = false, setup = null } = {}) {
    const s = getSave();
    const cfg = levelConfig(level, 1);
    s.seenIntros.push(...cfg.twists, 'outposts');
    s.run = setup ? { level, gen: RUN_GEN, seed: 1, mode: s.mode, moves: setup, undos: 0, hints: 0 } : null;
    const data = { level, grew, resume: !!setup };
    if (this.scene.isActive('Game') || this.scene.isPaused('Game')) this.G.restartAt(level, data);
    else this.scene.launch('Game', data);
    await this.tick();
  }

  /** Queue the AI's next replies; it plays them with its usual thinking pause and drop. */
  hookAi() {
    const G = this.G;
    const orig = Object.getPrototypeOf(G).aiMove;
    G.aiMove = (who) => {
      if (G.over || G.current !== who) return;
      const i = this.aiQueue.shift();
      if (i == null) return orig.call(G, who);
      const u = G.doMove(who, i);
      if (!u) return G.afterMove(who, u);
      G.state = 'anim';
      const ms = 200 + Math.max(0, G.slidePath(i, u.land).length - 1) * 70;
      G.aiTimer = G.time.delayedCall(ms, () => G.afterMove(who, u));
    };
  }

  // ----------------------------------------------------------- set-ups

  /** 5x5 (4 in a row) with bombs: X's line is blocked by an O next to a bomb; the bomb clears it. */
  bombSetup(level) {
    const cfg = levelConfig(level, 1), b = cfg.board, n = cfg.size, K = cfg.winLength;
    const free = (i) => b.cells[i] === EMPTY && b.tiles[i] === T_PLAIN;
    const bombs = b.tiles.map((t, i) => (t === T_BOMB && b.cells[i] === EMPTY ? i : -1)).filter((i) => i >= 0);
    for (const B of bombs) {
      for (const L of lines(n, K)) {
        if (L.includes(B) || !L.every(free)) continue;
        for (const E of L.filter((c) => near(n, c, B))) {
          const xs = L.filter((c) => c !== E);
          const extra = b.cells.map((_, i) => i).filter((i) => free(i) && near(n, i, B) && !L.includes(i));
          for (let a = 0; a < extra.length; a++) {
            for (let c = a + 1; c < extra.length; c++) {
              const os = [E, extra[a], extra[c]];
              const setup = interleave(cfg.players, xs, os);
              if (!setup) continue;
              // the AI's reply after the blast: a cell away from the line and the bomb
              const reply = b.cells.map((_, i) => i).find((i) => free(i) && !L.includes(i) && !os.includes(i) && i !== B && inLine(n, i, B) >= 2 && !L.some((l) => near(n, l, i)));
              if (reply == null) continue;
              const live = [[PLAYER, B, 'blast'], [AI, reply], [PLAYER, E, 'win']];
              if (check(cfg, setup, live)) return { setup, bomb: B, reply, finish: E };
            }
          }
        }
      }
    }
    throw new Error('no bomb set-up found');
  }

  /** A boss board (the AI moved first): X has three in a row with room; the fourth makes an open four. */
  bossSetup(level) {
    const cfg = levelConfig(level, 1), b = cfg.board, n = cfg.size, K = cfg.winLength;
    const free = (i) => b.cells[i] === EMPTY && b.tiles[i] === T_PLAIN;
    const mid = (n / 2) | 0;
    const spans = lines(n, K + 1).filter((L) => L.every(free) && Math.abs((L[0] % n) - (L[K] % n)) === K && (L[0] / n | 0) === (L[K] / n | 0));
    // a row near the middle reads best
    spans.sort((p, q) => Math.abs(((p[0] / n) | 0) - mid) + Math.abs((p[0] % n) + K / 2 - mid) - (Math.abs(((q[0] / n) | 0) - mid) + Math.abs((q[0] % n) + K / 2 - mid)));
    for (const L of spans) {
      const xs = L.slice(1, K - 1); // K-2 stones in the middle of the span, then the live fourth
      const four = L[K - 1], end0 = L[0], end1 = L[K];
      // the AI's stones: around the group, one row above and below, never on the span
      const os = [];
      for (const c of [xs[0] - n, xs[1] + n, xs[2] - n + 1, xs[0] + n - 1, xs[2] + n]) if (c >= 0 && c < n * n && free(c) && !L.includes(c)) os.push(c);
      while (os.length > xs.length + 1) os.pop();
      if (os.length !== xs.length + 1) continue;
      const setup = interleave(cfg.players, xs, os);
      if (!setup) continue;
      const live = [[PLAYER, four], [AI, end0], [PLAYER, end1, 'win']];
      if (check(cfg, setup, live)) return { setup, four, block: end0, finish: end1 };
    }
    throw new Error('no boss set-up found');
  }

  /**
   * A late board already into the game: a real AI-vs-AI fight in the middle, plus small skirmishes
   * (no threats in them) in four other areas, so the zoomed-out board shows play all over it. Then
   * X's live move, which blocks the AI if it threatens to win, and the AI's reply, chosen here so the
   * reel never ends on an AI win. Big boards cap each side at 35 moves; this uses about 20 each.
   */
  bigSetup(level) {
    const cfg = levelConfig(level, 1), n = cfg.size, rules = cfg.rules;
    const at = (fx, fy) => Math.round(fy * (n - 1)) * n + Math.round(fx * (n - 1));
    const plain = (b, i) => b.cells[i] === EMPTY && b.tiles[i] === T_PLAIN;
    const run = (b, i, p) => {
      let best = 1;
      for (const [dx, dy] of DIRS) {
        let len = 1;
        for (const sgn of [1, -1]) {
          for (let x = (i % n) + dx * sgn, y = ((i / n) | 0) + dy * sgn; x >= 0 && y >= 0 && x < n && y < n && b.cells[y * n + x] === p; x += dx * sgn, y += dy * sgn) len++;
        }
        best = Math.max(best, len);
      }
      return best;
    };
    const winsAt = (b, p) => {
      for (let i = 0; i < b.cells.length; i++) {
        if (!plain(b, i)) continue;
        const u = applyMove(b, p, i, rules);
        const won = u && u.won;
        if (u) undoMove(b, u);
        if (won) return i;
      }
      return -1;
    };
    for (let tries = 0; tries < 20; tries++) {
      const b = cloneBoard(cfg.board);
      const xs = [], os = [];
      const put = (p, i) => {
        applyMove(b, p, i, rules);
        (p === PLAYER ? xs : os).push(i);
      };
      // the main fight: the game's own AI on both sides, from the middle
      let i0 = at(0.5, 0.5) + tries;
      while (!plain(b, i0)) i0++;
      put(PLAYER, i0);
      let p = AI, ok = true;
      for (let k = 1; k < 16 && ok; k++, p = p === PLAYER ? AI : PLAYER) {
        const m = chooseMove(b, rules, p, { skill: 0.5, focus: (p === PLAYER ? os : xs).at(-1), timeBudgetMs: 40 });
        if (!m || !plain(b, m.index)) { ok = false; break; }
        const u = applyMove(b, p, m.index, rules);
        undoMove(b, u);
        if (u.won) { ok = false; break; }
        put(p, m.index);
      }
      if (!ok || xs.length !== os.length) continue;
      // skirmishes: a few stones each in four areas, never three in a row
      let seed = 7 + tries * 31;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (const a of [at(0.2, 0.22), at(0.8, 0.2), at(0.22, 0.8), at(0.78, 0.78)]) {
        for (let k = 0; k < 6; k++) {
          const who = k % 2 ? AI : PLAYER;
          for (let t = 0; t < 30; t++) {
            const c = a + Math.round((rnd() - 0.5) * 5) + Math.round((rnd() - 0.5) * 5) * n;
            if (c < 0 || c >= n * n || !plain(b, c) || inLine(n, c, a) > 3) continue;
            b.cells[c] = who;
            const long = run(b, c, who);
            b.cells[c] = EMPTY;
            if (long >= 3) continue;
            put(who, c);
            break;
          }
        }
      }
      if (xs.length !== os.length) continue;
      const setup = interleave(cfg.players, xs, os);
      if (!setup || !check(cfg, setup, [])) continue;
      const b2 = cloneBoard(cfg.board);
      for (const [q, i] of setup) applyMove(b2, q, i, rules);
      if (winsAt(b2, PLAYER) >= 0) continue; // X would just win: not the picture we want
      const block = winsAt(b2, AI);
      const mine = block >= 0 ? block : chooseMove(b2, rules, PLAYER, { skill: 0.8, focus: os.at(-1), timeBudgetMs: 120 }).index;
      if (!plain(b2, mine)) continue;
      const u = applyMove(b2, PLAYER, mine, rules);
      if (!u || u.won) continue;
      if (winsAt(b2, AI) >= 0) continue; // the AI would still win next: try another game
      const reply = chooseMove(b2, rules, AI, { skill: 0.8, focus: mine, timeBudgetMs: 120 }).index;
      const r = plain(b2, reply) && applyMove(b2, AI, reply, rules);
      if (!r || r.won) continue;
      // the replay ends on the player's turn with the fight's last AI stone as "last move": put the
      // fight's stones last so the camera opens on it
      return { setup: [...setup.filter(([, i]) => !inMain(i)), ...setup.filter(([, i]) => inMain(i))], mine, reply };
      function inMain(i) {
        return inLine(n, i, i0) <= 6;
      }
    }
    throw new Error('no big-board set-up found');
  }

  // ---------------------------------------------------------------- reel

  async run() {
    this.game.loop.sleep(); // from here on the director steps the game, one frame at a time
    await fetch(`__frame?set=${this.set}&i=-1`, { method: 'POST' });
    const bomb = this.bombSetup(4);
    const boss = this.bossSetup(9);
    const big = this.bigSetup(BIG);
    this.hookAi();

    const want = (k) => !this.only || this.only.includes(k);

    // 0. the cover, as the first frames
    if (want(0)) {
      this.scene.launch('Cover');
      await this.wait(COVER_S);
      this.scene.stop('Cover');
    }
    if (want(1)) await this.shot1();
    if (want(2)) await this.shot2();
    if (want(3)) await this.shot3(bomb);
    if (want(4)) await this.shot4(boss);
    if (want(5)) await this.shot5(big);

    await Promise.all(this.inflight);
    window.videoDone = `${this.set}: ${this.frame} frames (${(this.frame / FPS).toFixed(2)} s)`;
  }

  async shot1() {
    // 1. 2x2: two in a row wins
    await this.start(1);
    await this.wait(0.35);
    this.aiQueue = [3];
    await this.play(0);
    await this.play(1);
    await this.wait(1.4);
  }

  async shot2() {
    // 2. the board grows to 3x3, and a diagonal wins
    await this.start(2, { grew: true });
    await this.wait(0.6);
    this.aiQueue = [1, 5];
    await this.play(4);
    await this.play(0);
    await this.play(8);
    await this.wait(1.3);
  }

  async shot3(bomb) {
    // 3. 5x5 with bombs: the bomb clears the O blocking X's line, then X finishes it
    await this.start(4, { setup: bomb.setup });
    await this.wait(0.6);
    this.aiQueue = [bomb.reply];
    await this.play(bomb.bomb, 0.3);
    await this.play(bomb.finish);
    await this.wait(1.3);
  }

  async shot4(boss) {
    // 4. a boss board, 10x10: open four, the AI blocks one end, X wins at the other; confetti and the card
    await this.start(9, { setup: boss.setup });
    await this.wait(0.45);
    this.aiQueue = [boss.block];
    await this.play(boss.four);
    await this.play(boss.finish);
    await this.wait(1.25);
    this.G.showResult();
    await this.wait(1.6);
  }

  async shot5(big) {
    // 5. a huge late board in another look (Night theme, Neon skin): a move, the reply, then the whole board
    const s = getSave();
    s.best = Math.max(s.best, 45); // unlocks the theme (boss 40x40) ...
    s.stars = s.stars.padEnd(45, '0').split('').map((ch, i) => (i < 45 ? '3' : ch)).join(''); // ... and the skin (100 stars)
    s.cosmetics = { theme: 'night', skin: 'neon' };
    buildBoardTextures(this.G);
    await this.start(BIG, { setup: big.setup });
    await this.wait(0.6);
    this.aiQueue = [big.reply];
    await this.play(big.mine);
    await this.until(() => this.G.state === 'player', 3);
    await this.wait(0.25);
    this.G.toggleFit();
    await this.wait(2.2);
  }
}
