import Phaser from 'phaser';
import cg from '@cg';
import { MAX_LEVEL, sizeFor } from '../ai/index.js';
import { getSave, persist, totalStars, hardWins } from '../save.js';
import { THEMES, SKINS, themeUnlocked, skinUnlocked, currentTheme, currentSkin, buildBoardTextures, buildSwatch, bakePieceTex, hex } from '../theme.js';
import { isMuted, isSiteMuted, toggleSound, toggleMusic, musicOn, syncMusic } from '../sound.js';
import { button, card, hstack, iconButton, text, blocker, vstack, modePicker, hardBadge } from '../ui.js';
import { layout, updateLayout, tap, font } from '../layout.js';

// Menu: for returning players. One big button back into play.
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  init(data) {
    this.reopenStyle = !!data?.style;
    // Phaser keeps a scene's last start data for the next start without data: clear it, so a
    // Style panel reopened after a rotation does not keep reopening on every later visit
    this.sys.settings.data = {};
  }

  create() {
    cg.gameplayStop();
    cg.clearContext();
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    // resize / rotation: rebuild for the new shape (and keep the Style panel open if it was)
    const onRelayout = () => this.scene.restart({ style: this.styleOpen });
    this.game.events.on('relayout', onRelayout);
    this.events.once('shutdown', () => this.game.events.off('relayout', onRelayout));
    updateLayout(this);
    syncMusic();
    const { width: W, height: H } = this.scale;
    const s = getSave();
    const t = currentTheme();
    this.cameras.main.setBackgroundColor(hex(t.table));
    this.drifters();

    // sound + music, top right
    const ib = tap(54), pad = Math.round(14 * layout.ui);
    const snd = iconButton(this, W - pad - ib / 2, pad + ib / 2, isMuted() ? 'i_audioOff' : 'i_audioOn', () => { toggleSound(); snd.setIcon(isMuted() ? 'i_audioOff' : 'i_audioOn'); }, { size: ib });
    snd.setEnabled(!isSiteMuted());
    const mus = iconButton(this, W - pad * 2 - ib * 1.5, pad + ib / 2, musicOn() ? 'i_musicOn' : 'i_musicOff', () => { toggleMusic(); mus.setIcon(musicOn() ? 'i_musicOn' : 'i_musicOff'); }, { size: ib });

    // logo
    const logo = this.add.container(0, 0);
    logo.add(text(this, 0, -54, 'TIC TAC TOE', 84, '#ffffff', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 10 }));
    const rib = this.add.graphics();
    rib.fillStyle(0xf2545b, 1);
    rib.fillRoundedRect(-250, -2, 500, 58, 14);
    rib.fillStyle(0x000000, 0.18);
    rib.fillRoundedRect(-250, 50, 500, 6, 3);
    logo.add(rib);
    logo.add(text(this, 0, 25, 'TILL THE AI LOSES', 40, '#ffffff', { fontStyle: '700' }));
    logo.setSize(560, 170);
    logo.setScale(Math.min(1.25, (W - 40) / 560, Math.max(0.6, layout.portrait ? 1.2 : 1)));

    const next = s.next;
    const size = sizeFor(next);
    const resume = s.run && s.run.level === next;
    const label = resume ? `Continue ${size}×${size}` : s.best >= MAX_LEVEL ? 'Play 100×100 again' : `Play ${size}×${size}`;
    this.styleOpen = false;
    const play = () => !this.styleOpen && this.scene.start('Game', { level: next, resume });
    const bw = Math.min(W - 40, Math.max(440, Math.round(300 / layout.k)));
    const main = button(this, 0, 0, label, play, { width: bw, height: 92, size: 40, icon: 'i_next' });
    this.tweens.add({ targets: main, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    main.baseScale = 1;
    const half = Math.round((bw - 20) / 2);
    const lv = button(this, 0, 0, 'Levels', () => this.scene.start('Levels'), { width: half, color: 'blue', size: 28, icon: 'i_menuGrid' });
    const st = button(this, 0, 0, 'Style', () => this.openStyle(), { width: half, color: 'yellow', size: 28 });

    // choose your opponent: applies from the next board (a board in progress keeps its own)
    const oppT = text(this, 0, 0, 'Choose your opponent', font(24, 15), '#ffffff', { fontStyle: '700' });
    const picker = modePicker(this, bw, () => s.mode, (m) => { s.mode = m; persist(); }, { dark: true });

    const best = s.best > 0 ? `Biggest board conquered: ${s.best + 1}×${s.best + 1}` : 'Conquer every board from 2×2 to 100×100';
    const bestT = text(this, 0, 0, best, font(26, 15), '#ffffff', { wordWrap: { width: W - 60 } });
    const starsT = text(this, 0, 0, `★ ${totalStars()}`, font(24, 15), '#ffd23f', { fontStyle: '700' });
    const hw = hardWins();
    let profile = starsT;
    if (hw > 0) {
      // the Hard badge on the profile line: how many boards were won with the opponent on Hard
      const bs = Math.round(starsT.height * 1.05);
      const hb = hardBadge(this, 0, 0, bs);
      const ht = text(this, 0, 0, `${hw} won on Hard`, font(24, 15), '#ff8a8f', { fontStyle: '700' });
      profile = this.add.container(0, 0);
      const wTot = starsT.width + 28 + bs + 8 + ht.width;
      starsT.setPosition(-wTot / 2 + starsT.width / 2, 0);
      hb.setPosition(-wTot / 2 + starsT.width + 28 + bs / 2, 0);
      ht.setPosition(wTot / 2 - ht.width / 2, 0);
      profile.add([starsT, hb, ht]);
      profile.setSize(wTot, Math.max(bs, starsT.height));
    }

    // everything in one column, centred in the space under the icon buttons
    const gap = Math.round(22 * Math.min(layout.ui, 1.3));
    let col = vstack(this, [logo, layout.portrait ? 40 : 10, main, [lv, st], 4, oppT, picker, 4, bestT, profile], { gap, hgap: 20 });
    let top = pad + ib + 10;
    let avail = H - top - pad;
    if (col.height > avail && !layout.portrait) {
      // short landscape screen: logo on the left, buttons on the right, using the full height
      col.removeAll(false);
      col.destroy();
      logo.setScale(Math.min(1, (W / 2 - 40) / 560));
      logo.setSize(560 * logo.scale, 170 * logo.scale);
      const right = vstack(this, [main, [lv, st], oppT, picker, bestT, profile], { gap: Math.round(gap * 0.6), hgap: 20 });
      col = hstack(this, [vstack(this, [logo]), right], 40);
      top = pad;
      avail = H - 2 * pad;
      // the right column now starts at the top: the sound buttons move to the free corner over the logo
      snd.setPosition(pad + ib / 2, pad + ib / 2);
      mus.setPosition(pad * 2 + ib * 1.5, pad + ib / 2);
    }
    const sc = Math.min(1, avail / col.height, (W - 24) / col.width);
    col.setScale(sc).setPosition(W / 2, top + avail / 2);
    col.y -= 10;
    this.tweens.add({ targets: col, y: col.y + 10, duration: 500, ease: 'Back.out' });

    this.input.keyboard.on('keydown-ENTER', play);
    this.input.keyboard.on('keydown-SPACE', play);
    if (cg.env !== 'crazygames') window.cgDebug = { ...window.cgDebug, scene: this };
    if (this.reopenStyle) this.openStyle();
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

  /** One theme swatch or skin preview: a fixed-size tile with a label, tappable when unlocked. */
  styleTile(w, h, draw, label, open, onPick) {
    const c = this.add.container(0, 0);
    const bg = this.add.rectangle(0, -14, w, h, 0xf1f3f8).setStrokeStyle(2, 0xd8dce6);
    c.add(bg);
    draw(c, open);
    const lab = text(this, 0, h / 2 + 4, label, font(17, 14.5), '#2d3142');
    if (lab.width > w + 20) lab.setScale((w + 20) / lab.width);
    const ring = this.add.graphics();
    c.add([lab, ring]);
    c.setSize(w + 12, h + 30);
    c.setRing = (on) => {
      ring.clear();
      if (on) ring.lineStyle(5, 0x3ddc97, 1).strokeRoundedRect(-w / 2 - 6, -14 - h / 2 - 6, w + 12, h + 12, 12);
    };
    if (open) bg.setInteractive({ useHandCursor: true }).on('pointerup', () => !this.styleDrag && onPick());
    return c;
  }

  /** Items in rows of `cols`. */
  grid(items, cols) {
    const rows = [];
    for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
    return vstack(this, rows, { gap: 10, hgap: 14 });
  }

  openStyle() {
    if (this.styleOpen) return;
    this.styleOpen = true;
    const { width: W, height: H } = this.scale;
    const layer = this.add.container(0, 0);
    layer.add(blocker(this, 0.6));
    const s = getSave();
    // tiles stay >= ~76 CSS px wide (label included) so they are easy to tap
    const tw = Math.max(124, Math.round(76 / layout.k)), th = Math.max(Math.round(tw * 0.56), Math.round(48 / layout.k));
    const refresh = () => {
      for (const m of marks) m.tile.setRing(m.kind === 'theme' ? currentTheme() === THEMES[m.k] : currentSkin() === m.k);
    };
    const marks = [];
    const themes = Object.keys(THEMES).map((k) => {
      buildSwatch(this, `sw_${k}`, THEMES[k]);
      const open = themeUnlocked(k);
      const tile = this.styleTile(tw, th, (c, o) => {
        c.add(this.add.image(0, -14, `sw_${k}`).setDisplaySize(tw - 8, th - 8).setAlpha(o ? 1 : 0.35));
        if (!o) c.add(this.add.image(0, -14, 'i_locked').setDisplaySize(th * 0.42, th * 0.42).setTint(0x2d3142));
      }, open ? THEMES[k].name : `Boss ${THEMES[k].unlock + 1}×${THEMES[k].unlock + 1}`, open, () => { s.cosmetics.theme = k; persist(); refresh(); });
      marks.push({ k, tile, kind: 'theme' });
      return tile;
    });
    const thm = currentTheme();
    const skins = Object.keys(SKINS).map((k) => {
      const open = skinUnlocked(k);
      bakePieceTex(this, `sk_${k}_x`, 'x', thm.x, k);
      bakePieceTex(this, `sk_${k}_o`, 'o', thm.o, k);
      const ps = th * 0.62;
      const tile = this.styleTile(tw, th, (c, o) => {
        c.add(this.add.image(-tw * 0.22, -14, `sk_${k}_x`).setDisplaySize(ps, ps).setAlpha(o ? 1 : 0.3));
        c.add(this.add.image(tw * 0.22, -14, `sk_${k}_o`).setDisplaySize(ps, ps).setAlpha(o ? 1 : 0.3));
      }, open ? SKINS[k].name : `★ ${SKINS[k].stars}`, open, () => { s.cosmetics.skin = k; persist(); refresh(); });
      marks.push({ k, tile, kind: 'skin' });
      return tile;
    });
    refresh();

    const CW = Math.min(W - 2 * (16 + 32), Math.max(560, Math.round(330 / layout.k)));
    const colsFor = (w) => Math.max(2, Math.floor((w + 14) / (tw + 26)));
    const capT = (str, w) => text(this, 0, 0, str, font(20, 14), '#4a5068', { wordWrap: { width: w } });
    const title = text(this, 0, 0, 'Style', font(46, 22), '#2d3142', { fontStyle: '700' });
    const done = button(this, 0, 0, 'Done', () => { layer.destroy(); buildBoardTextures(this); this.scene.restart({ style: false }); }, { width: 220, height: 62, size: 26 });
    const capA = 'Board themes: beat a boss board to unlock the next one';
    const capB = `Piece skins: unlocked with stars (you have ★ ${totalStars()})`;
    const cap1 = capT(capA, CW), cap2 = capT(capB, CW), g1 = this.grid(themes, colsFor(CW)), g2 = this.grid(skins, colsFor(CW));
    let content = vstack(this, [title, cap1, g1, cap2, g2, done], { gap: 14 });
    if (content.height + 2 * 32 + 32 > H && W > H) {
      // short landscape screen: themes and skins side by side
      content.removeAll(false);
      content.destroy();
      for (const o of [cap1, cap2]) o.destroy();
      for (const gr of [g1, g2]) { gr.removeAll(false); gr.destroy(); }
      const half = Math.min(CW, Math.round((W - 2 * (16 + 32) - 40) / 2));
      const left = vstack(this, [capT(capA, half), this.grid(themes, colsFor(half))], { gap: 12 });
      const right = vstack(this, [capT(capB, half), this.grid(skins, colsFor(half))], { gap: 12 });
      content = vstack(this, [title, hstack(this, [left, right], 40), done], { gap: 16 });
    }
    // too tall for the screen: keep everything full size and let the panel scroll instead
    const c = card(this, content, { pad: 32, fit: false });
    layer.add(c);
    const room = H - 32;
    if (c.height > room) {
      c.y = 16 + c.height / 2;
      const cam = this.cameras.main;
      const maxScroll = c.height + 32 - H;
      layer.list[0].setScrollFactor(0); // the dim backdrop stays put
      layer.list[0].fillAlpha = 0.85;
      cam.setBounds(0, 0, W, H + maxScroll);
      this.styleDrag = false;
      let start = null;
      this.input.on('pointerdown', (p) => { start = { y: p.y, sy: cam.scrollY }; this.styleDrag = false; });
      this.input.on('pointermove', (p) => {
        if (!start || !p.isDown) return;
        if (Math.abs(p.y - start.y) > 10) this.styleDrag = true;
        if (this.styleDrag) cam.scrollY = Phaser.Math.Clamp(start.sy - (p.y - start.y), 0, maxScroll);
      });
      this.input.on('pointerup', () => { start = null; });
      this.input.on('wheel', (_p, _o, _dx, dy) => { cam.scrollY = Phaser.Math.Clamp(cam.scrollY + dy, 0, maxScroll); });
    }
  }
}
