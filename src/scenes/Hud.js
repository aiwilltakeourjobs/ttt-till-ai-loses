import Phaser from 'phaser';
import cg from '@cg';
import { PLAYER, AI, WILDCARD } from '../ai/index.js';
import { CELL } from '../config.js';
import { layout, font } from '../layout.js';
import { currentTheme, playerColor, hex, lighten } from '../theme.js';
import { isMuted, isSiteMuted, toggleSound, sfx } from '../sound.js';
import { getSave } from '../save.js';
import { iconButton, text } from '../ui.js';

const WHO = { [PLAYER]: 'Your turn', [AI]: 'AI is thinking', [WILDCARD]: 'Wildcard is moving' };

// Hud: everything drawn in screen space on top of the board.
export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  init(data) {
    this.level = data.level;
    this.titleMode = !!data.title;
    this.hintAgain = !!data.hint;
  }

  create() {
    this.game_ = this.scene.get('Game');
    const g = this.game_;
    const { width: W, height: H } = this.scale;
    const t = currentTheme();
    this.theme = t;
    this.busy = false;

    // Top bar: fully opaque, and its background takes taps itself so a near-miss on a button
    // never reaches the board underneath. Sizes come from layout.ui (buttons >= 44 CSS px).
    // Landscape: one row. Portrait: buttons + board name, then a second row for goal + turn.
    const u = layout.ui, T = layout.top, B = Math.round(54 * u), pad = Math.round(12 * u), gap = Math.round(10 * u);
    const portrait = layout.portrait;
    const r1 = portrait ? Math.round(B / 2 + 11 * u) : T / 2; // centre line of the button row
    this.bar = this.add.container(0, 0);
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1020, 1);
    bg.fillRect(0, 0, W, T);
    if (portrait) {
      bg.fillStyle(0xffffff, 0.06);
      bg.fillRect(0, B + 22 * u, W, 2);
    }
    this.swallow = this.add.zone(0, 0, W, T).setOrigin(0).setInteractive();
    this.bar.add([bg, this.swallow]);
    const bx = (k) => W - pad - B / 2 - k * (B + gap); // k-th button from the right
    this.bar.add(iconButton(this, pad + B / 2, r1, 'i_pause', () => g.openOverlay('pause'), { size: B }));
    const cfg = g.cfg;
    const tx = pad * 2 + B;
    this.title = text(this, tx, r1 - 14 * u, `${cfg.size}×${cfg.size}`, Math.round(30 * u), '#ffffff', { fontStyle: '700' }).setOrigin(0, 0.5);
    const band = cfg.band === 'Classic' ? '' : cfg.band;
    const sub = portrait
      ? (cfg.boss ? 'Boss board' : `Board ${cfg.level}`)
      : (cfg.boss ? 'Boss board · AI goes first' : band ? `Board ${cfg.level} · ${band}` : `Board ${cfg.level}`);
    this.sub = text(this, tx, r1 + 15 * u, sub, Math.round(18 * u), cfg.boss ? '#ffd23f' : '#d5dcea').setOrigin(0, 0.5);
    // never run into the buttons: shrink the labels if the board name is too long for the space
    const room = bx(2) - B / 2 - gap - tx;
    const wide = Math.max(this.title.width, this.sub.width) + (cfg.boss ? 34 * u : 0);
    if (wide > room) for (const tt of [this.title, this.sub]) tt.setScale(room / wide);
    if (cfg.boss) this.bar.add(this.add.image(this.title.x + this.title.displayWidth + 18 * u, this.title.y, 'i_crown').setDisplaySize(28 * u, 28 * u).setTint(0xffd23f));
    this.bar.add([this.title, this.sub]);

    // goal and whose turn it is
    let goalLine = `Get ${cfg.winLength} in a row`;
    let gx, gy1, gy2;
    if (portrait) {
      if (cfg.boss) goalLine += ' · AI goes first';
      else if (band) goalLine += ` · ${band}`;
      gx = W / 2;
      gy1 = B + 22 * u + 22 * u;
      gy2 = B + 22 * u + 50 * u;
    } else {
      const leftEnd = tx + Math.max(this.title.displayWidth, this.sub.displayWidth) + 16;
      const rightStart = bx(2) - B / 2 - 16;
      gx = Math.max(W / 2, (leftEnd + rightStart) / 2);
      gy1 = T / 2 - 13 * u;
      gy2 = T / 2 + 15 * u;
      this.goalRoom = rightStart - leftEnd;
    }
    this.goalX = gx;
    this.goal = text(this, gx, gy1, goalLine, Math.round(22 * u), '#ffffff', { fontStyle: '700' });
    this.turnText = text(this, gx, gy2, '', Math.round(19 * u), '#ffffff', { fontStyle: '600' });
    this.fitGoal();
    this.bar.add([this.goal, this.turnText]);

    // right side: hint, undo, sound
    this.hintBtn = iconButton(this, bx(2), r1, 'i_question', () => this.requestHint(), { size: B, color: 'yellow' });
    this.undoBtn = iconButton(this, bx(1), r1, 'i_return', () => this.requestUndo(), { size: B, color: 'blue' });
    this.soundBtn = iconButton(this, bx(0), r1, 'i_audioOn', () => {
      toggleSound();
      this.refreshSound();
    }, { size: B });
    this.hintBadge = this.badge(bx(2), r1 + B / 2 - 2).setScale(u);
    this.undoBadge = this.badge(bx(1), r1 + B / 2 - 2).setScale(u);
    this.bar.add([this.hintBtn, this.undoBtn, this.soundBtn, this.hintBadge, this.undoBadge]);

    // portrait with a pannable board: a strip under the board for the minimap, counter and zoom
    const Bt = layout.bottom;
    if (Bt) {
      const sg = this.add.graphics();
      sg.fillStyle(0x0b1020, 1);
      sg.fillRect(0, H - Bt, W, Bt);
      this.add.zone(0, H - Bt, W, Bt).setOrigin(0).setInteractive();
    }
    this.refreshSound();
    this.time.addEvent({ delay: 400, loop: true, callback: () => this.refreshSound() });

    // move counter (shows near the cap): in the bottom strip if there is one, else under the bar
    const cy = Bt ? H - Bt / 2 : layout.top + 26 * u;
    this.counter = this.add.container(W / 2, cy).setVisible(false).setScale(u);
    const cbg = this.add.graphics();
    cbg.fillStyle(0x0b1020, 0.6);
    cbg.fillRoundedRect(-120, -18, 240, 36, 18);
    this.counterText = text(this, 14, 0, '', 20, '#ffd23f', { fontStyle: '700' });
    this.counter.add([cbg, this.add.image(-92, 0, 'i_hourglass').setDisplaySize(26, 26).setTint(0xffd23f), this.counterText]);

    // fit / zoom button for big boards
    if (!g.fixed) {
      const fb = Math.round(58 * layout.ui);
      const fy = Bt ? H - Bt / 2 : H - 14 - fb / 2;
      this.fitBtn = iconButton(this, W - pad - fb / 2, fy, 'i_zoomDefault', () => g.toggleFit(), { size: fb });
    }

    // minimap
    this.mini = null;
    if (cfg.size >= 21) this.buildMinimap();

    // off-screen threat arrows
    this.arrowGfx = this.add.graphics();
    this.arrowZones = [];

    this.toastText = null;

    if (this.titleMode) {
      this.buildTitle();
      if (this.hintAgain) this.showTitleHint();
    }
    this.refresh();
    // input reaches every scene (see Game.setupInput): never take taps from under an open overlay
    if (this.scene.isActive('Overlay')) this.scene.pause();
  }

  /** Keep the goal line inside its space (shrinks a long band name rather than overlapping). */
  fitGoal() {
    const room = layout.portrait ? this.scale.width - 24 : this.goalRoom;
    for (const t of [this.goal, this.turnText]) {
      t.setScale(1);
      if (room > 0 && t.width > room) t.setScale(room / t.width);
    }
  }

  badge(x, y) {
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    // >= 14 CSS px once the container's ui scale is applied
    const t = text(this, 0, 0, '', Math.round(Math.max(13, 14.5 / (layout.k * layout.ui))), '#ffffff', { fontStyle: '700' });
    c.add([bg, t]);
    c.set = (label, color) => {
      bg.clear();
      if (!label) return c.setVisible(false);
      c.setVisible(true);
      t.setText(label);
      bg.fillStyle(color, 1);
      const h = t.height + 2;
      bg.fillRoundedRect(-t.width / 2 - 7, -h / 2, t.width + 14, h, h / 2);
      return c;
    };
    return c;
  }

  refreshSound() {
    if (!this.soundBtn) return;
    this.soundBtn.setIcon(isMuted() ? 'i_audioOff' : 'i_audioOn');
    this.soundBtn.setEnabled(!isSiteMuted());
  }

  // ------------------------------------------------------------ title screen

  buildTitle() {
    const { width: W, height: H } = this.scale;
    this.bar.setVisible(false);
    this.swallow.disableInteractive();
    this.logo = this.add.container(W / 2, 0);
    const ls = Math.min(layout.portrait ? 1.25 : 1, (W - 40) / 560); // fit narrow screens
    const big = text(this, 0, 92, 'TIC TAC TOE', 76, '#ffffff', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 10 });
    const rib = this.add.graphics();
    rib.fillStyle(0xf2545b, 1);
    rib.fillRoundedRect(-230, 140, 460, 54, 14);
    rib.fillStyle(0x000000, 0.18);
    rib.fillRoundedRect(-230, 188, 460, 6, 3);
    const small = text(this, 0, 165, 'TILL THE AI LOSES', 36, '#ffffff', { fontStyle: '700' });
    this.logo.add([big, rib, small]);
    this.logo.setScale(ls);
    this.logo.y = -30;
    this.tweens.add({ targets: this.logo, y: 0, duration: 500, ease: 'Back.out' });
    this.tagline = text(this, W / 2, H - Math.round(70 * layout.ui), '2×2 → 100×100', font(28, 16), '#c9d2e3', { fontStyle: '600' });
  }

  showTitleHint() {
    if (!this.titleMode || this.hintLabel) return;
    const { width: W, height: H } = this.scale;
    this.hintLabel = text(this, W / 2, H - Math.round(118 * layout.ui), 'Tap a square', font(34, 20), '#ffd23f', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 8 });
    this.tweens.add({ targets: this.hintLabel, scale: 1.08, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  leaveTitle() {
    if (!this.titleMode) return;
    this.titleMode = false;
    this.game_.titleMode = false;
    this.tweens.add({ targets: this.logo, y: -260, alpha: 0, duration: 450, ease: 'Back.in', onComplete: () => this.logo.destroy() });
    for (const t of [this.hintLabel, this.tagline]) if (t) this.tweens.add({ targets: t, alpha: 0, duration: 300, onComplete: () => t.destroy() });
    this.hintLabel = null;
    this.bar.setVisible(true).setAlpha(0);
    this.swallow.setInteractive();
    this.tweens.add({ targets: this.bar, alpha: 1, duration: 400, delay: 250 });
  }

  // --------------------------------------------------------------- refresh

  refresh() {
    const g = this.game_;
    if (!g || !this.turnText) return;
    const who = g.current;
    if (g.over) this.turnText.setText('').setColor('#ffffff');
    else {
      const extra = g.movesLeft > 1 || (g.history.at(-1)?.u.extra && g.history.at(-1).p === who) ? ' · bonus move!' : '';
      this.turnText.setText(WHO[who] + extra).setColor(hex(lighten(playerColor(this.theme, who), 0.55)));
      this.fitGoal();
      if (who !== PLAYER) this.animateDots(WHO[who]);
    }
    const cap = g.cfg.moveCap;
    const left = cap ? cap - g.made[PLAYER] : Infinity;
    if (cap && left <= 10 && !g.over) {
      this.counter.setVisible(true);
      this.counterText.setText(left === 1 ? '1 move left' : `${left} moves left`);
    } else this.counter.setVisible(false);

    const freeU = g.freeUndo, freeH = g.freeHint;
    const ads = cg.adsAvailable;
    this.undoBtn.setEnabled(g.canUndo() && (freeU || ads) && !this.busy);
    this.hintBtn.setEnabled(g.canHint() && (freeH || ads) && !this.busy);
    this.undoBadge.set(freeU ? 'FREE' : ads ? '▶ AD' : '', freeU ? 0x23a26d : 0x7b5cff);
    this.hintBadge.set(freeH ? 'FREE' : ads ? '▶ AD' : '', freeH ? 0x23a26d : 0x7b5cff);
    if (this.mini) this.drawMinimap(true);
  }

  animateDots(base) {
    this.dotTimer?.remove();
    let k = 0;
    this.dotTimer = this.time.addEvent({
      delay: 260, loop: true,
      callback: () => {
        const g = this.game_;
        if (g.over || g.current === PLAYER || !this.turnText.text.startsWith(base)) return this.dotTimer.remove();
        k = (k + 1) % 4;
        this.turnText.setText(base + '.'.repeat(k));
      },
    });
  }

  toast(msg) {
    const { width: W, height: H } = this.scale;
    this.toastText?.destroy();
    const t = text(this, W / 2, H - layout.bottom - 60 * layout.ui, msg, Math.round(22 * layout.ui), '#ffffff',
      { fontStyle: '600', backgroundColor: '#0b1020cc', padding: { x: 18, y: 10 }, wordWrap: { width: W - 60 } });
    this.toastText = t;
    this.tweens.add({ targets: t, alpha: 0, delay: 2200, duration: 400, onComplete: () => t.destroy() });
  }

  // ------------------------------------------------------- rewarded helpers

  adHooks() {
    return { onPause: () => this.game.pause(), onResume: () => this.game.resume() };
  }

  async help(kind) {
    const g = this.game_;
    const can = kind === 'undo' ? g.canUndo() : g.canHint();
    if (!can || this.busy) return;
    const freeKey = kind === 'undo' ? 'freeUndo' : 'freeHint';
    if (g[freeKey]) {
      g[freeKey] = false;
      kind === 'undo' ? g.undo() : g.hint();
      this.refresh();
      return;
    }
    if (!cg.adsAvailable) return this.toast('No ad available right now');
    // lock the board until the ad settles: no moves, keys or overlays meanwhile
    this.busy = true;
    g.adPending = true;
    const token = g.runToken;
    this.refresh();
    let ok = false;
    try {
      ok = await cg.rewardedAd(this.adHooks());
    } finally {
      this.busy = false;
      if (g.runToken === token) g.adPending = false;
    }
    // grant only if it is still the same board, running, and the help still applies
    const same = g.runToken === token && g.sys.isActive() && !g.over && this.sys.isActive();
    if (!same) return;
    if (ok && (kind === 'undo' ? g.canUndo() : g.canHint())) {
      kind === 'undo' ? g.undo() : g.hint();
      sfx(this, 'star', { volume: 0.5 });
    } else if (!ok) this.toast('No ad available right now, so no reward this time');
    this.refresh();
  }

  requestUndo() {
    return this.help('undo');
  }

  requestHint() {
    return this.help('hint');
  }

  // ---------------------------------------------------------------- minimap

  buildMinimap() {
    const { height: H } = this.scale;
    const Bt = layout.bottom, m = Math.round(14 * layout.ui);
    const S = Bt ? Math.round(Math.min(Bt - 2 * m, 220 * layout.ui, this.scale.width * 0.4)) : Math.round(132 * Math.min(layout.ui, 1.4));
    this.mini = { x: m, y: Bt ? H - Bt / 2 - S / 2 : H - S - m, s: S };
    this.miniBg = this.add.graphics();
    this.miniDots = this.add.graphics();
    this.miniView = this.add.graphics();
    const zone = this.add.zone(this.mini.x, this.mini.y, S, S).setOrigin(0).setInteractive({ useHandCursor: true });
    const jump = (p) => {
      if (!p.isDown) return;
      const g = this.game_;
      const k = g.world / S;
      g.setView((p.x - this.mini.x) * k, (p.y - this.mini.y) * k);
      g.lastManualPan = g.time.now;
      this.drawMinimap(false);
    };
    zone.on('pointerdown', jump);
    zone.on('pointermove', jump);
    this.drawMinimap(true);
  }

  drawMinimap(full) {
    const g = this.game_, m = this.mini;
    if (!m) return;
    const t = this.theme, b = g.board, n = g.n;
    const k = m.s / n;
    if (full) {
      this.miniBg.clear();
      this.miniBg.fillStyle(0x0b1020, 0.6);
      this.miniBg.fillRoundedRect(m.x - 6, m.y - 6, m.s + 12, m.s + 12, 10);
      this.miniBg.fillStyle(t.board, 0.95);
      this.miniBg.fillRect(m.x, m.y, m.s, m.s);
      this.miniDots.clear();
      const dot = Math.max(1.5, k);
      for (let i = 0; i < b.cells.length; i++) {
        const v = b.cells[i];
        if (v >= 1 && v <= 3) this.miniDots.fillStyle(playerColor(t, v), 1);
        else if (v === 9) this.miniDots.fillStyle(t.rock, 0.6);
        else continue;
        this.miniDots.fillRect(m.x + (i % n) * k, m.y + ((i / n) | 0) * k, dot, dot);
      }
    }
    const { width: W, height: H } = this.scale;
    const v = layout.view;
    const a = g.screenToWorld(v.x, v.y), c = g.screenToWorld(v.x + v.w, v.y + v.h);
    const s = m.s / g.world;
    this.miniView.clear();
    this.miniView.lineStyle(2, 0xffffff, 0.95);
    const x0 = Phaser.Math.Clamp(a.x * s, 0, m.s), y0 = Phaser.Math.Clamp(a.y * s, 0, m.s);
    const x1 = Phaser.Math.Clamp(c.x * s, 0, m.s), y1 = Phaser.Math.Clamp(c.y * s, 0, m.s);
    this.miniView.strokeRect(m.x + x0, m.y + y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
  }

  onCamera() {
    this.camDirty = true;
  }

  // -------------------------------------------------------- threat arrows

  update() {
    const g = this.game_;
    if (!g || !g.sys.isActive()) return;
    if (this.camDirty && this.mini) this.drawMinimap(false);
    this.camDirty = false;
    this.drawArrows();
  }

  drawArrows() {
    const g = this.game_;
    const gfx = this.arrowGfx;
    gfx.clear();
    for (const z of this.arrowZones) z.setVisible(false);
    if (g.fixed || g.over || !getSave().settings.threatArrows) return;
    const { width: W, height: H } = this.scale;
    const m = 40 * layout.ui;
    const L = m, R = W - m, T = layout.top + m, B = H - layout.bottom - m;
    let used = 0;
    for (const th of g.threats) {
      const c = g.cellXY(th.cell);
      const s = g.worldToScreen(c.x, c.y);
      const half = (CELL * g.cameras.main.zoom) / 2;
      if (s.x > -half && s.x < W + half && s.y > layout.top - half && s.y < H - layout.bottom + half) continue; // visible
      const cx = W / 2, cy = layout.view.y + layout.view.h / 2;
      const ang = Math.atan2(s.y - cy, s.x - cx);
      // project to the inner rectangle
      const kx = Math.cos(ang) > 0 ? (R - cx) / Math.cos(ang) : (L - cx) / Math.cos(ang);
      const ky = Math.sin(ang) > 0 ? (B - cy) / Math.sin(ang) : (T - cy) / Math.sin(ang);
      const k = Math.min(Math.abs(kx), Math.abs(ky));
      const x = cx + Math.cos(ang) * k, y = cy + Math.sin(ang) * k;
      const col = playerColor(this.theme, th.p);
      gfx.fillStyle(0x0b1020, 0.7);
      const r0 = 22 * layout.ui;
      gfx.fillCircle(x, y, r0);
      gfx.fillStyle(col, 1);
      const p = (a, r) => ({ x: x + Math.cos(ang + a) * r * layout.ui, y: y + Math.sin(ang + a) * r * layout.ui });
      gfx.fillTriangle(p(0, 17).x, p(0, 17).y, p(2.5, 13).x, p(2.5, 13).y, p(-2.5, 13).x, p(-2.5, 13).y);
      gfx.lineStyle(3, col, 1);
      gfx.strokeCircle(x, y, r0);
      let z = this.arrowZones[used];
      if (!z) {
        z = this.add.zone(0, 0, 50 * layout.ui, 50 * layout.ui).setInteractive({ useHandCursor: true });
        z.on('pointerup', () => z.target && g.flyTo(z.target.x, z.target.y, Math.max(g.cameras.main.zoom, g.defaultZoom), 360));
        this.arrowZones.push(z);
      }
      z.setPosition(x, y).setVisible(true);
      z.target = c;
      used++;
      if (used >= 8) break;
    }
  }
}
