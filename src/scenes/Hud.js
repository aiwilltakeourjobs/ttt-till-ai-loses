import Phaser from 'phaser';
import cg from '@cg';
import { PLAYER, AI, WILDCARD } from '../ai/index.js';
import { TOP_BAR, CELL } from '../config.js';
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
  }

  create() {
    this.game_ = this.scene.get('Game');
    const g = this.game_;
    const { width: W, height: H } = this.scale;
    const t = currentTheme();
    this.theme = t;
    this.busy = false;

    // top bar
    this.bar = this.add.container(0, 0);
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1020, 0.86);
    bg.fillRect(0, 0, W, TOP_BAR);
    this.bar.add(bg);
    this.bar.add(iconButton(this, 44, TOP_BAR / 2, 'i_pause', () => g.openOverlay('pause'), { size: 54 }));
    const cfg = g.cfg;
    this.title = text(this, 86, 26, `${cfg.size}×${cfg.size}`, 30, '#ffffff', { fontStyle: '700' }).setOrigin(0, 0.5);
    const sub = cfg.boss ? `Boss board · AI goes first` : cfg.band === 'Classic' ? `Board ${cfg.level}` : `Board ${cfg.level} · ${cfg.band}`;
    this.sub = text(this, 86, 54, sub, 17, cfg.boss ? '#ffd23f' : '#c9d2e3').setOrigin(0, 0.5);
    if (cfg.boss) this.bar.add(this.add.image(this.title.x + this.title.width + 22, 26, 'i_crown').setDisplaySize(30, 30).setTint(0xffd23f));
    this.bar.add([this.title, this.sub]);

    // goal: "4 in a row" with mini pieces
    const gx = W / 2;
    this.goal = text(this, gx, 24, `Get ${cfg.winLength} in a row`, 22, '#ffffff', { fontStyle: '700' });
    this.turnText = text(this, gx, 54, '', 18, '#ffffff');
    this.bar.add([this.goal, this.turnText]);

    // right side: hint, undo, sound
    this.hintBtn = iconButton(this, W - 172, TOP_BAR / 2, 'i_question', () => this.requestHint(), { size: 54, color: 'yellow' });
    this.undoBtn = iconButton(this, W - 108, TOP_BAR / 2, 'i_return', () => this.requestUndo(), { size: 54, color: 'blue' });
    this.soundBtn = iconButton(this, W - 44, TOP_BAR / 2, 'i_audioOn', () => {
      toggleSound();
      this.refreshSound();
    }, { size: 54 });
    this.hintBadge = this.badge(W - 172, TOP_BAR - 6);
    this.undoBadge = this.badge(W - 108, TOP_BAR - 6);
    this.bar.add([this.hintBtn, this.undoBtn, this.soundBtn, this.hintBadge, this.undoBadge]);
    this.refreshSound();
    this.time.addEvent({ delay: 400, loop: true, callback: () => this.refreshSound() });

    // move counter (shows near the cap)
    this.counter = this.add.container(gx, TOP_BAR + 26).setVisible(false);
    const cbg = this.add.graphics();
    cbg.fillStyle(0x0b1020, 0.6);
    cbg.fillRoundedRect(-120, -18, 240, 36, 18);
    this.counterText = text(this, 14, 0, '', 20, '#ffd23f', { fontStyle: '700' });
    this.counter.add([cbg, this.add.image(-92, 0, 'i_hourglass').setDisplaySize(26, 26).setTint(0xffd23f), this.counterText]);

    // fit / zoom button for big boards
    if (!g.fixed) {
      this.fitBtn = iconButton(this, W - 44, H - 44, 'i_zoomDefault', () => g.toggleFit(), { size: 58 });
    }

    // minimap
    this.mini = null;
    if (cfg.size >= 21) this.buildMinimap();

    // off-screen threat arrows
    this.arrowGfx = this.add.graphics();
    this.arrowZones = [];

    this.toastText = null;

    if (this.titleMode) this.buildTitle();
    this.refresh();
  }

  badge(x, y) {
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    const t = text(this, 0, 0, '', 12, '#ffffff', { fontStyle: '700' });
    c.add([bg, t]);
    c.set = (label, color) => {
      bg.clear();
      if (!label) return c.setVisible(false);
      c.setVisible(true);
      t.setText(label);
      bg.fillStyle(color, 1);
      bg.fillRoundedRect(-t.width / 2 - 7, -9, t.width + 14, 18, 9);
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
    this.logo = this.add.container(W / 2, 0);
    const big = text(this, 0, 92, 'TIC TAC TOE', 76, '#ffffff', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 10 });
    const rib = this.add.graphics();
    rib.fillStyle(0xf2545b, 1);
    rib.fillRoundedRect(-230, 140, 460, 54, 14);
    rib.fillStyle(0x000000, 0.18);
    rib.fillRoundedRect(-230, 188, 460, 6, 3);
    const small = text(this, 0, 165, 'TILL THE AI LOSES', 36, '#ffffff', { fontStyle: '700' });
    this.logo.add([big, rib, small]);
    this.logo.y = -30;
    this.tweens.add({ targets: this.logo, y: 0, duration: 500, ease: 'Back.out' });
    this.tagline = text(this, W / 2, H - 70, '2×2 → 100×100', 28, '#c9d2e3', { fontStyle: '600' });
  }

  showTitleHint() {
    if (!this.titleMode || this.hintLabel) return;
    const { width: W, height: H } = this.scale;
    this.hintLabel = text(this, W / 2, H - 118, 'Tap a square', 34, '#ffd23f', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 8 });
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
    const t = text(this, W / 2, H - 60, msg, 22, '#ffffff', { fontStyle: '600', backgroundColor: '#0b1020cc', padding: { x: 18, y: 10 } });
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
    this.busy = true;
    this.refresh();
    const ok = await cg.rewardedAd(this.adHooks());
    this.busy = false;
    if (ok) {
      kind === 'undo' ? g.undo() : g.hint();
      sfx(this, 'star', { volume: 0.5 });
    } else this.toast('No ad available right now, so no reward this time');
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
    const S = 132;
    this.mini = { x: 16, y: H - S - 16, s: S };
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
    const a = g.screenToWorld(0, TOP_BAR), c = g.screenToWorld(W, H);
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
    const L = 40, R = W - 40, T = TOP_BAR + 40, B = H - 40;
    let used = 0;
    for (const th of g.threats) {
      const c = g.cellXY(th.cell);
      const s = g.worldToScreen(c.x, c.y);
      const half = (CELL * g.cameras.main.zoom) / 2;
      if (s.x > -half && s.x < W + half && s.y > TOP_BAR - half && s.y < H + half) continue; // visible
      const cx = W / 2, cy = (TOP_BAR + H) / 2;
      const ang = Math.atan2(s.y - cy, s.x - cx);
      // project to the inner rectangle
      const kx = Math.cos(ang) > 0 ? (R - cx) / Math.cos(ang) : (L - cx) / Math.cos(ang);
      const ky = Math.sin(ang) > 0 ? (B - cy) / Math.sin(ang) : (T - cy) / Math.sin(ang);
      const k = Math.min(Math.abs(kx), Math.abs(ky));
      const x = cx + Math.cos(ang) * k, y = cy + Math.sin(ang) * k;
      const col = playerColor(this.theme, th.p);
      gfx.fillStyle(0x0b1020, 0.7);
      gfx.fillCircle(x, y, 22);
      gfx.fillStyle(col, 1);
      const p = (a, r) => ({ x: x + Math.cos(ang + a) * r, y: y + Math.sin(ang + a) * r });
      gfx.fillTriangle(p(0, 17).x, p(0, 17).y, p(2.5, 13).x, p(2.5, 13).y, p(-2.5, 13).x, p(-2.5, 13).y);
      gfx.lineStyle(3, col, 1);
      gfx.strokeCircle(x, y, 22);
      let z = this.arrowZones[used];
      if (!z) {
        z = this.add.zone(0, 0, 50, 50).setInteractive({ useHandCursor: true });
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
