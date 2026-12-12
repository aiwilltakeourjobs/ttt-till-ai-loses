# Tic Tac Toe Till the AI Loses: AI + rules (engine-independent)

Plain ES modules, no dependencies. The Phaser game imports `index.js`. Node 18+ runs the tests.

```bash
node test.mjs          # rules, wins/blocks, perfect play, timing (~4 s) -> output saved in TEST-OUTPUT.txt
node matches.mjs       # AI vs random, round robins, level simulation -> RESULTS.md (~30 s)
node print-levels.mjs  # the 99-level table -> LEVELS.md
```

| File | What it is |
|---|---|
| `board.js` | Board state (`Int8Array` cells and `Uint8Array` tiles), `applyMove`/`undoMove` with all twist rules, `checkWinAt`, `winningLine`, `resolveLanding`, `rng32` |
| `ai.js` | `chooseMove(board, rules, me, opts)`, `paramsFor(skill, mode)`, `MODES`, `DIFFICULTY` presets |
| `levels.js` | `levelConfig(level, seed)` → size, win length, first mover, twists, AI skill, move cap, prebuilt board. Also `skillFor(level, mode, losses)`, `aiModeFor()`, `ddaSkill()` |
| `match.js` | `playGame()`: the reference turn loop (surge extra placements, wildcard turn order, move cap) |

## Using it from the game

```js
import { levelConfig, applyMove, chooseMove, winningLine, skillFor, aiModeFor, PLAYER, AI } from './ai/index.js';

const cfg = levelConfig(level);           // cfg.board is fresh each call
const board = cfg.board, rules = cfg.rules;
// player clicks cell i:
const u = applyMove(board, PLAYER, i, rules);   // null = occupied
// u.land = where it came to rest (slides), u.removed = [cell, owner, orderPos, ...] (bombs / fading),
// u.extra = surge tile -> same player places again, u.won -> winningLine(board, u.land, PLAYER, rules.winLength)
// mode = the player's opponent choice: 'easy' | 'medium' | 'hard' (Medium and Hard never skip a one-move block)
const m = chooseMove(board, rules, AI, { skill: skillFor(level, mode, lossesInARow), mode: aiModeFor(level, mode), movesLeft: 1 });
// m.index, m.x, m.y, m.reason ('win' | 'block' | 'fork' | 'vcf' | 'defend' | 'press' | 'score' | 'solved' | ...)
```

Hint button (rewarded): `chooseMove(board, rules, PLAYER, { skill: 0.95 })` gives the move to highlight.

## Rules the module implements

- **Win:** K in a row in any of the 4 directions. Star stones count for every player. A win is checked right after landing, before bombs or Fading Ink remove anything.
- **Rocks:** nobody can use them, and they block lines.
- **Slides:** a piece that lands on an arrow keeps moving that way while the next cell is free.
- **Bombs:** landing on one removes every *enemy* piece in the 8 cells around it. The bomb is then used up.
- **Surge tile:** landing on one gives the same player one extra placement straight away. The tile is then used up.
- **Fading Ink (`rules.decay = N`):** when you have more than N pieces, your oldest one disappears.
- **Wildcard:** `rules.players = [first, second, 3]`, played at 4 in a row. Player 3 is `chooseMove(..., { skill: 0.3, style: 'selfish' })`: it builds its own lines and seldom blocks. If it wins, you lose.

## How the AI decides (in order)

1. Win now.
2. If it has two placements this turn (a surge), make a four, then finish it.
3. Block the next opponent's immediate win. The chance depends on skill: 70% at 0.1, 100% from 0.3 up.
4. Make a double threat (two winning cells at once), depending on skill.
5. VCF: a forcing win through a chain of fours. Search depth 3, 6 or 10, from skill 0.55 up.
6. Defend against the opponent's double threats, open threes and surge threats, and from skill 0.75 also against forcing wins.
7. Otherwise make the best "quiet" move, using window scores for attack and defence. Low skill picks from the top M instead of the best.

It only scores empty cells within 2 of a stone. On a 100×100 board a move takes about 1–3 ms, and the hard limit is `timeBudgetMs`, 35 ms by default. Skill 1.0 (`'perfect'`) solves the position exactly once 16 or fewer cells are empty, so it never loses 3×3 and always wins 4×4 / 3-in-a-row going first (the tests check every opponent line).
