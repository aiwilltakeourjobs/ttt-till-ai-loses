import Phaser from 'phaser';
import cg from '@cg';
import { BANDS, MAX_LEVEL, sizeFor, isBoss } from '../ai/index.js';
import { getSave, starsFor, isSkipped, maxOpenLevel, totalStars } from '../save.js';
import { currentTheme, hex } from '../theme.js';
import { iconButton, text } from '../ui.js';
import { sfx } from '../sound.js';

// Levels: all 99 boards, one row per band of ten.
export class LevelsScene extends Phaser.Scene {
  constructor() {
    super('Levels');
  }

  create() {
    cg.gameplayStop();
    const { width: W } = this.scale;
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    const s = getSave();
    const t = currentTheme();
    this.cameras.main.setBackgroundColor(hex(t.table));
    iconButton(this, 44, 40, 'i_home', () => this.scene.start('Menu'), { size: 54 });
    text(this, W / 2, 40, 'Boards', 40, '#ffffff', { fontStyle: '700' });
    text(this, W - 40, 40, `★ ${totalStars()} / ${MAX_LEVEL * 3}`, 24, '#ffd23f', { fontStyle: '700' }).setOrigin(1, 0.5);

    const open = maxOpenLevel();
    const tileW = 100, tileH = 52, gapX = 8, gapY = 7, left = 170, top = 88;
    BANDS.forEach((band, row) => {
      const y = top + row * (tileH + gapY) + tileH / 2;
      const bandOpen = band.from <= open;
      text(this, left - 14, y, band.name, 19, bandOpen ? '#ffffff' : '#7b86a0', { fontStyle: '700' }).setOrigin(1, 0.5);
      for (let col = 0; col < 10; col++) {
        const level = row === 0 ? col : row * 10 + col;
        if (level < 1 || level > MAX_LEVEL) continue;
        const x = left + col * (tileW + gapX) + tileW / 2;
        this.tile(x, y, tileW, tileH, level, level <= open, s.next === level);
      }
    });
    this.input.keyboard.once('keydown-ESC', () => this.scene.start('Menu'));
  }

  tile(x, y, w, h, level, unlocked, current) {
    const n = sizeFor(level);
    const boss = isBoss(level);
    const stars = starsFor(level);
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    const fill = !unlocked ? 0x3a4560 : current ? 0x3ddc97 : boss ? 0xffd23f : 0xffffff;
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, 12);
    g.fillStyle(fill, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    c.add(g);
    const ink = !unlocked ? '#8a94ad' : '#2d3142';
    c.add(text(this, 0, unlocked && stars ? -9 : 0, `${n}×${n}`, 20, ink, { fontStyle: '700' }));
    if (!unlocked) {
      c.add(this.add.image(w / 2 - 14, -h / 2 + 14, 'i_locked').setDisplaySize(16, 16).setTint(0x8a94ad));
    } else if (stars || isSkipped(level)) {
      if (isSkipped(level)) c.add(text(this, 0, 14, 'skipped', 13, '#4a5068'));
      else for (let k = 0; k < 3; k++) c.add(this.add.image((k - 1) * 18, 15, k < stars ? 'ui_star' : 'ui_star_empty').setDisplaySize(16, 15));
    }
    if (boss) c.add(this.add.image(-w / 2 + 14, -h / 2 + 12, 'i_crown').setDisplaySize(18, 18).setTint(unlocked ? 0xb8860b : 0x8a94ad));
    if (current) this.tweens.add({ targets: c, scale: 1.06, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    if (!unlocked) return;
    const hit = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
    hit.on('pointerover', () => c.setAlpha(0.85));
    hit.on('pointerout', () => c.setAlpha(1));
    hit.on('pointerup', () => {
      sfx(this, 'click', { volume: 0.5 });
      const s = getSave();
      this.scene.start('Game', { level, resume: !!(s.run && s.run.level === level) });
    });
  }
}
