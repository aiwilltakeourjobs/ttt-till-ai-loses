// UI helpers: text, Kenney 9-slice buttons, round icon buttons, panels.
import { FONT } from './config.js';
import { sfx, isMuted, isSiteMuted, toggleSound, toggleMusic, musicOn } from './sound.js';
import { getSave, persist, myThreatsOn } from './save.js';
import { tap, font } from './layout.js';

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
    if (!getEnabled() || scene.dragScroll) return; // that was a scroll, not a tap
    sfx(scene, 'click', { volume: 0.5 });
    onClick();
  });
}

/**
 * A Kenney 9-slice button. color: blue | green | yellow | red | grey.
 * Returns a Container with setEnabled(bool) and setLabel(str).
 */
export function button(scene, x, y, label, onClick, { width = 320, height = 72, color = 'green', size = 30, icon = null, textColor } = {}) {
  // never smaller than a fingertip (46 CSS px) or a readable label (17 CSS px) on this screen
  height = tap(height);
  size = font(size, 17);
  const tc = textColor ?? (color === 'yellow' || color === 'grey' ? '#3a3f55' : '#ffffff');
  const t = text(scene, 0, -3, label, size, tc, { fontStyle: '700' });
  const iconW = icon ? size * 1.1 + 10 : 0;
  width = Math.max(width, Math.round(t.width + iconW + size * 1.4));
  if (icon) t.x = iconW / 2;
  const bg = scene.add.nineslice(0, 0, `btn_${color}`, undefined, width, height, 14, 14, 14, 18);
  const parts = [bg, t];
  if (icon) {
    const ic = scene.add.image(t.x - t.width / 2 - size * 0.55 - 10, -3, icon).setDisplaySize(size * 1.1, size * 1.1);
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
  c.setSize(size, size);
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

/** Full-screen dim layer that swallows input. It stays put when a tall card scrolls. */
export function blocker(scene, alpha = 0.55) {
  const { width, height } = scene.scale;
  return scene.add.rectangle(0, 0, width, height, 0x070a14, alpha).setOrigin(0).setInteractive().setScrollFactor(0);
}

/**
 * Let the scene's camera scroll vertically over `contentH` game px (drag or wheel). While a drag
 * is under way scene.dragScroll is true, and buttons ignore the release (see pressable).
 */
export function enableScroll(scene, contentH) {
  const { width: W, height: H } = scene.scale;
  const cam = scene.cameras.main;
  const max = Math.max(0, contentH - H);
  cam.setBounds(0, 0, W, H + max);
  scene.dragScroll = false;
  let start = null;
  const clamp = (v) => Math.max(0, Math.min(max, v));
  scene.input.on('pointerdown', (p) => { start = { y: p.y, sy: cam.scrollY }; scene.dragScroll = false; });
  scene.input.on('pointermove', (p) => {
    if (!start || !p.isDown) return;
    if (Math.abs(p.y - start.y) > 10) scene.dragScroll = true;
    if (scene.dragScroll) cam.scrollY = clamp(start.sy - (p.y - start.y));
  });
  scene.input.on('pointerup', () => { start = null; });
  scene.input.on('wheel', (_p, _o, _dx, dy) => { cam.scrollY = clamp(cam.scrollY + dy); });
  return max;
}

/** Cream card colour: matches the paper board instead of a stark white. */
export const CARD = 0xfbf6ea;

/** Stars row (0-3 filled), flat stars to match the board style. */
export function starsRow(scene, x, y, n, size = 44, gap = 8) {
  const out = [];
  for (let i = 0; i < 3; i++) {
    const s = scene.add.image(x + (i - 1) * (size + gap), y, i < n ? 'flatstar' : 'flatstar_empty').setDisplaySize(size, size);
    out.push(s);
  }
  return out;
}

// ------------------------------------------------------------ flow layout
// Popups are built from measured pieces instead of fixed coordinates, so they work on any
// screen: vstack() puts rows under each other, card() wraps them in a panel, centres it and
// only scales it down if it still does not fit.

const sizeOf = (o) => ({ w: o.displayWidth ?? o.width ?? 0, h: o.displayHeight ?? o.height ?? 0 });

/**
 * rows: game objects (centred origin) or arrays of them (laid side by side). A number is a
 * spacer of that height. Returns a Container centred on (0,0) with width/height set.
 */
export function vstack(scene, rows, { gap = 16, hgap = 16 } = {}) {
  const c = scene.add.container(0, 0);
  const measured = rows.map((r) => {
    if (typeof r === 'number') return { spacer: r, w: 0, h: r };
    const items = Array.isArray(r) ? r.filter(Boolean) : [r];
    const sz = items.map(sizeOf);
    return { items, sz, w: sz.reduce((a, b) => a + b.w, 0) + hgap * (items.length - 1), h: Math.max(...sz.map((q) => q.h)) };
  });
  const parts = measured.filter((m) => !m.spacer || m.h);
  const H = parts.reduce((a, m) => a + m.h, 0) + gap * Math.max(0, parts.length - 1);
  const W = Math.max(0, ...measured.map((m) => m.w));
  let y = -H / 2;
  for (const m of parts) {
    if (!m.spacer) {
      let x = -m.w / 2;
      m.items.forEach((o, i) => {
        o.setPosition(x + m.sz[i].w / 2, y + m.h / 2);
        x += m.sz[i].w + hgap;
        c.add(o);
      });
    }
    y += m.h + gap;
  }
  c.setSize(W, H);
  return c;
}

/** Lay several vstacks side by side (columns), centred. */
export function hstack(scene, cols, gap = 40, { top = false } = {}) {
  const c = scene.add.container(0, 0);
  const W = cols.reduce((a, k) => a + k.width, 0) + gap * (cols.length - 1);
  const H = Math.max(...cols.map((k) => k.height));
  let x = -W / 2;
  for (const k of cols) {
    // top: columns share a top edge (sections side by side); default: centred vertically
    k.setPosition(x + k.width / 2, top ? -H / 2 + k.height / 2 : 0);
    c.add(k);
    x += k.width + gap;
  }
  c.setSize(W, H);
  return c;
}

/**
 * A white card around `content`, centred in the scene. Scales down only if it still does
 * not fit (margin in game px). Returns the wrapper container.
 */
export function card(scene, content, { pad = 36, minW = 0, margin = 16, color = CARD, fit = true, scroll = false } = {}) {
  const { width: SW, height: SH } = scene.scale;
  const w = Math.max(minW, content.width + 2 * pad), h = content.height + 2 * pad;
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.22);
  g.fillRoundedRect(-w / 2 + 4, -h / 2 + 8, w, h, 26);
  g.fillStyle(color, 1);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 26);
  const wrap = scene.add.container(SW / 2, SH / 2, [g, content]);
  wrap.setSize(w, h);
  // scroll: a card taller than the screen keeps full size and scrolls instead of shrinking
  const tall = scroll && h > SH - 2 * margin;
  const s = Math.min(1, (SW - 2 * margin) / w, fit && !tall ? (SH - 2 * margin) / h : 1);
  wrap.setScale(s);
  wrap.cardScale = s;
  if (tall) {
    wrap.y = margin + (h * s) / 2;
    enableScroll(scene, h * s + 2 * margin);
  }
  return wrap;
}

