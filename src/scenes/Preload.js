import Phaser from 'phaser';
import cg from '@cg';
import { text } from '../ui.js';
import { buildBoardTextures, buildUiTextures } from '../theme.js';
import { getSave } from '../save.js';
import { syncMusic } from '../sound.js';

const SOUNDS = ['place1', 'place2', 'place3', 'slide', 'click', 'error', 'star', 'surge', 'fade', 'aim', 'grow', 'bomb', 'rock', 'win', 'lose', 'draw', 'twist', 'bosswin'];
const ICONS = ['pause', 'audioOn', 'audioOff', 'musicOn', 'musicOff', 'return', 'question', 'zoomDefault', 'home', 'menuGrid', 'locked', 'next', 'checkmark', 'crown', 'hourglass'];
const FX = ['sparkle', 'dot', 'ring', 'smoke', 'blast', 'bolt'];

// Preload: every asset (about 1.2 MB) with a progress bar, inside
// cg.loadingStart/Stop. Paths are relative to index.html.
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('Preload');
  }

  preload() {
    cg.loadingStart();
    const { width, height } = this.scale;
    text(this, width / 2, height / 2 - 60, 'Tic Tac Toe Till the AI Loses', 40, '#ffffff', { fontStyle: '700' });
    this.add.rectangle(width / 2, height / 2 + 10, 408, 28).setStrokeStyle(3, 0xffffff, 0.6);
    const bar = this.add.rectangle(width / 2 - 200, height / 2 + 10, 400, 20, 0x3ddc97).setOrigin(0, 0.5);
    bar.scaleX = 0;
    this.load.on('progress', (v) => (bar.scaleX = v));
    this.load.on('loaderror', (file) => console.error('Failed to load', file.key, file.src));

    this.load.setPath('assets/');
    for (const c of ['blue', 'green', 'yellow', 'grey']) this.load.image(`btn_${c}`, `ui/btn_${c}.png`);
    for (const c of ['blue', 'yellow', 'grey']) this.load.image(`round_${c}`, `ui/round_${c}.png`);
    this.load.image('ui_star', 'ui/star.png');
    this.load.image('ui_star_empty', 'ui/star_empty.png');
    for (const k of ICONS) this.load.image(`i_${k}`, `icons/${k}.png`);
    for (const k of FX) this.load.image(`fx_${k}`, `fx/${k}.png`);
    for (const k of SOUNDS) this.load.audio(k, [`audio/${k}.ogg`, `audio/${k}.m4a`]);
    this.load.audio('music', 'music/calm-loop.mp3');
  }

  create() {
    buildBoardTextures(this);
    buildUiTextures(this);
    cg.loadingStop();
    syncMusic();
    // dev-only cover capture (main.js) goes straight to its own scene
    const first = this.registry.get('firstScene');
    if (first) return this.scene.start(first);
    const s = getSave();
    // New players land straight in gameplay: the 2x2 board is the title screen.
    if (s.best === 0 && !s.run) this.scene.start('Game', { level: 1, title: true });
    else this.scene.start('Menu');
  }
}
