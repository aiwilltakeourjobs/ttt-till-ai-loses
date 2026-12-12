import Phaser from 'phaser';
import cg from '@cg';
import { MAX_LEVEL } from '../ai/index.js';
import { FIRST_AD_LEVEL, SKIP_AFTER_LOSSES } from '../config.js';
import { getSave, persist, markSkipped } from '../save.js';
import { sfx } from '../sound.js';
import { blocker, button, card, hstack, starsRow, text, vstack, modePicker, hardBadge, MODE_INFO, settingsRows } from '../ui.js';
import { layout, tap, font } from '../layout.js';

const TWISTS = {
  rocks: { tex: 'rock', title: 'Rocks', line: 'Nobody can play on a rock, and rocks break lines.' },
  slides: { tex: 'arrow', title: 'Slides', line: 'Land on an arrow and your piece slides until it hits something.' },
  bombs: { tex: 'bomb', title: 'Bombs', line: 'Land on a bomb to blast away the enemy pieces next to it.' },
  wildcard: { tex: 'pW', title: 'The Wildcard', line: 'A third player joins in. 4 in a row wins, and if it wins, you lose!' },
  surge: { tex: 'surge', title: 'Surge', line: 'Land on a lightning tile to place again right away.' },
  fading: { tex: 'crack', title: 'Fading Ink', line: 'Keep too many pieces and your oldest one fades away. The cracked one goes next.' },
  stars: { tex: 'star', title: 'Star Stones', line: 'Stars count as part of everyone\'s line. Grab them first!' },
  outposts: { tex: 'pX', title: 'Outposts', line: 'Some X and O pieces start on the board, on tinted squares. They count as normal.' },
};

// Overlay: modal panels on top of Game + Hud. Game pauses while one is open
// (its 'pause' event calls cg.gameplayStop).
export class OverlayScene extends Phaser.Scene {
  constructor() {
    super('Overlay');
  }

  init({ kind, data }) {
    this.kind = kind;
    this.data_ = data || {};
    this.busy = false;
    this.leaving = false; // set once a button closes this card: a resize must not rebuild it then
    this.buttons = [];
  }

  create() {
    this.game_ = this.scene.get('Game');
    this.hud = this.scene.get('Hud');
    // a result card belongs to a finished board: if the board has moved on, this card is stale
    const g = this.game_;
    if (this.kind === 'result' && (g.restarting || !g.over || g.level !== this.data_.level)) {
      this.scene.stop();
      return;
    }
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    this.scene.pause('Hud');
    blocker(this, this.kind === 'result' ? 0.45 : 0.6);
    if (this.kind === 'pause') this.buildPause();
    else if (this.kind === 'intro') this.buildIntro();
    else this.buildResult();
  }

  close() {
    this.leaving = true;
    this.scene.resume('Hud');
    this.scene.stop();
    this.game_.closeOverlay(this.kind);
  }

  // ------------------------------------------------------------ layout bits

  /** Width for text and buttons in a card: ~300 CSS px when there is room, never wider than the screen. */
  contentWidth() {
    return Math.round(Math.min(this.scale.width - 2 * (16 + 36), Math.max(520, 300 / layout.k)));
  }

  /** Does a card of this content height fit vertically? (card padding + margins) */
  fitsTall(h) {
    return h + 2 * 36 + 32 <= this.scale.height;
  }

  // ---------------------------------------------------------------- pause

