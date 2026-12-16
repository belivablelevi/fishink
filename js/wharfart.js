// Fish INK - the Wharf's props, ambient life and lighting (the world data and
// static ground, water and buildings are in js/wharfmap.js).
//
// Everything here draws in world pixels: drawWharf() translates the canvas by
// the camera first. Props are sorted by the y of their base together with the
// players, so you walk behind a tree and in front of a bench. The building
// strip, ground and water are pre-drawn once and blitted.

const WHA = {
  ground: null, water: null, items: null,
  gulls: null, smoke: [], smokeT: [0.5, 1.4, 2.2], gullT: 0,
  fish: {},
};

// ── Time of day ──────────────────────────────────────────────────────────────

// 0 in daylight, 1 at night, easing through dusk and dawn like the island's
// own day/night overlay (drawDayNightOverlay in render.js)
function wharfNight() {
  const p = (game.dayTime / DAY_CYCLE_SECONDS) % 1;
  const ss = t => t * t * (3 - 2 * t);
  if (p < 0.05) return 1;
  if (p < 0.18) return 1 - ss((p - 0.05) / 0.13);
  if (p < 0.42) return 0;
  if (p < 0.60) return 0.6 * ss((p - 0.42) / 0.18);
  if (p < 0.75) return 0.6 + 0.4 * ss((p - 0.60) / 0.15);
  return 1;
}

function _wpMix(a, b, t) {
  const A = typeof a === 'string' ? _whC(a) : a, B = typeof b === 'string' ? _whC(b) : b;
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
}

function _wpFish(name) {
  return WHA.fish[name] || (WHA.fish[name] = FISH.find(f => f.species === name));
}

function _wpLine(g, x0, y0, x1, y1, col, th = 1) {
  g.fillStyle = col;
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    g.fillRect(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), th, th);
  }
}

// Outline of an ellipse, one pixel wide
function _wpEllO(g, cx, cy, rx, ry, col) {
  g.fillStyle = col;
  const n = Math.max(24, rx * 4);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1);
  }
}

// ── Prop drawing (world pixels; base of each prop is the bottom of its footprint) ─

// Three slot cabinets against the Games Hall wall
function _wpSlots(g, o, t, n) {
  for (let i = 0; i < o.w; i++) {
    const x = o.x0 + i * 32 + 3, y = o.y1;
    _whShadowRect(g, x + 8, y - 4, 26, 5);
    _whShadowRect(g, x + 26, y - 50, 7, 50);
    g.fillStyle = '#4a1019'; g.fillRect(x, y - 56, 26, 56);
    g.fillStyle = '#8a2430'; g.fillRect(x + 1, y - 55, 24, 53);
    g.fillStyle = '#b03a48'; g.fillRect(x + 1, y - 55, 3, 53);
    g.fillStyle = '#6a1a26'; g.fillRect(x + 21, y - 55, 4, 53);
    g.fillStyle = '#f0c030'; g.fillRect(x + 1, y - 64, 24, 10); g.fillStyle = '#fff2c8'; g.fillRect(x + 1, y - 64, 24, 1);
    g.fillStyle = '#c8961c'; g.fillRect(x + 1, y - 55, 24, 1);
    for (let k = 0; k < 5; k++) {                                         // chasing bulbs
      g.fillStyle = (Math.floor(t * 6) + k + i) % 3 === 0 ? '#ffffff' : '#c85a30';
      g.fillRect(x + 4 + k * 4, y - 61, 2, 3);
    }
    g.fillStyle = '#2a1a10'; g.fillRect(x + 3, y - 50, 20, 15);
    g.fillStyle = '#efe6d0'; g.fillRect(x + 4, y - 49, 18, 13);
    const spinning = ((t * 0.35 + i * 0.37) % 3) < 0.9;
    for (let k = 0; k < 3; k++) {
      const idx = spinning ? Math.floor(t * 12 + k * 2 + i * 3) % 6 : Math.floor(_whHash(i + k, Math.floor(t / 3), 5) * 6);
      const sp = typeof SLOT_SYMS !== 'undefined' ? _wpFish(SLOT_SYMS[idx].sp) : null;
      if (sp) drawFishSprite(g, sp, x + 8 + k * 6, y - 43, 8);
    }
    g.fillStyle = 'rgba(232,160,48,0.9)'; g.fillRect(x + 4, y - 43, 18, 1);
    g.fillStyle = '#f0c030'; g.fillRect(x + 3, y - 33, 20, 2);
    g.fillStyle = '#1a0a10'; g.fillRect(x + 8, y - 26, 10, 3); g.fillStyle = '#f0c030'; g.fillRect(x + 11, y - 25, 4, 1);
    g.fillStyle = '#3a1018'; g.fillRect(x + 4, y - 14, 18, 7);
    g.fillStyle = '#c8961c'; g.fillRect(x + 6, y - 9, 3, 2); g.fillRect(x + 13, y - 9, 3, 2);
    const pull = spinning ? Math.min(1, ((t * 0.35 + i * 0.37) % 3) / 0.15) : 0;
    g.fillStyle = '#aab0b8'; g.fillRect(x + 26, y - 42 + Math.round(pull * 8), 2, 14 - Math.round(pull * 6));
    g.fillStyle = '#e05c5c'; g.fillRect(x + 25, y - 46 + Math.round(pull * 12), 4, 4);
  }
}

