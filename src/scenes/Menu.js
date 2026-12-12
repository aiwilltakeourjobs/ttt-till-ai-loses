import Phaser from 'phaser';
import cg from '@cg';
import { MAX_LEVEL, sizeFor } from '../ai/index.js';
import { getSave, persist, totalStars, hardWins } from '../save.js';
import { THEMES, SKINS, themeUnlocked, themeGoal, skinUnlocked, currentTheme, currentSkin, buildBoardTextures, buildSwatch, bakePieceTex, hex } from '../theme.js';
import { toggleMusic, musicOn, syncMusic } from '../sound.js';
import { button, card, hstack, iconButton, text, blocker, vstack, modePicker, hardBadge, soundButton, settingsRows, MODE_INFO } from '../ui.js';
import { layout, updateLayout, tap, font } from '../layout.js';

// Menu: for returning players. One big button back into play.
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  init(data) {
    this.reopenStyle = !!data?.style;
    this.styleTab = data?.tab || 'themes';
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
    const onRelayout = () => this.scene.restart({ style: this.styleOpen, tab: this.styleTab });
    this.game.events.on('relayout', onRelayout);
    this.events.once('shutdown', () => this.game.events.off('relayout', onRelayout));
    updateLayout(this);
    syncMusic();
    const { width: W, height: H } = this.scale;
    const s = getSave();
    const t = currentTheme();
    this.cameras.main.setBackgroundColor(hex(t.table));
    this.drifters();

    // settings, sound and music, top right (the speaker shows a cross when muted, never greyed)
    const ib = tap(54), pad = Math.round(14 * layout.ui);
    this.panelOpen = false;
    const gear = iconButton(this, W - pad - ib / 2, pad + ib / 2, 'i_gear', () => this.openSettings(), { size: ib });
    const snd = soundButton(this, W - pad * 2 - ib * 1.5, pad + ib / 2, ib, () => this.note('Sound is muted in the site settings'));
    this.sndBtn = snd;
    const mus = iconButton(this, W - pad * 3 - ib * 2.5, pad + ib / 2, musicOn() ? 'i_musicOn' : 'i_musicOff', () => { toggleMusic(); mus.setIcon(musicOn() ? 'i_musicOn' : 'i_musicOff'); }, { size: ib });
    this.musBtn = mus;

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
    const play = () => !this.styleOpen && !this.panelOpen && this.scene.start('Game', { level: next, resume });
    const bw = Math.min(W - 40, Math.max(440, Math.round(300 / layout.k)));
    const main = button(this, 0, 0, label, play, { width: bw, height: 92, size: 40, icon: 'i_next' });
    this.tweens.add({ targets: main, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    main.baseScale = 1;
    const half = Math.round((bw - 20) / 2);
    const lv = button(this, 0, 0, 'Levels', () => this.scene.start('Levels'), { width: half, color: 'blue', size: 28, icon: 'i_menuGrid' });
    const st = button(this, 0, 0, 'Style', () => this.openStyle(), { width: half, color: 'yellow', size: 28, icon: 'i_palette' });

    // choose your opponent: applies from the next board (a board in progress keeps its own)
    const oppT = text(this, 0, 0, 'Choose your opponent', font(24, 15), '#ffffff', { fontStyle: '700' });
    // one rule everywhere (menu and Pause): a change applies from the next board you start; a board
    // in progress (Continue) keeps the opponent it started with
    const oppNote = text(this, 0, 0, ' ', font(18, 14), '#ffd23f', { wordWrap: { width: bw } });
    const noteOpp = () => oppNote.active && oppNote.setText(resume && s.run.mode && s.run.mode !== s.mode
      ? `Applies from the next board (your ${size}×${size} in progress stays ${MODE_INFO[s.run.mode].name}).`
      : 'Applies from the next board you start.');
    const picker = modePicker(this, bw, () => s.mode, (m) => { s.mode = m; persist(); noteOpp(); }, { dark: true });
    noteOpp();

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
    let col = vstack(this, [logo, layout.portrait ? 40 : 10, main, [lv, st], 4, oppT, picker, oppNote, bestT, profile], { gap, hgap: 20 });
    let top = pad + ib + 10;
    let avail = H - top - pad;
    if (col.height > avail && !layout.portrait) {
      // short landscape screen: logo on the left, buttons on the right, using the full height
      col.removeAll(false);
      col.destroy();
      logo.setScale(Math.min(1, (W / 2 - 40) / 560));
      logo.setSize(560 * logo.scale, 170 * logo.scale);
      // the icon buttons stay in the top-right corner at every size, so the columns get the height
      // under them; on the shortest screens the opponent note goes (Pause says the same) and the
      // gaps tighten before anything shrinks below a readable size
      const avail2 = H - (pad + ib + 2) - pad;
      let right = null;
      for (const [withNote, g2] of [[true, 0.45], [false, 0.45], [false, 0.28]]) {
        if (right) { right.removeAll(false); right.destroy(); }
        oppNote.setVisible(withNote);
        right = vstack(this, withNote ? [main, [lv, st], oppT, picker, oppNote, bestT, profile] : [main, [lv, st], oppT, picker, bestT, profile], { gap: Math.round(gap * g2), hgap: 20 });
        if (right.height <= avail2) break;
      }
      if (!oppNote.visible) oppNote.destroy();
      col = hstack(this, [vstack(this, [logo]), right], 40);
      top = pad + ib + 2;
      avail = H - top - pad;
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

  /** A short note at the bottom of the screen. */
  note(msg) {
    const { width: W, height: H } = this.scale;
    this.noteText?.destroy();
    const t = text(this, W / 2, H - 50 * layout.ui, msg, font(22, 15), '#ffffff', { fontStyle: '600', backgroundColor: '#0b1020cc', padding: { x: 18, y: 10 }, wordWrap: { width: W - 60 } }).setDepth(50);
    this.noteText = t;
    this.tweens.add({ targets: t, alpha: 0, delay: 2000, duration: 400, onComplete: () => t.destroy() });
  }

  /** Settings from the menu (the same switches as in Pause). */
  openSettings() {
    if (this.styleOpen || this.panelOpen) return;
    this.panelOpen = true;
    const s = getSave();
    // scene-level (not in a container) so the dim layer stays put if the card scrolls
    blocker(this, 0.6).setDepth(20);
    const W = this.scale.width;
    let w = Math.min(W - 2 * (16 + 36), Math.max(460, Math.round(300 / layout.k)));
    // short landscape screens get two columns of switches: each column then has half the width
    const twoCols = !layout.portrait && 6 * tap(46) + 260 + 2 * 36 + 32 > this.scale.height;
    if (twoCols) w = Math.min(w, Math.floor((W - 2 * (16 + 36) - 40) / 2));
    const title = text(this, 0, 0, 'Settings', font(46, 22), '#2d3142', { fontStyle: '700' });
    const rows = settingsRows(this, w, {
      level: s.next, mode: s.mode,
      onChange: (k) => {
        if (k === 'sound') this.sndBtn.sync();
        if (k === 'music') this.musBtn.setIcon(musicOn() ? 'i_musicOn' : 'i_musicOff');
      },
    });
    const done = button(this, 0, 0, 'Done', () => { this.panelOpen = false; this.scene.restart(); }, { width: 220, height: 62, size: 26 });
    let content = vstack(this, [title, ...rows, done], { gap: 8 });
    if (twoCols) {
      // short landscape screen: the switches in two columns
      content.removeAll(false);
      content.destroy();
      const half = Math.ceil(rows.length / 2);
      content = vstack(this, [title, hstack(this, [vstack(this, rows.slice(0, half), { gap: 8 }), vstack(this, rows.slice(half), { gap: 8 })], 40), done], { gap: 12 });
    }
    card(this, content, { scroll: true }).setDepth(21);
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
    const bg = this.add.rectangle(0, -14, w, h, 0xf1ebdd).setStrokeStyle(2, 0xd9d0bd);
    c.add(bg);
    draw(c, open);
    // locked: the same corner badge in both sections, never over the preview itself
    if (!open) {
      const ls = Math.round(Math.min(h * 0.42, 34 / Math.max(0.6, layout.k)));
      c.add(this.add.image(w / 2 - ls * 0.35, -14 - h / 2 + ls * 0.35, 'lockbadge').setDisplaySize(ls, ls));
    }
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

  /**
   * Style: board themes and piece skins, one tab at a time, always fitting the screen with Done in
   * view (no scrolling). Tiles shrink to fit, never below a finger-sized tap target; on short
   * landscape screens the title, tabs and Done move to a column beside the grid.
   */
  openStyle(tab = this.styleTab || 'themes') {
    if (this.styleOpen) return;
    this.styleOpen = true;
    this.styleTab = tab;
    this.styleDrag = false;
    const { width: W, height: H } = this.scale;
    const s = getSave();
    const layer = this.add.container(0, 0).setDepth(20);
    layer.add(blocker(this, 0.6));
    const close = () => { layer.destroy(); buildBoardTextures(this); this.scene.restart({ style: false }); };
    const swap = (t) => { if (t === tab) return; layer.destroy(); this.styleOpen = false; this.openStyle(t); };

    const marks = [];
    const refresh = () => {
      for (const m of marks) m.tile.setRing(m.kind === 'theme' ? currentTheme() === THEMES[m.k] : currentSkin() === m.k);
    };
    const keys = tab === 'themes' ? Object.keys(THEMES) : Object.keys(SKINS);
    const thm = currentTheme();
    const makeTiles = (tw, th) => keys.map((k) => {
      if (tab === 'themes') {
        buildSwatch(this, `sw_${k}`, THEMES[k]);
        const open = themeUnlocked(k);
        const tile = this.styleTile(tw, th, (c, o) => {
          c.add(this.add.image(0, -14, `sw_${k}`).setDisplaySize(tw - 8, th - 8).setAlpha(o ? 1 : 0.35));
        }, open ? THEMES[k].name : themeGoal(k), open, () => { s.cosmetics.theme = k; persist(); refresh(); });
        marks.push({ k, tile, kind: 'theme' });
        return tile;
      }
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

    const pad = 28, margin = 16;
    const title = text(this, 0, 0, 'Style', font(44, 22), '#2d3142', { fontStyle: '700' });
    const tabW = Math.max(200, tap(150, 120));
    const tabBtn = (t, label) => button(this, 0, 0, label, () => swap(t), { width: tabW, height: tap(58), size: font(24, 15), color: t === tab ? 'blue' : 'grey' });
    const tA = tabBtn('themes', 'Themes'), tB = tabBtn('skins', 'Skins');
    const capText = tab === 'themes'
      ? 'Beat a boss board to unlock the next theme. Ember: win 10 boards on Hard.'
      : `Unlock skins with stars. You have ★ ${totalStars()}.`;
    const done = button(this, 0, 0, 'Done', close, { width: Math.max(220, tap(160, 120)), height: tap(62), size: font(26, 15) });

    // tile size: start comfortable, shrink until the grid fits (tap target >= 46 CSS px high)
    const gap = 12, labelH = font(17, 14.5) + 18;
    const baseW = Math.max(124, Math.round(76 / layout.k));
    const minH = tap(46, 46);
    // a label may run 20 px past its tile: tiles never get narrower than the longest label needs
    const labels = keys.map((k) => (tab === 'themes' ? (themeUnlocked(k) ? THEMES[k].name : themeGoal(k)) : (skinUnlocked(k) ? SKINS[k].name : `★ ${SKINS[k].stars}`)));
    const probe = text(this, 0, 0, '', font(17, 14.5), '#2d3142');
    const minW = Math.max(...labels.map((l) => probe.setText(l).width)) - 16;
    probe.destroy();
    const fitGrid = (gw, gh) => {
      for (let sc = 1; sc >= 0.5; sc -= 0.05) {
        const tw = Math.max(minW, Math.round(baseW * sc)), th = Math.max(minH, Math.round(tw * 0.56));
        const fit = Math.max(1, Math.floor((gw + gap) / (tw + gap + 12)));
        // prefer a column count that divides the list (no orphan row), unless that wastes a lot
        let cols = fit;
        for (let c = fit; c >= Math.max(2, fit - 1); c--) if (keys.length % c === 0) { cols = c; break; }
        const rows = Math.ceil(keys.length / cols);
        const h = rows * (th + labelH) + (rows - 1) * gap;
        if (h <= gh) return { tw, th, cols, h };
      }
      return null;
    };
    const maxW = Math.min(W - 2 * margin, Math.max(620, Math.round(420 / layout.k)));
    const iconBottom = Math.round(14 * layout.ui) + tap(54) + 8;

    // stacked: title, tabs, caption, grid, Done
    const innerW = maxW - 2 * pad;
    const cap = text(this, 0, 0, capText, font(19, 14), '#4a5068', { wordWrap: { width: innerW } });
    const tabs = hstack(this, [tA, tB], 12);
    const fixedH = title.height + tabs.height + cap.height + done.height + 4 * 14 + 2 * pad;
    let g = fitGrid(innerW, H - 2 * margin - fixedH);
    let content;
    if (g) {
      const grid = this.styleGrid(makeTiles(g.tw, g.th), g.cols, gap);
      content = vstack(this, [title, tabs, cap, grid, done], { gap: 14 });
    } else {
      // short landscape: title, tabs, caption and Done in a column beside the grid
      tabs.removeAll(false);
      tabs.destroy();
      cap.destroy();
      const sideW = Math.max(tabW, Math.round(innerW * 0.3));
      const cap2 = text(this, 0, 0, capText, font(19, 14), '#4a5068', { wordWrap: { width: sideW } });
      const side = vstack(this, [title, tA, tB, cap2, done], { gap: 12 });
      // the side layout may use the whole screen width
      const gw = W - 2 * margin - 2 * pad - sideW - 32;
      g = fitGrid(gw, H - 2 * margin - 2 * pad) || fitGrid(gw, Infinity);
      const grid = this.styleGrid(makeTiles(g.tw, g.th), g.cols, gap);
      content = hstack(this, [side, grid], 32);
    }
    refresh();
    const c = card(this, content, { pad, fit: false });
    layer.add(c);
    // below the menu's icon buttons when there is room, so they stay in view; else centred
    const room = H - iconBottom - margin;
    c.y = c.height <= room ? iconBottom + room / 2 : H / 2;
    this.input.keyboard.once('keydown-ESC', close);
  }

  /** Items in rows of `cols`, every row left-aligned on the same columns. */
  styleGrid(items, cols, gap) {
    const c = this.add.container(0, 0);
    const iw = items[0].width, ih = items[0].height;
    const rows = Math.ceil(items.length / cols);
    const w = cols * iw + (cols - 1) * gap, h = rows * ih + (rows - 1) * gap;
    items.forEach((it, k) => {
      const r = Math.floor(k / cols), col = k % cols;
      it.setPosition(-w / 2 + col * (iw + gap) + iw / 2, -h / 2 + r * (ih + gap) + ih / 2);
      c.add(it);
    });
    c.setSize(w, h);
    return c;
  }
}
