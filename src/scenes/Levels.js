import Phaser from 'phaser';
import cg from '@cg';
import { BANDS, MAX_LEVEL, sizeFor, isBoss, twistsFor } from '../ai/index.js';
import { getSave, starsFor, isSkipped, maxOpenLevel, totalStars, wonOnHard } from '../save.js';
import { currentTheme, hex, lighten } from '../theme.js';
import { iconButton, text, hardBadge } from '../ui.js';
import { sfx } from '../sound.js';
import { layout, updateLayout, tap, font } from '../layout.js';

// Twist icons on tiles whose twists are not their row's own (boards 3-9, the Remix rows from 80),
// so the map shows exactly what each board holds.
const TWIST_ICON = { rocks: 'rock', bombs: 'bomb', slides: 'arrow', surge: 'surge', fading: 'crack', stars: 'star', wildcard: 'pW' };

// Levels: all 99 boards, ten per band. Wide screens put the band name beside its row;
// narrow ones put it above, with 5 boards per row. Tiles stay finger-sized, so on small
// screens the grid scrolls (drag or wheel) under a fixed header.
export class LevelsScene extends Phaser.Scene {
  constructor() {
    super('Levels');
  }

  create() {
    cg.gameplayStop();
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    const onRelayout = () => this.scene.restart();
    this.game.events.on('relayout', onRelayout);
    this.events.once('shutdown', () => this.game.events.off('relayout', onRelayout));
    updateLayout(this);
    const { width: W, height: H } = this.scale;
    const s = getSave();
    const t = currentTheme();
    const cam = this.cameras.main;
    cam.setBackgroundColor(hex(t.table));

    // tiles: at least ~56 x 47 CSS px
    const tileW = Math.max(100, Math.round(56 / layout.k)), tileH = Math.max(52, Math.round(47 / layout.k));
    const gap = Math.round(Math.max(7, 6 / layout.k));
    // rows sit a bit further apart: the crown / Hard badge poke out of a tile's top corners
    const rowGap = gap + Math.round(tileH * 0.12);
    const pad = Math.round(16 * layout.ui);
    const labelSize = font(19, 14.5);
    const labelW = Math.round(labelSize * 6.5);
    const row10 = 10 * tileW + 9 * gap;
    const side = labelW + 14 + row10 + 2 * pad <= W; // band name beside a row of 10
    const cols = side || row10 + 2 * pad <= W ? 10 : 5;
    const tw = side ? tileW : Math.min(Math.round(tileW * 1.4), Math.floor((W - 2 * pad - (cols - 1) * gap) / cols));
    const gridW = cols * tw + (cols - 1) * gap;
    const left = side ? Math.round((W - (labelW + 14 + gridW)) / 2) + labelW + 14 : Math.round((W - gridW) / 2);

    const hb = tap(54), headH = hb + 2 * pad;
    const open = maxOpenLevel();
    let y = headH + pad;
    let currentY = y;
    BANDS.forEach((band, row) => {
      const bandOpen = band.from <= open;
      const ink = bandOpen ? '#ffffff' : '#7b86a0';
      if (!side) {
        text(this, left, y + labelSize * 0.7, band.name, labelSize, ink, { fontStyle: '700' }).setOrigin(0, 0.5);
        y += Math.round(labelSize * 1.6);
      }
      for (let slot = 0; slot < 10; slot++) {
        // every row starts at the left edge: the first band holds boards 1-9 in slots 0-8
        const level = row === 0 ? slot + 1 : row * 10 + slot;
        if (level < 1 || level > MAX_LEVEL || (row === 0 && level > 9)) continue;
        const r = Math.floor(slot / cols), c = slot % cols;
        const x = left + c * (tw + gap) + tw / 2, ty = y + r * (tileH + rowGap) + tileH / 2;
        if (level === s.next) currentY = ty;
        this.tile(x, ty, tw, tileH, level, level <= open, s.next === level, open);
      }
      if (side) text(this, left - 14, y + tileH / 2, band.name, labelSize, ink, { fontStyle: '700' }).setOrigin(1, 0.5);
      y += Math.ceil(10 / cols) * (tileH + rowGap) + (side ? 0 : gap);
    });
    const contentH = y + pad;

    // header (stays put while the grid scrolls; takes its own taps)
    const hg = this.add.graphics().setScrollFactor(0).setDepth(10);
    hg.fillStyle(lighten(t.table, -0.25), 1);
    hg.fillRect(0, 0, W, headH);
    this.add.zone(0, 0, W, headH).setOrigin(0).setScrollFactor(0).setDepth(10).setInteractive();
    iconButton(this, pad + hb / 2, headH / 2, 'i_home', () => this.scene.start('Menu'), { size: hb }).setScrollFactor(0).setDepth(11);
    text(this, W / 2, headH / 2, 'Boards', font(40, 20), '#ffffff', { fontStyle: '700' }).setScrollFactor(0).setDepth(11);
    text(this, W - pad, headH / 2, `★ ${totalStars()}`, font(24, 14), '#ffd23f', { fontStyle: '700' })
      .setOrigin(1, 0.5).setScrollFactor(0).setDepth(11);

    // scrolling, only when the grid is taller than the screen
    const maxScroll = Math.max(0, contentH - H);
    cam.setBounds(0, 0, W, Math.max(H, contentH));
    cam.scrollY = Phaser.Math.Clamp(currentY - H / 2, 0, maxScroll);
    this.dragMoved = false;
    if (maxScroll > 0) {
      let start = null;
      this.input.on('pointerdown', (p) => { start = { y: p.y, sy: cam.scrollY }; this.dragMoved = false; });
      this.input.on('pointermove', (p) => {
        if (!start || !p.isDown) return;
        if (Math.abs(p.y - start.y) > 10) this.dragMoved = true;
        if (this.dragMoved) cam.scrollY = Phaser.Math.Clamp(start.sy - (p.y - start.y), 0, maxScroll);
      });
      this.input.on('pointerup', () => { start = null; });
      this.input.on('wheel', (_p, _o, _dx, dy) => { cam.scrollY = Phaser.Math.Clamp(cam.scrollY + dy, 0, maxScroll); });
      // a soft shade at the bottom edge and a bobbing "more" cue while there is more below
      const fade = this.add.graphics().setScrollFactor(0).setDepth(9);
      fade.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0, 0, 0.35, 0.35);
      fade.fillRect(0, H - 40, W, 40);
      const cue = this.add.container(W / 2, H - tap(26, 22)).setScrollFactor(0).setDepth(12);
      const cueBg = this.add.graphics();
      const cueT = text(this, 0, 0, '▼  More boards', font(18, 14), '#ffffff', { fontStyle: '700' });
      const cw = cueT.width + 28, ch = cueT.height + 10;
      cueBg.fillStyle(0x0b1020, 0.75);
      cueBg.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, ch / 2);
      cue.add([cueBg, cueT]);
      this.tweens.add({ targets: cue, y: cue.y - 6, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const syncCue = () => cue.setVisible(cam.scrollY < maxScroll - 20);
      syncCue();
      this.events.on('update', syncCue);
    }
    this.input.keyboard.once('keydown-ESC', () => this.scene.start('Menu'));
  }