// Card court: felt table, stools, a striped parasol and a coin that hops now and then
function _wpTable(g, o, t) {
  const x = o.cx, y = o.y1 - 8;
  _whShadowEll(g, x + 12, y + 7, 34, 10);
  for (const sx of [-30, 30]) {
    g.fillStyle = '#3a2418'; g.fillRect(x + sx - 1, y + 4, 3, 9);
    _whEll(g, x + sx, y + 3, 7, 3, '#8a2430'); _whEll(g, x + sx, y + 2, 6, 2, '#b03a48');
  }
  g.fillStyle = '#3a3330'; g.fillRect(x - 3, y - 6, 6, 12); g.fillRect(x - 11, y + 4, 22, 3);
  _whEll(g, x, y - 4, 29, 12, '#4a2e18'); _whEll(g, x, y - 6, 29, 12, '#6a4a2a');
  _whEll(g, x, y - 7, 26, 10, '#2f7a4a'); _whEll(g, x, y - 7, 22, 8, '#388c58');
  _wpEllO(g, x, y - 7, 20, 7, '#e8c43f');
  for (let i = 0; i < 3; i++) { g.fillStyle = '#f6f0e0'; g.fillRect(x - 14 + i * 3, y - 6 + i, 3, 5); g.fillStyle = '#c94a3a'; g.fillRect(x - 14 + i * 3, y - 6 + i, 3, 1); }
  const k = (t % 3) / 3, hop = k < 0.25 ? Math.sin(k / 0.25 * Math.PI) * 16 : 0, sq = k < 0.25 ? Math.abs(Math.cos(k / 0.25 * Math.PI * 3)) : 1;
  _whEll(g, x + 6, y - 9 - hop, 5, Math.max(1, Math.round(3 * sq)), '#c8961c');
  _whEll(g, x + 6, y - 10 - hop, 4, Math.max(1, Math.round(2.5 * sq)), '#f0c030');
  // Parasol
  const px = x + 26, py = y - 14;
  g.fillStyle = '#e8dcc0'; g.fillRect(px - 1, py - 62, 3, 62); g.fillStyle = '#b4a993'; g.fillRect(px + 1, py - 62, 1, 62);
  for (let dy = -15; dy <= 5; dy++) {
    const w = Math.round(36 * Math.sqrt(Math.max(0, 1 - ((dy - 0) * (dy - 0)) / 196)));
    for (let dx = -w; dx < w; dx += 1) { g.fillStyle = Math.floor((dx + 100) / 9) % 2 ? '#f6f0e0' : '#c94a3a'; g.fillRect(px - 10 + dx, py - 70 + dy, 1, 1); }
  }
  for (let dx = -36; dx < 26; dx += 9) { g.fillStyle = Math.floor((dx + 100) / 9) % 2 ? '#f6f0e0' : '#c94a3a'; _whEll(g, px - 10 + dx + 4, py - 64, 4, 3, g.fillStyle); }
  g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(px - 36, py - 82, 18, 1);
  g.fillStyle = '#e8c43f'; g.fillRect(px - 1, py - 86, 3, 4);
}

