// Themes (colour palettes) and piece skins. Everything that scales with the
// board is drawn here with Phaser Graphics and baked into textures, so it is
// sharp at any zoom, costs 0 KB and recolours for free.
import { CELL } from './config.js';
import { getSave, totalStars } from './save.js';

export const THEMES = {
  paper: { name: 'Paper', table: 0x33415c, board: 0xfbf7ef, line: 0xddd3c2, major: 0xbcae96, x: 0x2f80ed, o: 0xf2545b, w: 0x9b59b6, rock: 0x8a8f98, ink: 0x2d3142, unlock: 0 },
  slate: { name: 'Slate', table: 0x161b26, board: 0x2c3446, line: 0x3e4862, major: 0x5a6584, x: 0x4fc3f7, o: 0xff7a7a, w: 0xc792ea, rock: 0x6b7280, ink: 0xe8ecf4, unlock: 9 },
  mint: { name: 'Mint', table: 0x1f4e4a, board: 0xe8f7f1, line: 0xc4e5d9, major: 0x9fd3c1, x: 0x1f77b4, o: 0xff6f59, w: 0x8e44ad, rock: 0x7f8c8d, ink: 0x1f3b38, unlock: 19 },
  wood: { name: 'Wood', table: 0x3b2a1e, board: 0xe9c99a, line: 0xc9a173, major: 0xa97e52, x: 0x1d3557, o: 0xb22222, w: 0x5b2c6f, rock: 0x6e5a4a, ink: 0x3b2a1e, unlock: 29 },
  night: { name: 'Night', table: 0x070a16, board: 0x161c33, line: 0x252e52, major: 0x34407a, x: 0x5ee7ff, o: 0xff5fa2, w: 0xffd23f, rock: 0x46506e, ink: 0xe8ecf4, unlock: 39 },
  candy: { name: 'Candy', table: 0x5b3a7a, board: 0xfff0f6, line: 0xf7cfe0, major: 0xeeaacb, x: 0x6c5ce7, o: 0xff4f8b, w: 0x00b894, rock: 0xb2a4c4, ink: 0x4a2c63, unlock: 49 },
  blueprint: { name: 'Blueprint', table: 0x0b2547, board: 0x1b4f8f, line: 0x3b6fb0, major: 0x6d9fd8, x: 0xffffff, o: 0xffd166, w: 0x9bf6ff, rock: 0x0f3460, ink: 0xffffff, unlock: 59 },
  sunset: { name: 'Sunset', table: 0x3d1d3a, board: 0xffe5c4, line: 0xf4c59c, major: 0xe79f74, x: 0x355c7d, o: 0xc0392b, w: 0x6c5b7b, rock: 0x8d6e63, ink: 0x3d1d3a, unlock: 69 },
  ink: { name: 'Ink', table: 0x1a1a1a, board: 0xf4f1ea, line: 0xd6d1c4, major: 0xb0a999, x: 0x111111, o: 0xc62828, w: 0x1565c0, rock: 0x5d5d5d, ink: 0x1a1a1a, unlock: 79 },
  arcade: { name: 'Arcade', table: 0x0d001c, board: 0x1d0b3a, line: 0x3a1f6e, major: 0x6a3fb5, x: 0x00f5d4, o: 0xf15bb5, w: 0xfee440, rock: 0x3a2a5a, ink: 0xf3eaff, unlock: 89 },
  gold: { name: 'Gold', table: 0x1a1307, board: 0x2e2412, line: 0x4a3a1c, major: 0x7a6230, x: 0xffd700, o: 0xff6b6b, w: 0x7fdbff, rock: 0x5a4a2a, ink: 0xfff3c4, unlock: 99 },
};

export const SKINS = {
  classic: { name: 'Classic', stars: 0 },
  chunky: { name: 'Chunky', stars: 25 },
  dots: { name: 'Dots', stars: 60 },
  neon: { name: 'Neon', stars: 100 },
  brush: { name: 'Brush', stars: 160 },
  gems: { name: 'Gems', stars: 240 },
};