  tile(x, y, w, h, level, unlocked, current, open = level) {
    const n = sizeFor(level);
    const boss = isBoss(level);
    const stars = starsFor(level);
    const skipped = isSkipped(level);
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    const fill = !unlocked ? 0x3a4560 : current ? 0x3ddc97 : boss ? 0xffd23f : 0xfbf6ea;
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, 12);
    g.fillStyle(fill, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    c.add(g);
    const ink = !unlocked ? '#8a94ad' : '#2d3142';
    const fs = Math.round(h * 0.38), ic = Math.round(h * 0.3);
    const label = text(this, 0, !unlocked || stars || skipped ? -h * 0.17 : 0, `${n}×${n}`, fs, ink, { fontStyle: '700' });
    if (label.width > w - 10) label.setScale((w - 10) / label.width);
    c.add(label);
    if (!unlocked) {
      // the padlock under the label (where stars go), never on top of it
      c.add(this.add.image(0, h * 0.27, 'i_locked').setDisplaySize(ic * 0.9, ic * 0.9).setTint(0x8a94ad));
      // boards far beyond your reach fade out, so the next few stand out
      c.setAlpha(Math.max(0.35, 1 - (level - open) / 20));
    } else if (skipped) {
      c.add(text(this, 0, h * 0.27, 'skipped', Math.round(Math.max(h * 0.24, 14.5 / layout.k)), '#4a5068'));
    } else if (stars) {
      for (let k = 0; k < 3; k++) c.add(this.add.image((k - 1) * ic * 1.15, h * 0.27, k < stars ? 'flatstar' : 'flatstar_empty').setDisplaySize(ic, ic));
    }
    // the boss crown pokes out of the top-left corner, clear of the "100×100" label
    if (boss) c.add(this.add.image(-w / 2 + ic * 0.45, -h / 2 - ic * 0.08, 'i_crown').setDisplaySize(ic * 1.1, ic * 1.1).setTint(unlocked ? 0xb8860b : 0x8a94ad));
    if (unlocked && wonOnHard(level)) c.add(hardBadge(this, w / 2 - ic * 0.45, -h / 2 - ic * 0.08, Math.round(ic * 1.2)));
    if (level < 10 || level >= 80) {
      // up to three small icons stacked on the right edge, clear of the label and the stars
      const icons = twistsFor(level).map((k) => TWIST_ICON[k]).filter(Boolean);
      const is = Math.round(Math.min(h * 0.34, w * 0.16));
      icons.forEach((key, k) => {
        const yy = icons.length === 1 ? h * 0.22 : (k - (icons.length - 1) / 2) * is * 1.1;
        c.add(this.add.image(w / 2 - is * 0.75, yy, key).setDisplaySize(is, is).setAlpha(unlocked ? 1 : 0.55));
      });
    }
    if (current) this.tweens.add({ targets: c, scale: 1.06, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    if (!unlocked) return;
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => c.setAlpha(0.85));
    hit.on('pointerout', () => c.setAlpha(1));
    hit.on('pointerup', () => {
      if (this.dragMoved) return; // that was a scroll, not a tap
      sfx(this, 'click', { volume: 0.5 });
      const s = getSave();
      this.scene.start('Game', { level, resume: !!(s.run && s.run.level === level) });
    });
  }
}
