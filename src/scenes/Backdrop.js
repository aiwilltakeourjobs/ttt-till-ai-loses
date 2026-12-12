import Phaser from 'phaser';
import { currentTheme } from '../theme.js';

// Backdrop: the table colour and faint, slowly drifting X and O doodles behind the board
// (the same motif as the menu), so the space around a small board isn't flat navy.
// Runs under Game (it comes first in the scene list); Game launches and stops it.
export class BackdropScene extends Phaser.Scene {
  constructor() {
    super('Backdrop');
  }

  create() {
    const { width: W, height: H } = this.scale;
    const t = currentTheme();
    this.cameras.main.setBackgroundColor(t.table);
    // one doodle per ~160x160 game px, on a jittered grid so they never clump
    const step = 170;
    let k = 0;
    for (let y = step / 2; y < H + step / 2; y += step) {
      for (let x = (Math.floor(y / step) % 2) * (step / 2); x < W + step / 2; x += step) {
        const img = this.add.image(x + Phaser.Math.Between(-40, 40), y + Phaser.Math.Between(-40, 40), k++ % 2 ? 'pX' : 'pO')
          .setAlpha(0.07).setScale(Phaser.Math.FloatBetween(0.35, 0.7)).setAngle(Phaser.Math.Between(-30, 30));
        this.tweens.add({
          targets: img, y: img.y - Phaser.Math.Between(20, 50), angle: img.angle + Phaser.Math.Between(-20, 20),
          duration: Phaser.Math.Between(6000, 10000), yoyo: true, repeat: -1, ease: 'Sine.inOut',
        });
      }
    }
    const onRelayout = () => this.scene.restart();
    this.game.events.on('relayout', onRelayout);
    this.events.once('shutdown', () => this.game.events.off('relayout', onRelayout));
  }
}