// ------------------------------------------------------------ opponent picker

export const MODE_INFO = {
  easy: { name: 'Easy', line: 'Makes mistakes and often misses your threats.', color: 0x23a26d },
  medium: { name: 'Medium', line: 'Always blocks a winning move, but you can out-plan it.', color: 0x2f80ed },
  hard: { name: 'Hard', line: 'Rarely misses anything. Wins give a bonus star.', color: 0xe2434b },
};

/**
 * Easy / Medium / Hard as one segmented control, with a line under it that explains the choice.
 * dark: drawn on the dark menu background (else on a white card). onPick(mode) after a change.
 */
export function modePicker(scene, w, get, onPick, { dark = false } = {}) {
  const h = tap(52), fs = font(22, 15.5);
  const keys = Object.keys(MODE_INFO);
  const line = text(scene, 0, 0, '', font(19, 14), dark ? '#d5dcea' : '#4a5068', { wordWrap: { width: w } }).setOrigin(0.5, 0);
  // fixed height (the longest explanation), so the control never changes size when you switch
  let lineH = 0;
  for (const k of keys) lineH = Math.max(lineH, line.setText(MODE_INFO[k].line).height);
  const H = h + 8 + lineH, top = -H / 2, by = top + h / 2;
  const c = scene.add.container(0, 0);
  const segW = w / 3;
  const bg = scene.add.graphics();
  bg.fillStyle(dark ? 0x0b1020 : 0xece5d6, dark ? 0.55 : 1);
  bg.fillRoundedRect(-w / 2, by - h / 2, w, h, h / 2);
  const sel = scene.add.graphics();
  c.add([bg, sel]);
  const labels = {};
  keys.forEach((k, i) => {
    const x = -w / 2 + segW * (i + 0.5);
    const t = text(scene, x, by, MODE_INFO[k].name, fs, '#ffffff', { fontStyle: '700' });
    if (t.width > segW - 10) t.setScale((segW - 10) / t.width);
    labels[k] = t;
    const hit = scene.add.rectangle(x, by, segW, h, 0x000000, 0).setInteractive({ useHandCursor: true });
    hit.on('pointerup', () => {
      if (get() === k || scene.dragScroll) return;
      sfx(scene, 'click', { volume: 0.5 });
      onPick(k);
      sync();
    });
    c.add([t, hit]);
  });
  line.y = top + h + 8;
  c.add(line);
  const sync = () => {
    const m = get(), i = keys.indexOf(m);
    sel.clear();
    sel.fillStyle(MODE_INFO[m].color, 1);
    sel.fillRoundedRect(-w / 2 + segW * i + 3, by - h / 2 + 3, segW - 6, h - 6, (h - 6) / 2);
    for (const k of keys) labels[k].setColor(k === m ? '#ffffff' : dark ? '#c9d2e3' : '#4a5068');
    line.setText(MODE_INFO[m].line);
  };
  sync();
  c.setSize(w, H);
  c.sync = sync;
  return c;
}

