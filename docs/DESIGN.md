# Tic Tac Toe Till the AI Loses: design

> Beat the computer at X-and-O on a 2×2 board. Then it grows: 3×3, 4×4… all the way to 100×100.
> Every ten boards something new lands on the grid.

Platform: CrazyGames only. Engine: Phaser 3 (from `crazygames-template`). The AI and the rules are done and tested in [`src/ai/`](AI.md).
Status: pre-build prep. No repo or game code exists yet.

---

## 1. The core loop

1. A board appears, either brand new and one size bigger, or a retry of the same one.
2. You are **X**. Place pieces against the AI's **O** until someone gets **K in a row** (rows, columns, diagonals), or the board fills or hits its move cap.
3. **Win:** the board size stamps up ("12×12 conquered"), stars are awarded, there's a short celebration, and the board **grows** into the next one.
   **Loss:** you retry the same board, and the AI quietly gets a little weaker each time (§3.3).
   **Draw:** you retry with no penalty and no ad.
4. Every 10th board is a **boss** 👑: the AI goes first, which is a big edge in five-in-a-row. Every 10th board after that **introduces a twist** ✨.

There are 99 levels in all: level *L* is an (*L*+1)×(*L*+1) board. The full generated list is in [`tools/ai/LEVELS.md`](../tools/ai/LEVELS.md). It is printed straight from `ai/levels.js`, so the doc and the code can't drift apart.

## 2. Rules per level band

### 2.1 Win length

