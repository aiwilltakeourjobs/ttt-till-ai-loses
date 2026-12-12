// main.js: init the CrazyGames layer, then start Phaser.
//
// Scenes: Boot -> Preload -> (first visit) Game level 1 as the title screen
//                            (returning)   Menu -> Game / Levels
// Game is the board (world camera). Hud runs on top of it (buttons, arrows,
// minimap) and Overlay on top of that (pause, results, intro cards). Every
// active scene gets the pointer (global top-only is off, see Game.setupInput);
// the board ignores presses on HUD objects, and Game is paused under Overlay,
// so a tap on a button never also places a piece.
//   cg.loadingStart/Stop   Preload
//   cg.gameplayStart/Stop  Game (start, resume after overlays) / Overlay, Menu, Levels
//   midgame ad             Overlay result panel: Next / Retry (from level 5, not after draws)
//   rewarded ads           Hud: hint, undo (free on levels 1-10); Overlay: skip after 4 losses

import Phaser from 'phaser';
import cg from '@cg';
import { GAME_ID, WIDTH, HEIGHT } from './config.js';
import { initSound } from './sound.js';
import { getSave } from './save.js';
import { BootScene } from './scenes/Boot.js';
import { PreloadScene } from './scenes/Preload.js';
import { MenuScene } from './scenes/Menu.js';
import { LevelsScene } from './scenes/Levels.js';
import { GameScene } from './scenes/Game.js';
import { HudScene } from './scenes/Hud.js';
import { OverlayScene } from './scenes/Overlay.js';
import './style.css';

async function boot() {
  await cg.init({ gameId: GAME_ID }); // never throws; falls back when the SDK is unavailable
  getSave(); // read the save once, after the SDK's Data module is ready

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#33415c',
    banner: false,
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: WIDTH,
      height: HEIGHT,
    },
    render: { antialias: true, roundPixels: false },
    // capture Space and the arrow keys so they move the cursor instead of scrolling the host page
    input: { activePointers: 3, keyboard: { capture: [32, 37, 38, 39, 40] } },
    scene: [BootScene, PreloadScene, MenuScene, LevelsScene, GameScene, HudScene, OverlayScene],
  });
  initSound(game);

  if (cg.env !== 'crazygames') window.cgDebug = { cg, game };
  cg.hasAdblock().then((blocked) => blocked && console.info('Adblock detected; the game keeps working without ads.'));
}

boot();
