// UI helpers: text, Kenney 9-slice buttons, round icon buttons, panels.
import { FONT } from './config.js';
import { sfx } from './sound.js';

export function text(scene, x, y, str, size = 28, color = '#ffffff', style = {}) {
  return scene.add
    .text(x, y, str, { fontFamily: FONT, fontSize: `${size}px`, color, align: 'center', fontStyle: '600', ...style })
    .setOrigin(0.5);
}

function pressable(scene, hit, c, onClick, getEnabled) {
  hit.setInteractive({ useHandCursor: true });
  hit.on('pointerover', () => getEnabled() && c.setScale(c.baseScale * 1.05));
  hit.on('pointerout', () => c.setScale(c.baseScale));
  hit.on('pointerdown', () => getEnabled() && c.setScale(c.baseScale * 0.92));
  hit.on('pointerup', () => {
    c.setScale(c.baseScale);
    if (!getEnabled()) return;
    sfx(scene, 'click', { volume: 0.5 });
    onClick();
  });
}

/**
 * A Kenney 9-slice button. color: blue | green | yellow | red | grey.
 * Returns a Container with setEnabled(bool) and setLabel(str).
 */
export function button(scene, x, y, label, onClick, { width = 320, height = 72, color = 'green', size = 30, icon = null, textColor } = {}) {
  const bg = scene.add.nineslice(0, 0, `btn_${color}`, undefined, width, height, 14, 14, 14, 18);
  const tc = textColor ?? (color === 'yellow' || color === 'grey' ? '#3a3f55' : '#ffffff');
  const t = text(scene, icon ? 22 : 0, -3, label, size, tc, { fontStyle: '700' });
  const parts = [bg, t];
  if (icon) {
    const ic = scene.add.image(-t.width / 2 - 4, -3, icon).setDisplaySize(size * 1.1, size * 1.1);
    if (tc !== '#ffffff') ic.setTint(0x3a3f55);
    parts.push(ic);
  }
  const c = scene.add.container(x, y, parts);
  c.baseScale = 1;
  c.setSize(width, height);
  let enabled = true;
  pressable(scene, bg, c, onClick, () => enabled);
  c.setEnabled = (v) => {
    enabled = v;
    c.setAlpha(v ? 1 : 0.5);
    return c;
  };
  c.setLabel = (s) => (t.setText(s), c);
  c.label = t;
  return c;
}

/** Round icon button (Kenney round button + white icon). */
export function iconButton(scene, x, y, icon, onClick, { size = 56, color = 'grey', iconTint } = {}) {
  const bg = scene.add.image(0, 0, `round_${color}`).setDisplaySize(size, size);
  const ic = scene.add.image(0, -2, icon).setDisplaySize(size * 0.56, size * 0.56);
  ic.setTint(iconTint ?? (color === 'grey' || color === 'yellow' ? 0x3a3f55 : 0xffffff));
  const c = scene.add.container(x, y, [bg, ic]);
  c.baseScale = 1;
  let enabled = true;
  pressable(scene, bg, c, onClick, () => enabled);
  c.setEnabled = (v) => {
    enabled = v;
    c.setAlpha(v ? 1 : 0.45);
    return c;
  };
  c.setIcon = (k) => (ic.setTexture(k), c);
  c.icon = ic;
  c.bg = bg;
  return c;
}

/** A soft white card with a drop shadow. */
export function panel(scene, x, y, w, h, color = 0xffffff, alpha = 1) {
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.22);
  g.fillRoundedRect(x - w / 2 + 4, y - h / 2 + 8, w, h, 26);
  g.fillStyle(color, alpha);
  g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 26);
  return g;
}

/** Full-screen dim layer that swallows input. */
export function blocker(scene, alpha = 0.55) {
  const { width, height } = scene.scale;
  return scene.add.rectangle(0, 0, width, height, 0x070a14, alpha).setOrigin(0).setInteractive();
}

/** Stars row (0-3 filled). */
export function starsRow(scene, x, y, n, size = 44, gap = 8) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const s = scene.add.image(x + (i - 1) * (size + gap), y, i < n ? 'ui_star' : 'ui_star_empty').setDisplaySize(size, size * 0.94);
    out.push(s);
  }
  return out;
}
