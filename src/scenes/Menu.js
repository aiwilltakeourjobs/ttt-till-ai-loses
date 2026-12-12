import Phaser from 'phaser';
import cg from '@cg';
import { MAX_LEVEL, sizeFor } from '../ai/index.js';
import { getSave, persist, totalStars } from '../save.js';
import { THEMES, SKINS, themeUnlocked, skinUnlocked, currentTheme, currentSkin, buildBoardTextures, buildSwatch, bakePieceTex, hex } from '../theme.js';
import { isMuted, isSiteMuted, toggleSound, toggleMusic, musicOn, syncMusic } from '../sound.js';
import { button, iconButton, panel, text, blocker } from '../ui.js';

// Menu: for returning players. One big button back into play.
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    cg.gameplayStop();
    cg.clearContext();
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    syncMusic();
    const { width: W, height: H } = this.scale;
    const s = getSave();
    const t = currentTheme();
    this.cameras.main.setBackgroundColor(hex(t.table));
    this.drifters();

    const logo = this.add.container(W / 2, 0);
    logo.add(text(this, 0, 120, 'TIC TAC TOE', 84, '#ffffff', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 10 }));
    const rib = this.add.graphics();
    rib.fillStyle(0xf2545b, 1);
    rib.fillRoundedRect(-250, 172, 500, 58, 14);
    rib.fillStyle(0x000000, 0.18);
    rib.fillRoundedRect(-250, 224, 500, 6, 3);
    logo.add(rib);
    logo.add(text(this, 0, 199, 'TILL THE AI LOSES', 40, '#ffffff', { fontStyle: '700' }));
    logo.y = -20;
    this.tweens.add({ targets: logo, y: 0, duration: 500, ease: 'Back.out' });

    const next = s.next;
    const size = sizeFor(next);
    const resume = s.run && s.run.level === next;
    const label = resume ? `Continue ${size}×${size}` : s.best >= MAX_LEVEL ? 'Play 100×100 again' : `Play ${size}×${size}`;
    this.styleOpen = false;
    const play = () => !this.styleOpen && this.scene.start('Game', { level: next, resume });
    const main = button(this, W / 2, 340, label, play, { width: 440, height: 92, size: 40, icon: 'i_next' });
    this.tweens.add({ targets: main, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    main.baseScale = 1;
    button(this, W / 2 - 115, 450, 'Levels', () => this.scene.start('Levels'), { width: 210, color: 'blue', size: 28, icon: 'i_menuGrid' });
    button(this, W / 2 + 115, 450, 'Style', () => this.openStyle(), { width: 210, color: 'yellow', size: 28 });

    const best = s.best > 0 ? `Biggest board conquered: ${s.best + 1}×${s.best + 1}` : 'Conquer every board from 2×2 to 100×100';
    text(this, W / 2, 545, best, 26, '#ffffff');
    text(this, W / 2, 582, `★ ${totalStars()} / ${MAX_LEVEL * 3}`, 24, '#ffd23f', { fontStyle: '700' });

    const snd = iconButton(this, W - 44, 44, isMuted() ? 'i_audioOff' : 'i_audioOn', () => { toggleSound(); snd.setIcon(isMuted() ? 'i_audioOff' : 'i_audioOn'); }, { size: 54 });
    snd.setEnabled(!isSiteMuted());
    const mus = iconButton(this, W - 108, 44, musicOn() ? 'i_musicOn' : 'i_musicOff', () => { toggleMusic(); mus.setIcon(musicOn() ? 'i_musicOn' : 'i_musicOff'); }, { size: 54 });

    this.input.keyboard.on('keydown-ENTER', play);
    this.input.keyboard.on('keydown-SPACE', play);
    if (cg.env !== 'crazygames') window.cgDebug = { ...window.cgDebug, scene: this };
  }

  /** Slowly drifting X and O pieces behind the menu. */
  drifters() {
    const { width: W, height: H } = this.scale;
    for (let k = 0; k < 14; k++) {
      const img = this.add.image(Phaser.Math.Between(0, W), Phaser.Math.Between(0, H), k % 2 ? 'pX' : 'pO').setAlpha(0.13).setScale(Phaser.Math.FloatBetween(0.4, 0.9));
      img.setAngle(Phaser.Math.Between(-30, 30));
      this.tweens.add({ targets: img, y: img.y - Phaser.Math.Between(60, 160), angle: img.angle + Phaser.Math.Between(-40, 40), duration: Phaser.Math.Between(5000, 9000), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  openStyle() {
    if (this.styleOpen) return;
    this.styleOpen = true;
    const { width: W, height: H } = this.scale;
    const layer = this.add.container(0, 0);
    layer.add(blocker(this, 0.6));
    layer.add(panel(this, W / 2, H / 2, 1000, 600, 0xffffff));
    layer.add(text(this, W / 2, H / 2 - 255, 'Style', 46, '#2d3142', { fontStyle: '700' }));
    layer.add(text(this, W / 2, H / 2 - 205, 'Board themes: beat a boss board (👑) to unlock the next one', 20, '#4a5068'));
    const s = getSave();
    const keys = Object.keys(THEMES);
    const marks = [];
    keys.forEach((k, i) => {
      const x = W / 2 - 400 + (i % 6) * 160, y = H / 2 - 140 + Math.floor(i / 6) * 116;
      const sw = `sw_${k}`;
      buildSwatch(this, sw, THEMES[k]);
      const open = themeUnlocked(k);
      const img = this.add.image(x, y, sw).setDisplaySize(124, 82).setAlpha(open ? 1 : 0.35);
      const lab = text(this, x, y + 60, open ? THEMES[k].name : `Boss ${THEMES[k].unlock + 1}×${THEMES[k].unlock + 1}`, 17, '#2d3142');
      layer.add([img, lab]);
      if (!open) layer.add(this.add.image(x, y, 'i_locked').setDisplaySize(36, 36).setTint(0x2d3142));
      const ring = this.add.graphics();
      marks.push({ k, ring, x, y, kind: 'theme' });
      layer.add(ring);
      if (open) img.setInteractive({ useHandCursor: true }).on('pointerup', () => { s.cosmetics.theme = k; persist(); refresh(); });
    });
    layer.add(text(this, W / 2, H / 2 + 105, `Piece skins: unlocked with stars (you have ★ ${totalStars()})`, 20, '#4a5068'));
    Object.keys(SKINS).forEach((k, i) => {
      const x = W / 2 - 400 + i * 160, y = H / 2 + 175;
      const open = skinUnlocked(k);
      const card = this.add.rectangle(x, y, 140, 90, 0xf1f3f8).setStrokeStyle(2, 0xd8dce6);
      layer.add(card);
      const th = currentTheme();
      bakePieceTex(this, `sk_${k}_x`, 'x', th.x, k);
      bakePieceTex(this, `sk_${k}_o`, 'o', th.o, k);
      layer.add(this.add.image(x - 30, y - 8, `sk_${k}_x`).setDisplaySize(52, 52).setAlpha(open ? 1 : 0.3));
      layer.add(this.add.image(x + 30, y - 8, `sk_${k}_o`).setDisplaySize(52, 52).setAlpha(open ? 1 : 0.3));
      layer.add(text(this, x, y + 32, open ? SKINS[k].name : `★ ${SKINS[k].stars}`, 17, '#2d3142'));
      const ring = this.add.graphics();
      marks.push({ k, ring, x, y, kind: 'skin' });
      layer.add(ring);
      if (open) card.setInteractive({ useHandCursor: true }).on('pointerup', () => { s.cosmetics.skin = k; persist(); refresh(); });
    });
    const refresh = () => {
      for (const m of marks) {
        m.ring.clear();
        const on = m.kind === 'theme' ? currentTheme() === THEMES[m.k] : currentSkin() === m.k;
        if (on) {
          m.ring.lineStyle(5, 0x3ddc97, 1);
          if (m.kind === 'theme') m.ring.strokeRoundedRect(m.x - 69, m.y - 48, 138, 96, 12);
          else m.ring.strokeRoundedRect(m.x - 74, m.y - 49, 148, 98, 12);
        }
      }
    };
    refresh();
    layer.add(button(this, W / 2, H / 2 + 262, 'Done', () => { layer.destroy(); buildBoardTextures(this); this.scene.restart(); }, { width: 220, height: 62, size: 26 }));
  }
}