export const themeUnlocked = (k) => THEMES[k].unlock === 0 || getSave().best >= THEMES[k].unlock;
export const skinUnlocked = (k) => totalStars() >= SKINS[k].stars;

export function currentTheme() {
  const k = getSave().cosmetics.theme;
  return THEMES[k] && themeUnlocked(k) ? THEMES[k] : THEMES.paper;
}
export function currentSkin() {
  const k = getSave().cosmetics.skin;
  return SKINS[k] && skinUnlocked(k) ? k : 'classic';
}

export const playerColor = (t, p) => (p === 1 ? t.x : p === 2 ? t.o : t.w);
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');

function shade(c, f) {
  // f > 0 lightens towards white, f < 0 darkens towards black
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const t = f > 0 ? 255 : 0, k = Math.abs(f);
  return (Math.round(r + (t - r) * k) << 16) | (Math.round(g + (t - g) * k) << 8) | Math.round(b + (t - b) * k);
}
export const lighten = (c, f) => shade(c, f);
export const darken = (c, f) => shade(c, -f);

// --------------------------------------------------------------- drawing helpers

const S = 128; // texture size for pieces and tiles (shown at CELL = 64, sharp up to 2x)

function roundLine(g, x1, y1, x2, y2, w, color, alpha = 1) {
  g.lineStyle(w, color, alpha);
  g.lineBetween(x1, y1, x2, y2);
  g.fillStyle(color, alpha);
  g.fillCircle(x1, y1, w / 2);
  g.fillCircle(x2, y2, w / 2);
}

