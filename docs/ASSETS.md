# Tic Tac Toe Till the AI Loses: asset plan (nothing downloaded yet)

**Look:** a clean, modern board game. It uses flat colours, soft drop shadows and rounded shapes, on a warm paper-white board with a darker table around it. It should read well at a 40 px cell and still look tidy zoomed right out on a 100×100 board.

**The rule that keeps it light:** everything that scales with the board is **drawn in code** and baked to textures at boot. That covers the grid, the X/O/Δ pieces, rocks, slide arrows, bomb, surge and star tiles, the theme colours and the piece skins. It stays sharp at every zoom level, it costs 0 KB, and recolouring it for themes and skins is free. Downloaded assets cover only what code can't do nicely: UI chrome, icons, particles, sound, music and fonts.

Licences were checked on 2026-12-12 by reading each page. Every Kenney page shows "CC0 License", linked to creativecommons.org/publicdomain/zero/1.0/. Kenney's support page says the assets are public domain (CC0), commercial use is fine, and attribution is not required. Google Fonts are under the SIL Open Font License (OFL), and each repo folder has an `OFL.txt`. The two OpenGameArt tracks are marked "CC0" on their pages. Every item still goes into `CREDITS.md`, with its source and licence, when it is added to the game repo.

**Budget:** under 3 MB shipped. Only the files the game uses get copied into the repo, never whole packs. Audio is converted to `.ogg` plus `.m4a`, and fonts are subset to Latin.

## Files that need your approval

> **Kenney packs have no fixed download link.** Each page's Download button asks kenney.nl for a fresh signed URL, so the zip size isn't shown anywhere before the download starts. Every Kenney size below is **unknown until download**. For each Kenney pack, the plan is: open the page in the browser pane, click Download, and you see the size before it saves. I'll unzip it into its own empty folder outside the repo and copy in only the files listed under "Use".

| # | File | Source (page) | Licence | Size | Use in the game |
|---|---|---|---|---|---|
| 1 | Kenney **UI Pack** v2.0 (Jun 2024) zip, 430 assets | https://kenney.nl/assets/ui-pack | CC0 | unknown until download | Buttons, panels, sliders and checkboxes for the menus, the level-end card and settings, recoloured to the theme. About 15 PNGs used |
| 2 | Kenney **Board Game Icons** v1.1 (Jul 2024) zip, 250 assets | https://kenney.nl/assets/board-game-icons | CC0 | unknown until download | Undo, hint, crown (boss), star rating, hourglass (move cap), dice (daily board), and twist icons on intro cards. About 20 PNGs used |
| 3 | Kenney **Game Icons** zip, 105 assets | https://kenney.nl/assets/game-icons | CC0 | unknown until download | Settings, sound on/off, music on/off, pause, home, zoom-in/out, fullscreen. About 10 PNGs used |
| 4 | Kenney **Particle Pack** zip, 80 assets | https://kenney.nl/assets/particle-pack | CC0 | unknown until download | Sparks (win line), smoke and flame (bombs), star twinkle (star stones, 3-star result), light circle (surge). About 6 PNGs used, tinted in code |
| 5 | Kenney **Casino Audio** v1.1 (Jul 2024) zip, 50 assets | https://kenney.nl/assets/casino-audio | CC0 | unknown until download | Chip "clack" sounds as the piece-placing sound: 3–4 variants, pitched by line length. About 6 files used |
| 6 | Kenney **Interface Sounds** zip, 100 assets | https://kenney.nl/assets/interface-sounds | CC0 | unknown until download | Button clicks, toggles, hover ticks, the slide "tick-tick", error buzz. About 8 files used |
| 7 | Kenney **Impact Sounds** zip, 130 assets | https://kenney.nl/assets/impact-sounds | CC0 | unknown until download | Bomb thump, rock knock, board-grow "thunk". About 4 files used |
| 8 | Kenney **Music Jingles** zip, 85 assets | https://kenney.nl/assets/music-jingles | CC0 | unknown until download | Win, lose, draw and boss-win stingers, plus the new-twist fanfare. About 5 files used |
| 9 | **Calm Loop** by wipics (`Relaxing_0.mp3`) | https://opengameart.org/content/calm-loop | CC0 | **314,222 bytes** (HEAD request) | Menu and early-board music (soft, loops) |
| 10 | **Bossa Nova** by Joth (`8bit Bossa.mp3`) | https://opengameart.org/content/bossa-nova | CC0 | **1,196,325 bytes** (HEAD request) | Optional second track for big boards (129 bpm, relaxed). Skip it if we want a smaller build |
| 11 | **Fredoka** `Fredoka[wdth,wght].ttf` | https://github.com/google/fonts/tree/main/ofl/fredoka (specimen https://fonts.google.com/specimen/Fredoka) | OFL | **159,184 bytes** (GitHub API; HEAD matched) | Display font: title, board size stamp ("37×37"), buttons. Weights 600–700 |
| 12 | **Nunito** `Nunito[wght].ttf` | https://github.com/google/fonts/tree/main/ofl/nunito | OFL | **276,932 bytes** (GitHub API) | Body and UI text: intro cards, settings, tooltips. Subset to Latin before shipping |

