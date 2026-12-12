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
//   midgame ad             Overlay result panel: Next / Retry after a win or draw (from level 5, never after a loss)
//   rewarded ads           Hud: hint, undo (free on levels 1-10); Overlay: skip after 4 losses

import Phaser from 'phaser';
import cg from '@cg';
import { GAME_ID } from './config.js';
import { sizeFor } from './layout.js';
import { initSound } from './sound.js';
import { getSave } from './save.js';
import { BootScene } from './scenes/Boot.js';
import { PreloadScene } from './scenes/Preload.js';
import { MenuScene } from './scenes/Menu.js';
import { LevelsScene } from './scenes/Levels.js';
import { BackdropScene } from './scenes/Backdrop.js';
import { GameScene } from './scenes/Game.js';
import { HudScene } from './scenes/Hud.js';
import { OverlayScene } from './scenes/Overlay.js';
import './style.css';

async function boot() {
  await cg.init({ gameId: GAME_ID }); // never throws; falls back when the SDK is unavailable
  getSave(); // read the save once, after the SDK's Data module is ready

  const host = document.getElementById('game');
  const viewport = () => {
    const r = host.getBoundingClientRect();
    return sizeFor(r.width || window.innerWidth, r.height || window.innerHeight);
  };
  // Dev-only capture modes. import.meta.env.DEV is false in `npm run build`, so neither the
  // cover scene nor the video director is in the upload.
  //   cover: /?capture=cover&concept=a&w=1920&h=1080&name=cover-a-landscape
  //   video: /?capture=video&concept=final&w=1920&h=1080&set=landscape  (frames -> videos/frames/<set>/)
  const q = new URLSearchParams(location.search);
  const mode = import.meta.env.DEV && cg.env !== 'crazygames' ? q.get('capture') : null;
  const capture = mode === 'cover' || mode === 'video';
  const CoverScene = capture ? (await import('./scenes/Cover.js')).CoverScene : null;
  const DirectorScene = mode === 'video' ? (await import('./capture/Director.js')).DirectorScene : null;
  const start = capture ? { w: Number(q.get('w')) || 1920, h: Number(q.get('h')) || 1080 } : viewport();
  if (mode === 'video') {
    // one CSS px per game px, whatever the window: the frames are the canvas itself
    host.style.cssText = `position:absolute;left:0;top:0;right:auto;bottom:auto;width:${start.w}px;height:${start.h}px`;
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#33415c',
    banner: false,
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: start.w,
      height: start.h,
    },
    render: { antialias: true, roundPixels: false, preserveDrawingBuffer: mode === 'video' },
    // capture Space and the arrow keys so they move the cursor instead of scrolling the host page
    input: { activePointers: 3, keyboard: { capture: [32, 37, 38, 39, 40] } },
    scene: mode === 'video'
      ? [BootScene, PreloadScene, BackdropScene, GameScene, HudScene, OverlayScene, CoverScene, DirectorScene]
      : capture
        ? [BootScene, PreloadScene, CoverScene]
        : [BootScene, PreloadScene, MenuScene, LevelsScene, BackdropScene, GameScene, HudScene, OverlayScene],
    callbacks: { preBoot: (g) => capture && g.registry.set('firstScene', mode === 'video' ? 'Director' : 'Cover') },
  });
  initSound(game);

  // Resize / rotation: give the canvas the viewport's new shape, then let every running
  // scene lay itself out again ('relayout'). Game state is kept; nothing restarts the board.
  let pending = 0;
  const onResize = () => {
    if (capture) return; // a cover is rendered at exactly w x h, whatever the window
    clearTimeout(pending);
    pending = setTimeout(() => {
      const next = viewport();
      const s = game.scale;
      s.getParentBounds(); // re-measure now: Phaser would only do it on its next step, after our relayout
      if (Math.abs(next.w - s.width) > 2 || Math.abs(next.h - s.height) > 2) s.setGameSize(next.w, next.h);
      else s.refresh(); // same shape, new CSS size: refit (touch sizes depend on it)
      game.events.emit('relayout');
    }, 120);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.visualViewport?.addEventListener('resize', onResize);

  if (cg.env !== 'crazygames') window.cgDebug = { cg, game };
  cg.hasAdblock().then((blocked) => blocked && console.info('Adblock detected; the game keeps working without ads.'));
}

boot();