function rng(seed) {
  let a = seed;
  return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const TRI = [[64, 20], [108, 100], [20, 100]];

function drawShape(g, shape, color, w, ox = 0, oy = 0, alpha = 1) {
  if (shape === 'x') {
    roundLine(g, 28 + ox, 28 + oy, 100 + ox, 100 + oy, w, color, alpha);
    roundLine(g, 100 + ox, 28 + oy, 28 + ox, 100 + oy, w, color, alpha);
  } else if (shape === 'o') {
    g.lineStyle(w, color, alpha);
    g.strokeCircle(64 + ox, 64 + oy, 37);
  } else {
    for (let i = 0; i < 3; i++) {
      const a = TRI[i], b = TRI[(i + 1) % 3];
      roundLine(g, a[0] + ox, a[1] + oy, b[0] + ox, b[1] + oy, w, color, alpha);
    }
  }
}

function drawPiece(g, shape, color, skin) {
  const shadow = 0x000000;
  if (skin === 'classic') {
    drawShape(g, shape, shadow, 18, 0, 4, 0.16);
    drawShape(g, shape, color, 18);
  } else if (skin === 'chunky') {
    drawShape(g, shape, darken(color, 0.35), 26, 0, 6);
    drawShape(g, shape, color, 26);
    drawShape(g, shape, lighten(color, 0.35), 8, -2, -3, 0.6);
  } else if (skin === 'neon') {
    drawShape(g, shape, color, 34, 0, 0, 0.12);
    drawShape(g, shape, color, 24, 0, 0, 0.22);
    drawShape(g, shape, color, 14);
    drawShape(g, shape, lighten(color, 0.7), 5);
  } else if (skin === 'brush') {
    const r = rng(shape.charCodeAt(0) * 97);
    for (let k = 0; k < 7; k++) {
      const j = () => (r() - 0.5) * 7;
      if (shape === 'o') {
        g.lineStyle(4 + r() * 4, color, 0.55 + r() * 0.45);
        g.beginPath();
        const start = r() * Math.PI * 2;
        g.arc(64 + j(), 64 + j(), 32 + j(), start, start + Math.PI * (1.7 + r() * 0.3));
        g.strokePath();
      } else if (shape === 'x') {
        roundLine(g, 32 + j(), 32 + j(), 96 + j(), 96 + j(), 4 + r() * 4, color, 0.55 + r() * 0.45);
        roundLine(g, 96 + j(), 32 + j(), 32 + j(), 96 + j(), 4 + r() * 4, color, 0.55 + r() * 0.45);
      } else {
        for (let i = 0; i < 3; i++) {
          const a = TRI[i], b = TRI[(i + 1) % 3];
          roundLine(g, a[0] + j(), a[1] + j(), b[0] + j(), b[1] + j(), 4 + r() * 4, color, 0.55 + r() * 0.45);
        }
      }
    }
  } else if (skin === 'dots') {
    const pts = shape === 'x'
      ? [[34, 34], [49, 49], [64, 64], [79, 79], [94, 94], [94, 34], [79, 49], [49, 79], [34, 94]]
      : shape === 'o'
        ? Array.from({ length: 10 }, (_, i) => [64 + 34 * Math.cos((i / 10) * Math.PI * 2), 64 + 34 * Math.sin((i / 10) * Math.PI * 2)])
        : [[64, 24], [50, 49], [36, 74], [22, 98], [50, 98], [78, 98], [106, 98], [92, 74], [78, 49]];
    for (const [x, y] of pts) {
      g.fillStyle(shadow, 0.15); g.fillCircle(x, y + 3, 9);
      g.fillStyle(color, 1); g.fillCircle(x, y, 9);
    }
  } else if (skin === 'gems') {
    drawShape(g, shape, darken(color, 0.4), 24, 0, 5);
    drawShape(g, shape, color, 24);
    drawShape(g, shape, lighten(color, 0.55), 6, -3, -4, 0.85);
    g.fillStyle(0xffffff, 0.9); g.fillCircle(shape === 'o' ? 44 : 40, shape === 'o' ? 40 : 38, 4);
  }
}

function bake(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

function roundedTile(g, color, alpha) {
  g.fillStyle(color, alpha);
  g.fillRoundedRect(8, 8, S - 16, S - 16, 18);
}

/** (Re)build every board texture for the current theme + skin. */
export function buildBoardTextures(scene, t = currentTheme(), skin = currentSkin()) {
  bake(scene, 'pX', S, S, (g) => drawPiece(g, 'x', t.x, skin));
  bake(scene, 'pO', S, S, (g) => drawPiece(g, 'o', t.o, skin));
  bake(scene, 'pW', S, S, (g) => drawPiece(g, 't', t.w, skin));

  // one board cell for the TileSprite grid
  bake(scene, 'cell', CELL, CELL, (g) => {
    g.fillStyle(t.board, 1); g.fillRect(0, 0, CELL, CELL);
    g.fillStyle(t.line, 1); g.fillRect(CELL - 2, 0, 2, CELL); g.fillRect(0, CELL - 2, CELL, 2);
  });

  bake(scene, 'rock', S, S, (g) => {
    g.fillStyle(0x000000, 0.18); g.fillEllipse(66, 96, 84, 26);
    g.fillStyle(darken(t.rock, 0.25), 1);
    g.fillCircle(50, 72, 28); g.fillCircle(78, 70, 30); g.fillCircle(64, 52, 28);
    g.fillStyle(t.rock, 1);
    g.fillCircle(50, 68, 26); g.fillCircle(78, 66, 28); g.fillCircle(64, 48, 26);
    g.fillStyle(lighten(t.rock, 0.35), 1); g.fillCircle(56, 40, 9); g.fillCircle(84, 56, 6);
  });

  bake(scene, 'star', S, S, (g) => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 20 : 44, a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push({ x: 64 + r * Math.cos(a), y: 66 + r * Math.sin(a) });
    }
    g.fillStyle(0x000000, 0.18); g.fillPoints(pts.map((p) => ({ x: p.x, y: p.y + 4 })), true);
    g.fillStyle(0xffc83d, 1); g.fillPoints(pts, true);
    g.lineStyle(4, 0xe09a00, 1); g.strokePoints(pts, true);
    g.fillStyle(0xffffff, 0.75); g.fillCircle(52, 50, 6);
  });

  bake(scene, 'bomb', S, S, (g) => {
    roundedTile(g, 0xff4d4d, 0.16);
    g.fillStyle(0x000000, 0.2); g.fillCircle(62, 76, 26);
    g.fillStyle(0x2d2d3a, 1); g.fillCircle(60, 72, 26);
    g.fillStyle(0x50506a, 1); g.fillCircle(52, 64, 8);
    g.fillStyle(0x2d2d3a, 1); g.fillRect(70, 40, 14, 14);
    g.lineStyle(5, 0x8a6d3b, 1); g.beginPath(); g.moveTo(77, 40); g.lineTo(86, 28); g.lineTo(94, 26); g.strokePath();
    g.fillStyle(0xffb703, 1); g.fillCircle(96, 24, 7); g.fillStyle(0xfff3b0, 1); g.fillCircle(96, 24, 3);
  });

  bake(scene, 'surge', S, S, (g) => {
    roundedTile(g, 0xffd60a, 0.2);
    const bolt = [[72, 22], [40, 70], [62, 70], [52, 106], [90, 54], [67, 54], [80, 22]].map(([x, y]) => ({ x, y }));
    g.fillStyle(0x000000, 0.18); g.fillPoints(bolt.map((p) => ({ x: p.x + 2, y: p.y + 4 })), true);
    g.fillStyle(0xffc300, 1); g.fillPoints(bolt, true);
    g.lineStyle(3, 0xd48a00, 1); g.strokePoints(bolt, true);
  });

  bake(scene, 'arrow', S, S, (g) => {
    roundedTile(g, 0x2ec4b6, 0.18);
    g.lineStyle(10, 0x2ec4b6, 0.85);
    for (const dx of [-14, 14]) {
      g.beginPath(); g.moveTo(48 + dx, 40); g.lineTo(72 + dx, 64); g.lineTo(48 + dx, 88); g.strokePath();
    }
  });

  // highlight square (threat pulse, aim) and the winning-line stroke dot
  bake(scene, 'hl', S, S, (g) => { g.lineStyle(8, 0xffffff, 1); g.strokeRoundedRect(8, 8, S - 16, S - 16, 18); });
  bake(scene, 'fill', S, S, (g) => { g.fillStyle(0xffffff, 1); g.fillRoundedRect(6, 6, S - 12, S - 12, 18); });
  bake(scene, 'lastdot', 32, 32, (g) => { g.fillStyle(0xffffff, 1); g.fillCircle(16, 16, 10); });
  bake(scene, 'crack', S, S, (g) => {
    g.lineStyle(4, 0x000000, 0.45);
    g.beginPath(); g.moveTo(40, 30); g.lineTo(58, 58); g.lineTo(48, 74); g.lineTo(70, 98); g.strokePath();
    g.beginPath(); g.moveTo(58, 58); g.lineTo(84, 50); g.strokePath();
  });
}

/** One piece texture under any key (skin previews). shape: 'x' | 'o' | 't'. */
export function bakePieceTex(scene, key, shape, color, skin) {
  bake(scene, key, S, S, (g) => drawPiece(g, shape, color, skin));
}

/** Small swatch textures for the style picker. */
export function buildSwatch(scene, key, t) {
  bake(scene, key, 96, 64, (g) => {
    g.fillStyle(t.table, 1); g.fillRoundedRect(0, 0, 96, 64, 10);
    g.fillStyle(t.board, 1); g.fillRoundedRect(8, 8, 80, 48, 6);
    g.lineStyle(4, t.x, 1); g.lineBetween(18, 18, 38, 46); g.lineBetween(38, 18, 18, 46);
    g.lineStyle(4, t.o, 1); g.strokeCircle(64, 32, 12);
  });
}