function _wpStall(g, o, t) {
  const x = o.x0 + 2, y = o.y1, w = o.w * 32 - 4;
  _whShadowRect(g, x + 8, y - 4, w + 4, 6);
  g.fillStyle = '#5a4a3a'; g.fillRect(x + 1, y - 74, 4, 70); g.fillRect(x + w - 5, y - 74, 4, 70);
  g.fillStyle = '#7a6a5a'; g.fillRect(x + 1, y - 74, 1, 70); g.fillRect(x + w - 5, y - 74, 1, 70);
  g.fillStyle = '#8a8070'; g.fillRect(x, y - 24, w, 21);                 // counter
  g.fillStyle = '#a0957f'; g.fillRect(x, y - 12, w, 9);
  g.fillStyle = '#d8ccb2'; g.fillRect(x - 1, y - 26, w + 2, 4); g.fillStyle = '#f0e6cc'; g.fillRect(x - 1, y - 26, w + 2, 1);
  g.fillStyle = '#7a705f'; for (let xx = 14; xx < w; xx += 16) g.fillRect(x + xx, y - 20, 1, 17);
  for (let k = 0; k < 5; k++) {                                          // fish laid out on the counter
    const sp = _wpFish(['Clownfish', 'European Anchovy', 'Koi', 'Common Carp', 'Clownfish'][k]);
    if (sp) drawFishSprite(g, sp, x + 12 + k * 17, y - 33, 14);
  }
  for (let k = 0; k < 5; k++) {                                          // nets hanging from the rail
    const nx = x + 10 + k * ((w - 20) / 4), sway = Math.sin(t * 1.5 + k) > 0 ? 1 : 0;
    g.fillStyle = '#9a7a5a'; g.fillRect(Math.round(nx) - 1 + sway, y - 70, 2, 3);
    _wpLine(g, nx + sway, y - 67, nx - 6 + sway, y - 46, '#d8ccb2'); _wpLine(g, nx + sway, y - 67, nx + 6 + sway, y - 46, '#d8ccb2');
    g.fillStyle = '#d8ccb2'; g.fillRect(Math.round(nx) - 6 + sway, y - 46, 13, 1);
    g.fillRect(Math.round(nx) - 4 + sway, y - 57, 9, 1); g.fillRect(Math.round(nx) + sway, y - 67, 1, 21);
    _whEll(g, nx + sway, y - 44, 2, 2, '#e05c5c');
  }
  const aw = w + 10, ax = x - 5;                                         // striped awning
  for (let k = 0; k * 8 < aw; k++) {
    const bw = Math.min(8, aw - k * 8), col = k & 1 ? '#f6f0e0' : '#2f7a80';
    g.fillStyle = col; g.fillRect(ax + k * 8, y - 84, bw, 11); _whEll(g, ax + k * 8 + bw / 2, y - 73, bw / 2, 3, col);
  }
  g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(ax, y - 84, aw, 1);
  g.fillStyle = 'rgba(38,28,72,0.28)'; g.fillRect(ax, y - 75, aw, 2);
}

// Altar: stone plinth, a floating pearl and rising sparks, in a ring of runes
function _wpAltar(g, o, t, n) {
  const x = o.cx, y = o.y1 - 10;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2);
  _whShadowEll(g, x + 10, y + 4, 28, 9);
  g.fillStyle = '#4e545c'; g.fillRect(x - 26, y - 10, 52, 14);
  g.fillStyle = '#7a828a'; g.fillRect(x - 26, y - 14, 52, 5); g.fillStyle = '#9aa2aa'; g.fillRect(x - 26, y - 14, 52, 1);
  g.fillStyle = '#6e767e'; g.fillRect(x - 16, y - 38, 32, 25);
  g.fillStyle = '#868e96'; g.fillRect(x - 16, y - 38, 4, 25); g.fillStyle = '#565c66'; g.fillRect(x + 12, y - 38, 4, 25);
  g.fillStyle = `rgba(190,160,255,${(0.6 + 0.4 * pulse).toFixed(2)})`;
  g.fillRect(x - 2, y - 33, 4, 12); g.fillRect(x - 7, y - 29, 14, 3); g.fillRect(x - 5, y - 20, 10, 2);
  g.fillStyle = '#7a828a'; g.fillRect(x - 20, y - 43, 40, 6); g.fillStyle = '#aab2ba'; g.fillRect(x - 20, y - 43, 40, 1);
  const bob = Math.round(Math.sin(t * 1.8) * 3);
  _whEll(g, x, y - 56 + bob, 15, 15, `rgba(167,139,250,${(0.14 + 0.1 * pulse).toFixed(2)})`);
  _whEll(g, x, y - 56 + bob, 9, 9, '#8a6ad8'); _whEll(g, x, y - 56 + bob, 8, 8, '#b8a0ff');
  _whEll(g, x - 2, y - 59 + bob, 4, 3, '#e8e0ff'); g.fillStyle = '#ffffff'; g.fillRect(x - 4, y - 61 + bob, 2, 2);
  for (let i = 0; i < 5; i++) {
    const k = (t * 0.6 + i / 5) % 1;
    g.fillStyle = `rgba(224,214,255,${(1 - k).toFixed(2)})`;
    g.fillRect(Math.round(x + Math.sin(i * 2.3 + t) * 16), Math.round(y - 46 - k * 30), 2, 2);
  }
}

