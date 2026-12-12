import Phaser from 'phaser';

// Boot: wait for the bundled Fredoka font so the first Phaser text uses it.
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    const go = () => {
      document.getElementById('boot-msg')?.remove();
      this.scene.start('Preload');
    };
    const fonts = document.fonts;
    if (!fonts?.load) return go();
    Promise.race([
      Promise.all([fonts.load('600 32px Fredoka'), fonts.load('700 32px Fredoka')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]).then(go, go);
  }
}