| Board | Win length K | Why |
|---|---|---|
| 2×2 | 2 | Every pair of cells on a 2×2 board is a line. The player goes first, so they win on their 2nd tap whatever happens. Instant tutorial win (tested). |
| 3×3 | 3 | Classic. Perfect play is a draw, so the AI's quiet moves are a beginner's here, but on Medium and Hard it still blocks every one-move win. You beat it with a fork (the draw card's tip: start in a corner, then take the opposite corner). |
| 4×4 | **3** (changed from the brief's 4) | 4-in-a-row on 4×4 is almost always a draw against anyone who blocks. On an open 4×4, 3-in-a-row is a fork on the first player's 3rd stone whatever the defence, which testers found asked nothing (round 2). So board 3 always has 2–3 rocks from a checked list (`BOARD3` in `ai/levels.js`): with them, the quickest forced win takes 4–5 stones. It is still winnable, but it takes a plan. `npm test` checks every layout and all its mirror and rotated copies with an exact solver (`tools/ai/forced-win.mjs`), and also checks that boards 4–5 have no forced win in 4 stones. |
| 5×5 – 7×7 | 4 | Enough room to set up a double threat. |
| 8×8 and up | **5 (cap)** | Five in a row keeps games local and short however big the board gets. Going to 6 would make games longer and more draw-prone. |

| **Wildcard boards** (band 40–49, plus Remix/Grand boards that include it) | **4** | With three players blocking each other, 5 in a row almost never happens. In testing, about 85% of games ran out of moves. At 4, games end in about 25 placements and nobody runs out. |

`winLengthFor(size)` in `levels.js`. Lines of more than K also win.

### 2.2 Who goes first

- **You go first** on every board except bosses. The first mover has a big edge at K=4 and K=5, which is fair for a game the player should usually win.
- **Bosses (levels 9, 19, … 99): the AI goes first.** That alone is what makes a boss hard. The simulation showed that an extra skill bonus on top made them walls.
- **Wildcard levels:** the turn order is first player → second player → Wildcard Δ.

### 2.3 Ending a board

| Situation | Result |
|---|---|
| You make K in a row | Win |
| The AI (or the Wildcard) makes K in a row | Loss, retry |
| Board full (only possible up to 7×7) | Draw, free retry |
| **Move cap:** both sides have made 35 moves (boards 8×8 and up) | Draw ("Stalemate!"), free retry. A move counter appears once 10 or fewer moves are left |

### 2.4 Bands

| Levels | Boards | Band | Twist |
|---|---|---|---|
| 1–9 | 2×2 – 10×10 | **Basics** (tiles show their rock / bomb icons on the Levels map) | boards 1–2 plain; then a taste of **Rocks (from board 3)** and **Bombs (from board 4)**, a few of each. Win length climbs 2 → 3 → 4 → 5 |
| 10–19 | 11×11 – 20×20 | **Slides** | arrow strips move pieces |
| 20–29 | 21×21 – 30×30 | **Boulders** | dense rock fields (rocks, from 5% to ~8% of the board) |
| 30–39 | 31×31 – 40×40 | **Minefield** (renamed: bombs first appear on board 4) | bomb tiles clear enemy pieces |
| 40–49 | 41×41 – 50×50 | **Wildcard** | a third player, Δ (4 in a row on these boards) |
| 50–59 | 51×51 – 60×60 | **Surge** | tiles that give an extra placement |
| 60–69 | 61×61 – 70×70 | **Fading Ink** | your oldest piece disappears |
| 70–79 | 71×71 – 80×80 | **Star Stones** | neutral stones that count for everyone |
| 80–89 | 81×81 – 90×90 | **Remix** | 2 earlier twists per board (fixed per level) |
| 90–99 | 91×91 – 100×100 | **Grand Board** | 3 twists per board. Level 99 (100×100) has rocks, slides, bombs, surge and the Wildcard |

### 2.5 What each twist does

All of this is implemented and unit-tested in `ai/board.js` (`applyMove`). Counts are per board and come from `ai/levels.js`. Densities are per cell, so the 15×15 area where a fight actually happens always holds a few of each feature, however big the board is.

| Twist | Exact rule | Ramp within the band | Why it's fun |
|---|---|---|---|
| **Rocks** | Nobody can place on a rock, and rocks break lines. They come in clumps of 1–3. The 5×5 centre is always kept clear (boards 3–9: single rocks, only the centre cells kept clear) | Boards 3–9: 2–4 single rocks. Boulders band (20–29): 5% of cells rising to 7.7%. From level 20, 2% background scatter on the other bands | Lines have to bend around terrain, and some of your "open fours" are secretly closed |
| **Slides** | Arrow tiles in strips of 2–5 ending in a rock "bumper". A piece placed on an arrow keeps moving that way while the next cell is free, and it can stack on a piece already there. A win is checked where it stops | Levels 10–14 have only ↓ chutes, levels 15–19 add ↑ ← → conveyors. About 1 strip per 110 cells | Gravity puzzles inside tic-tac-toe. You can drop a piece into a spot that looked blocked |
| **Bombs** | Landing on a bomb removes **every enemy piece** in the 8 surrounding cells, then the bomb is used up. Your own pieces are safe | Boards 4–9: 2–3 bombs. Bombs band: about 1.6% to 2.5% of cells | Comebacks: one bomb can break an enemy four. The AI values bombs by the enemies around them |
| **Wildcard Δ** | A third player moves after you and the AI. It is "selfish": it builds its own lines and blocks only 25% of the time. **If Δ wins, you lose.** The board plays **4 in a row** | Δ's skill stays at 0.3, while the AI's skill drops by 0.15 to make up for it | Chaos that you can steer: let Δ block the AI for you, but don't let it get four |
| **Surge** | Landing on a ⚡ tile gives the mover **one extra placement straight away**, then the tile is used up. Four + surge = win | About 1.2% of cells | A race to the tiles. Every open three near a ⚡ is a real threat |
| **Fading Ink** | Each player keeps at most N pieces. Placing piece N+1 makes your **oldest** piece fade, *after* the win check (so a completing move always counts). The next piece to fade is drawn cracked | N = 9 on levels 60–64, 8 on 65–69. AI skill −0.12 | Memory and tempo: you can't build walls, threats come and go, and games stay short |
| **Star Stones** | Neutral ★ stones, never adjacent to each other, that **count as part of every player's line** | About 0.8% of cells | Shortcuts that both sides fight over. A ★ in the middle of a line makes 4 stones enough |
| **Remix (80–89)** | Two of Rocks, Slides, Bombs, Surge, Fading Ink and Stars, fixed per level (seeded) | AI skill 0.68–0.88 | Familiar rules, new combinations |
| **Grand Board (90–99)** | Three twists, which can include the Wildcard (never together with Star Stones, because a ★ plus 4-in-a-row makes 3-stone lines). **Level 99, 100×100:** rocks + slides + bombs + surge + Wildcard | AI skill 0.61–0.86, lower on Wildcard and Fading Ink boards | The finale. The level-99 board holds about 680 rocks, 340 arrow tiles, 220 bombs, 85 surge tiles and 7 outposts |

From level 20 on, a light scatter of background rocks (2%) breaks up the empty grid. From 21×21 up, each board also starts with a few **outposts**: one X and one O, two cells apart, well away from the centre (`size/12` of them, so 7–8 on the biggest boards). These give big boards more than one place to fight, and they are why the minimap and threat arrows exist (§5).

### 2.6 Retries (tester round 2)
Every attempt at a board plays a mirror or rotated copy of it (seed = attempt + 1, `levelConfig`). It has the same rocks, bombs, outposts and arrows, so it is exactly as fair, but it isn't the same picture. Boards 10–14 (all slide arrows point down) only mirror left to right. Board 3 also steps through its list of checked layouts. A board in progress keeps its copy when resumed (`run.seed`).

## 3. AI difficulty

### 3.1 How the AI plays

The AI lives in `ai/ai.js` (see [ai/README.md](AI.md)). It only looks at empty cells within 2 of a stone. It scores each one with "window" counting: every K-long stretch through the cell that no enemy piece or rock blocks adds 10^(stones−1), once for the AI (attack) and once for each opponent (defence). On top of that it has a fixed list of priorities: win → block → double threat → forcing chain of fours (VCF) → defend threats → best quiet move. **Skill** (0–1) decides which of those layers switch on and how sloppy the quiet move is:

| skill | block a win | make a fork | see threats | own VCF depth | opp VCF depth | defence weight | best-move chance | top-M | exact solve |
|---|---|---|---|---|---|---|---|---|---|
| 0.05 | 63% | 0% | 0% | - | - | 0.53 | 34% | 6 | - |
| 0.1 | 70% | 0% | 0% | - | - | 0.55 | 37% | 6 | - |
| 0.2 | 85% | 20% | 0% | - | - | 0.60 | 44% | 5 | - |
| 0.3 | 100% | 40% | 17% | - | - | 0.65 | 51% | 5 | - |
| 0.4 | 100% | 60% | 33% | - | - | 0.70 | 58% | 4 | - |
| 0.5 | 100% | 80% | 50% | - | - | 0.75 | 65% | 4 | - |
| 0.6 | 100% | 100% | 67% | 3 | - | 0.80 | 72% | 3 | - |
| 0.7 | 100% | 100% | 83% | 6 | - | 0.85 | 79% | 3 | - |
| 0.8 | 100% | 100% | 100% | 6 | 3 | 0.90 | 86% | 2 | - |
| 0.88 | 100% | 100% | 100% | 10 | 3 | 0.94 | 92% | 2 | - |
| 0.95 | 100% | 100% | 100% | 10 | 6 | 0.97 | 96% | 1 | - |
| 1 (perfect) | 100% | 100% | 100% | 10 | 6 | 1.00 | 100% | 1 | yes (≤16 empty cells) |

It **always takes an immediate win**, at every skill. An AI that walks past a win looks broken rather than easy. Weakness comes instead from missed blocks (only at the lowest skills), not seeing open threes, not setting up forks, and sloppy quiet moves. Those are the mistakes a human can spot and punish, which makes winning feel earned.

Named presets: novice 0.1, easy 0.3, medium 0.5, hard 0.7, expert 0.88, perfect 1.0.

### 3.2 Skill per level

Medium (the default). Easy is 0.12 lower (not below 0), Hard 0.1 higher (cap 0.92); see §3.4.

```
1-9   : 0.05 0.00 0.15 0.15 0.25 0.30 0.28 0.33 0.38👑
10-19 : 0.31✨ 0.37 0.38 0.40 0.41 0.42 0.43 0.44 0.46 0.47👑
20-29 : 0.37✨ 0.43 0.44 0.46 0.47 0.48 0.49 0.50 0.52 0.53👑
30-39 : 0.43✨ 0.49 0.50 0.52 0.53 0.54 0.55 0.56 0.58 0.59👑
40-49 : 0.34✨ 0.40 0.41 0.43 0.44 0.45 0.46 0.47 0.49 0.50👑   (Wildcard: −0.15, 4 in a row)
50-59 : 0.55✨ 0.61 0.62 0.64 0.65 0.66 0.67 0.68 0.70 0.71👑
60-69 : 0.49✨ 0.55 0.56 0.58 0.59 0.60 0.61 0.62 0.64 0.65👑   (Fading Ink: −0.12)
70-79 : 0.67✨ 0.73 0.74 0.76 0.77 0.78 0.79 0.80 0.82 0.83👑
80-89 : 0.73✨ 0.79 0.68 0.82 0.83 0.72 0.85 0.86 0.76 0.88👑   (dips = Fading Ink in the mix)
90-99 : 0.67✨ 0.70 0.86 0.61 0.62 0.78 0.64 0.80 0.79 0.80👑   (dips = Wildcard and/or Fading Ink)
```

The formula, for band *k* ≥ 1 and position *j* in the band: `0.30 + 0.06k + 0.012j`, then −0.05 on a twist intro, −0.15 when the Wildcard is in play, −0.12 with Fading Ink, capped at **0.88**. Bosses get no skill bonus, because the AI moving first already makes them the spike of each band. Levels 7–9 dip (0.28/0.33/0.38) because 8×8 is the first five-in-a-row board (`aiSkillFor`). Each band starts a little *below* where the last one ended. A new twist arrives with a slightly easier opponent, so the player learns the twist instead of losing to it.

The Wildcard Δ is always skill 0.3 in `style: 'selfish'`: it builds its own lines and blocks only 25% of the time, so it gets in both players' way.

### 3.3 Dynamic difficulty (keeps people from quitting)

- Each loss in a row on the same board takes **−0.07** off the AI's skill, down to a floor of 0.1 (`ddaSkill`). On Hard the floor is that board's Medium skill, so a Hard badge always means Hard. This is never shown, and it resets on a win. Draws don't count. It never makes Medium or Hard skip a block (§3.4).
- After 2 losses in a row, the hint button pulses (rewarded, §8).
- After 4 losses in a row, a "Skip this board" option appears (rewarded). It saves the board as unbeaten (0 stars) and moves on. Skipped boards count toward progress but not toward "biggest board conquered" until they are beaten.

### 3.4 Opponent: Easy / Medium / Hard

The player picks the opponent on the menu ("Choose your opponent") or in Pause. A change applies from the next board: a board in progress keeps the opponent it started with (saved with the run). It is one shared run of boards; the mode only changes the AI. New players start on **Medium**.

| Mode | Skill | What changes (`paramsFor(skill, mode)` in `ai/ai.js`) |
|---|---|---|
| **Easy** | Medium − 0.12 | Makes regular mistakes and often misses your threats: blocks a one-move win only 60–90% of the time, half the threat sense, no forcing-line search. |
| **Medium** | the table in §3.2 | **Always blocks a one-move win**, whatever the skill or loss streak. It sometimes goes on the attack (makes a threat you must answer) instead of only shadowing you. It can be out-planned: forks, open threes, two fronts. |
| **Hard** | Medium + 0.1 (cap 0.92) | Always blocks, always takes a fork, sees 75%+ of your threats, searches its own forcing lines 6+ deep, rarely slips. The 2×2 and 3×3 warm-ups play as Medium (3×3 against fork defence is always a draw, and a draw never moves you on). |

The losses are meant to be honest: the AI loses because the board gets too big to defend, never by walking past an obvious block (tested: `never skips a 1-move block` in `tools/ai/test.mjs`). On boards up to 12×12 the AI no longer gets a bonus for playing next to your last move, which made it mirror you on 6×6.

**Hard reward:** every board won on Hard gives **one bonus star** (once per board; stars unlock piece skins) and a red flame **Hard badge** on that board in the level picker. The menu shows the number of boards won on Hard next to the star count.

[`tools/ai/RESULTS.md`](../tools/ai/RESULTS.md) §3 runs player proxies through every mode.

## 4. How long a level takes

Board size doesn't make a game longer, because five-in-a-row stays local. What sets the length is win length, skill and twists. The simulation in [`tools/ai/RESULTS.md`](../tools/ai/RESULTS.md) §3 plays two "player proxies" (the AI at a fixed skill, *not* real players) through the real level list, with retries and the dynamic difficulty switched on.

| Stretch | Placements in a winning game | One game | Per level incl. retries | Cumulative play time (casual / good proxy) |
|---|---|---|---|---|
| Levels 1–6 (2×2 – 7×7, K 2–4) | 3–12 | 5–40 s | 0.1–0.9 min | about 3 min for all six |
| Levels 7–9 (first five-in-a-row, first boss) | 19–35 | 1.5–3 min | 2–7 min | **17–18 min to conquer 10×10** |
| Five-in-a-row boards, 11×11 and up | median 31–33 (range 18–52) | 1.5–3.5 min | about 2–8 min, bosses at the top | 46–63 min to 20×20 · 90–121 min to 30×30 |
| Wildcard boards (4 in a row) | 18–37 | 1–2 min | 1.4–2.5 min | 138–187 min to 50×50 |
| Whole game | — | — | average 2.1–2.6 tries per level | **about 5.5–6.5 hours to 100×100** |

Before the opponent modes, the "good" proxy won 51% of levels on the first try and the "casual" one 38%. RESULTS.md §3 now runs Easy (casual proxy), Medium (casual and good) and Hard (good and strong); Medium against the good proxy lands in the same range as before, Easy is gentler, and Hard takes 3–5 tries on many boards. No sampled level averages more than 4.3 tries, thanks to the dynamic difficulty. Bosses and the last board of each band are the spikes, at 4–8 min. The first session should run past CrazyGames' 10-minute playtime benchmark: the hook (the board growing) lands within 15 s, five-in-a-row arrives at about minute 3, and the first boss falls at about minute 17.

**Caveat:** the proxies are AIs, not people, and the time assumes 4 s per human move and 1 s of AI animation. The curve is a starting point for tuning with Basic Launch data. Every number above lives in one place (`levels.js`).

What keeps big boards from dragging:
1. **Win length is capped at 5.**
2. **Move cap of 35 each** (both sides). The counter shows only near the end, and hitting it is a draw and free retry.
3. **The camera never makes you hunt:** it auto-frames the action, and threat arrows point off-screen (§5).
4. **Fading Ink and Bombs shorten games** by removing pieces, so stalemate walls can't build up.
5. **Outposts** start big boards in mid-game instead of at an empty sea.
6. **AI thinking time is capped** to a 250–600 ms "thinking" animation, even though the real compute is 1–3 ms.

## 5. Camera and controls

### 5.1 Camera

- **Up to about 12×12, the whole board fits** in 800×450 with no zoom (cells ≥ 32 px). The camera is fixed there.
- **From 13×13 up,** the camera opens at about 44 px cells, centred on the action: the board centre on your first move, otherwise the last moves.
- **Zoom range:** from "whole board" (overview; on 100×100 that's about 4 px cells) up to 96 px cells. **You can't place a piece below 18 px cells.** A tap there zooms in on the tapped spot instead, which prevents mis-taps on huge boards.
- **Auto-follow:** after the AI moves, the camera eases (300 ms) to keep both the last X and the last O in view. It does nothing while you are dragging, and for 2 s after you pan by hand.
- **Threat arrows:** an arrow sits at the screen edge for every off-screen cell where anyone could win next move, or where an open three exists. Red is the AI, blue is your own chances. Tap an arrow to fly there.
- **Minimap** (boards ≥ 21): bottom-left, 96 px, showing pieces as dots and the view rectangle. Tap or drag it to jump. It is hidden at 800×450 unless toggled on.
- **The board-grow moment** (the hook): at the end of a won level, the camera zooms out to the whole board, a new row and column slide in, the size stamp counts up, and then it zooms back to the centre. This takes about 1.5 s and can be skipped with a tap.

### 5.2 Desktop

| Action | Mouse | Keyboard |
|---|---|---|
| Place | Left click (a hover ghost shows where it will land, including the slide path) | Arrow keys move a cell cursor, Enter/Space places |
| Pan | Drag with any button (a drag over 6 px never places) | WASD |
| Zoom | Wheel, centred on the cursor | `+` / `-` |
| Fit whole board / back | — | `F` |
| Jump to the action | — | `C` |
| Undo / Hint (rewarded) | buttons | `Z` / `H` |
| Pause | button | `Esc` / `P` |

### 5.3 Mobile and touch (portrait is not supported: 16:9 landscape down to 800×450)

- **Tap** places. When cells are under 28 px on screen, it's **tap to aim, tap again to place**: the first tap shows a ghost piece and an aim ring, and tapping elsewhere moves the aim.
- **One-finger drag** pans, **pinch** zooms around the pinch centre, and **double-tap** toggles between fit and 44 px.
- Buttons are at least 44 px and sit in the corners, clear of the board: top-left pause, top-right undo and hint, bottom-left minimap, bottom-right zoom-fit.
- Light haptics (`navigator.vibrate(10)`) on place, and longer on a win, where supported. Off in settings.

## 6. Progression, unlocks, cosmetics

- **The main goal is "Biggest board conquered: N×N"**, shown on the title screen and the level-end card. It is the value for a future CrazyGames leaderboard.
- **Stars per board (0–3):** ★ win · ★★ win in at most *par* of your own moves · ★★★ win under par, first try, with no undo or hint. Par is `2K + 2`, so 12 moves for five-in-a-row, with tweaks for twists. There are 297 stars in total. Replaying a board for more stars is allowed from the level select.
- **Level select:** a vertical "tower" of boards, each a mini thumbnail that gets bigger as you go up. The current board pulses.
- **Cosmetics** (all drawn in code, no asset cost):
  - **10 board themes**, one per boss beaten: Paper (default), Slate, Mint, Wood, Night, Candy, Blueprint, Sunset, Ink, Gold (100×100 boss).
  - **6 piece skins**, unlocked by stars: classic (0), chunky (25★), dots (60★), neon (100★), brush (160★), gems (240★).
  - **Victory trails:** the win-line effect, unlocked at 3-star milestones per band (all 10 boards in a band at ★★★).
- **Daily Board 🎲** (unlocked after level 10, for D1 retention): one seeded board a day, size 15–40, with a random twist, shared by everyone. It keeps a streak counter. It is the main reason to come back tomorrow, together with the next twist teaser ("Level 20: something slides in…").
- **After 100×100: Endless.** A 100×100 board with a random twist mix and rising AI skill, counting endless wins. This is post-launch, but the save schema already has room for it.

## 7. Save schema (SDK Data module, version 3)

One key, `ttt-till-ai-loses.save`, holding a JSON string. It is written at the end of every board, on settings changes, and as an in-progress snapshot after each of your moves. The SDK debounces writes. Read it once at boot. If it is missing, start fresh. If `v` is older than current, run `migrations[v]` in order.

```jsonc
{
  "v": 2,
  "best": 37,                 // highest level won (biggest board = best + 1, so 38×38)
  "next": 38,                 // level the Play button opens
  "stars": "3332312103…",     // one char per level (0–3), index = level − 1; "-" = skipped
  "hard": "0010011…",         // one char per level: "1" = won with the opponent on Hard (bonus star + badge)
  "mode": "medium",           // opponent: easy | medium | hard (applies from the next board)
  "lossStreak": 2,            // losses in a row on `next` (dynamic difficulty)
  "run": {                    // board in progress, so a reload resumes it (null when none)
    "level": 38, "gen": 4, "seed": 2, "mode": "medium", "moves": [[1, 612], [2, 613]], "undos": 0, "hints": 0
  },
  "cosmetics": { "theme": "slate", "skin": "classic", "trail": "sparks" }, // unlocks derived from best/stars
  "daily": { "last": "2026-12-12", "streak": 3, "best": 5, "won": true },
  "endless": { "wins": 0 },
  "seenIntros": ["rocks", "slides"], // twist intro cards already shown
  "settings": { "music": 0.6, "sfx": 1, "haptics": true, "threatArrows": true, "myThreats": "auto", "aimConfirm": "auto" },
  // threatArrows: highlight the AI's winning cells; myThreats: your own too ('auto' = boards 1-2 and Easy; true / false once set)
  "stats": { "games": 120, "wins": 80, "draws": 4, "placed": 2400, "bombs": 12, "playMs": 5400000 }
}
```

Around 1–2 KB, well under the 1 MB limit. Unlocks are **derived** from `best` and `stars`, not stored, so they can't get out of sync. `run.moves` replays through `applyMove` with the same `levelConfig(level, seed)`. Moves are stored as click cells, and replay is deterministic.

## 8. Ads (CrazyGames SDK v3, via the template's `src/cg.js`)

| Moment | Ad | Rules |
|---|---|---|
| Boot | none | `loadingStart` → `loadingStop` around the preload. No preroll ad of our own |
| After a board ends in a **win or a draw**, when you press **Next** or **Retry** | **midgame** | Only from level 5 on (no ads in the first few minutes), only if ≥ 3 min since the last ad of any kind, **never after a loss** (the moment a casual player is most likely to close the tab; tester round 1), never mid-board. Call `gameplayStop` before and `gameplayStart` after, with audio muted during the ad |
| **Hint** button | rewarded | Shows the move the AI would make in your place (a strong AI pass on your side) as a glowing ghost for 3 s. The first hint on each of levels 1–10 is free, to teach the button |
| **Undo** button | rewarded | Takes back your last move and the AI's reply. One free undo per board on levels 1–10 |
| **Skip board** (after 4 losses in a row) | rewarded | §3.3 |
| Any rewarded ad error (`adError`: unfilled, adblock, cooldown…) | — | **No reward**, plus a toast saying "No ad available right now". Always pass `adError` (the SDK would otherwise call `adFinished`) |

Extra calls: `happytime()` on boss wins and on a new "biggest board" record, and `gameplayStart`/`Stop` around boards and menus. No banners, since they are disabled in Basic Launch.

### 8.1 End of a round (tester round 1)
- The winning line is a solid band **under** the pieces (green for you, red for the AI, with a dark outline), each winning piece on a disc of board colour so it stays readable.
- A **"You win!" / "AI wins" / "Draw"** banner over the board (kept clear of the line) with "Tap to continue" ("Click…" with a mouse). A tap, Enter or Space opens the result card; otherwise it opens by itself after ~2.4 s (1.6 s on a draw). The HUD's turn line shows the same words. Hover, aim, cursor, hint and threat outlines are cleared.
- The win card lists how stars are earned, with this game's result ticked off: ★ win · ★ in par moves or fewer · ★ also first try with no undo or hint.

### 8.2 Input readiness
- The HUD says "Get ready…" until taps count (board appearing, grow animation, intro card); a tap in that moment is remembered and played as soon as input opens.
- A tap during the AI's turn shakes the turn line and shows "Wait for the AI's move".
- The AI's turn: 160–390 ms pause (by skill) plus a 120 ms drop; the move itself takes < 50 ms even on 100×100. "Tap twice to place" (Auto) applies only to big pannable boards with small cells.

### 8.4 Tester round 2 fixes
- Round-end banner and title labels never sit on the board. On fixed boards the banner goes in the free space above or below the board, and when there is none the board steps back to make room (`Game.bannerSlot`, `fitBoardBetween`). On pannable boards it goes on the side away from the winning line. The title screen fits the board between the logo and "Tap a square".
- A resize while a card is closing no longer brings the old result card back over the next board. Overlay and Game mark themselves `leaving` / `restarting`, and the rebuild skips them.
- Style: Themes and Skins tabs, one at a time. Tiles shrink to fit (never below a finger-sized target), and Done is always on screen. On short landscape screens the title, tabs and Done sit in a column beside the grid.
- Phone sideways (short landscape) with a board of 9×9 or more, or wherever the side panels don't fit: the You/AI panels collapse into a score in the top bar. If the bar is too tight for that score, it goes rather than squeezing the goal line. Pause puts the buttons and opponent on the left and the switches on the right.
- One settings list (`settingsRows` in `ui.js`) for the menu's Settings and Pause: Sound, Music (off and greyed when the site has muted the game), Vibration, the two threat switches and Tap twice. "Show my winning moves" defaults to auto: on for boards 1–2 and on Easy, off otherwise. Switching it yourself makes it a fixed on or off (save v3).

- Opponent changes follow one rule in the menu and in Pause: they apply from the next board you start, and both say so. A board in progress (Continue) keeps the opponent it started with.
- After two draws in a row on a board (Medium or Hard), the draw card offers "Try again on Easy".
- Bomb smoke is a half-second puff, and the scorch on the cell fades within ~1.5 s.
- The winning line is one solid capsule under the pieces, the same shape for both sides (green for you, red for the AI), with no per-cell discs (a 2×2 line read as a "spool").
- The AI's turn ends when its piece has landed (drop or slide, then pop). "Your turn" never shows, and taps never count, while its mark is still moving.

- Layout consistency: tablets in portrait get a two-column Pause. The menu's icon buttons (music, speaker, gear) stay in the top-right corner, in the same order, at every size; on the shortest screens the menu drops the one-line opponent note and tightens its gaps instead. The FREE / AD pills never stick out above the header. The Style button has a palette icon. The win card's star criteria use darker text. The Levels screen shows a bobbing "More boards" cue while there is more below.

### 8.3 Look and settings (tester round 1, polish)
- Sound button: a drawn speaker, with a red cross when muted (by you or by the site). It is never greyed out; when the site has muted the game, a tap says so.
- Menu: a Settings gear (Sound, Music, Vibration, the two threat settings, Tap twice), all as real ON/OFF switches, the same switches as in Pause.
- Cards are cream (matching the paper board), stars are flat.
- Themes differ in board style, not just colour: ruled paper, dotted slate, inset tiles, wood grain, glowing lines, blueprint sub-grid, hand-drawn ink, embossed gold. New theme **Ember**, unlocked by 10 boards won on Hard. New skins **Pixel** (★45) and **Bubble** (★130).
- Style screen: both sections use the same column count (one that divides 12 themes and 8 skins: no orphan rows), lock badges sit in the tile corner in both sections.
- Level picker: rows start at the left edge, the padlock sits under the label, the boss crown and Hard badge poke out of the tile corners, boards far beyond your reach fade.
- HUD: FREE / AD pills on the top-right corner of their button, grey when the button can't be used; touch tablets get a 25% bigger HUD.

## 9. Juice list

**Placing**
- Piece pops in with squash-and-stretch (120 ms, back-out ease) and a soft drop shadow.
- Chip "clack" sound, pitched up one semitone per stone in your longest line through that cell, so building toward five sounds like climbing.
- A small ink splat of particles in the player colour.

**Tension**
- Cells where someone wins next move pulse with a soft outline. This is an assist, on by default, and can be turned off.
- Hovering over the AI's open three shows a faint dotted line.

**AI turn**
- 3-dot "thinking" bubble by the O avatar, 250–600 ms, scaled with skill.
- The O piece arcs in from off-board.

**Winning line**
- A brush stroke sweeps through the K pieces (200 ms), the pieces bounce one after another, and the screen flashes white at 10% opacity.
- Confetti on boards ≥ 10, and a big confetti cannon plus crown drop on bosses.

**Board grows (the hook)**
- Zoom out, a new row and column slide in with a wooden "thunk", the size stamp ticks "12×12 → 13×13", and the camera zooms back in.

**Twists**
- **Rocks:** fall in with dust at board start.
- **Slides:** the piece visibly slides with tick sounds, and arrows shimmer.
- **Bombs:** a 150 ms fuse spark, a boom with screen shake (4 px, 120 ms), enemy pieces fly off as debris, and the cell is scorched.
- **Surge:** a lightning bolt into the cell, and the "+1 placement" badge bounces.
- **Fading Ink:** your oldest piece is drawn at 40% opacity with cracks, so you can see which one fades next, and it dissolves into particles when it goes.
- **Star stones:** a slow shimmer, and they light up in the colour of whoever uses them in a winning line.
- **Wildcard:** the Δ piece wobbles in, and the Wildcard avatar wears a jester grin.

**Results**
- Stars punch in one by one with rising chimes.
- The "biggest board" number rolls up like an odometer.

**Loss**
- A soft, short "aww" jingle, and the AI's winning line glows red.
- The camera eases to show that line before the Retry card.

**Feel**
- 60 fps target with camera inertia on pan and rubber-band at the edges.
- Every button has a 90% press scale and a click sound.
- Music ducks during the win jingle.

## 10. Onboarding: one click to gameplay

- **The title screen is the 2×2 board.** A big empty 2×2 grid sits under the logo with a pulsing hand: "Tap a square". The first tap *is* the first move. No menus and no tutorial pages.
- On 2×2 the AI places one O and you win on your second tap. Confetti and "2×2 conquered!", then the board grows to 3×3 and the logo slides away. **The whole hook is clear within about 15 seconds.**
- Only one line of text per new idea. "Get 3 in a row" appears as a banner on 3×3, "Get 4 in a row" on 5×5, and so on, with the target K always shown as K dots in the top bar.
- Each twist is introduced with **one card**: an icon, one sentence and a looping 2-second mini demo. It appears on the twist's first board and can be closed with a tap, and `seenIntros` stops it repeating. Examples: "Bombs clear enemy pieces next to them." "Arrows slide your piece until it hits something."
- Undo and hint are free on levels 1–10, so players learn the buttons before they cost an ad.
- Returning players: the title screen shows **Continue 38×38** as the one big button. Level select and Daily Board are smaller buttons.

## 11. Name

**Chosen by the user on 2026-12-12: "Tic Tac Toe Till the AI Loses".** It says exactly what you do: keep playing, board after board, until the AI is beaten, all the way to 100×100.

- **Store title:** "Tic Tac Toe Till the AI Loses". The description carries the hook "2×2 → 100×100"; the covers show it as pictures, because CrazyGames allows only the title as text.
- **Web check (2026-12-12):** no game uses this title or the phrases "Tic Tac Toe Till" or "Tic Tac Toe Until".
- **Risk to keep in mind:** CrazyGames already has a game called plain "Tic Tac Toe" (crazygames.com/game/tic-tac-toe), and it doesn't accept names that are easy to confuse. "Till the AI Loses" is what sets this one apart, so it must always be part of the title, never cut down to "Tic Tac Toe". If CrazyGames pushes back anyway, the fallback is "Defeat the AI: Tic Tac Toe 2×2 to 100×100", which puts the unique part first.
- **Short form** (save key, repo name, cover text): `ttt-till-ai-loses`. The repo name is decided when the repo is made.

Names considered earlier: Upgrid, Outrow, Gridrise (too close to GRIDRUSH and Gridle), Hundred Square, Ten Thousand Squares, Grow a Row, Board Ascent, Noughtscape, XO Ascent, plus variants like "Tic Tac Toe Until the AI Falls", "Tic Tac Toe Till the Bot Breaks" and "Outsmart the AI: Growing Tic Tac Toe".

## 12. Cover concept and preview video

### 12.1 Cover (1920×1080, 800×1200, 800×800)

**Final cover (chosen by the user on 2026-12-12): B, polished.** It's in `covers/cover-landscape.png` (1920×1080), `covers/cover-portrait.png` (800×1200) and `covers/cover-square.png` (800×800). Tester vote: B 2 of 4 first picks; points B 9, C 8, A 7.

Polish after the vote (`concept=final` in the Cover scene):
- **Bigger hook:** the "TILL THE AI LOSES" ribbon and its text are 22% bigger. Every tester found it too small on every concept.
- **The growing board is visible:** three testers read B as plain tic tac toe. Now the X and O stand on a faint game board that runs away to a horizon behind the logo, with cells shrinking into the distance, a scatter of faded stones, and a bomb tile and a rock from the game (landscape and portrait; in the square there's no free cell big enough for them). There's still no text but the title.
- **The slash is the game's win capsule:** a solid gold capsule with an ink rim, a lit top edge and a soft glow. Two testers had read the old glowing bar as a lightsaber or a rhythm game.
- **Square re-framed:** the marks are a bit smaller and closer together, so the O and the capsule fit with room to spare. The old one cropped the O at the right edge.

The three concepts the testers voted on stay in `covers/` as `cover-<a|b|c>-<landscape|portrait|square>.png`:

- **A, "the board that grows":** boards of 2×2, 3×3, 5×5, 8×8 and 13×13 step up and out of the frame, with the small ones on top. The 2×2 shows its winning pair. The logo sits top-left (landscape) or top-centre (portrait, square).
- **B, "X vs the AI":** a big blue X on a blue half, facing a red O on a red half, split by a slanted edge. A glowing gold slash crosses out the O. It's the most minimal of the three and reads best at thumbnail size.
- **C, "the AI's last stand":** a huge, nearly full 9×9 board, tilted. The AI's pieces at both ends of a row of four X's failed to stop it, because the fifth cell is open, glowing gold, with a ghost X waiting.

**CrazyGames rules followed:**
- The only text is the title, "TIC TAC TOE" over the "TILL THE AI LOSES" ribbon: no "2×2 → 100×100" pill, no "Play".
- No border, icons or logos.
- Every pixel is drawn as vectors at full size, so nothing is upscaled or blurry.
- Each cover is a key visual, not a screenshot.
- All nine were checked at about 300 px wide: the title and the main shape still read.

**How they're made:**
- The dev-only Cover scene (`src/scenes/Cover.js`) draws the game's own Classic pieces, Paper palette and Fredoka logo.
- To regenerate one, open `/?capture=cover&concept=a&w=1920&h=1080&name=cover-a-landscape` on the dev server. The scene renders at exactly w×h, and the dev server saves the PNG to `covers/` (the `cover-capture` plugin in `vite.config.js`).
- None of this is in `npm run build`: the scene is behind `import.meta.env.DEV` and the plugin only runs on the dev server.
- No AI art was used, and no CraftPix art.

### 12.2 Preview videos (18 s, silent, 1920×1080 and 1080×1620)

`videos/preview-landscape.mp4` and `videos/preview-portrait.mp4`. Both are played through the real Game, HUD and overlay scenes, at normal speed, with no text added.

| # | Time | Shot |
|---|---|---|
| 0 | 0.0–0.7 s | The final cover (re-rendered at the video's size) as the first frames |
| 1 | 0.7–3.6 s | 2×2: X, O, X, the green win line, confetti, "You win!" |
| 2 | 3.6–7.5 s | The board grows to 3×3 (the new row and column flash green); X wins on the diagonal |
| 3 | 7.5–11.0 s | 5×5 with bombs: an O blocks X's row; X lands on the bomb next to it, the blast clears the O, and X finishes the four |
| 4 | 11.0–15.0 s | A 10×10 boss board: X makes an open four, the AI blocks one end, X wins at the other; boss confetti, then the "10×10 conquered!" card |
| 5 | 15.0–18.4 s | A 39×39 Minefield board in the Night theme with the Neon skin: one exchange in the middle fight, then the camera pulls back to show the whole board and the play all over it |

**How they're made:**
- The dev-only director (`src/capture/Director.js`) loads with `/?capture=video&concept=final&w=1920&h=1080&set=landscape` (and `w=1080&h=1620&set=portrait`).
- It puts the game loop to sleep and steps the game itself at exactly 30 fps, so tab throttling doesn't matter. Each frame is saved by the dev server as `videos/frames/<set>/f00000.png` (gitignored).
- `sh tools/video/encode.sh` encodes the frames: H.264, yuv420p, CRF 18, no audio track, faststart.
- The cuts jump straight into set-up positions (a saved run, replayed). The director computes them for each board and checks them with the game's own rules: the bomb, the open four and the late board. In the scripted parts the AI's replies are queued, with its usual thinking pause.
- The director plays with a throwaway copy of the save (`freezeSave`), with sound off. The HUD is scaled to its size on the game's usual 720-px short side.
- `&only=0,5` re-records single shots while working on one.
- The cover is a URL parameter (`concept=`). When only the cover changes, re-render it at the video size (`/?capture=cover&concept=final&w=1920&h=1080&name=...`), copy it over frames `f00000`–`f00020` of each set, and run `encode.sh` again. There's no need to re-record the reel; the videos were re-cut this way for the final cover.
- None of this is in `npm run build`.

## 13. Open questions (for the user)

1. ~~Name~~: decided, **Tic Tac Toe Till the AI Loses** (§11).
2. **4×4 uses 3-in-a-row** instead of the brief's 4. OK?
3. **Move cap of 35 each, then a draw:** fine, or would you rather have a tiebreak (longest unblocked line wins) so big boards never end in a draw?
4. **Wildcard boards play 4 in a row,** because 5 turned almost every simulated game into a stalemate. OK?
5. ~~Twist order~~: changed after tester round 1. Rocks (board 3) and Bombs (board 4) arrive inside the first band; then Slides → Boulders → Bombs → Wildcard → Surge → Fading Ink → Star Stones → Remix → Grand.
6. **Daily Board:** include it at launch (recommended for D1 retention) or after Basic Launch data?
7. **Music:** one track (314 KB) or two (+1.2 MB)?
8. **Asset downloads:** approve the list in [ASSETS.md](ASSETS.md). The Kenney zips need a click in the browser pane, since they only have signed links.

## Appendix: files in this folder

- `DESIGN.md`: this document
- `ASSETS.md`: proposed downloads with licences and sizes
- `ai/`: rules + AI + level generator (ES modules, no dependencies), `test.mjs`, `matches.mjs`, `RESULTS.md`, `LEVELS.md`
