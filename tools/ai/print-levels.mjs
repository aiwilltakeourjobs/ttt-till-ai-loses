// node print-levels.mjs  -> markdown table of all 99 levels, straight from levels.js
import { levelConfig, ROCK, STAR, T_BOMB, T_SURGE, T_DOWN } from '../../src/ai/index.js';
console.log('| lvl | board | K | first | twists | AI skill | rocks | slides | bombs | surge | stars | outposts | fade cap | move cap |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (let L = 1; L <= 99; L++) {
  const c = levelConfig(L);
  const b = c.board;
  let rocks = 0, slides = 0, bombs = 0, surge = 0, stars = 0, out = 0;
  for (let i = 0; i < b.cells.length; i++) {
    const v = b.cells[i], t = b.tiles[i];
    if (v === ROCK) rocks++; if (v === STAR) stars++; if (v === 1) out++;
    if (t === T_BOMB) bombs++; if (t === T_SURGE) surge++; if (t >= T_DOWN) slides++;
  }
  const tw = c.twists.filter((t) => t !== 'scatter').join(' + ') || (c.twists.includes('scatter') ? '' : '-');
  console.log(`| ${L}${c.boss ? ' 👑' : c.intro ? ' ✨' : ''} | ${c.size}×${c.size} | ${c.winLength} | ${c.first === 1 ? 'you' : 'AI'} | ${tw || '-'} | ${c.aiSkill} | ${rocks} | ${slides} | ${bombs} | ${surge} | ${stars} | ${out} | ${c.rules.decay || '-'} | ${c.moveCap || 'fill'} |`);
}
