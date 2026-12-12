import Phaser from 'phaser';
import cg from '@cg';
import { MAX_LEVEL } from '../ai/index.js';
import { FIRST_AD_LEVEL, SKIP_AFTER_LOSSES } from '../config.js';
import { getSave, persist, markSkipped } from '../save.js';
import { toggleSound, toggleMusic, isMuted, musicOn, isSiteMuted, sfx } from '../sound.js';
import { blocker, button, panel, starsRow, text } from '../ui.js';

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
    this.buttons = [];
  }

  create() {
    this.game_ = this.scene.get('Game');
    this.hud = this.scene.get('Hud');
    // scene keyboard listeners outlive a stopped scene in Phaser, so drop them on shutdown
    this.events.once('shutdown', () => this.input.keyboard?.removeAllListeners());
    this.scene.pause('Hud');
    blocker(this, this.kind === 'result' ? 0.45 : 0.6);
    if (this.kind === 'pause') this.buildPause();
    else if (this.kind === 'intro') this.buildIntro();
    else this.buildResult();
  }

  close() {
    this.scene.resume('Hud');
    this.scene.stop();
    this.game_.closeOverlay(this.kind);
  }

  // ---------------------------------------------------------------- pause

  buildPause() {
    const { width: W, height: H } = this.scale;
    panel(this, W / 2, H / 2, 560, 560, 0xffffff);
    text(this, W / 2, H / 2 - 230, 'Paused', 52, '#2d3142', { fontStyle: '700' });
    const s = getSave();
    const y0 = H / 2 - 150;
    this.buttons.push(button(this, W / 2, y0, 'Resume', () => this.close(), { width: 360 }));
    this.buttons.push(button(this, W / 2, y0 + 88, 'Restart board', () => this.restartBoard(), { width: 360, color: 'blue' }));
    this.buttons.push(button(this, W / 2 - 92, y0 + 176, 'Levels', () => this.goScene('Levels'), { width: 176, color: 'grey', size: 26 }));
    this.buttons.push(button(this, W / 2 + 92, y0 + 176, 'Menu', () => this.goScene('Menu'), { width: 176, color: 'grey', size: 26 }));

    const toggles = [
      ['Sound', () => !isMuted(), () => toggleSound(), () => !isSiteMuted()],
      ['Music', () => musicOn(), () => toggleMusic(), () => true],
      ['Show threats', () => s.settings.threatArrows, () => { s.settings.threatArrows = !s.settings.threatArrows; persist(); this.game_.updateThreats(); }, () => true],
      ['Tap twice to place (touch)', () => s.settings.aimConfirm !== 'off', () => { s.settings.aimConfirm = s.settings.aimConfirm === 'off' ? 'auto' : 'off'; persist(); }, () => true],
    ];
    toggles.forEach(([label, get, flip, enabled], k) => {
      const y = y0 + 262 + k * 46;
      const t = text(this, W / 2 - 200, y, label, 22, '#2d3142').setOrigin(0, 0.5);
      const box = this.add.image(W / 2 + 200, y, 'i_checkmark');
      const sync = () => box.setTexture(get() ? 'i_checkmark' : 'round_grey').setDisplaySize(30, 30).setTint(get() ? 0x23a26d : 0xffffff);
      sync();
      if (!enabled()) { t.setAlpha(0.4); box.setAlpha(0.4); return; }
      const hit = this.add.rectangle(W / 2, y, 460, 40, 0x000000, 0).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => { flip(); sync(); sfx(this, 'click', { volume: 0.5 }); });
    });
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
    this.scene.stop();
    g.restartAt(g.level, { attempt: (g.attemptHere ?? 0) + 1 });
  }

  goScene(key) {
    this.scene.stop('Hud');
    this.scene.stop('Game');
    this.scene.stop();
    this.scene.start(key);
  }

  // --------------------------------------------------------------- intro

  buildIntro() {
    const { width: W, height: H } = this.scale;
    const list = this.data_.twists.map((k) => TWISTS[k]).filter(Boolean);
    const h = 170 + list.length * 120;
    panel(this, W / 2, H / 2, 640, h, 0xffffff);
    sfx(this, 'twist', { volume: 0.8 });
    text(this, W / 2, H / 2 - h / 2 + 50, list.length > 1 ? 'Twists on this board' : 'New twist!', 40, '#2d3142', { fontStyle: '700' });
    list.forEach((tw, k) => {
      const y = H / 2 - h / 2 + 140 + k * 120;
      const icon = this.add.image(W / 2 - 230, y, tw.tex).setDisplaySize(84, 84);
      this.tweens.add({ targets: icon, scale: icon.scale * 1.12, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      text(this, W / 2 - 160, y - 24, tw.title, 30, '#2d3142', { fontStyle: '700' }).setOrigin(0, 0.5);
      // top-anchored under the title, so a longer description grows downwards instead of overlapping it
      text(this, W / 2 - 160, y - 4, tw.line, 20, '#4a5068', { wordWrap: { width: 440 }, align: 'left' }).setOrigin(0, 0);
    });
    const go = () => this.close();
    this.buttons.push(button(this, W / 2, H / 2 + h / 2 - 50, 'Got it!', go, { width: 260 }));
    this.input.keyboard.once('keydown-ENTER', go);
    this.input.keyboard.once('keydown-SPACE', go);
  }

  // -------------------------------------------------------------- result

  buildResult() {
    const { width: W, height: H } = this.scale;
    const r = this.data_;
    const s = getSave();
    const won = r.end === 'win';
    const lastLevel = r.level >= MAX_LEVEL;
    panel(this, W / 2, H / 2, 600, 430, 0xffffff);
    const title = won
      ? lastLevel ? 'You conquered 100×100!' : `${r.size}×${r.size} conquered!`
      : r.end === 'lose' ? (r.who === 3 ? 'The Wildcard got there first' : 'The AI got there first') : r.why === 'cap' ? 'Stalemate! Out of moves' : 'Draw! The board is full';
    text(this, W / 2, H / 2 - 160, title, won ? 46 : 38, won ? '#23a26d' : r.end === 'lose' ? '#e2434b' : '#4a5068', { fontStyle: '700' });

    if (won) {
      const stars = starsRow(this, W / 2, H / 2 - 82, r.stars, 64, 14);
      stars.forEach((st, k) => {
        const sc = st.scale;
        st.setScale(0);
        this.tweens.add({ targets: st, scale: sc, duration: 260, delay: 250 + k * 220, ease: 'Back.out', onStart: () => k < r.stars && sfx(this, 'star', { volume: 0.6, rate: 1 + k * 0.12 }) });
      });
      const line = r.newBest ? `New biggest board: ${r.size}×${r.size}` : `Biggest board conquered: ${s.best + 1}×${s.best + 1}`;
      text(this, W / 2, H / 2 - 20, line, 24, '#4a5068');
      if (r.boss) {
        const crown = this.add.image(W / 2, H / 2 - 260, 'i_crown').setTint(0xffd23f).setDisplaySize(90, 90);
        crown.y -= 120;
        this.tweens.add({ targets: crown, y: H / 2 - 245, duration: 500, ease: 'Bounce.out' });
      }
      if (lastLevel) {
        this.buttons.push(button(this, W / 2, H / 2 + 70, 'Play it again', () => this.go(r.level, false), { width: 360 }));
      } else {
        this.buttons.push(button(this, W / 2, H / 2 + 70, `Next: ${r.size + 1}×${r.size + 1}`, () => this.go(r.level + 1, true), { width: 360, icon: 'i_next' }));
      }
    } else {
      const tip = r.end === 'lose'
        ? r.losses >= 2 ? 'Tip: the hint button shows a strong move.' : 'Watch for its open lines and block early.'
        : 'No ad, no penalty. Give it another go!';
      text(this, W / 2, H / 2 - 80, tip, 24, '#4a5068', { wordWrap: { width: 520 } });
      this.buttons.push(button(this, W / 2, H / 2 - 4, 'Try again', () => this.go(r.level, false, r.end === 'draw'), { width: 360, color: r.end === 'lose' ? 'green' : 'blue' }));
      if (r.end === 'lose' && r.losses >= SKIP_AFTER_LOSSES && cg.adsAvailable && r.level < MAX_LEVEL) {
        this.skipBtn = button(this, W / 2, H / 2 + 78, '▶ Skip this board', () => this.skip(), { width: 360, color: 'yellow', size: 26 });
        this.buttons.push(this.skipBtn);
      }
    }
    this.buttons.push(button(this, W / 2 - 100, H / 2 + 165, 'Levels', () => this.goScene('Levels'), { width: 180, height: 60, color: 'grey', size: 24 }));
    this.buttons.push(button(this, W / 2 + 100, H / 2 + 165, 'Menu', () => this.goScene('Menu'), { width: 180, height: 60, color: 'grey', size: 24 }));
    this.msg = text(this, W / 2, H / 2 + 240, '', 20, '#ffffff');
    this.input.keyboard.on('keydown-ENTER', () => {
      if (won) this.go(lastLevel ? r.level : r.level + 1, !lastLevel);
      else this.go(r.level, false, r.end === 'draw');
    });
  }

  adHooks() {
    return { onPause: () => this.game.pause(), onResume: () => this.game.resume() };
  }

  setBusy(v) {
    this.busy = v;
    for (const b of this.buttons) b.setEnabled(!v);
  }

  /** Next board / retry: a natural break, so a midgame ad may run (cg.js applies the 3 min cooldown). */
  async go(level, grew, noAd = false) {
    if (this.busy) return;
    this.setBusy(true);
    const r = this.data_;
    if (!noAd && r.end !== 'draw' && r.level >= FIRST_AD_LEVEL) await cg.midgameAd(this.adHooks());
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
    this.scene.stop();
    this.game_.restartAt(r.level + 1, { grew: true });
  }
}