/** A small flame badge: this board was won with the opponent on Hard. */
export function hardBadge(scene, x, y, size) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  g.fillStyle(0xe2434b, 1);
  g.fillCircle(0, 0, size / 2);
  g.lineStyle(Math.max(1.5, size * 0.07), 0xffffff, 1);
  g.strokeCircle(0, 0, size / 2);
  // flame: an outer drop and an inner one
  const s = size / 2;
  const drop = (k, col) => {
    g.fillStyle(col, 1);
    g.beginPath();
    g.moveTo(0, -0.62 * s * k);
    g.lineTo(0.38 * s * k, 0.05 * s * k);
    g.lineTo(0.3 * s * k, 0.38 * s * k);
    g.lineTo(0, 0.52 * s * k);
    g.lineTo(-0.3 * s * k, 0.38 * s * k);
    g.lineTo(-0.38 * s * k, 0.05 * s * k);
    g.closePath();
    g.fillPath();
  };
  drop(1, 0xffffff);
  g.fillStyle(0xffd23f, 1);
  g.fillCircle(0, 0.22 * s, 0.2 * s);
  c.add(g);
  c.setSize(size, size);
  return c;
}

// ------------------------------------------------------------ switches, sound

/**
 * A settings row: label on the left, an on/off switch on the right; the whole row is the tap
 * target. enabled() false: drawn faded and not tappable. Returns a Container (w x tap height).
 */
