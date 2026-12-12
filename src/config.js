// Per-game settings. `npm run new-game` wrote GAME_ID.
export const GAME_ID = 'ttt-till-ai-loses'; // namespaces the localStorage fallback
export const TITLE = 'Tic Tac Toe Till the AI Loses';
export const WIDTH = 1280; // logical 16:9 resolution; the Scale manager letterboxes it
export const HEIGHT = 720;
export const FONT = 'Fredoka, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const CELL = 64; // world size of one board cell; the camera zoom does the rest
export const TOP_BAR = 76; // HUD bar height at ui scale 1 (game px)

// Touch layout: the canvas is shown at displayWidth/1280 of its size, so on a phone a 54 px
// button can end up ~28 CSS px. On touch devices the HUD scales up until its buttons are
// about 46 CSS px. Recomputed at the start of every board (layout.top replaces TOP_BAR).
export const layout = { ui: 1, top: TOP_BAR };
export function updateLayout(scene, isTouch) {
  const k = scene.scale.displaySize.width / scene.scale.width || 1;
  layout.ui = isTouch ? Math.min(1.9, Math.max(1, 46 / (54 * k))) : 1;
  layout.top = Math.round(Math.max(TOP_BAR, 54 * layout.ui + 22));
  return layout;
}
export const FIXED_CAMERA_MAX = 12; // boards up to 12x12 always fit; no pan/zoom
export const MIN_PLACE_PX = 18; // can't place a piece when cells are smaller than this on screen
export const AIM_CONFIRM_PX = 28; // below this (touch), tap once to aim and again to place
export const MAX_CELL_PX = 96;

export const FREE_HELP_UNTIL = 10; // undo + hint are free (once per board) up to this level
export const FIRST_AD_LEVEL = 5; // no midgame ads before this level
export const SKIP_AFTER_LOSSES = 4;
export const PAR = (K) => 2 * K + 2; // your own moves for the 2nd star
