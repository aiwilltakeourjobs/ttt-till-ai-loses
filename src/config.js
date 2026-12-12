// Per-game settings. `npm run new-game` wrote GAME_ID.
export const GAME_ID = 'ttt-till-ai-loses'; // namespaces the localStorage fallback
export const TITLE = 'Tic Tac Toe Till the AI Loses';
export const WIDTH = 1280; // landscape size on a 16:9 screen (the reference layout)
export const HEIGHT = 720;
export const FONT = 'Fredoka, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const CELL = 64; // world size of one board cell; the camera zoom does the rest
export const TOP_BAR = 76; // HUD bar height at ui scale 1 (game px)
export const FIXED_CAMERA_MAX = 12; // boards up to 12x12 always fit; no pan/zoom
export const MIN_PLACE_PX = 18; // can't place a piece when cells are smaller than this on screen
export const AIM_CONFIRM_PX = 28; // below this (touch), tap once to aim and again to place
export const MAX_CELL_PX = 96;

export const FREE_HELP_UNTIL = 10; // undo + hint are free (once per board) up to this level
export const FIRST_AD_LEVEL = 5; // no midgame ads before this level
export const SKIP_AFTER_LOSSES = 4;
export const PAR = (K) => 2 * K + 2; // your own moves for the 2nd star