export function switchRow(scene, label, get, flip, enabled, w, { dark = false } = {}) {
  const sh = tap(30, 26), sw = Math.round(sh * 2.3);
  // a long label wraps onto a second line instead of shrinking below a readable size
  const t = text(scene, -w / 2, 0, label, font(22, 15), dark ? '#ffffff' : '#2d3142', { wordWrap: { width: w - sw - 16 }, align: 'left' }).setOrigin(0, 0.5);
  const h = Math.max(tap(46), Math.ceil(t.height + 8));
  const sx = w / 2 - sw / 2;
  const g = scene.add.graphics();
  const word = text(scene, 0, 0, '', font(14, 14), '#ffffff', { fontStyle: '700' });
  const sync = () => {
    const on = get();
    g.clear();
    g.fillStyle(on ? 0x23a26d : 0xb9b2a3, 1);
    g.fillRoundedRect(sx - sw / 2, -sh / 2, sw, sh, sh / 2);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(on ? sx + sw / 2 - sh / 2 : sx - sw / 2 + sh / 2, 0, sh / 2 - 3);
    // the word sits in the free half, centred between the track's end and the knob
    word.setText(on ? 'ON' : 'OFF').setColor(on ? '#ffffff' : '#4a4436').setPosition(on ? sx - sh / 2 : sx + sh / 2, 0);
  };
  sync();
  const c = scene.add.container(0, 0, [t, g, word]);
  c.setSize(w, h);
  if (!enabled()) {
    c.setAlpha(0.45);
    return c;
  }
  const hit = scene.add.rectangle(0, 0, w, h, 0x000000, 0).setInteractive({ useHandCursor: true });
  hit.on('pointerup', () => {
    if (scene.dragScroll) return;
    flip();
    sync();
    sfx(scene, 'click', { volume: 0.5 });
  });
  c.add(hit);
  c.sync = sync;
  return c;
}

/**
 * The sound button: a clear speaker, with a cross when muted (by you or by the site). Never
 * greyed out: when the site has muted the game, a tap says so instead (onSiteMuted).
 */
export function soundButton(scene, x, y, size, onSiteMuted) {
  const b = iconButton(scene, x, y, isMuted() ? 'i_spkOff' : 'i_spkOn', () => {
    if (isSiteMuted()) onSiteMuted?.();
    else toggleSound();
    b.sync();
  }, { size });
  b.sync = () => {
    const off = isMuted();
    b.setIcon(off ? 'i_spkOff' : 'i_spkOn');
    b.icon.setTint(off ? 0xd64545 : 0x3a3f55);
  };
  b.sync();
  return b;
}

/**
 * The settings switches, one list for the menu's Settings panel and Pause.
 * ctx: { level, mode } for "Show my winning moves" (its auto default depends on them),
 * onChange(key) to refresh the scene (speaker icon, threat marks, ...).
 */
export function settingsRows(scene, w, { level, mode, onChange = () => {} }) {
  const st = getSave().settings;
  const site = isSiteMuted();
  const set = (key, fn) => () => { fn(); persist(); onChange(key); };
  const mineLabel = st.myThreats === 'auto' ? 'Show my winning moves\n(auto: boards 1–2 and Easy)' : 'Show my winning moves';
  return [
    [site ? 'Sound (muted by the site)' : 'Sound', () => !isMuted(), () => { toggleSound(); onChange('sound'); }, () => !site],
    // the site's mute silences music too: then it shows off and can't be switched
    [site ? 'Music (muted by the site)' : 'Music', () => !site && musicOn(), () => { toggleMusic(); onChange('music'); }, () => !site],
    ['Vibration', () => st.haptics, set('haptics', () => { st.haptics = !st.haptics; }), () => true],
    ['Show the AI\'s threats', () => st.threatArrows, set('threats', () => { st.threatArrows = !st.threatArrows; }), () => true],
    [mineLabel, () => myThreatsOn(level, mode), set('threats', () => { st.myThreats = !myThreatsOn(level, mode); }), () => st.threatArrows],
    ['Tap twice to place (big boards)', () => st.aimConfirm !== 'off', set('aim', () => { st.aimConfirm = st.aimConfirm === 'off' ? 'auto' : 'off'; }), () => true],
  ].map(([l, g, f, e]) => switchRow(scene, l, g, f, e, w));
}
