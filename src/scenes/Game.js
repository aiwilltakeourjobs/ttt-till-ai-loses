import Phaser from 'phaser';
import cg from '@cg';
import {
  levelConfig, applyMove, undoMove, cloneBoard, chooseMove, resolveLanding, canLand, winningLine, checkWinAt, skillFor, aiModeFor,
  hasEmpty, PLAYER, AI, WILDCARD, EMPTY, ROCK, STAR, T_PLAIN, T_BOMB, T_SURGE, T_DOWN, T_UP, T_LEFT, T_RIGHT, MAX_LEVEL,
} from '../ai/index.js';
import {
  CELL, FIXED_CAMERA_MAX, MIN_PLACE_PX, AIM_CONFIRM_PX, MAX_CELL_PX, PAR,
} from '../config.js';
import { getSave, persist, setStars, setHardWin, myThreatsOn } from '../save.js';
import { layout, updateLayout } from '../layout.js';
import { currentTheme, playerColor, hex, lighten } from '../theme.js';
import { sfx, haptic, duckMusic } from '../sound.js';
import { text } from '../ui.js';

const PIECE_TEX = { 1: 'pX', 2: 'pO', 3: 'pW' };
// Bump when levelConfig() would build a different board for the same level: old saved runs are then dropped.
export const RUN_GEN = 4; // 4: board 3's rock layouts, per-attempt mirror / rotated boards
const ARROW_ANGLE = { [T_DOWN]: 90, [T_UP]: -90, [T_LEFT]: 180, [T_RIGHT]: 0 };
const ARROW_STEP = { [T_DOWN]: [0, 1], [T_UP]: [0, -1], [T_LEFT]: [-1, 0], [T_RIGHT]: [1, 0] };
const D = { board: 0, grid: 1, tile: 2, stone: 3, threat: 4, line: 4.5, piece: 5, mark: 6, ghost: 7, fx: 8 };