// ── Lighthouse and the moving water ───────────────────────────────────────────

function _wpLighthouse(g, o, t, n) {
  const x = o.cx, y = o.y1 - 8;
  _whShadowEll(g, x + 26, y + 2, 40, 10);
  _whEll(g, x, y, 34, 12, '#5a574f'); _whEll(g, x, y - 3, 33, 11, '#8a867c'); _whEll(g, x, y - 4, 28, 9, '#a09a8e');
  const top = y - 128;
  for (let yy = y - 8; yy > top; yy--) {
    const k = (y - 8 - yy) / 120, hw = Math.round(17 - k * 6), band = Math.floor((y - 8 - yy) / 22) & 1;
    g.fillStyle = band ? '#f0e8dc' : '#c94a3a'; g.fillRect(x - hw, yy, hw * 2, 1);
    g.fillStyle = band ? '#fffaf0' : '#e0604a'; g.fillRect(x - hw, yy, 4, 1);
    g.fillStyle = band ? '#b8b0a2' : '#8a2e22'; g.fillRect(x + hw - 6, yy, 6, 1);
  }
  g.fillStyle = '#2a1a10'; g.fillRect(x - 5, y - 24, 10, 16); g.fillRect(x - 4, y - 26, 8, 2);   // door
  g.fillStyle = '#4a3622'; g.fillRect(x - 4, y - 24, 8, 16);
  g.fillStyle = '#2a2420'; g.fillRect(x - 3, y - 68, 6, 9); g.fillRect(x - 2, y - 100, 4, 8);        // slit windows
  g.fillStyle = '#3a3330'; g.fillRect(x - 17, top - 2, 34, 5); g.fillStyle = '#5a5450'; g.fillRect(x - 17, top - 2, 34, 1);   // gallery
  g.fillStyle = '#2e3640'; for (let i = -16; i <= 14; i += 5) g.fillRect(x + i, top - 9, 1, 7);
  g.fillRect(x - 16, top - 9, 32, 1);
  g.fillStyle = _wpMix('#a8c0c8', '#ffeaa0', Math.max(n, 0.15)); g.fillRect(x - 10, top - 28, 20, 20);   // lantern room
  g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x - 9, top - 27, 3, 18);
  g.fillStyle = '#2e3640'; g.fillRect(x - 11, top - 28, 2, 20); g.fillRect(x + 9, top - 28, 2, 20); g.fillRect(x - 1, top - 28, 2, 20);
  for (let i = 0; i < 14; i++) { g.fillStyle = i & 1 ? '#8a2e22' : '#a83a2c'; g.fillRect(x - 13 + i, top - 29 - i, 26 - 2 * i, 1); }
  g.fillStyle = '#2e3640'; g.fillRect(x - 1, top - 46, 2, 5);
}