  buildPause() {
    const s = getSave();
    const CW = this.contentWidth();
    // tablets in portrait: two columns (buttons | settings) instead of one long one
    const tabletTall = layout.portrait && Math.min(this.scale.width, this.scale.height) * layout.k >= 700;
    const bw = tabletTall ? Math.floor((this.scale.width - 2 * (16 + 36) - 32) / 2) : Math.min(CW, Math.max(360, Math.round(240 / layout.k)));
    const title = text(this, 0, 0, 'Paused', font(52, 22), '#2d3142', { fontStyle: '700' });
    const resume = button(this, 0, 0, 'Resume', () => this.close(), { width: bw });
    const restart = button(this, 0, 0, 'Restart board', () => this.restartBoard(), { width: bw, color: 'blue' });
    const half = Math.round((bw - 16) / 2);
    const lv = button(this, 0, 0, 'Levels', () => this.goScene('Levels'), { width: half, color: 'grey', size: 26 });
    const mn = button(this, 0, 0, 'Menu', () => this.goScene('Menu'), { width: half, color: 'grey', size: 26 });
    this.buttons.push(resume, restart, lv, mn);
    const toggles = settingsRows(this, bw, {
      level: this.game_.level, mode: this.game_.mode,
      onChange: (k) => { if (k === 'threats') this.game_.updateThreats(); if (k === 'sound') this.hud?.refreshSound?.(); },
    });
    // opponent: the board in progress keeps the one it started with, the change applies from the next board
    const g = this.game_;
    const oppT = text(this, 0, 0, 'Opponent', font(24, 15), '#2d3142', { fontStyle: '700' });
    const oppNote = text(this, 0, 0, ' ', font(18, 14), '#c0392b', { wordWrap: { width: bw } });
    // the same rule as the menu: a change applies from the next board you start
    const note = () => oppNote.setText(s.mode !== g.mode ? `Applies from the next board (this one stays ${MODE_INFO[g.mode].name}).` : 'A change applies from the next board.');
    const picker = modePicker(this, bw, () => s.mode, (m) => { s.mode = m; persist(); note(); });
    note();
    const opp = vstack(this, [oppT, picker, oppNote], { gap: 8 });
    const btnRows = [title, resume, restart, [lv, mn]];
    let content = vstack(this, [...btnRows, 4, opp, ...toggles], { gap: Math.round(14 / Math.max(0.6, layout.k)) });
    if (tabletTall || (!this.fitsTall(content.height) && !layout.portrait)) {
      // short landscape screen (or a tablet in portrait): buttons on the left, settings on the right
      content.removeAll(false); // keep the pieces, re-stack them
      content.destroy();
      const left = vstack(this, [...btnRows, opp], { gap: 12 });
      const right = vstack(this, toggles, { gap: 4 });
      content = hstack(this, [left, right], tabletTall ? 32 : 40, { top: true });
    }
    card(this, content, { scroll: true });
    this.input.keyboard.once('keydown-ESC', () => this.close());
    this.input.keyboard.once('keydown-P', () => this.close());
  }

  /** Restart from pause: a fresh board, and it counts as a new attempt (no "first try" star). */
  restartBoard() {
    const s = getSave();
    const g = this.game_;
    s.run = null;
    if (g.level === s.next) s.attempt++;
    persist();
    this.leaving = true;
    this.scene.stop();
    g.restartAt(g.level, { attempt: (g.attemptHere ?? 0) + 1 });
  }

  goScene(key) {
    this.leaving = true;
    this.game_.restarting = true;
    this.scene.stop('Hud');
    this.scene.stop('Game');
    this.scene.stop();
    this.scene.start(key);
  }

  // --------------------------------------------------------------- intro