// Game: the board. The only scene where the player is in control, so it owns
// cg.gameplayStart(). Hud (buttons, arrows, minimap) and Overlay (pause,
// results, intro cards) run on top and call back into this scene.
export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  init(data) {
    const s = getSave();
    this.level = Phaser.Math.Clamp(data.level ?? s.next, 1, MAX_LEVEL);
    this.titleMode = !!data.title;
    this.grew = !!data.grew;
    this.attemptHere = data.attempt ?? 0;
    this.resume = !!data.resume && s.run && s.run.level === this.level;
  }

  create() {
    const s = getSave();
    this.restarting = false;
    this.adPending = false;
    this.runToken = (this.runToken | 0) + 1; // changes on every (re)start; stale ad callbacks check it
    this.theme = currentTheme();
    // each attempt plays a mirror / rotated copy of the board (just as fair, but not the same picture);
    // a resumed board keeps the copy it was started on
    this.seed = this.resume && s.run.seed ? s.run.seed : this.attemptHere + 1;
    this.cfg = levelConfig(this.level, this.seed);
    this.board = this.cfg.board;
    this.rules = this.cfg.rules;
    this.n = this.cfg.size;
    this.K = this.cfg.winLength;
    this.world = this.n * CELL;
    const streak = this.level === s.next ? s.lossStreak : 0;
    // the opponent is fixed for the whole board: a board in progress keeps the mode it started with,
    // a change in Settings applies from the next board
    this.mode = this.resume && s.run.mode ? s.run.mode : s.mode;
    this.aiMode = aiModeFor(this.level, this.mode);
    this.skill = skillFor(this.level, this.mode, streak, this.cfg.twists);

    this.order = this.cfg.players;
    this.turnIdx = 0;
    this.movesLeft = 1;
    this.made = { 1: 0, 2: 0, 3: 0 };
    this.history = [];
    this.over = false;
    this.endKind = null;
    this.endLineMid = null;
    this.pendingResult = null;
    this.state = 'start';
    this.usedHelp = false;
    this.freeUndo = this.level <= 10;
    this.freeHint = this.level <= 10;
    this.undos = 0;
    this.hints = 0;
    this.aim = -1;
    this.cursorCell = -1;
    this.lastManualPan = -1e9;
    this.lastMove = { 1: -1, 2: -1, 3: -1 };
    this.threats = [];
    this.queued = -1; // a tap during the board-start animation, played as soon as input opens
    this.lastBusyNote = -1e9;
    this.startTime = this.time.now;

    this.drawBoard();
    updateLayout(this, { big: this.n > FIXED_CAMERA_MAX });
    this.setupCamera();
    this.setupInput();
    this.fx = {
      splat: this.add.particles(0, 0, 'fx_dot', { lifespan: 420, speed: { min: 60, max: 180 }, scale: { start: 0.22, end: 0 }, alpha: { start: 0.9, end: 0 }, emitting: false }).setDepth(D.fx),
      sparkle: this.add.particles(0, 0, 'fx_sparkle', { lifespan: 700, speed: { min: 40, max: 160 }, scale: { start: 0.5, end: 0 }, rotate: { min: 0, max: 180 }, emitting: false, blendMode: 'ADD' }).setDepth(D.fx),
      // a short puff: gone in half a second, so it never hides the board after a blast
      smoke: this.add.particles(0, 0, 'fx_smoke', { lifespan: 480, speed: { min: 30, max: 110 }, scale: { start: 0.5, end: 1.05 }, alpha: { start: 0.42, end: 0 }, tint: 0x555566, emitting: false }).setDepth(D.fx),
      confetti: this.add.particles(0, 0, 'fx_dot', { lifespan: 1600, speedY: { min: -520, max: -220 }, speedX: { min: -260, max: 260 }, gravityY: 600, scale: { start: 0.18, end: 0.1 }, tint: [0x3ddc97, 0xffc83d, 0xff5f7e, 0x4fc3f7, 0xc792ea], emitting: false }).setDepth(D.fx),
    };

    this.scene.launch('Hud', { level: this.level, title: this.titleMode });
    this.hud = this.scene.get('Hud');
    this.overlay = this.scene.get('Overlay');

    if (this.resume && !this.runIsValid(s.run)) {
      // a broken or outdated saved run: start the board fresh instead of crashing
      console.warn('[save] dropping a saved run that does not fit this board');
      s.run = null;
      persist();
      this.resume = false;
    }
    if (this.resume) this.replay(s.run);
    else this.levelIntroFx();

    this.events.on('pause', () => cg.gameplayStop());
    this.events.on('resume', () => !this.over && cg.gameplayStart());
    this.events.once('shutdown', () => this.cleanup());
    this.events.once('shutdown', () => this.scene.stop('Backdrop'));
    const onRelayout = () => this.relayout();
    this.game.events.on('relayout', onRelayout);
    this.events.once('shutdown', () => this.game.events.off('relayout', onRelayout));
    cg.setContext({ level: this.level, board: `${this.n}x${this.n}` });

    // Twist intro card on the first board that has a twist the player hasn't seen.
    const unseen = this.cfg.twists.filter((t) => t !== 'scatter' && !s.seenIntros.includes(t));
    if (this.outposts.size && !s.seenIntros.includes('outposts')) unseen.push('outposts');
    this.time.delayedCall(this.grew ? 650 : 120, () => {
      if (unseen.length && !this.resume) {
        s.seenIntros.push(...unseen);
        persist();
        this.openOverlay('intro', { twists: unseen, level: this.level });
      } else {
        this.beginPlay();
      }
    });

    if (cg.env !== 'crazygames') {
      window.cgDebug = {
        ...window.cgDebug,
        scene: this,
        winLevel: () => this.debugWin(),
        goto: (level) => this.restartAt(level),
        state: () => ({ level: this.level, size: this.n, K: this.K, state: this.state, turn: this.current, made: this.made, mode: this.mode, skill: this.skill, zoom: this.cameras.main.zoom }),
      };
    }
  }

  cleanup() {
    this.events.off('pause');
    this.events.off('resume');
    this.input.keyboard?.removeAllListeners();
    cg.gameplayStop();
  }

  get current() {
    return this.order[this.turnIdx % this.order.length];
  }

  /** Start (or continue after the intro card) the turn loop. */
  beginPlay() {
    if (this.over) return;
    cg.gameplayStart();
    if (this.state === 'start') this.state = 'idle';
    this.nextTurn(true);
    // a tap made while the board was still appearing counts now (the HUD only says "Your turn" from here)
    const q = this.queued;
    this.queued = -1;
    if (q >= 0 && this.state === 'player') this.tryPlace(q);
  }

  /** A tap that can't place right now: say why instead of ignoring it. */
  busyNote() {
    if (this.time.now - this.lastBusyNote < 900) return;
    this.lastBusyNote = this.time.now;
    sfx(this, 'error', { volume: 0.25 });
    this.hud?.notYourTurn?.(this.state === 'wild' ? 'The Wildcard is moving' : 'Wait for the AI\'s move');
  }

  // ----------------------------------------------------------------- drawing

  cellXY(i) {
    return { x: ((i % this.n) + 0.5) * CELL, y: (((i / this.n) | 0) + 0.5) * CELL };
  }

  cellAt(wx, wy) {
    const x = Math.floor(wx / CELL), y = Math.floor(wy / CELL);
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return -1;
    return y * this.n + x;
  }

  drawBoard() {
    const t = this.theme, W = this.world;
    // pieces the generator put down before move 1 (big boards): drawn with a marker
    this.outposts = new Map();
    this.board.cells.forEach((v, i) => (v === PLAYER || v === AI) && this.outposts.set(i, v));
    // the table colour and doodles come from the Backdrop scene underneath (camera left transparent)
    this.scene.run('Backdrop');
    const g = this.add.graphics().setDepth(D.board);
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(-14, -8, W + 28, W + 30, 22);
    g.fillStyle(t.major, 1);
    g.fillRoundedRect(-12, -12, W + 24, W + 24, 20);
    if (this.renderer.type === Phaser.WEBGL) {
      this.add.tileSprite(0, 0, W, W, 'cell').setOrigin(0).setDepth(D.grid);
    } else {
      // Canvas fallback: a TileSprite would allocate a world-sized canvas (6400x6400 on 100x100),
      // so draw the same look with plain rectangles instead
      const grid = this.add.graphics().setDepth(D.grid);
      grid.fillStyle(t.board, 1);
      grid.fillRect(0, 0, W, W);
      grid.fillStyle(t.line, 1);
      for (let k = 1; k <= this.n; k++) {
        grid.fillRect(k * CELL - 2, 0, 2, W);
        grid.fillRect(0, k * CELL - 2, W, 2);
      }
    }
    if (this.n >= 16) {
      const m = this.add.graphics().setDepth(D.grid);
      m.fillStyle(t.major, 0.9);
      for (let k = 5; k < this.n; k += 5) {
        m.fillRect(k * CELL - 2, 0, 3, W);
        m.fillRect(0, k * CELL - 2, W, 3);
      }
    }
    this.pieces = new Map(); // cell -> image (players + stars + rocks)
    this.tileImgs = new Map(); // cell -> image (bomb / surge / arrow)
    const b = this.board;
    for (let i = 0; i < b.cells.length; i++) {
      if (b.tiles[i] !== T_PLAIN) this.addTile(i);
      if (b.cells[i] !== EMPTY) this.addStone(i, b.cells[i]);
    }
    this.ghost = this.add.image(0, 0, 'pX').setDisplaySize(CELL, CELL).setAlpha(0.32).setDepth(D.ghost).setVisible(false);
    this.aimRing = this.add.image(0, 0, 'hl').setDisplaySize(CELL, CELL).setTint(0xffc83d).setDepth(D.ghost).setVisible(false);
    this.cursorBox = this.add.image(0, 0, 'hl').setDisplaySize(CELL, CELL).setTint(0x3ddc97).setAlpha(0.9).setDepth(D.ghost).setVisible(false);
    this.hintImg = this.add.image(0, 0, 'fill').setDisplaySize(CELL, CELL).setTint(0x3ddc97).setAlpha(0).setDepth(D.threat);
    this.lastDot = this.add.image(0, 0, 'lastdot').setDisplaySize(12, 12).setDepth(D.mark).setVisible(false);
    this.threatPool = [];
    this.fadeMarks = [];
  }

  addTile(i) {
    const t = this.board.tiles[i];
    const { x, y } = this.cellXY(i);
    const key = t === T_BOMB ? 'bomb' : t === T_SURGE ? 'surge' : 'arrow';
    const img = this.add.image(x, y, key).setDisplaySize(CELL, CELL).setDepth(D.tile);
    if (key === 'arrow') img.setAngle(ARROW_ANGLE[t]);
    if (key === 'surge') this.tweens.add({ targets: img, alpha: { from: 1, to: 0.65 }, duration: 700, yoyo: true, repeat: -1 });
    this.tileImgs.set(i, img);
  }

  addStone(i, v) {
    const { x, y } = this.cellXY(i);
    let img;
    if (v === ROCK) img = this.add.image(x, y, 'rock').setDisplaySize(CELL * 0.98, CELL * 0.98).setDepth(D.stone);
    else if (v === STAR) {
      img = this.add.image(x, y, 'star').setDisplaySize(CELL, CELL).setDepth(D.stone);
      this.tweens.add({ targets: img, angle: { from: -6, to: 6 }, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    } else img = this.add.image(x, y, PIECE_TEX[v]).setDisplaySize(CELL, CELL).setDepth(D.piece);
    if (this.outposts?.get(i) === v) {
      // outpost marker: a soft tile in the owner's colour, gone together with the piece
      const mark = this.add.image(x, y, 'fill').setDisplaySize(CELL * 0.94, CELL * 0.94)
        .setTint(playerColor(this.theme, v)).setAlpha(0.22).setDepth(D.tile);
      img.once('destroy', () => mark.destroy());
      img.outpostMark = mark;
    }
    img.cellValue = v;
    this.pieces.set(i, img);
    return img;
  }

  /** Make the sprites match the board exactly (after undo / resume). */
  syncAll() {
    const b = this.board;
    for (const [i, img] of this.pieces) {
      if (b.cells[i] !== img.cellValue) {
        img.destroy();
        this.pieces.delete(i);
      }
    }
    for (const [i, img] of this.tileImgs) {
      if (b.tiles[i] === T_PLAIN) {
        img.destroy();
        this.tileImgs.delete(i);
      }
    }
    for (let i = 0; i < b.cells.length; i++) {
      if (b.cells[i] !== EMPTY && !this.pieces.has(i)) this.addStone(i, b.cells[i]);
      if (b.tiles[i] !== T_PLAIN && !this.tileImgs.has(i)) this.addTile(i);
    }
    this.updateFadeMarks();
  }

  levelIntroFx() {
    // board-grow moment and rocks dropping in
    if (this.grew && this.n > 2) {
      sfx(this, 'grow', { volume: 0.8 });
      const cam = this.cameras.main;
      const z = cam.zoom;
      const prevWorld = (this.n - 1) * CELL;
      cam.setZoom(Math.min(z * (this.world / prevWorld), MAX_CELL_PX / CELL * 1.6));
      this.applyClamp();
      this.tweens.add({ targets: cam, zoom: z, duration: 650, ease: 'Back.out', onUpdate: () => this.applyClamp() });
      const g = this.add.graphics().setDepth(D.grid + 0.5);
      g.fillStyle(0x3ddc97, 0.45);
      g.fillRect((this.n - 1) * CELL, 0, CELL, this.world);
      g.fillRect(0, (this.n - 1) * CELL, this.world, CELL);
      this.tweens.add({ targets: g, alpha: 0, duration: 900, delay: 300, onComplete: () => g.destroy() });
    }
    let k = 0;
    const c = this.viewCenter();
    const rocks = [...this.pieces.entries()].filter(([, img]) => img.cellValue === ROCK || img.cellValue === STAR);
    rocks.sort((a, b) => Phaser.Math.Distance.Between(a[1].x, a[1].y, c.x, c.y) - Phaser.Math.Distance.Between(b[1].x, b[1].y, c.x, c.y));
    for (const [, img] of rocks.slice(0, 120)) {
      const sx = img.scaleX, sy = img.scaleY;
      img.setScale(sx * 1.6, sy * 1.6).setAlpha(0);
      this.tweens.add({ targets: img, scaleX: sx, scaleY: sy, alpha: 1, duration: 260, delay: 200 + k++ * 12, ease: 'Quad.in' });
    }
    if (rocks.length) this.time.delayedCall(260, () => sfx(this, 'rock', { volume: 0.4 }));
  }

  // ------------------------------------------------------------------ camera

  /** Camera limits for the current layout. keep: { x, y, zoom } to hold the view (relayout). */
  setupCamera(keep = null) {
    const cam = this.cameras.main;
    const v = layout.view;
    cam.setSize(this.scale.width, this.scale.height);
    this.VCX = v.x + v.w / 2;
    this.VCY = v.y + v.h / 2; // centre of the board area (below the bar, above the bottom strip)
    this.fitZoom = Math.min((v.w - 40) / (this.world + 24), (v.h - 30) / (this.world + 24));
    this.fixed = this.n <= FIXED_CAMERA_MAX;
    if (this.fixed) {
      // small boards fill the space (cells up to ~210 game px) instead of floating in empty navy
      this.minZoom = this.maxZoom = Math.min(this.fitZoom, 210 / CELL);
      cam.setZoom(this.minZoom);
      this.setView(this.world / 2, this.world / 2);
      return;
    }
    // default cell size: ~40 CSS px (a fingertip) when the canvas is shown small, 46 game px otherwise
    const k = layout.k;
    const def = Phaser.Math.Clamp(40 / k, 46, 84) / CELL;
    this.defaultZoom = def;
    this.minZoom = Math.min(this.fitZoom, def);
    this.maxZoom = Math.max(MAX_CELL_PX, def * CELL * 1.5) / CELL;
    cam.setZoom(keep ? Phaser.Math.Clamp(keep.zoom, this.minZoom, this.maxZoom) : def);
    this.setView(keep ? keep.x : this.world / 2, keep ? keep.y : this.world / 2);
  }

  /** Resize / rotation: new layout, same game. The HUD and any open overlay are rebuilt. */
  relayout() {
    if (!this.sys.isActive() && !this.sys.isPaused()) return;
    // the board is being replaced (Next / Try again / Levels): never rebuild the old HUD or card,
    // or a resize during the hand-over brings the finished board's card back over the new one
    if (this.restarting) return;
    this.tweens.killTweensOf(this.camTween ?? {});
    const c = this.viewCenter();
    const keep = { x: c.x, y: c.y, zoom: this.cameras.main.zoom };
    updateLayout(this, { big: this.n > FIXED_CAMERA_MAX });
    this.setupCamera(keep);
    const sm = this.scene;
    const hud = sm.get('Hud'), ov = sm.get('Overlay');
    const ovOpen = sm.isActive('Overlay') || sm.isPaused('Overlay');
    if (hud.sys.isActive() || hud.sys.isPaused()) hud.scene.restart({ level: this.level, title: this.titleMode, hint: !!hud.hintLabel });
    if (ovOpen && !ov.leaving) ov.scene.restart({ kind: ov.kind, data: ov.data_ });
    this.updateThreats?.();
  }

  /**
   * Fixed boards: fit the board and its frame between screen rows y0 and y1 (tweened over ms).
   * Used to make room for the round-end banner and the title-screen labels, so neither sits on a cell.
   */
  fitBoardBetween(y0, y1, ms = 0) {
    if (!this.fixed) return;
    const v = layout.view, c = this.world / 2, cam = this.cameras.main;
    // measure the board (frame included) as drawn now, then scale it to the space
    const top = this.worldToScreen(0, -12), bot = this.worldToScreen(this.world + 12, this.world + 12);
    const hs = bot.y - top.y, ws = bot.x - top.x;
    const z = Math.max(0.05, cam.zoom * Math.min((y1 - y0) / hs, (v.w - 40) / ws));
    const zMax = Math.min(this.fitZoom, 210 / CELL); // never bigger than the normal fit
    const from = { z: cam.zoom, y: this.VCY }, to = { z: Math.min(z, zMax), y: (y0 + y1) / 2 };
    const apply = (k) => {
      this.minZoom = this.maxZoom = from.z + (to.z - from.z) * k;
      cam.setZoom(this.minZoom);
      this.VCY = from.y + (to.y - from.y) * k;
      this.setView(c, c);
    };
    this.tweens.killTweensOf(this.fitTween ?? {});
    if (!ms) return apply(1);
    const o = { k: 0 };
    this.fitTween = o;
    this.tweens.add({ targets: o, k: 1, duration: ms, ease: 'Cubic.out', onUpdate: () => apply(o.k) });
  }

  /** The normal fixed-board fit (the whole board area). */
  restoreBoard(ms = 0) {
    const v = layout.view;
    this.fitBoardBetween(v.y + 15, v.y + v.h - 15, ms);
  }

  /**
   * Centre row for a round-end banner of height bh, off the board: in the free space above or below
   * a fixed board, or else the board steps back to make room. null on pannable boards (the HUD then
   * keeps the banner on the side away from the winning line).
   */
  bannerSlot(bh) {
    if (!this.fixed) return null;
    const v = layout.view, m = Math.round(14 * layout.ui);
    const top = this.worldToScreen(0, -12).y, bot = this.worldToScreen(0, this.world + 12).y;
    const above = top - v.y, below = v.y + v.h - bot;
    if (below >= bh + 2 * m) return bot + below / 2;
    if (above >= bh + 2 * m) return v.y + above / 2;
    this.fitBoardBetween(v.y + m, v.y + v.h - bh - 2 * m, 320);
    return v.y + v.h - m - bh / 2;
  }

  screenToWorld(sx, sy) {
    const cam = this.cameras.main, { width: W, height: H } = this.scale;
    return { x: cam.scrollX + W / 2 + (sx - W / 2) / cam.zoom, y: cam.scrollY + H / 2 + (sy - H / 2) / cam.zoom };
  }

  worldToScreen(wx, wy) {
    const cam = this.cameras.main, { width: W, height: H } = this.scale;
    return { x: (wx - cam.scrollX - W / 2) * cam.zoom + W / 2, y: (wy - cam.scrollY - H / 2) * cam.zoom + H / 2 };
  }

  viewCenter() {
    return this.screenToWorld(this.VCX, this.VCY);
  }

  setView(wx, wy) {
    const cam = this.cameras.main, { width: W, height: H } = this.scale;
    cam.scrollX = wx - W / 2 - (this.VCX - W / 2) / cam.zoom;
    cam.scrollY = wy - H / 2 - (this.VCY - H / 2) / cam.zoom;
    this.clampView();
  }

  clampView() {
    const cam = this.cameras.main, { width: W, height: H } = this.scale;
    const c = this.viewCenter();
    const viewW = layout.view.w / cam.zoom, viewH = layout.view.h / cam.zoom;
    const cx = viewW >= this.world ? this.world / 2 : Phaser.Math.Clamp(c.x, viewW / 2 - CELL, this.world - viewW / 2 + CELL);
    const cy = viewH >= this.world ? this.world / 2 : Phaser.Math.Clamp(c.y, viewH / 2 - CELL, this.world - viewH / 2 + CELL);
    cam.scrollX += cx - c.x;
    cam.scrollY += cy - c.y;
  }

  applyClamp() {
    const c = this.world / 2;
    if (this.fixed) this.setView(c, c);
    else this.clampView();
  }

  zoomAt(sx, sy, z) {
    if (this.fixed) return;
    const cam = this.cameras.main, { width: W, height: H } = this.scale;
    z = Phaser.Math.Clamp(z, this.minZoom, this.maxZoom);
    const w = this.screenToWorld(sx, sy);
    cam.setZoom(z);
    cam.scrollX = w.x - W / 2 - (sx - W / 2) / z;
    cam.scrollY = w.y - H / 2 - (sy - H / 2) / z;
    this.clampView();
    this.hud?.onCamera?.();
  }

  /** Smoothly move the view centre (and optionally zoom). */
  flyTo(wx, wy, z = this.cameras.main.zoom, ms = 380) {
    if (this.fixed) return;
    this.tweens.killTweensOf(this.camTween ?? {});
    const from = { ...this.viewCenter(), z: this.cameras.main.zoom };
    const o = { k: 0 };
    this.camTween = o;
    z = Phaser.Math.Clamp(z, this.minZoom, this.maxZoom);
    this.tweens.add({
      targets: o, k: 1, duration: ms, ease: 'Cubic.out',
      onUpdate: () => {
        this.cameras.main.setZoom(from.z + (z - from.z) * o.k);
        this.setView(from.x + (wx - from.x) * o.k, from.y + (wy - from.y) * o.k);
        this.hud?.onCamera?.();
      },
    });
  }

  toggleFit() {
    if (this.fixed) return;
    const cam = this.cameras.main;
    if (cam.zoom > this.minZoom * 1.05) this.flyTo(this.world / 2, this.world / 2, this.minZoom, 420);
    else this.focusAction(this.defaultZoom);
  }

  focusAction(z) {
    const pts = [this.lastMove[PLAYER], this.lastMove[AI], this.lastMove[WILDCARD]].filter((i) => i >= 0).map((i) => this.cellXY(i));
    const c = pts.length ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length } : { x: this.world / 2, y: this.world / 2 };
    this.flyTo(c.x, c.y, z ?? Math.max(this.cameras.main.zoom, this.defaultZoom ?? 1));
  }

  /** After the AI moves: keep the last X and the last O on screen. */
  autoFollow() {
    if (this.fixed || this.time.now - this.lastManualPan < 2000) return;
    const ids = [this.lastMove[PLAYER], this.lastMove[AI], this.lastMove[WILDCARD]].filter((i) => i >= 0);
    if (!ids.length) return;
    const pts = ids.map((i) => this.cellXY(i));
    const { width: W, height: H } = this.scale;
    const cam = this.cameras.main;
    const margin = 90;
    const allIn = pts.every((p) => {
      const s = this.worldToScreen(p.x, p.y);
      const v = layout.view;
      return s.x > v.x + margin && s.x < v.x + v.w - margin && s.y > v.y + margin && s.y < v.y + v.h - margin;
    });
    if (allIn) return;
    const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
    const needZ = Math.min((layout.view.w - 2 * margin) / (maxX - minX + CELL), (layout.view.h - 2 * margin) / (maxY - minY + CELL));
    this.flyTo((minX + maxX) / 2, (minY + maxY) / 2, Math.min(cam.zoom, needZ), 320);
  }

  /** On-screen size of one cell in CSS pixels (what a finger or mouse actually hits). */
  cellPx() {
    const k = this.scale.displaySize.width / this.scale.width || 1;
    return CELL * this.cameras.main.zoom * k;
  }

  // ------------------------------------------------------------------- input

  setupInput() {
    this.drag = null;
    this.pinch = null;
    this.vel = { x: 0, y: 0 };
    const inp = this.input;
    // Phaser's global "top only" would also swallow the first board tap after a HUD tap
    // (the pointer leaving a HUD object counts as handled on the next pointerdown, and
    // touch has no moves in between). So every scene gets the pointer, and the board
    // ignores presses that land on a HUD object instead (overHud).
    inp.setGlobalTopOnly(false);

    inp.on('pointerdown', (p) => {
      if (this.overHud(p)) {
        this.drag = null;
        return;
      }
      const downs = [inp.pointer1, inp.pointer2].filter((q) => q && q.isDown);
      if (downs.length >= 2 && !this.fixed) {
        const [a, b] = downs;
        this.pinch = { d: Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        this.drag = null;
        return;
      }
      this.drag = { id: p.id, x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false, t: this.time.now };
      this.vel.x = this.vel.y = 0;
    });

    inp.on('pointermove', (p) => {
      if (this.pinch) {
        const [a, b] = [inp.pointer1, inp.pointer2];
        if (!a.isDown || !b.isDown) return;
        const d = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const cam = this.cameras.main;
        cam.scrollX -= (mx - this.pinch.mx) / cam.zoom;
        cam.scrollY -= (my - this.pinch.my) / cam.zoom;
        this.zoomAt(mx, my, cam.zoom * (d / this.pinch.d));
        this.pinch = { d, mx, my };
        this.lastManualPan = this.time.now;
        return;
      }
      if (this.drag && p.isDown && p.id === this.drag.id) {
        const dist = Phaser.Math.Distance.Between(p.x, p.y, this.drag.x, this.drag.y);
        if (!this.drag.moved && dist > 8 && !this.fixed) this.drag.moved = true;
        if (this.drag.moved) {
          const cam = this.cameras.main;
          const dx = p.x - this.drag.lx, dy = p.y - this.drag.ly;
          cam.scrollX -= dx / cam.zoom;
          cam.scrollY -= dy / cam.zoom;
          this.clampView();
          this.vel.x = dx;
          this.vel.y = dy;
          this.lastManualPan = this.time.now;
          this.hud?.onCamera?.();
        }
        this.drag.lx = p.x;
        this.drag.ly = p.y;
      }
      if (!p.wasTouch) this.updateGhost(p);
    });

    inp.on('pointerup', (p) => {
      if (this.pinch) {
        if (![inp.pointer1, inp.pointer2].some((q) => q.isDown)) this.pinch = null;
        this.drag = null;
        return;
      }
      const d = this.drag;
      this.drag = null;
      if (!d || d.id !== p.id) return;
      if (!d.moved) this.tap(p);
    });

    inp.on('wheel', (p, _objs, _dx, dy) => {
      this.zoomAt(p.x, p.y, this.cameras.main.zoom * Math.exp(-dy * 0.0015));
      this.lastManualPan = this.time.now;
    });

    const kb = this.input.keyboard;
    kb.on('keydown', (e) => this.onKey(e));
  }

  onKey(e) {
    if (this.adPending) return;
    if (this.over) {
      if (['Enter', 'Space', 'NumpadEnter'].includes(e.code)) this.showResult();
      return;
    }
    const n = this.n;
    const k = e.code;
    const moveCursor = (dx, dy) => {
      if (this.cursorCell < 0) {
        const c = this.viewCenter();
        this.cursorCell = Math.max(0, this.cellAt(Phaser.Math.Clamp(c.x, 0, this.world - 1), Phaser.Math.Clamp(c.y, 0, this.world - 1)));
      } else {
        const x = Phaser.Math.Clamp((this.cursorCell % n) + dx, 0, n - 1), y = Phaser.Math.Clamp(((this.cursorCell / n) | 0) + dy, 0, n - 1);
        this.cursorCell = y * n + x;
      }
      const p = this.cellXY(this.cursorCell);
      this.cursorBox.setPosition(p.x, p.y).setVisible(true);
      if (!this.fixed) {
        const s = this.worldToScreen(p.x, p.y);
        const { width: W, height: H } = this.scale;
        const v = layout.view;
        if (s.x < v.x + 80 || s.x > v.x + v.w - 80 || s.y < v.y + 80 || s.y > v.y + v.h - 80) this.flyTo(p.x, p.y, undefined, 200);
      }
    };
    const pan = (dx, dy) => {
      if (this.fixed) return;
      const cam = this.cameras.main;
      cam.scrollX += (dx * 160) / cam.zoom;
      cam.scrollY += (dy * 160) / cam.zoom;
      this.clampView();
      this.lastManualPan = this.time.now;
      this.hud?.onCamera?.();
    };
    switch (k) {
      case 'ArrowLeft': return moveCursor(-1, 0);
      case 'ArrowRight': return moveCursor(1, 0);
      case 'ArrowUp': return moveCursor(0, -1);
      case 'ArrowDown': return moveCursor(0, 1);
      case 'Enter': case 'Space': case 'NumpadEnter':
        if (this.cursorCell >= 0 && this.cursorBox.visible) this.tryPlace(this.cursorCell);
        else moveCursor(0, 0); // first press shows the cursor
        return;
      case 'KeyW': return pan(0, -1);
      case 'KeyS': return pan(0, 1);
      case 'KeyA': return pan(-1, 0);
      case 'KeyD': return pan(1, 0);
      case 'Equal': case 'NumpadAdd': return this.zoomAt(this.VCX, this.VCY, this.cameras.main.zoom * 1.25);
      case 'Minus': case 'NumpadSubtract': return this.zoomAt(this.VCX, this.VCY, this.cameras.main.zoom / 1.25);
      case 'KeyF': return this.toggleFit();
      case 'KeyC': return this.focusAction();
      case 'KeyZ': return this.hud?.requestUndo();
      case 'KeyH': return this.hud?.requestHint();
      case 'Escape': case 'KeyP': return this.openOverlay('pause');
      default:
    }
  }

  /** True when the pointer is on a HUD button, the bar, the minimap or a threat arrow. */
  overHud(p) {
    const h = this.hud;
    if (!h || !h.sys.isActive()) return false;
    // only what is actually showing: on the title screen the bar (and its buttons) is hidden,
    // and a hidden button must never eat the first tap on the board
    const shown = (o) => { for (let q = o; q; q = q.parentContainer) if (!q.visible || q.alpha === 0) return false; return true; };
    return h.input.hitTestPointer(p).some(shown);
  }

  updateGhost(p) {
    if (this.overHud(p)) return this.ghost.setVisible(false);
    if (this.state !== 'player' || this.over || (p.y < layout.top && !this.titleMode)) return this.ghost.setVisible(false);
    const w = this.screenToWorld(p.x, p.y);
    const i = this.cellAt(w.x, w.y);
    if (i < 0 || this.cellPx() < MIN_PLACE_PX) return this.ghost.setVisible(false);
    const land = resolveLanding(this.board, i);
    if (land < 0) return this.ghost.setVisible(false);
    const c = this.cellXY(land);
    this.ghost.setTexture('pX').setDisplaySize(CELL, CELL).setPosition(c.x, c.y).setVisible(true);
  }

  tap(p) {
    if (this.adPending) return;
    if (this.over) return this.showResult(); // "Tap to continue"

    // the HUD bar covers the top rows: a missed button tap must not place a hidden piece
    if (p.y < layout.top && !this.titleMode) return;
    if (this.titleMode) this.hud?.leaveTitle?.();
    const w = this.screenToWorld(p.x, p.y);
    const i = this.cellAt(w.x, w.y);
    if (i < 0) return;
    if (this.cellPx() < MIN_PLACE_PX) {
      // too small to place safely: zoom in on the tapped spot instead
      this.flyTo(w.x, w.y, this.defaultZoom, 320);
      return;
    }
    const aimMode = getSave().settings.aimConfirm;
    // "auto": only on big pannable boards when the cells are small on screen (fixed boards never ask)
    const needAim = p.wasTouch && (aimMode === 'always' || (aimMode === 'auto' && !this.fixed && this.cellPx() < AIM_CONFIRM_PX));
    if (needAim && this.aim !== i) {
      if (this.state === 'ai' || this.state === 'wild' || this.state === 'anim') return this.busyNote();
      if (this.state !== 'player' || resolveLanding(this.board, i) < 0) return;
      this.aim = i;
      const c = this.cellXY(resolveLanding(this.board, i));
      this.aimRing.setPosition(c.x, c.y).setVisible(true);
      this.ghost.setTexture('pX').setDisplaySize(CELL, CELL).setPosition(c.x, c.y).setVisible(true);
      sfx(this, 'aim', { volume: 0.4 });
      return;
    }
    this.tryPlace(i);
  }

  tryPlace(i) {
    if (this.over || this.adPending) return;
    if (this.state === 'start' && !this.scene.isActive('Overlay')) {
      // the board is still appearing: remember the tap and play it the moment input opens
      if (resolveLanding(this.board, i) < 0) return;
      this.queued = i;
      const c = this.cellXY(resolveLanding(this.board, i));
      this.ghost.setTexture('pX').setDisplaySize(CELL, CELL).setPosition(c.x, c.y).setVisible(true);
      return;
    }
    if (this.state === 'ai' || this.state === 'wild' || this.state === 'anim') return this.busyNote();
    if (this.state !== 'player') return;
    if (this.titleMode) this.hud?.leaveTitle?.();
    const land = resolveLanding(this.board, i);
    if (land < 0) {
      sfx(this, 'error', { volume: 0.35 });
      const img = this.pieces.get(i);
      if (img) this.tweens.add({ targets: img, x: img.x + 5, duration: 50, yoyo: true, repeat: 2 });
      return;
    }
    this.aim = -1;
    this.aimRing.setVisible(false);
    this.ghost.setVisible(false);
    this.clearHint();
    const u = this.doMove(PLAYER, i);
    haptic(10);
    this.afterMove(PLAYER, u);
  }

  // ---------------------------------------------------------------- turn loop

  /** Apply a placement and show it. Returns the undo record. */
  doMove(p, click, silent = false) {
    const before = { turnIdx: this.turnIdx, movesLeft: this.movesLeft };
    const u = applyMove(this.board, p, click, this.rules);
    if (!u) return null;
    this.history.push({ p, click, u, before });
    this.made[p]++;
    this.lastMove[p] = u.land;
    if (p === PLAYER && !silent) getSave().stats.placed++;

    const removedEnemies = [], removedOwn = [];
    for (let k = 0; k < u.removed.length; k += 3) {
      const cell = u.removed[k], owner = u.removed[k + 1];
      (owner === p ? removedOwn : removedEnemies).push(cell);
    }
    const consumedTile = u.tile === T_BOMB || u.tile === T_SURGE;

    if (silent) {
      this.syncAll();
      return u;
    }

    const to = this.cellXY(u.land);
    const img = this.add.image(to.x, to.y, PIECE_TEX[p]).setDisplaySize(CELL, CELL).setDepth(D.piece);
    img.cellValue = p;
    this.pieces.set(u.land, img);
    const sx = img.scaleX, sy = img.scaleY;

    // slide along arrows from the clicked cell to where it stopped
    const path = this.slidePath(click, u.land);
    if (path.length > 1) {
      const start = this.cellXY(path[0]);
      img.setPosition(start.x, start.y);
      const pts = path.map((c) => this.cellXY(c));
      let step = 0;
      const stepNext = () => {
        step++;
        if (step >= pts.length) return this.popPiece(img, sx, sy, p, u);
        sfx(this, 'slide', { volume: 0.25, rate: 1 + step * 0.05 });
        this.tweens.add({ targets: img, x: pts[step].x, y: pts[step].y, duration: 70, onComplete: stepNext });
      };
      stepNext();
    } else {
      if (p !== PLAYER) img.y -= 18;
      this.tweens.add({ targets: img, y: to.y, duration: 120, ease: 'Quad.in' });
      this.popPiece(img, sx, sy, p, u);
    }

    if (consumedTile) {
      const tImg = this.tileImgs.get(u.land);
      if (tImg) {
        this.tileImgs.delete(u.land);
        this.tweens.add({ targets: tImg, alpha: 0, scale: tImg.scale * 1.4, duration: 250, onComplete: () => tImg.destroy() });
      }
    }
    if (u.tile === T_BOMB) this.bombFx(u.land, removedEnemies);
    if (u.extra) this.surgeFx(u.land, p);
    for (const cell of removedOwn) this.fadeOut(cell);
    if (p !== PLAYER) {
      this.lastDot.setPosition(to.x + CELL * 0.32, to.y - CELL * 0.32).setTint(playerColor(this.theme, p)).setVisible(true);
    }
    this.updateFadeMarks();
    return u;
  }

  popPiece(img, sx, sy, p, u) {
    img.setScale(0);
    this.tweens.add({ targets: img, scaleX: sx, scaleY: sy, duration: 200, ease: 'Back.out' });
    const run = this.lineLength(u.land, p);
    const key = ['place1', 'place2', 'place3'][Math.floor(Math.random() * 3)];
    sfx(this, key, { volume: p === PLAYER ? 0.8 : 0.6, rate: 0.95 + Math.min(run, 6) * 0.06 + (p === PLAYER ? 0 : -0.08) });
    const c = this.cellXY(u.land);
    this.fx.splat.setParticleTint(playerColor(this.theme, p));
    this.fx.splat.explode(8, c.x, c.y);
  }

  slidePath(click, land) {
    if (click === land) return [land];
    const path = [click];
    let cur = click;
    for (let guard = 0; guard < this.n * 2 && cur !== land; guard++) {
      const st = ARROW_STEP[this.board.tiles[cur]];
      if (!st) break;
      const x = (cur % this.n) + st[0], y = ((cur / this.n) | 0) + st[1];
      if (x < 0 || y < 0 || x >= this.n || y >= this.n) break;
      cur = y * this.n + x;
      path.push(cur);
    }
    if (path.at(-1) !== land) return [click, land];
    return path;
  }

  /** Longest line through cell i for player p (for the rising "clack" pitch). */
  lineLength(i, p) {
    let best = 1;
    for (let K = 2; K <= this.K; K++) {
      if (winningLine(this.board, i, p, K)) best = K;
      else break;
    }
    return best;
  }

  bombFx(cell, removed) {
    const c = this.cellXY(cell);
    sfx(this, 'bomb', { volume: 0.9 });
    this.cameras.main.shake(140, 0.006);
    haptic(40);
    const blast = this.add.image(c.x, c.y, 'fx_blast').setDepth(D.fx).setTint(0xffa040).setScale(0.3).setBlendMode('ADD');
    this.tweens.add({ targets: blast, scale: 1.6, alpha: 0, duration: 420, onComplete: () => blast.destroy() });
    const ring = this.add.image(c.x, c.y, 'fx_ring').setDepth(D.fx).setScale(0.2).setTint(0xffe0a0);
    this.tweens.add({ targets: ring, scale: 2.2, alpha: 0, duration: 460, onComplete: () => ring.destroy() });
    this.fx.smoke.explode(7, c.x, c.y);
    for (const r of removed) {
      const img = this.pieces.get(r);
      if (!img) continue;
      this.pieces.delete(r);
      img.outpostMark?.setVisible(false);
      const ang = Phaser.Math.Angle.Between(c.x, c.y, img.x, img.y);
      this.tweens.add({
        targets: img, x: img.x + Math.cos(ang) * 120, y: img.y + Math.sin(ang) * 120 - 40, angle: Phaser.Math.Between(-200, 200),
        alpha: 0, duration: 520, ease: 'Cubic.out', onComplete: () => img.destroy(),
      });
    }
    if (removed.length) getSave().stats.bombs++;
    // a brief scorch on the cell, faded out within ~1.5 s
    const scorch = this.add.image(c.x, c.y, 'fx_blast').setDepth(D.grid + 0.2).setTint(0x000000).setAlpha(0.12).setDisplaySize(CELL * 1.3, CELL * 1.3);
    this.tweens.add({ targets: scorch, alpha: 0, delay: 500, duration: 900, onComplete: () => scorch.destroy() });
  }

  surgeFx(cell, p) {
    const c = this.cellXY(cell);
    sfx(this, 'surge', { volume: 0.7 });
    const bolt = this.add.image(c.x, c.y - CELL * 0.8, 'fx_bolt').setDepth(D.fx).setTint(0xffe066).setBlendMode('ADD').setDisplaySize(CELL * 1.2, CELL * 2.2);
    this.tweens.add({ targets: bolt, alpha: 0, duration: 380, onComplete: () => bolt.destroy() });
    this.fx.sparkle.explode(10, c.x, c.y);
    const t = text(this, c.x, c.y - CELL * 0.6, '+1 move!', 26, hex(playerColor(this.theme, p)), { fontStyle: '700', stroke: '#ffffff', strokeThickness: 6 }).setDepth(D.fx);
    this.tweens.add({ targets: t, y: t.y - 50, alpha: 0, duration: 1100, ease: 'Cubic.out', onComplete: () => t.destroy() });
  }

  fadeOut(cell) {
    const img = this.pieces.get(cell);
    if (!img) return;
    this.pieces.delete(cell);
    img.outpostMark?.setVisible(false);
    sfx(this, 'fade', { volume: 0.4 });
    this.fx.splat.setParticleTint(0xbbbbbb);
    this.fx.splat.explode(10, img.x, img.y);
    this.tweens.add({ targets: img, alpha: 0, scale: img.scale * 0.6, duration: 380, onComplete: () => img.destroy() });
  }

  /** Fading Ink: the piece that disappears next is drawn faded and cracked. */
  updateFadeMarks() {
    for (const m of this.fadeMarks) m.destroy();
    this.fadeMarks = [];
    if (!this.rules.decay) return;
    for (const [, img] of this.pieces) if (img.cellValue >= 1 && img.cellValue <= 3) img.setAlpha(1);
    for (const p of this.order) {
      const arr = this.board.order[p];
      if (arr.length >= this.rules.decay) {
        const img = this.pieces.get(arr[0]);
        if (img) {
          img.setAlpha(0.45);
          this.fadeMarks.push(this.add.image(img.x, img.y, 'crack').setDisplaySize(CELL * 0.8, CELL * 0.8).setDepth(D.mark));
        }
      }
    }
  }

  /** Bookkeeping after any placement: win / draw / whose turn next. */
  advanceTurn(p, u) {
    if (u.won) return { end: p === PLAYER ? 'win' : 'lose', who: p, cell: u.land };
    if (!hasEmpty(this.board)) return { end: 'draw', why: 'full' };
    this.movesLeft += u.extra ? 0 : -1;
    if (this.movesLeft <= 0) {
      this.turnIdx++;
      this.movesLeft = 1;
      // The move cap is checked after each full round, like ai/match.js.
      const cap = this.cfg.moveCap;
      if (cap && this.turnIdx % this.order.length === 0 && this.order.every((q) => this.made[q] >= cap)) return { end: 'draw', why: 'cap' };
    }
    return null;
  }

  afterMove(p, u) {
    if (!u) return;
    const r = this.advanceTurn(p, u);
    this.saveRun();
    if (r) return this.finish(r);
    this.nextTurn();
    if (p !== PLAYER) this.autoFollow();
  }

  nextTurn(first = false) {
    if (this.over) return;
    const who = this.current;
    this.state = who === PLAYER ? 'player' : who === AI ? 'ai' : 'wild';
    this.updateThreats();
    this.hud?.refresh?.();
    if (who === PLAYER) {
      if (first && this.titleMode) this.hud?.showTitleHint?.();
      return;
    }
    // a short, readable pause before the AI moves; with the 120 ms drop the whole AI turn stays
    // well under a second (the move itself takes < 50 ms even on 100x100)
    const delay = (first ? 350 : 160) + (who === AI ? this.skill * 160 : 120) + Math.random() * 90;
    this.aiTimer = this.time.delayedCall(delay, () => this.aiMove(who));
  }

  aiMove(who) {
    if (this.over || this.current !== who) return;
    const m = chooseMove(this.board, this.rules, who, {
      skill: who === AI ? this.skill : this.cfg.wildcardSkill,
      mode: who === AI ? this.aiMode : undefined,
      style: who === WILDCARD ? this.cfg.wildcardStyle : undefined,
      movesLeft: this.movesLeft,
      focus: who === AI ? this.lastMove[PLAYER] : -1,
    });
    if (!m) return this.finish({ end: 'draw', why: 'full' });
    const u = this.doMove(who, m.index);
    if (!u) return this.afterMove(who, u);
    // the turn passes once the piece has landed (drop or slide + pop): "Your turn" never shows,
    // and taps never count, while the AI's mark is still moving
    this.state = 'anim';
    const ms = 200 + Math.max(0, this.slidePath(m.index, u.land).length - 1) * 70;
    this.aiTimer = this.time.delayedCall(ms, () => this.afterMove(who, u));
  }

  // --------------------------------------------------------------- threats

  /**
   * Cells where an opponent wins with their next placement (pulse + HUD arrows). Your own
   * winning cells only with the "Show my winning moves" setting: by default the game shows
   * what you must block, never plays itself.
   */
  updateThreats() {
    const b = this.board, n = this.n;
    const seen = new Set();
    const out = [];
    const mine = myThreatsOn(this.level, this.mode);
    for (const p of this.order) {
      if (p === PLAYER && !mine) continue;
      for (let i = 0; i < b.cells.length; i++) {
        const v = b.cells[i];
        if (v !== p && v !== STAR) continue;
        const x0 = i % n, y0 = (i / n) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = x0 + dx, y = y0 + dy;
          if (x < 0 || y < 0 || x >= n || y >= n) continue;
          const j = y * n + x;
          const key = j * 4 + p;
          if (seen.has(key) || !canLand(b, j)) continue;
          seen.add(key);
          b.cells[j] = p;
          const win = checkWinAt(b, j, p, this.K);
          b.cells[j] = EMPTY;
          if (win) out.push({ cell: j, p });
        }
      }
    }
    // the player's own chances are drawn last, so they show where both overlap
    out.sort((a, b) => (a.p === PLAYER) - (b.p === PLAYER));
    this.threats = out;
    for (const t of this.threatPool) t.destroy();
    this.threatPool = [];
    if (!getSave().settings.threatArrows) return;
    for (const t of out) {
      const c = this.cellXY(t.cell);
      const img = this.add.image(c.x, c.y, 'hl').setDisplaySize(CELL, CELL).setTint(playerColor(this.theme, t.p)).setDepth(D.threat);
      this.tweens.add({ targets: img, alpha: { from: 0.95, to: 0.25 }, duration: 600, yoyo: true, repeat: -1 });
      this.threatPool.push(img);
    }
  }

  // ------------------------------------------------------------ help (rewarded)

  canUndo() {
    return !this.over && this.state === 'player' && this.history.some((h) => h.p === PLAYER);
  }

  undo() {
    if (!this.canUndo()) return false;
    while (this.history.length) {
      const h = this.history.pop();
      undoMove(this.board, h.u);
      this.made[h.p]--;
      if (h.p === PLAYER) {
        this.turnIdx = h.before.turnIdx;
        this.movesLeft = h.before.movesLeft;
        break;
      }
    }
    this.lastMove = { 1: -1, 2: -1, 3: -1 };
    for (const h of this.history) this.lastMove[h.p] = h.u.land;
    this.lastDot.setVisible(false);
    this.clearHint();
    this.syncAll();
    this.usedHelp = true;
    this.undos++;
    this.saveRun();
    this.nextTurn();
    return true;
  }

  clearHint() {
    this.tweens.killTweensOf(this.hintImg);
    this.hintImg.setAlpha(0);
  }

  canHint() {
    return !this.over && this.state === 'player';
  }

  hint() {
    if (!this.canHint()) return false;
    const m = chooseMove(this.board, this.rules, PLAYER, { skill: 0.95, movesLeft: this.movesLeft });
    if (!m) return false;
    const c = this.cellXY(m.index);
    this.hintImg.setPosition(c.x, c.y).setAlpha(0.6);
    this.tweens.killTweensOf(this.hintImg);
    this.tweens.add({ targets: this.hintImg, alpha: { from: 0.75, to: 0.25 }, duration: 450, yoyo: true, repeat: 5, onComplete: () => this.hintImg.setAlpha(0) });
    this.fx.sparkle.explode(8, c.x, c.y);
    if (!this.fixed) this.flyTo(c.x, c.y, Math.max(this.cameras.main.zoom, this.defaultZoom), 300);
    this.usedHelp = true;
    this.hints++;
    return true;
  }

  // ------------------------------------------------------------- save / resume

  saveRun() {
    const s = getSave();
    if (this.over) return;
    s.run = { level: this.level, gen: RUN_GEN, seed: this.seed, mode: this.mode, moves: this.history.map((h) => [h.p, h.click]), undos: this.undos, hints: this.hints };
    persist();
  }

  /** Dry-run a saved run on a copy of the board: every move must be legal for this level. */
  runIsValid(run) {
    try {
      if (!run || run.gen !== RUN_GEN || !Array.isArray(run.moves)) return false;
      const b = cloneBoard(this.board);
      for (const m of run.moves) {
        if (!Array.isArray(m) || !this.order.includes(m[0]) || !Number.isInteger(m[1])) return false;
        if (m[1] < 0 || m[1] >= b.cells.length || !applyMove(b, m[0], m[1], this.rules)) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  replay(run) {
    this.undos = run.undos | 0;
    this.hints = run.hints | 0;
    this.usedHelp = this.undos + this.hints > 0;
    for (const [p, click] of run.moves) {
      const u = this.doMove(p, click, true);
      if (!u) break;
      const r = this.advanceTurn(p, u);
      if (r) break;
    }
    const last = this.lastMove[PLAYER] >= 0 ? this.cellXY(this.lastMove[PLAYER]) : null;
    if (last && !this.fixed) this.setView(last.x, last.y);
  }

  // ----------------------------------------------------------------- results

  finish(r) {
    if (this.over) return;
    this.over = true;
    this.state = 'over';
    this.aiTimer?.remove();
    // a clean end: no hover, aim, cursor, hint or threat outlines left over the winning line
    this.ghost.setVisible(false);
    this.aimRing.setVisible(false);
    this.cursorBox.setVisible(false);
    this.clearHint();
    for (const t of this.threatPool) t.destroy();
    this.threatPool = [];
    this.threats = [];
    this.hud?.refresh?.();
    cg.gameplayStop();
    const s = getSave();
    const isNext = this.level === s.next;
    s.run = null;
    s.stats.games++;
    s.stats.playMs += Math.round(this.time.now - this.startTime);
    const result = { end: r.end, why: r.why, level: this.level, size: this.n, boss: this.cfg.boss, stars: 0, newBest: false, losses: 0, mode: this.mode, hard: false, hardNew: false };

    if (r.end === 'win') {
      const line = winningLine(this.board, r.cell, PLAYER, this.K) ?? [r.cell];
      const firstTry = this.attemptHere === 0 && (!isNext || s.attempt === 0);
      const par = PAR(this.K) + (this.cfg.twists.includes('wildcard') ? 2 : 0);
      const underPar = this.made[PLAYER] <= par;
      result.stars = 1 + (underPar ? 1 : 0) + (underPar && firstTry && !this.usedHelp ? 1 : 0);
      // for the win card's "how stars work" row
      Object.assign(result, { par, moves: this.made[PLAYER], underPar, firstTry, usedHelp: this.usedHelp });
      result.newBest = this.level > s.best;
      s.best = Math.max(s.best, this.level);
      if (isNext || this.level >= s.next) s.next = Math.min(MAX_LEVEL, this.level + 1);
      s.lossStreak = 0;
      s.attempt = 0;
      setStars(this.level, result.stars);
      if (this.mode === 'hard') {
        result.hard = true;
        result.hardNew = setHardWin(this.level);
      }
      s.stats.wins++;
      cg.reportProgress((s.best / MAX_LEVEL) * 100);
      if (this.cfg.boss || this.level === MAX_LEVEL) cg.happytime();
      this.winFx(line, PLAYER, this.cfg.boss);
    } else if (r.end === 'lose') {
      const line = winningLine(this.board, r.cell, r.who, this.K) ?? [r.cell];
      if (isNext) {
        s.lossStreak++;
        s.attempt++;
      }
      result.losses = isNext ? s.lossStreak : this.attemptHere + 1;
      result.who = r.who;
      this.loseFx(line, r.who);
    } else {
      if (isNext) s.attempt++;
      s.stats.draws++;
      sfx(this, 'draw', { volume: 0.8 });
      duckMusic(1200);
    }
    persist();
    // session score for the HUD's side panels (not saved: a fresh session starts at 0-0)
    const sc = this.registry.get('score') ?? { you: 0, ai: 0 };
    if (r.end === 'win') sc.you++;
    else if (r.end === 'lose' && r.who === AI) sc.ai++;
    this.registry.set('score', sc);
    // draws in a row on this board (this session): after two, the draw card offers Easy
    const ds = this.registry.get('draws') ?? { level: 0, n: 0 };
    const draws = r.end === 'draw' ? (ds.level === this.level ? ds.n : 0) + 1 : 0;
    this.registry.set('draws', { level: this.level, n: draws });
    result.draws = draws;
    // banner + "Tap to continue" over the board; the card comes on a tap, or by itself after a moment
    this.pendingResult = result;
    this.endKind = r.end === 'win' ? 'win' : r.end === 'lose' ? (r.who === WILDCARD ? 'wild' : 'lose') : 'draw';
    this.hud?.endBanner?.(this.endKind);
    this.resultTimer = this.time.delayedCall(r.end === 'draw' ? 1600 : 2400, () => this.showResult());
  }

  /** Open the result card (once): from the banner's tap, Enter/Space, or the timer. */
  showResult() {
    if (!this.pendingResult) return;
    const res = this.pendingResult;
    this.pendingResult = null;
    this.resultTimer?.remove();
    this.hud?.clearBanner?.();
    this.openOverlay('result', res);
  }

  /**
   * The winning line: one solid capsule under the pieces, the same shape for both sides (green for
   * you, red for the AI). Light enough that the marks on it stay readable; no per-cell discs, so a
   * two-cell line on 2x2 reads as a bar, not a spool.
   */
  drawWinLine(line, color) {
    const pts = line.map((i) => this.cellXY(i)).sort((a, b) => a.x - b.x || a.y - b.y);
    const a = pts[0], b = pts[pts.length - 1];
    const g = this.add.graphics().setDepth(D.line);
    const o = { k: 0 };
    const ink = this.theme.ink;
    const capsule = (x, y, w, c, alpha) => {
      g.lineStyle(w, c, alpha);
      g.lineBetween(a.x, a.y, x, y);
      g.fillStyle(c, alpha);
      g.fillCircle(a.x, a.y, w / 2);
      g.fillCircle(x, y, w / 2);
    };
    this.tweens.add({
      targets: o, k: 1, duration: 260, ease: 'Cubic.out',
      onUpdate: () => {
        g.clear();
        const x = a.x + (b.x - a.x) * o.k, y = a.y + (b.y - a.y) * o.k;
        capsule(x, y, CELL * 0.8, ink, 0.55);
        capsule(x, y, CELL * 0.68, lighten(color, 0.45), 1);
      },
    });
    this.endLineMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; // the HUD banner keeps clear of it
    return pts;
  }

  winFx(line, p, boss) {
    sfx(this, boss ? 'bosswin' : 'win', { volume: 0.9 });
    duckMusic(1800);
    haptic(60);
    void p;
    const pts = this.drawWinLine(line, 0x3ddc97);
    line.forEach((i, k) => {
      const img = this.pieces.get(i);
      if (!img) return;
      const sx = img.scaleX, sy = img.scaleY;
      this.tweens.add({ targets: img, scaleX: sx * 1.3, scaleY: sy * 1.3, duration: 140, yoyo: true, delay: 200 + k * 70, ease: 'Quad.out' });
    });
    const mid = pts[Math.floor(pts.length / 2)];
    this.fx.sparkle.explode(18, mid.x, mid.y);
    this.cameras.main.flash(180, 255, 255, 255, false);
    if (!this.fixed) this.flyTo(mid.x, mid.y, undefined, 300);
    if (this.n >= 10 || boss) {
      const { width: W, height: H } = this.scale;
      for (let k = 0; k < (boss ? 3 : 1); k++) {
        this.time.delayedCall(250 + k * 300, () => {
          const w = this.screenToWorld(W / 2 + (k - 1) * 260, H);
          this.fx.confetti.explode(boss ? 60 : 40, w.x, w.y);
        });
      }
    } else {
      this.fx.confetti.explode(24, mid.x, mid.y);
    }
  }

  loseFx(line, who) {
    sfx(this, 'lose', { volume: 0.85 });
    duckMusic(1600);
    const pts = this.drawWinLine(line, 0xff3b3b);
    for (const i of line) {
      const img = this.pieces.get(i);
      if (!img) continue;
      const sx = img.scaleX, sy = img.scaleY;
      this.tweens.add({ targets: img, scaleX: sx * 1.2, scaleY: sy * 1.2, duration: 160, yoyo: true, delay: 200, ease: 'Quad.out' });
    }
    const mid = pts[Math.floor(pts.length / 2)];
    if (!this.fixed) this.flyTo(mid.x, mid.y, undefined, 400);
    this.cameras.main.shake(160, 0.004);
    void who;
  }

  // --------------------------------------------------------------- overlays

  openOverlay(kind, data = {}) {
    if (this.scene.isActive('Overlay') || this.adPending) return;
    if (kind === 'pause' && this.over) return;
    this.scene.launch('Overlay', { kind, data });
    this.scene.bringToTop('Overlay');
    this.scene.pause();
  }

  /** Called by Overlay when a non-result overlay closes. */
  closeOverlay(kind) {
    this.scene.resume();
    if (kind === 'intro') this.beginPlay();
    this.hud?.refresh?.();
  }

  restartAt(level, extra = {}) {
    this.restarting = true;
    this.scene.stop('Hud');
    this.scene.stop('Overlay');
    this.scene.restart({ level, ...extra });
  }

  debugWin() {
    if (this.over) return;
    this.finish({ end: 'win', who: PLAYER, cell: this.lastMove[PLAYER] >= 0 ? this.lastMove[PLAYER] : 0 });
  }
}