function _wpWater(g, vw, vh, t) {
  const T = TILE_SIZE;
  const c0 = Math.max(0, Math.floor(cam.x / T)), c1 = Math.min(WHARF_COLS - 1, Math.ceil((cam.x + vw) / T));
  const r0 = Math.max(0, Math.floor(cam.y / T)), r1 = Math.min(WHARF_ROWS - 1, Math.ceil((cam.y + vh) / T));
  const land = (cc, rr) => rr >= 0 && cc >= 0 && rr < WHARF_ROWS && cc < WHARF_COLS && WH_TERRAIN[rr][cc] !== T_WATER;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (WH_TERRAIN[r][c] !== T_WATER) continue;
    const x = c * T, y = r * T, ph = _whHash(c, r, 3) * Math.PI * 2;
    const ox = Math.round(Math.sin(t * 0.8 + ph) * 3);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(x + 6 + ox, y + 10, 8, 1); g.fillRect(x + 18 - ox, y + 23, 6, 1);
    if (_whHash(c, r, 8) > 0.5) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 4 - ox, y + 3, 5, 1); }
    // shore foam, breathing in and out along every beach
    const foam = 0.22 + 0.2 * Math.sin(t * 1.6 + ph);
    g.fillStyle = `rgba(235,250,255,${foam.toFixed(2)})`;
    if (land(c, r - 1)) for (let k = 0; k < 4; k++) g.fillRect(x + k * 8 + ((k + c) & 3), y + 2 + Math.round(Math.sin(t * 1.6 + k + ph) * 1), 5, 1);
    if (land(c, r + 1)) for (let k = 0; k < 4; k++) g.fillRect(x + k * 8 + ((k + c) & 3), y + T - 3 + Math.round(Math.sin(t * 1.6 + k + ph) * 1), 5, 1);
    if (land(c - 1, r)) for (let k = 0; k < 3; k++) g.fillRect(x + 2 + Math.round(Math.sin(t * 1.6 + k + ph) * 1), y + 3 + k * 10, 1, 5);
    if (land(c + 1, r)) for (let k = 0; k < 3; k++) g.fillRect(x + T - 3 - Math.round(Math.sin(t * 1.6 + k + ph) * 1), y + 3 + k * 10, 1, 5);
    if (_whHash(c, r, 9) > 0.72 && Math.sin(t * 1.7 + ph * 2) > 0.93) { g.fillStyle = '#ffffff'; g.fillRect(x + 12 + Math.round(_whHash(c, r, 10) * 10), y + 8 + Math.round(_whHash(c, r, 12) * 14), 2, 1); }
  }
}

const _WP_DRAW = {
  slots: _wpSlots, table: _wpTable, stall: _wpStall, altar: _wpAltar, lighthouse: _wpLighthouse,
};

// Every prop gets a one-pixel outline in a dark shade of its own edge colour
// (the way hand-drawn sprites are). It is worked out once per prop from a
// silhouette and drawn under the live prop, so animated props get it too.
const _WP_RING = new Map();
function _wpRing(g, o) {
  let e = _WP_RING.get(o);
  if (!e) {
    const padL = 24, padR = 64, up = 200, dn = 6, W = o.w * 32 + padL + padR, H = up + dn;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.translate(padL - o.x0, up - o.y1);
    _WP_DRAW[o.k](c, o, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    const d = c.getImageData(0, 0, W, H).data, out = c.createImageData(W, H), od = out.data;
    const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] >= 200;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (solid(x, y)) continue;
      let n = -1;
      if (solid(x - 1, y)) n = (y * W + x - 1) * 4; else if (solid(x, y - 1)) n = ((y - 1) * W + x) * 4;
      else if (solid(x + 1, y)) n = (y * W + x + 1) * 4; else if (solid(x, y + 1)) n = ((y + 1) * W + x) * 4;
      if (n < 0) continue;
      const i = (y * W + x) * 4;
      od[i] = d[n] * 0.28; od[i + 1] = d[n + 1] * 0.26; od[i + 2] = d[n + 2] * 0.34; od[i + 3] = 255;
    }
    c.clearRect(0, 0, W, H); c.putImageData(out, 0, 0);
    e = { cv, x: o.x0 - padL, y: o.y1 - up };
    _WP_RING.set(o, e);
  }
  g.drawImage(e.cv, e.x, e.y);
}

// ── Boats ────────────────────────────────────────────────────────────────────

// ── Ambient life: gulls and chimney smoke ────────────────────────────────────

// ── Marquee bulbs and window glass ────────────────

// ── Water ────────────────────────────────────────────────────────────────────

// ── The scene ────────────────────────────────────────────────────────────────