Direct URLs for items 9–12 (fetched only after approval):
- `https://opengameart.org/sites/default/files/Relaxing_0.mp3`
- `https://opengameart.org/sites/default/files/8bit%20Bossa.mp3`
- `https://raw.githubusercontent.com/google/fonts/main/ofl/fredoka/Fredoka%5Bwdth%2Cwght%5D.ttf` (+ `OFL.txt` from the same folder, 4,388 bytes)
- `https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/Nunito%5Bwght%5D.ttf` (+ `OFL.txt`)

**Minimum set if you want fewer downloads:** 1, 2, 5, 6, 8, 9 and 11. That covers UI, icons, place and click sounds, stingers, one music loop and one font. Particles can be drawn in code, and Nunito can be dropped by using Fredoka for everything.

## Alternatives considered (not proposed)

- **Kenney Boardgame Pack** (https://kenney.nl/assets/boardgame-pack, CC0, 490 assets, last updated 2014). It has chips, pawns and dice, but the 2014 style is glossier than our flat look. It also can't give us X/O shapes, and code-drawn pieces scale better. Keep it in mind for a "chips" piece skin later.
- **Baloo 2** (OFL, 683 KB because of Devanagari) is too heavy. **Lilita One** (OFL, 28 KB, one weight) is a fine fallback display font, but its Reserved Font Name means a subset copy must not be called "Lilita". **Rubik** (OFL, 360 KB) is clean but less friendly.
- Kenney has **no CC0 background-music pack** (only jingles), so the music comes from OpenGameArt. Other CC0 calm loops turned up but were not checked one by one: "JRPG Pack 4 Calm", "JRPG Piano" and "Happy Lullaby".
- Kenney **UI Audio** and **Digital Audio** are alternatives to Interface Sounds. Their pages were not opened.

## Drawn in code (no download)

| Element | How |
|---|---|
| Grid | One repeated cell texture per theme (TileSprite). Darker lines every 5 cells on boards ≥ 21 to help counting |
| X, O, Δ pieces | Rounded strokes drawn with Phaser Graphics and baked to 128 px textures. 6 skins: classic, chunky, neon outline, brush (jittered stroke), dots, gems (faceted fill) |
| Rocks | Rounded grey blobs with 3 random shapes and a soft shadow |
| Slide arrows | Chevron tile, animated shimmer along the strip |
| Bomb / surge / star tiles | Simple icon shapes (a circle with a fuse, a lightning bolt, a 5-point star) plus a glow |
| Themes | Colour palettes only: Paper, Slate, Mint, Wood, Night, Candy, Blueprint, Sunset, Ink, Gold |
| Confetti, ink splats, screen flash | Phaser particles using a 4 px white square texture |