  /** One twist: icon on the left, name and description on the right. */
  twistRow(tw, w) {
    const is = tap(84, 52);
    const icon = this.add.image(-w / 2 + is / 2, 0, tw.tex).setDisplaySize(is, is);
    this.tweens.add({ targets: icon, scale: icon.scale * 1.12, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    const tx = -w / 2 + is + 20, tw2 = w - is - 20;
    const t = text(this, tx, 0, tw.title, font(30, 18), '#2d3142', { fontStyle: '700' }).setOrigin(0, 0.5);
    const d = text(this, tx, 0, tw.line, font(20, 15), '#4a5068', { wordWrap: { width: tw2 }, align: 'left' }).setOrigin(0, 0);
    const bh = t.height + 4 + d.height;
    t.y = -bh / 2 + t.height / 2;
    d.y = -bh / 2 + t.height + 4;
    const c = this.add.container(0, 0, [icon, t, d]);
    c.setSize(w, Math.max(is, bh));
    return c;
  }

  buildIntro() {
    const list = this.data_.twists.map((k) => TWISTS[k]).filter(Boolean);
    sfx(this, 'twist', { volume: 0.8 });
    const go = () => this.close();
    const CW = this.contentWidth();
    const head = () => text(this, 0, 0, list.length > 1 ? 'Twists on this board' : 'New twist!', font(40, 20), '#2d3142', { fontStyle: '700' });
    const ok = () => {
      const b = button(this, 0, 0, 'Got it!', go, { width: 260 });
      this.buttons.push(b);
      return b;
    };
    let content = vstack(this, [head(), ...list.map((tw) => this.twistRow(tw, CW)), ok()], { gap: 22 });
    if (!this.fitsTall(content.height) && !layout.portrait && list.length > 1) {
      // short landscape screen with several twists: two columns of twists
      content.destroy();
      this.buttons.length = 0;
      const cw2 = Math.min(CW, Math.round((this.scale.width - 2 * (16 + 36) - 40) / 2));
      const rows = list.map((tw) => this.twistRow(tw, cw2));
      const half = Math.ceil(rows.length / 2);
      const cols = hstack(this, [vstack(this, rows.slice(0, half), { gap: 18 }), vstack(this, rows.slice(half), { gap: 18 })], 40);
      content = vstack(this, [head(), cols, ok()], { gap: 20 });
    }
    card(this, content, { scroll: true });
    this.input.keyboard.once('keydown-ENTER', go);
    this.input.keyboard.once('keydown-SPACE', go);
  }

  // -------------------------------------------------------------- result

  buildResult() {
    const r = this.data_;
    const s = getSave();
    const won = r.end === 'win';
    const lastLevel = r.level >= MAX_LEVEL;
    const CW = this.contentWidth();
    const bw = Math.min(CW, Math.max(360, Math.round(240 / layout.k)));
    const title = won
      ? lastLevel ? 'You conquered 100×100!' : `${r.size}×${r.size} conquered!`
      : r.end === 'lose' ? (r.who === 3 ? 'The Wildcard got there first' : 'The AI got there first') : r.why === 'cap' ? 'Stalemate! Out of moves' : 'Draw! The board is full';
    const head = text(this, 0, 0, title, font(won ? 46 : 38, 20), won ? '#23a26d' : r.end === 'lose' ? '#e2434b' : '#4a5068',
      { fontStyle: '700', wordWrap: { width: CW } });
    const info = [];
    const actions = [];
    if (won) {
      if (r.boss) {
        const cs = tap(90, 50);
        const crown = this.add.image(0, 0, 'i_crown').setTint(0xffd23f).setDisplaySize(cs, cs);
        crown.setSize(cs, cs);
        info.push(crown);
        this.time.delayedCall(30, () => this.tweens.add({ targets: crown, y: crown.y - 24, duration: 300, yoyo: true, ease: 'Quad.out' }));
      }
      const ss = tap(64, 36);
      const stars = starsRow(this, 0, 0, r.stars, ss, Math.round(ss * 0.22));
      const row = this.add.container(0, 0, stars);
      row.setSize(ss * 3 + ss * 0.44, ss);
      stars.forEach((st, k) => {
        const sc = st.scale;
        st.setScale(0);
        this.tweens.add({ targets: st, scale: sc, duration: 260, delay: 250 + k * 220, ease: 'Back.out', onStart: () => k < r.stars && sfx(this, 'star', { volume: 0.6, rate: 1 + k * 0.12 }) });
      });
      info.push(head, row);
      if (r.par) info.push(this.starRules(r, CW));
      if (r.hard) {
        // Hard reward: a bonus star (once per board) and the flame badge on this board
        const hs = Math.round(tap(30, 20));
        const hb = hardBadge(this, 0, 0, hs);
        const ht = text(this, 0, 0, r.hardNew ? 'Won on Hard: +1 bonus ★' : 'Won on Hard again', font(24, 15), '#e2434b', { fontStyle: '700' });
        const hrow = this.add.container(0, 0, [hb, ht]);
        const wTot = hs + 10 + ht.width;
        hb.x = -wTot / 2 + hs / 2;
        ht.x = wTot / 2 - ht.width / 2;
        hrow.setSize(wTot, Math.max(hs, ht.height));
        info.push(hrow);
      }
      const line = r.newBest ? `New biggest board: ${r.size}×${r.size}` : `Biggest board conquered: ${s.best + 1}×${s.best + 1}`;
      info.push(text(this, 0, 0, line, font(24, 15), '#4a5068', { wordWrap: { width: CW } }));
      actions.push(lastLevel
        ? button(this, 0, 0, 'Play it again', () => this.go(r.level, false), { width: bw })
        : button(this, 0, 0, `Next: ${r.size + 1}×${r.size + 1}`, () => this.go(r.level + 1, true), { width: bw, icon: 'i_next' }));
    } else {
      // a draw streak on Medium / Hard: Easy leaves more openings (the switch applies from the retry)
      const offerEasy = r.end === 'draw' && r.draws >= 2 && r.mode !== 'easy';
      const tip = r.end === 'lose'
        ? r.losses >= 2 ? 'Tip: the hint button shows a strong move.' : 'Watch for its open lines and block early.'
        : offerEasy ? `${r.draws} draws in a row. The Easy opponent leaves more openings: try this board on Easy?`
          : r.size === 3 ? 'Tip: start in a corner, then take the opposite corner.' : 'No penalty for a draw. Give it another go!';
      info.push(head, text(this, 0, 0, tip, font(24, 15), '#4a5068', { wordWrap: { width: CW } }));
      if (offerEasy) {
        actions.push(button(this, 0, 0, 'Try again on Easy', () => { getSave().mode = 'easy'; persist(); this.go(r.level, false); }, { width: bw, color: 'green' }));
      }
      actions.push(button(this, 0, 0, offerEasy ? `Try again on ${MODE_INFO[r.mode].name}` : 'Try again', () => this.go(r.level, false), { width: bw, color: r.end === 'lose' ? 'green' : 'blue' }));
      if (r.end === 'lose' && r.losses >= SKIP_AFTER_LOSSES && cg.adsAvailable && r.level < MAX_LEVEL) {
        this.skipBtn = button(this, 0, 0, '▶ Skip this board', () => this.skip(), { width: bw, color: 'yellow', size: 26 });
        actions.push(this.skipBtn);
      }
    }
    const half = Math.round((bw - 16) / 2);
    const lv = button(this, 0, 0, 'Levels', () => this.goScene('Levels'), { width: half, height: 60, color: 'grey', size: 24 });
    const mn = button(this, 0, 0, 'Menu', () => this.goScene('Menu'), { width: half, height: 60, color: 'grey', size: 24 });
    this.buttons.push(...actions, lv, mn);
    this.msg = text(this, 0, 0, ' ', font(20, 14), '#c0392b', { wordWrap: { width: CW } });
    const actionRows = [...actions, [lv, mn], this.msg];
    let content = vstack(this, [...info, 6, ...actionRows], { gap: 16 });
    if (!this.fitsTall(content.height) && !layout.portrait) {
      content.removeAll(false);
      content.destroy();
      content = hstack(this, [vstack(this, info, { gap: 14 }), vstack(this, actionRows, { gap: 14 })], 48);
    }
    card(this, content, { scroll: true });
    this.input.keyboard.on('keydown-ENTER', () => {
      if (won) this.go(lastLevel ? r.level : r.level + 1, !lastLevel);
      else this.go(r.level, false);
    });
  }

  /** How stars are earned, with this game's result ticked off: win / under par / first try, no help. */
  starRules(r, w) {
    const rules = [
      [true, 'Win the board'],
      [r.underPar, `Win in ${r.par} moves or fewer (you: ${r.moves})`],
      [r.underPar && r.firstTry && !r.usedHelp, 'Also first try, no undo or hint'],
    ];
    const fs = font(19, 14);
    const rows = rules.map(([ok, label]) => {
      // dark enough on the cream card for both states (missed criteria were a pale grey)
      const t = text(this, 0, 0, `${ok ? '★' : '☆'}  ${label}`, fs, ok ? '#8a6200' : '#565c70', { fontStyle: ok ? '700' : '600' });
      if (t.width > w) t.setScale(w / t.width);
      t.setOrigin(0.5);
      return t;
    });
    return vstack(this, rows, { gap: 4 });
  }

  adHooks() {
    return { onPause: () => this.game.pause(), onResume: () => this.game.resume() };
  }

  setBusy(v) {
    this.busy = v;
    for (const b of this.buttons) b.setEnabled(!v);
  }

  /**
   * Next board / retry: a natural break, so a midgame ad may run (cg.js applies the 3 min cooldown).
   * Only after a win or a draw: never right after a loss, the moment a player is most likely to leave.
   */
  async go(level, grew) {
    if (this.busy) return;
    this.setBusy(true);
    this.leaving = true; // also while a midgame ad plays: this card is done either way
    const r = this.data_;
    if (r.end !== 'lose' && r.level >= FIRST_AD_LEVEL) await cg.midgameAd(this.adHooks());
    const attempt = level === r.level && r.end !== 'win' ? (this.game_.attemptHere ?? 0) + 1 : 0;
    this.scene.stop();
    this.game_.restartAt(level, { grew, attempt });
  }

  async skip() {
    if (this.busy) return;
    this.setBusy(true);
    const ok = await cg.rewardedAd(this.adHooks());
    this.setBusy(false);
    if (!ok) {
      this.msg.setText('No ad available right now, so no skip this time.');
      return;
    }
    const s = getSave();
    const r = this.data_;
    markSkipped(r.level);
    // skipping an older board must never move Continue backwards
    if (r.level >= s.next) {
      s.next = Math.min(MAX_LEVEL, r.level + 1);
      s.lossStreak = 0;
      s.attempt = 0;
    }
    persist();
    this.leaving = true;
    this.scene.stop();
    this.game_.restartAt(r.level + 1, { grew: true });
  }
}