function _wpBuild() {
  WHA.ground = _whBuildGround();
  WHA.water = _whBuildWater();
  WHA.items = WHARF_OBJECTS.map(o => ({ y: o.y1 - 4, o })).sort((a, b) => a.y - b.y);
}

// World layer, called inside draw()'s zoomed transform.
function drawWharf(ctx, vw, vh) {
  if (!WHA.ground) _wpBuild();
  const t = game.time, n = wharfNight();
  ctx.fillStyle = '#1a4a6e'; ctx.fillRect(0, 0, vw, vh);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(WHA.water, 0, 0);
  _wpWater(ctx, vw, vh, t);
  ctx.drawImage(WHA.ground, 0, 0);

  // Everyone and every booth, back to front
  const list = [];
  const x0 = cam.x - 90, x1 = cam.x + vw + 90, y0 = cam.y - 40, y1 = cam.y + vh + 140;
  for (const it of WHA.items) {
    const o = it.o;
    if (o.x1 < x0 || o.x0 > x1 || o.y1 < y0 || o.y0 > y1) continue;
    list.push({ y: it.y, draw: g => { _wpRing(g, o); _WP_DRAW[o.k](g, o, t, n); } });
  }
  const me = WH.me;
  list.push({ y: me.y, draw: g => _whDrawPerson(g, playerLook, me) });
  if (typeof mpPeers === 'function') for (const p of mpPeers()) list.push({ y: p.y, draw: g => _whDrawPerson(g, p.look, p) });
  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.draw(ctx);
  ctx.restore();
}

// ── Night lighting: painted after the day/night tint so it shines through ────

function _wpGlow(g, x, y, r, rgb, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`);
  gr.addColorStop(0.5, `rgba(${rgb},${(a * 0.4).toFixed(3)})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}

// The lighthouse lamp and its two sweeping beams
function _wpBeam(ctx, o, t, n, on) {
  const lx = o.cx, ly = o.y1 - 8 - 128 - 18;
  if (!on(lx, ly, 500)) return;
  _wpGlow(ctx, lx, ly, 60, '255,236,160', 0.5 * n);
  const a = t * 0.7;
  for (const dir of [a, a + Math.PI]) {
    const gr = ctx.createLinearGradient(lx, ly, lx + Math.cos(dir) * 360, ly + Math.sin(dir) * 360);
    gr.addColorStop(0, `rgba(255,240,170,${(0.34 * n).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(lx, ly);
    ctx.lineTo(lx + Math.cos(dir - 0.07) * 360, ly + Math.sin(dir - 0.07) * 360);
    ctx.lineTo(lx + Math.cos(dir + 0.07) * 360, ly + Math.sin(dir + 0.07) * 360);
    ctx.closePath(); ctx.fill();
  }
}

function drawWharfLights(ctx) {
  const n = wharfNight();
  if (n <= 0.04 || !WHA.ground) return;
  const t = game.time, vw = CANVAS_W / ZOOM, vh = CANVAS_H / ZOOM;
  const on = (x, y, r) => x + r > cam.x && x - r < cam.x + vw && y + r > cam.y && y - r < cam.y + vh;
  ctx.fillStyle = `rgba(16,22,56,${(0.3 * n).toFixed(3)})`;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.save();
  ctx.scale(ZOOM, ZOOM); ctx.translate(-cam.x, -cam.y);
  ctx.globalCompositeOperation = 'lighter';
  for (const o of WHARF_OBJECTS) {
    if (o.k === 'lighthouse') { _wpBeam(ctx, o, t, n, on); continue; }
    if (!on(o.cx, o.y1, 90)) continue;
    if (o.k === 'altar') _wpGlow(ctx, o.cx, o.y1 - 56, 78, '170,140,255', (0.26 + 0.1 * Math.sin(t * 2)) * n);
    else if (o.k === 'slots') for (let i = 0; i < o.w; i++) _wpGlow(ctx, o.x0 + i * 32 + 16, o.y1 - 40, 36, '255,120,90', 0.2 * n);
    else if (o.k === 'stall') _wpGlow(ctx, o.cx, o.y1 - 30, 60, '255,214,150', 0.16 * n);
    else if (o.k === 'table') _wpGlow(ctx, o.cx, o.y1 - 20, 56, '255,226,150', 0.18 * n);
  }
  ctx.restore();
}
