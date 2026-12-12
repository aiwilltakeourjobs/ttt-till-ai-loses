import Phaser from 'phaser';
import cg from '@cg';
import { PLAYER, AI, WILDCARD } from '../ai/index.js';
import { CELL } from '../config.js';
import { layout, font } from '../layout.js';
import { currentTheme, playerColor, hex, lighten } from '../theme.js';
import { sfx } from '../sound.js';
import { getSave } from '../save.js';
import { iconButton, text, MODE_INFO, soundButton } from '../ui.js';

const WHO = { [PLAYER]: 'Your turn', [AI]: 'AI is thinking', [WILDCARD]: 'Wildcard is moving' };
const END = {
  win: ['You win!', 0x23a26d, '#7dffbf'],
  lose: ['AI wins', 0xe2434b, '#ff9aa0'],
  wild: ['Wildcard wins', 0x8e44ad, '#e2b8ff'],
  draw: ['Draw', 0x4a5068, '#d5dcea'],
};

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
    // a rebuild queued by a resize can land after the board has closed: nothing to show then
    const st = g?.sys.settings.status; // 4 creating .. 7 sleeping: the board scene is there
    if (!g || st < 4 || st > 7 || !g.cameras?.main || g.restarting) {
      this.scene.stop();
      return;
    }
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
    // boards 1-9 have no band twist of their own: name the rocks / bombs they do have instead
    const TW = { rocks: 'Rocks', bombs: 'Bombs' };
    const band = cfg.level < 10 ? cfg.twists.map((k) => TW[k]).filter(Boolean).join(' & ') : cfg.band;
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

    // phone sideways with a bigger board (or no room beside the board): no You / AI side panels,
    // the session score sits in the bar instead
    const shortScreen = !portrait && layout.H * layout.k < 500;
    const withSides = !portrait && g.fixed && !this.titleMode && !(shortScreen && cfg.size >= 9) && this.sidesFit();
    this.scoreChip = null;
    if (!portrait && !this.titleMode && !withSides) {
      this.scoreChip = text(this, 0, T / 2, 'You 00 – 00 AI', Math.round(20 * u), '#ffd23f', { fontStyle: '700' });
      this.scoreChip.x = bx(2) - B / 2 - 16 - this.scoreChip.width / 2;
      this.bar.add(this.scoreChip);
    }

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
      const rightStart = bx(2) - B / 2 - 16 - (this.scoreChip ? this.scoreChip.width + 20 : 0);
      gx = Math.max(W / 2, (leftEnd + rightStart) / 2);
      gy1 = T / 2 - 13 * u;
      gy2 = T / 2 + 15 * u;
      this.goalRoom = rightStart - leftEnd;
    }
    this.goalX = gx;
    this.goal = text(this, gx, gy1, goalLine, Math.round(22 * u), '#ffffff', { fontStyle: '700' });
    this.turnText = text(this, gx, gy2, '', Math.round(19 * u), '#ffffff', { fontStyle: '600' });
    this.fitGoal();
    if (this.scoreChip && !portrait) {
      // a narrow bar: the goal line comes first, the score chip goes if they can't both fit
      const gw = Math.max(this.goal.width, this.turnText.setText('AI is thinking...').width);
      this.turnText.setText('');
      const chipLeft = this.scoreChip.x - this.scoreChip.width / 2 - 12;
      if (this.goal.scaleX < 1 || this.goalX + gw / 2 > chipLeft) {
        this.scoreChip.destroy();
        this.scoreChip = null;
        const leftEnd = tx + Math.max(this.title.displayWidth, this.sub.displayWidth) + 16;
        const rightStart = bx(2) - B / 2 - 16;
        this.goalRoom = rightStart - leftEnd;
        this.goalX = Math.max(W / 2, (leftEnd + rightStart) / 2);
        this.goal.x = this.turnText.x = this.goalX;
        this.fitGoal();
      }
    }
    this.bar.add([this.goal, this.turnText]);

    // right side: hint, undo, sound
    this.hintBtn = iconButton(this, bx(2), r1, 'i_question', () => this.requestHint(), { size: B, color: 'yellow' });
    this.undoBtn = iconButton(this, bx(1), r1, 'i_return', () => this.requestUndo(), { size: B, color: 'blue' });
    this.soundBtn = soundButton(this, bx(0), r1, B, () => this.toast('Sound is muted in the site settings'));
    // FREE / AD pills sit on the top-right corner of their button, never over its icon
    // ...and never stick out above the header (phones make the pill text relatively big)
    const pillHalf = (Math.max(13, 14.5 / (layout.k * u)) * 1.25 + 2) * u / 2;
    const py = Math.max(r1 - B * 0.38, pillHalf + 3);
    this.hintBadge = this.badge(bx(2) + B * 0.36, py).setScale(u);
    this.undoBadge = this.badge(bx(1) + B * 0.36, py).setScale(u);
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

    // wide landscape screens with a fixed board: turn and score on the free sides
    this.sides = null;
    if (withSides) this.buildSides();

    // off-screen threat arrows
    this.arrowGfx = this.add.graphics();
    this.arrowZones = [];

    this.toastText = null;

    if (this.titleMode) {
      this.buildTitle();
      if (this.hintAgain) this.showTitleHint();
    }
    this.banner = this.bannerHit = null;
    this.refresh();
    // rebuilt after a rotation while the round-end banner was up: show it again
    if (g.over && g.pendingResult) this.endBanner(g.endKind);
    // input reaches every scene (see Game.setupInput): never take taps from under an open overlay
    if (this.scene.isActive('Overlay')) this.scene.pause();
  }

  /** Is there room for the side panels beside a fixed board? */
  sidesFit() {
    const v = layout.view, u = layout.ui;
    const space = this.game_.worldToScreen(-12, 0).x - v.x;
    return Math.min(space - 36 * u, 300 * u) >= 170 * u;
  }

  /** "You" on the left, the AI on the right: whose turn it is, and this session's score. */
  buildSides() {
    const g = this.game_, { width: W } = this.scale, u = layout.ui;
    const v = layout.view;
    const left = g.worldToScreen(-12, 0).x;
    const space = left - v.x;
    const pw = Math.min(space - 36 * u, 300 * u);
    if (pw < 170 * u) return;
    const score = this.registry.get('score') ?? { you: 0, ai: 0 };
    const mode = MODE_INFO[g.mode] ?? MODE_INFO.medium;
    const make = (x, who, name, sub, subColor, n) => {
      const c = this.add.container(x, v.y + v.h / 2);
      const ph = 300 * u;
      const bg = this.add.graphics();
      const ring = this.add.graphics();
      const ps = Math.min(pw * 0.42, 110 * u);
      const piece = this.add.image(0, -ph / 2 + 30 * u + ps / 2, who === PLAYER ? 'pX' : 'pO').setDisplaySize(ps, ps);
      const nm = text(this, 0, piece.y + ps / 2 + 26 * u, name, font(Math.round(30 * u), 16), '#ffffff', { fontStyle: '700' });
      const sb = text(this, 0, nm.y + 32 * u, sub, font(Math.round(20 * u), 14), subColor, { fontStyle: '700' });
      const sc = text(this, 0, ph / 2 - 52 * u, String(n), font(Math.round(46 * u), 20), '#ffd23f', { fontStyle: '700' });
      const lb = text(this, 0, ph / 2 - 20 * u, 'wins this session', font(Math.round(16 * u), 14), '#c9d2e3');
      for (const t of [nm, sb, lb]) if (t.width > pw - 16) t.setScale((pw - 16) / t.width);
      bg.fillStyle(0x0b1020, 0.55);
      bg.fillRoundedRect(-pw / 2, -ph / 2, pw, ph, 22 * u);
      c.add([bg, ring, piece, nm, sb, sc, lb]);
      c.scoreText = sc;
      c.setRing = (on) => {
        ring.clear();
        if (on) ring.lineStyle(5 * u, playerColor(this.theme, who), 1).strokeRoundedRect(-pw / 2, -ph / 2, pw, ph, 22 * u);
        c.setAlpha(on ? 1 : 0.7);
      };
      return c;
    };
    const lx = v.x + space / 2, rx = W - space / 2;
    this.sides = {
      [PLAYER]: make(lx, PLAYER, 'You', 'Player', hex(lighten(playerColor(this.theme, PLAYER), 0.4)), score.you),
      [AI]: make(rx, AI, 'AI', mode.name, hex(lighten(mode.color, 0.35)), score.ai),
    };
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
    c.set = (label, color, on = true) => {
      bg.clear();
      if (!label) return c.setVisible(false);
      c.setVisible(true);
      t.setText(label);
      // unavailable (not your turn, nothing to undo, ad running): a grey pill, not a green one
      bg.fillStyle(on ? color : 0x5d6478, 1);
      t.setAlpha(on ? 1 : 0.7);
      bg.lineStyle(2, 0x0b1020, 1);
      bg.strokeRoundedRect(-t.width / 2 - 7, -(t.height + 2) / 2, t.width + 14, t.height + 2, (t.height + 2) / 2);
      const h = t.height + 2;
      bg.fillRoundedRect(-t.width / 2 - 7, -h / 2, t.width + 14, h, h / 2);
      return c;
    };
    return c;
  }

  refreshSound() {
    this.soundBtn?.sync();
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
    // the board sits between the logo and the labels under it ("Tap a square", the tagline), never under them
    const m = Math.round(12 * layout.ui);
    const labelsTop = H - Math.round(118 * layout.ui) - font(34, 20) * 0.75 - m;
    this.game_.fitBoardBetween(Math.round(204 * ls) + m, labelsTop);
  }

  showTitleHint() {
    if (!this.titleMode || this.hintLabel) return;
    const { width: W, height: H } = this.scale;
    this.hintLabel = text(this, W / 2, H - Math.round(118 * layout.ui), layout.touch ? 'Tap a square' : 'Click a square', font(34, 20), '#ffd23f', { fontStyle: '700', stroke: '#1d2536', strokeThickness: 8 });
    this.tweens.add({ targets: this.hintLabel, scale: 1.08, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  leaveTitle() {
    if (!this.titleMode) return;
    this.titleMode = false;
    this.game_.titleMode = false;
    this.tweens.add({ targets: this.logo, y: -260, alpha: 0, duration: 450, ease: 'Back.in', onComplete: () => this.logo.destroy() });
    for (const t of [this.hintLabel, this.tagline]) if (t) this.tweens.add({ targets: t, alpha: 0, duration: 300, onComplete: () => t.destroy() });
    this.hintLabel = null;
    this.game_.restoreBoard(450);
    this.bar.setVisible(true).setAlpha(0);
    this.swallow.setInteractive();
    this.tweens.add({ targets: this.bar, alpha: 1, duration: 400, delay: 250 });
  }

  // --------------------------------------------------------------- refresh

  refresh() {
    const g = this.game_;
    if (!g || !this.turnText) return;
    const who = g.current;
    if (g.over) this.turnText.setText(END[g.endKind]?.[0] ?? '').setColor(END[g.endKind]?.[2] ?? '#ffffff');
    else if (g.state === 'start') {
      // input is not open yet (board appearing / intro): never claim "Your turn" before taps count
      this.turnText.setText('Get ready…').setColor('#c9d2e3');
      this.fitGoal();
    } else {
      const extra = g.movesLeft > 1 || (g.history.at(-1)?.u.extra && g.history.at(-1).p === who) ? ' · bonus move!' : '';
      this.turnText.setText(WHO[who] + extra).setColor(hex(lighten(playerColor(this.theme, who), 0.55)));
      this.fitGoal();
      if (who !== PLAYER) this.animateDots(WHO[who]);
    }
    if (this.scoreChip) {
      const sc = this.registry.get('score') ?? { you: 0, ai: 0 };
      this.scoreChip.setText(`You ${sc.you} – ${sc.ai} AI`);
    }
    if (this.sides) {
      const sc = this.registry.get('score') ?? { you: 0, ai: 0 };
      this.sides[PLAYER].scoreText.setText(String(sc.you));
      this.sides[AI].scoreText.setText(String(sc.ai));
      for (const p of [PLAYER, AI]) this.sides[p].setRing(!g.over && g.state !== 'start' && who === p);
    }
    const cap = g.cfg.moveCap;
    const left = cap ? cap - g.made[PLAYER] : Infinity;
    if (cap && left <= 10 && !g.over) {
      this.counter.setVisible(true);
      this.counterText.setText(left === 1 ? '1 move left' : `${left} moves left`);
    } else this.counter.setVisible(false);

    const freeU = g.freeUndo, freeH = g.freeHint;
    const ads = cg.adsAvailable;
    const undoOn = g.canUndo() && (freeU || ads) && !this.busy;
    const hintOn = g.canHint() && (freeH || ads) && !this.busy;
    this.undoBtn.setEnabled(undoOn);
    this.hintBtn.setEnabled(hintOn);
    this.undoBadge.set(freeU ? 'FREE' : ads ? '▶ AD' : '', freeU ? 0x23a26d : 0x7b5cff, undoOn);
    this.hintBadge.set(freeH ? 'FREE' : ads ? '▶ AD' : '', freeH ? 0x23a26d : 0x7b5cff, hintOn);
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

  /** A tap during the AI's turn: the turn line shakes and a short note says why nothing happened. */
  notYourTurn(msg) {
    const t = this.turnText;
    if (t && !this.tweens.isTweening(t)) {
      const x0 = t.x;
      this.tweens.add({ targets: t, x: x0 + 8 * layout.ui, duration: 45, yoyo: true, repeat: 3, onComplete: () => t.setX(x0) });
    }
    this.toast(msg, 1100);
  }

  // ------------------------------------------------------------ end of round

  /** "You win!" / "AI wins" / "Draw" across the board, with "Tap to continue". */
  endBanner(kind) {
    const { width: W } = this.scale;
    const v = layout.view;
    const info = END[kind];
    if (!info) return;
    this.refresh();
    this.clearBanner();
    const u = layout.ui;
    const c = this.add.container(W / 2, v.y + v.h / 2);
    const title = text(this, 0, -14 * u, info[0], font(Math.round(64 * u), 30), '#ffffff', { fontStyle: '700', stroke: '#1d2536', strokeThickness: Math.round(8 * u) });
    const sub = text(this, 0, 0, layout.touch ? 'Tap to continue' : 'Click to continue', font(Math.round(24 * u), 15), '#ffffff', { fontStyle: '700' });
    const bw = Math.min(W, Math.max(title.width, sub.width) + 140 * u);
    const bh = title.height + sub.height + 26 * u;
    title.y = -bh / 2 + 12 * u + title.height / 2;
    sub.y = title.y + title.height / 2 + 4 * u + sub.height / 2;
    const bg = this.add.graphics();
    // never on the board: in free space above / below it (the board steps back if there is none);
    // on pannable boards, at the top or bottom of the view, away from the winning line
    const slot = this.game_.bannerSlot?.(bh);
    const mid = this.game_.endLineMid;
    if (slot != null) c.y = slot;
    else if (mid) {
      const sy = this.game_.worldToScreen(mid.x, mid.y).y;
      const room = 18 * u + bh / 2;
      c.y = sy < v.y + v.h / 2 ? v.y + v.h - room : v.y + room;
    }
    bg.fillStyle(0x000000, 0.25);
    bg.fillRoundedRect(-bw / 2 + 4, -bh / 2 + 8, bw, bh, 22 * u);
    bg.fillStyle(info[1], 0.96);
    bg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 22 * u);
    c.add([bg, title, sub]);
    c.setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 260, delay: 250, ease: 'Back.out' });
    this.tweens.add({ targets: sub, alpha: 0.55, duration: 600, yoyo: true, repeat: -1, delay: 700 });
    // a tap anywhere (also on the banner itself) moves on; the board's own tap does the same
    const hit = this.add.zone(0, 0, W, this.scale.height).setOrigin(0).setInteractive();
    hit.on('pointerup', () => this.game_.showResult());
    this.banner = c;
    this.bannerHit = hit;
  }

  clearBanner() {
    this.banner?.destroy();
    this.bannerHit?.destroy();
    this.banner = this.bannerHit = null;
  }

  toast(msg, ms = 2200) {
    const { width: W, height: H } = this.scale;
    this.toastText?.destroy();
    const t = text(this, W / 2, H - layout.bottom - 60 * layout.ui, msg, Math.round(22 * layout.ui), '#ffffff',
      { fontStyle: '600', backgroundColor: '#0b1020cc', padding: { x: 18, y: 10 }, wordWrap: { width: W - 60 } });
    this.toastText = t;
    this.tweens.add({ targets: t, alpha: 0, delay: ms, duration: 400, onComplete: () => t.destroy() });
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
