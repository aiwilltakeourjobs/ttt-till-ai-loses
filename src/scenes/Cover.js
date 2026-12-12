import Phaser from 'phaser';
import { FONT } from '../config.js';
import { THEMES, drawPiece } from '../theme.js';

// Cover art for the CrazyGames listing, drawn with the game's own pieces, palette and font.
// Dev only:  /?capture=cover&concept=a&w=1920&h=1080&name=cover-a-landscape
// The game is created at exactly w x h (main.js). Everything is vector (Graphics + text at
// full size), so nothing is upscaled. The frame is snapshotted and POSTed to the dev server,
// which saves covers/<name>.png (vite.config.js). Rules: the title is the only text.
//   a  "the board that grows": 2x2, 3x3 ... boards marching up into a huge grid
//   b  "X vs the AI": a big blue X facing a red O, a winning slash through the O
//   c  "the AI's last stand": a big, nearly full board with one glowing winning cell
//   final  B polished after the tester vote (docs/DESIGN.md §12.1): a 22% bigger ribbon, a faint board
//          receding to a corner (the growing-board hook), the slash drawn as the game's win capsule.
//          Saved as covers/cover-<landscape|portrait|square>.png; the videos open on it.

const T = THEMES.paper;
const INK = '#1d2536';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class CoverScene extends Phaser.Scene {
  constructor() {
    super('Cover');
  }

  create() {
    const q = new URLSearchParams(location.search);
    const W = this.scale.width, H = this.scale.height;
    this.W = W;
    this.H = H;
    this.shape = H > W * 1.1 ? 'portrait' : H > W * 0.85 ? 'square' : 'landscape';
    const concept = (q.get('concept') || 'a').toLowerCase();
    ({ a: () => this.grows(), b: () => this.versus(), c: () => this.lastStand(), final: () => this.final() }[concept] || (() => this.grows()))();
    const name = q.get('name');
    if (!name) return;
    this.time.delayedCall(500, () => {
      this.game.renderer.snapshot((img) => {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        c.getContext('2d').drawImage(img, 0, 0);
        c.toBlob(async (blob) => {
          const r = await fetch(`__capture?name=${encodeURIComponent(name)}.png`, { method: 'POST', body: blob });
          window.coverDone = `${name}.png ${r.status} ${blob.size}`;
          this.scene.pause();
        }, 'image/png');
      });
    });
  }

  // ------------------------------------------------------------------ pieces

  /** A background: vertical gradient. */
  backdrop(top, bottom) {
    const g = this.add.graphics();
    g.fillGradientStyle(top, top, bottom, bottom, 1);
    g.fillRect(0, 0, this.W, this.H);
    return g;
  }

  /** Faint grid lines over the whole frame (the "100x100" feel). */
  faintGrid(step, color, alpha, ox = 0, oy = 0) {
    const g = this.add.graphics();
    g.lineStyle(Math.max(1.5, step * 0.04), color, alpha);
    for (let x = ox % step; x <= this.W; x += step) g.lineBetween(x, 0, x, this.H);
    for (let y = oy % step; y <= this.H; y += step) g.lineBetween(0, y, this.W, y);
    return g;
  }

  /** A soft round glow: stacked translucent circles. */
  glow(x, y, r, color, strength = 1, parent = null) {
    const g = this.add.graphics();
    for (let k = 40; k >= 1; k--) {
      g.fillStyle(color, 0.018 * strength);
      g.fillCircle(x, y, (r * k) / 40);
    }
    parent?.add(g);
    return g;
  }

  /** One game piece (the Classic skin), drawn as vector graphics at size s, centred on x, y. */
  piece(shape, x, y, s, color, alpha = 1, parent = null) {
    const g = this.add.graphics();
    drawPiece(g, shape, color, 'classic');
    g.setScale(s / 128).setPosition(x - s / 2, y - s / 2).setAlpha(alpha);
    parent?.add(g);
    return g;
  }

  /**
   * A board like the game's (cream cells, grid lines, wooden-ish frame) in a container centred
   * on x, y. cells: [[col, row, 'x' | 'o', alpha?]].
   */
  board(x, y, size, n, cells = [], { angle = 0, shadow = true } = {}) {
    const c = this.add.container(x, y).setAngle(angle);
    const g = this.add.graphics();
    const pad = Math.max(6, size * 0.035), half = size / 2, cs = size / n;
    if (shadow) {
      g.fillStyle(0x000000, 0.35);
      g.fillRoundedRect(-half - pad + size * 0.02, -half - pad + size * 0.035, size + 2 * pad, size + 2 * pad, pad * 1.6);
    }
    g.fillStyle(T.major, 1);
    g.fillRoundedRect(-half - pad, -half - pad, size + 2 * pad, size + 2 * pad, pad * 1.6);
    g.fillStyle(T.board, 1);
    g.fillRect(-half, -half, size, size);
    g.lineStyle(Math.max(2, cs * 0.045), T.line, 1);
    for (let i = 1; i < n; i++) {
      g.lineBetween(-half + i * cs, -half, -half + i * cs, half);
      g.lineBetween(-half, -half + i * cs, half, -half + i * cs);
    }
    c.add(g);
    for (const [col, row, shape, alpha = 1] of cells) {
      this.piece(shape, -half + (col + 0.5) * cs, -half + (row + 0.5) * cs, cs * 0.92, shape === 'x' ? T.x : T.o, alpha, c);
    }
    c.cs = cs;
    c.at = (col, row) => ({ x: -half + (col + 0.5) * cs, y: -half + (row + 0.5) * cs });
    return c;
  }

  /** The logo: "TIC TAC TOE" in big white letters over a red "TILL THE AI LOSES" ribbon. */
  title(x, y, width, { ribbon = 1 } = {}) {
    const c = this.add.container(x, y);
    const probe = this.add.text(0, 0, 'TIC TAC TOE', { fontFamily: FONT, fontSize: '100px', fontStyle: '700' });
    const F = Math.floor((100 * width) / probe.width / 1.06);
    probe.destroy();
    const big = this.add.text(0, 0, 'TIC TAC TOE', {
      fontFamily: FONT, fontSize: `${F}px`, fontStyle: '700', color: '#ffffff', stroke: INK, strokeThickness: Math.round(F * 0.16),
    }).setOrigin(0.5);
    big.setShadow(0, Math.round(F * 0.07), '#000000', 0, true, true);
    const small = this.add.text(0, 0, 'TILL THE AI LOSES', { fontFamily: FONT, fontSize: `${Math.round(F * 0.45 * ribbon)}px`, fontStyle: '700', color: '#ffffff' }).setOrigin(0.5);
    small.setShadow(0, Math.round(F * 0.04 * ribbon), '#9c2a31', 0, false, true);
    const rw = Math.max(big.width * 0.86 * ribbon, small.width + F * 0.7 * ribbon), rh = F * 0.72 * ribbon;
    const ry = big.height / 2 + rh * 0.42;
    const rib = this.add.graphics();
    rib.fillStyle(0x000000, 0.3);
    rib.fillRoundedRect(-rw / 2, ry - rh / 2 + F * 0.08, rw, rh, rh * 0.28);
    rib.fillStyle(0xf2545b, 1);
    rib.fillRoundedRect(-rw / 2, ry - rh / 2, rw, rh, rh * 0.28);
    rib.lineStyle(Math.max(3, F * 0.06), 0x1d2536, 1);
    rib.strokeRoundedRect(-rw / 2, ry - rh / 2, rw, rh, rh * 0.28);
    small.setY(ry);
    c.add([rib, big, small]);
    // centre the whole logo (big text + ribbon) on x, y
    const top = -big.height / 2, bottom = ry + rh / 2;
    c.list.forEach((o) => { o.y -= (top + bottom) / 2; });
    c.h = bottom - top;
    return c;
  }

  // -------------------------------------------------------- A: the board that grows

  grows() {
    const { W, H } = this;
    this.backdrop(0x2e3d5e, 0x151d33);
    this.faintGrid(Math.round(Math.min(W, H) / 22), 0xffffff, 0.05);
    const r = rng(11);
    // boards from 2x2 up, each one bigger, overlapping the last like steps
    const plan = {
      landscape: { ns: [2, 3, 5, 8, 13], s0: 0.15 * H, k: 1.45, x0: 0.03 * W, base: 0.95 * H, dx: 0.92, dy: 0, title: [0.26 * W, 0.24 * H, 0.48 * W] },
      portrait: { ns: [2, 3, 5, 8, 13], s0: 0.19 * W, k: 1.45, x0: 0.05 * W, base: 0.33 * H, dx: 0.62, dy: 0.72, title: [0.5 * W, 0.15 * H, 0.9 * W] },
      square: { ns: [2, 3, 5, 9], s0: 0.17 * H, k: 1.5, x0: 0.04 * W, base: 0.96 * H, dx: 0.9, dy: 0, title: [0.5 * W, 0.19 * H, 0.86 * W] },
    }[this.shape];
    let x = plan.x0, y = plan.base, s = plan.s0;
    const boards = [];
    plan.ns.forEach((n, i) => {
      // a few pieces on each, more on the bigger boards; the 2x2 shows its winning pair
      const cells = [];
      if (n === 2) cells.push([0, 0, 'x'], [1, 1, 'x'], [1, 0, 'o']);
      else for (let col = 0; col < n; col++) for (let row = 0; row < n; row++) if (r() < 0.42) cells.push([col, row, r() < 0.5 ? 'x' : 'o']);
      // landscape / square: bottoms on one line, marching right; portrait: down and right
      const cy = plan.dy ? y + s / 2 : y - s / 2;
      // the small boards sit on top, so each step of the growth stays readable
      boards.push(this.board(x + s / 2, cy, s, n, cells, { angle: (i % 2 ? 2.5 : -2.5) }).setDepth(10 - i));
      x += s * plan.dx;
      if (plan.dy) y += s * plan.dy;
      s *= plan.k;
    });
    const [tx, ty, tw] = plan.title;
    this.title(tx, ty, tw).setDepth(20);
  }

  // ---------------------------------------------------------------- B: X vs the AI

  versus() {
    const { W, H } = this;
    const blue = 0x2f80ed, red = 0xf2545b;
    this.backdrop(0x0f2147, 0x0a1430);
    // the AI's half: red, split from the player's along a slanted edge
    const p = this.shape === 'portrait'
      ? [[0, 0.62 * H], [W, 0.48 * H], [W, H], [0, H]]
      : [[0.6 * W, 0], [W, 0], [W, H], [0.44 * W, H]];
    const g = this.add.graphics();
    g.fillStyle(0x3b0f1f, 1);
    g.fillPoints(p.map(([x, y]) => ({ x, y })), true);
    g.lineStyle(Math.max(6, Math.min(W, H) * 0.012), 0xffffff, 0.18);
    g.lineBetween(p[0][0], p[0][1], this.shape === 'portrait' ? p[1][0] : p[3][0], this.shape === 'portrait' ? p[1][1] : p[3][1]);
    this.faintGrid(Math.round(Math.min(W, H) / 9), 0xffffff, 0.045);
    const L = {
      landscape: { x: [0.25 * W, 0.62 * H], o: [0.76 * W, 0.62 * H], s: 0.64 * H, title: [0.5 * W, 0.19 * H, 0.6 * W] },
      portrait: { x: [0.33 * W, 0.45 * H], o: [0.66 * W, 0.78 * H], s: 0.6 * W, title: [0.5 * W, 0.14 * H, 0.9 * W] },
      square: { x: [0.27 * W, 0.66 * H], o: [0.74 * W, 0.66 * H], s: 0.44 * W, title: [0.5 * W, 0.19 * H, 0.86 * W] },
    }[this.shape];
    this.glow(L.x[0], L.x[1], L.s * 0.78, blue, 1.3);
    this.glow(L.o[0], L.o[1], L.s * 0.72, red, 1.1);
    this.piece('x', L.x[0], L.x[1], L.s, blue);
    this.piece('o', L.o[0], L.o[1], L.s, red);
    // the winning slash, straight through the AI's O
    const a = { x: L.o[0] - L.s * 0.5, y: L.o[1] + L.s * 0.4 }, b = { x: L.o[0] + L.s * 0.5, y: L.o[1] - L.s * 0.4 };
    const sl = this.add.graphics();
    const w = L.s * 0.105;
    for (const [ww, col, al] of [[w * 2.6, 0xfff3b0, 0.12], [w * 1.8, 0xfff3b0, 0.22], [w * 1.25, 0xffd23f, 0.9], [w * 0.55, 0xffffff, 1]]) {
      sl.lineStyle(ww, col, al);
      sl.lineBetween(a.x, a.y, b.x, b.y);
      sl.fillStyle(col, al);
      sl.fillCircle(a.x, a.y, ww / 2);
      sl.fillCircle(b.x, b.y, ww / 2);
    }
    const [tx, ty, tw] = L.title;
    this.title(tx, ty, tw);
  }

  // ------------------------------------------------- final: B, polished after the tester vote

  /**
   * The growing-board hook: a faint game board lying flat under the X and O and running away to a
   * horizon (hy), so its cells shrink into the distance and it never seems to end. Lines fade out
   * where cells get too small to draw cleanly. Returns a projector for putting things on the board.
   */
  floorBoard(hy, F, near = 3, far = 160, alpha = 0.17) {
    const { W, H } = this;
    const k = (H - hy) * near; // ground line at depth d is at y = hy + k / d; the frame's bottom is d = near
    const cx = W / 2;
    const g = this.add.graphics().setDepth(1);
    const fade = (px) => Phaser.Math.Clamp((px - 2.5) / 14, 0, 1);
    // across: one line per board row
    for (let d = near; d < far; d++) {
      const y = hy + k / d, gap = k / d - k / (d + 1);
      const a = alpha * fade(gap);
      if (a < 0.004) break;
      g.lineStyle(Math.max(1, Math.min(4, gap * 0.04)), 0xffffff, a);
      g.lineBetween(0, y, W, y);
    }
    // along: lines meeting at the vanishing point, drawn in pieces that fade with the cell width
    const steps = [];
    for (let d = near; d < far; d *= 1.12) steps.push(d);
    const maxX = Math.ceil(((W / 2) * far) / F);
    for (let x = -maxX; x <= maxX; x++) {
      for (let t = 0; t < steps.length - 1; t++) {
        const d0 = steps[t], d1 = steps[t + 1];
        const x0 = cx + (F * x) / d0, x1 = cx + (F * x) / d1;
        if ((x0 < 0 && x1 < 0) || (x0 > W && x1 > W)) continue;
        const a = alpha * fade(F / d1);
        if (a < 0.004) continue;
        g.lineStyle(Math.max(1, Math.min(4, (F / d0) * 0.02)), 0xffffff, a);
        g.lineBetween(x0, hy + k / d0, x1, hy + k / d1);
      }
    }
    // the centre of cell (x, d) on screen, with its size there
    return (x, d) => ({ x: cx + (F * (x + 0.5)) / (d + 0.5), y: hy + k / (d + 0.5), w: F / (d + 0.5), h: k / d - k / (d + 1) });
  }

  /** A capsule from a to b (one rotated rounded shape per layer, so stacked layers never seam). */
  capsule(a, b, layers, depth) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const g = this.add.graphics().setPosition((a.x + b.x) / 2, (a.y + b.y) / 2).setRotation(Math.atan2(b.y - a.y, b.x - a.x)).setDepth(depth);
    for (const { w, color, alpha, dy = 0, inset = 0 } of layers) {
      const l = len - inset * 2;
      g.fillStyle(color, alpha);
      g.fillRoundedRect(-l / 2 - w / 2, dy - w / 2, l + w, w, w / 2);
    }
    return g;
  }

  final() {
    const { W, H } = this;
    const blue = 0x2f80ed, red = 0xf2545b, gold = 0xffd23f;
    this.backdrop(0x0f2147, 0x0a1430);
    const p = this.shape === 'portrait'
      ? [[0, 0.62 * H], [W, 0.48 * H], [W, H], [0, H]]
      : [[0.6 * W, 0], [W, 0], [W, H], [0.44 * W, H]];
    const g = this.add.graphics();
    g.fillStyle(0x3b0f1f, 1);
    g.fillPoints(p.map(([x, y]) => ({ x, y })), true);
    g.lineStyle(Math.max(6, Math.min(W, H) * 0.012), 0xffffff, 0.18);
    g.lineBetween(p[0][0], p[0][1], this.shape === 'portrait' ? p[1][0] : p[3][0], this.shape === 'portrait' ? p[1][1] : p[3][1]);
    const L = {
      landscape: { x: [0.25 * W, 0.63 * H], o: [0.755 * W, 0.63 * H], s: 0.6 * H, title: [0.5 * W, 0.19 * H, 0.58 * W], hy: 0.3 * H, F: 0.3 * W },
      portrait: { x: [0.32 * W, 0.46 * H], o: [0.67 * W, 0.765 * H], s: 0.56 * W, title: [0.5 * W, 0.135 * H, 0.86 * W], hy: 0.25 * H, F: 0.62 * W },
      square: { x: [0.28 * W, 0.68 * H], o: [0.72 * W, 0.68 * H], s: 0.36 * W, title: [0.5 * W, 0.2 * H, 0.82 * W], hy: 0.32 * H, F: 0.5 * W },
    }[this.shape];
    const logo = this.title(L.title[0], L.title[1], L.title[2], { ribbon: 1.22 }).setDepth(10);
    const lb = logo.getBounds();

    // the board under the duel, running away to the horizon behind the logo, with play on it
    const at = this.floorBoard(L.hy, L.F);
    const clear = (c) => {
      const rx = c.w * 0.6, ry = c.h * 0.6;
      if (c.x + rx > lb.left - 8 && c.x - rx < lb.right + 8 && c.y + ry > lb.top - 8 && c.y - ry < lb.bottom + 8) return false;
      for (const m of [L.x, L.o]) if (Math.hypot(c.x - m[0], c.y - m[1]) < L.s * 0.6 + c.w * 0.5) return false;
      return c.x - rx > 0 && c.x + rx < W && c.y + ry < H;
    };
    const lay = (key, c, alpha) => this.add.image(c.x, c.y, key).setDisplaySize(c.w * 0.9, c.h * 0.9).setAlpha(alpha).setDepth(2);
    // a bomb and a rock from the game in the nearest free cells big enough to read (one each side
    // of the middle), then a scatter of faded stones further out
    const cells = [];
    for (let d = 3; d < 22; d++) {
      const span = Math.ceil(((W / 2) * (d + 1)) / L.F);
      for (let x = -span; x < span; x++) {
        const c = at(x, d);
        if (clear(c) && c.w >= 9) cells.push({ ...c, d, gx: x });
      }
    }
    const big = cells.filter((c) => c.w >= Math.min(W, H) * 0.075).sort((p, q) => q.w - p.w || Math.abs(p.gx) - Math.abs(q.gx));
    const bombC = big[0];
    const rockC = big.find((c) => bombC && Math.sign(c.gx + 0.5) !== Math.sign(bombC.gx + 0.5) && c.d >= bombC.d + 1) ?? big[1];
    if (bombC) lay('bomb', bombC, 0.9);
    if (rockC) lay('rock', rockC, 0.85);
    const rand = rng(31);
    for (const c of cells) {
      if (c === bombC || c === rockC || c.d < 4) continue;
      if ([bombC, rockC].some((o) => o && Math.abs(o.gx - c.gx) <= 1 && Math.abs(o.d - c.d) <= 1)) continue;
      const r = rand();
      if (r < 0.085) lay(r < 0.045 ? 'pX' : 'pO', c, 0.45 + 0.25 * Math.min(1, 6 / c.d));
    }

    // the duel
    const dp = 5;
    this.glow(L.x[0], L.x[1], L.s * 0.78, blue, 1.3).setDepth(dp);
    this.glow(L.o[0], L.o[1], L.s * 0.72, red, 1.1).setDepth(dp);
    this.piece('x', L.x[0], L.x[1], L.s, blue).setDepth(dp);
    this.piece('o', L.o[0], L.o[1], L.s, red).setDepth(dp);
    // the win line: the game's solid capsule (ink rim, bright core, a lit top edge), in a soft glow
    const a = { x: L.o[0] - L.s * 0.47, y: L.o[1] + L.s * 0.37 }, b = { x: L.o[0] + L.s * 0.47, y: L.o[1] - L.s * 0.37 };
    const w = L.s * 0.15;
    const layers = [];
    for (let k = 10; k >= 1; k--) layers.push({ w: w * (1.15 + k * 0.28), color: gold, alpha: 0.04 });
    layers.push({ w: w * 1.32, color: 0x1d2536, alpha: 0.75, dy: w * 0.06 });
    layers.push({ w, color: gold, alpha: 1 });
    layers.push({ w: w * 0.24, color: 0xfff6c8, alpha: 0.9, dy: -w * 0.2, inset: w * 0.25 });
    this.capsule(a, b, layers, dp + 1);
  }

  // ------------------------------------------------------- C: the AI's last stand

  lastStand() {
    const { W, H } = this;
    this.backdrop(0x1b2440, 0x0b0f1d);
    const L = {
      landscape: { b: [0.75 * W, 0.56 * H, 1.15 * H], title: [0.24 * W, 0.5 * H, 0.44 * W], shade: 'left' },
      portrait: { b: [0.52 * W, 0.66 * H, 1.06 * W], title: [0.5 * W, 0.135 * H, 0.9 * W], shade: 'top' },
      square: { b: [0.52 * W, 0.78 * H, 0.94 * W], title: [0.5 * W, 0.17 * H, 0.84 * W], shade: 'top' },
    }[this.shape];
    const n = 9, r = rng(5);
    const row = 4, line = [2, 3, 4, 5], gap = 6; // four X's in a row, the fifth cell empty
    const cells = [];
    for (let col = 0; col < n; col++) {
      for (let rr = 0; rr < n; rr++) {
        if (rr === row && (line.includes(col) || col === gap || col === line[0] - 1 || col === gap + 1)) continue;
        if (r() < 0.06) continue; // a few empty cells, so it reads as "almost full"
        cells.push([col, rr, r() < 0.5 ? 'o' : 'x', 0.34]);
      }
    }
    for (const col of line) cells.push([col, row, 'x', 1]);
    // the AI blocked both ends, but missed the gap
    cells.push([line[0] - 1, row, 'o', 0.85], [gap + 1, row, 'o', 0.85]);
    const [bx, by, bs] = L.b;
    const bd = this.board(bx, by, bs, n, cells, { angle: -7 });
    // the winning cell: gold glow and a ghost X waiting to drop in
    const p = bd.at(gap, row), cs = bd.cs;
    const hl = this.add.graphics();
    hl.fillStyle(0xffd23f, 0.55);
    hl.fillRoundedRect(p.x - cs / 2 + 3, p.y - cs / 2 + 3, cs - 6, cs - 6, cs * 0.12);
    bd.add(hl);
    this.glow(p.x, p.y, cs * 1.05, 0xffd23f, 1.6, bd);
    // the four X's get a soft blue underline glow, so the line reads at thumbnail size
    const a = bd.at(line[0], row), b = bd.at(gap, row);
    const ul = this.add.graphics();
    ul.fillStyle(0x7fb8ff, 0.35);
    ul.fillRoundedRect(a.x - cs * 0.45, a.y - cs * 0.45, b.x - a.x + cs * 0.9, cs * 0.9, cs * 0.45);
    bd.addAt(ul, 1);
    this.piece('x', p.x, p.y, cs * 0.92, T.x, 0.55, bd);
    // a dark shade where the title sits, so it stays readable over the board
    const sh = this.add.graphics();
    if (L.shade === 'left') {
      sh.fillGradientStyle(0x0b0f1d, 0x0b0f1d, 0x0b0f1d, 0x0b0f1d, 0.92, 0, 0.92, 0);
      sh.fillRect(0, 0, W * 0.62, H);
    } else {
      sh.fillGradientStyle(0x0b0f1d, 0x0b0f1d, 0x0b0f1d, 0x0b0f1d, 0.95, 0.95, 0, 0);
      sh.fillRect(0, 0, W, H * (this.shape === 'portrait' ? 0.36 : 0.44));
    }
    const [tx, ty, tw] = L.title;
    this.title(tx, ty, tw);
  }
}
