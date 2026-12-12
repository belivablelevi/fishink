// Fish INK Factory - title screen
//
// A hand-painted pixel beach with a wooden signpost for the menu. Everything is
// drawn in code at a small resolution and scaled up with hard edges, so it
// matches the chunky look of the game without any new image files.

const MM = {
  open: false,
  canvas: null, ctx: null,
  back: null,           // cached sky + sea + sand that never moves
  W: 0, H: 0,
  horizon: 0, shoreY: 0,
  raf: 0, t: 0, last: 0,
  fish: null, nextFish: 1.5,
  onPlay: null,
  wired: false,
};

// Small seeded random so shells, speckles and wood grain stay put between
// frames and resizes.
function _mmRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function _mmRect(g, color, x, y, w, h) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

// A filled circle built from rows of pixels (ctx.arc would anti-alias).
function _mmBlob(g, color, cx, cy, rx, ry = rx) {
  g.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + ry * 0.8))));
    g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
  }
}

// Wobbly line where the sand starts.
function _mmShore(x) {
  return MM.shoreY + Math.round(Math.sin(x * 0.045) * 3 + Math.sin(x * 0.013 + 2) * 4);
}

// ─── Static backdrop ─────────────────────────────────────────────────────────
function _mmBands(g, colors, top, bottom) {
  const h = (bottom - top) / colors.length;
  colors.forEach((c, i) => {
    const y = Math.round(top + i * h);
    _mmRect(g, c, 0, y, MM.W, Math.ceil(h) + 1);
    // Checkerboard rows soften the step into the band above.
    if (i === 0) return;
    for (let x = 0; x < MM.W; x += 2) {
      _mmRect(g, c, x, y - 1, 1, 1);
      _mmRect(g, c, x + 1, y - 2, 1, 1);
    }
  });
}

function _mmPaintBackdrop() {
  const { W, H, horizon } = MM;
  const back = MM.back || (MM.back = document.createElement('canvas'));
  back.width = W; back.height = H;
  const g = back.getContext('2d');
  const rnd = _mmRand(7);

  _mmBands(g, ['#63a9d1', '#78bcd8', '#97d0da', '#bfe2d3', '#eee8bd', '#fbd9a0'], 0, horizon);

  // Sun
  const sx = Math.round(W * 0.82), sy = Math.round(horizon * 0.38);
  _mmBlob(g, 'rgba(255,240,180,0.35)', sx, sy, 17);
  _mmBlob(g, '#ffe9a0', sx, sy, 12);
  _mmBlob(g, '#fff6cc', sx - 2, sy - 2, 7);

  _mmBands(g, ['#2f6c93', '#337b9d', '#3b8ea7', '#48a4ae', '#5dbbb3', '#80d0bb'], horizon, MM.shoreY + 12);

  // Far away island with two tiny palms
  const ix = Math.round(W * 0.2);
  _mmBlob(g, '#4f7d68', ix, horizon + 2, 24, 7);
  _mmRect(g, '#2f6c93', ix - 26, horizon + 3, 53, 8);
  _mmRect(g, '#d9c58c', ix - 24, horizon + 1, 49, 2);
  for (const [dx, h] of [[-6, 11], [8, 8]]) {
    _mmRect(g, '#5b4630', ix + dx, horizon - 4 - h, 1, h);
    _mmRect(g, '#39664f', ix + dx - 4, horizon - 4 - h, 9, 2);
    _mmRect(g, '#39664f', ix + dx - 2, horizon - 6 - h, 5, 2);
  }

  // Sand, filled column by column so the water edge can wobble
  for (let x = 0; x < W; x++) {
    const y = _mmShore(x);
    _mmRect(g, '#c4a56c', x, y, 1, H - y);
    _mmRect(g, '#e6c98c', x, y + 7 + ((x >> 1) % 2), 1, H - y);
    _mmRect(g, '#efd69c', x, y + 22 + Math.round(Math.sin(x * 0.03) * 4), 1, H - y);
  }
  const sandTop = MM.shoreY + 10;
  const speckles = Math.round(W * (H - sandTop) / 22);
  for (let i = 0; i < speckles; i++) {
    const x = rnd() * W, y = sandTop + rnd() * (H - sandTop);
    _mmRect(g, rnd() > 0.5 ? '#d4b173' : '#fbe9b8', x, y, 1, 1);
  }

  // Footprints wandering up from the bottom edge
  for (let i = 0; i < 7; i++) {
    const x = W * 0.34 - i * 7 + (i % 2) * 5, y = H - 6 - i * ((H - sandTop) / 11);
    _mmRect(g, '#cfab6c', x, y, 3, 4);
    _mmRect(g, '#cfab6c', x, y - 2, 2, 1);
  }

  // Shells, pebbles and starfish
  for (let i = 0; i < 14; i++) {
    const x = Math.round(rnd() * W), y = Math.round(sandTop + 4 + rnd() * (H - sandTop - 8));
    const kind = rnd();
    if (kind < 0.4) {
      _mmRect(g, '#a98f66', x, y + 2, 5, 1);
      _mmRect(g, '#fff1e0', x, y, 5, 2);
      _mmRect(g, '#fff1e0', x + 1, y - 1, 3, 1);
      _mmRect(g, '#e9a99a', x + 2, y - 1, 1, 3);
    } else if (kind < 0.75) {
      _mmRect(g, '#9b8d7c', x, y, 3, 2);
      _mmRect(g, '#d8cdbc', x, y, 1, 1);
    } else {
      _mmRect(g, '#d8663c', x - 3, y, 7, 1);
      _mmRect(g, '#d8663c', x, y - 3, 1, 5);
      _mmRect(g, '#d8663c', x - 2, y + 2, 1, 2);
      _mmRect(g, '#d8663c', x + 2, y + 2, 1, 2);
      _mmRect(g, '#d8663c', x - 1, y - 1, 3, 3);
      _mmRect(g, '#f6a56a', x, y, 1, 1);
    }
  }
}

// ─── Moving things ───────────────────────────────────────────────────────────
function _mmClouds(g, t) {
  const rnd = _mmRand(21);
  for (let i = 0; i < 4; i++) {
    const speed = 1.2 + rnd() * 2;
    const span = MM.W + 90;
    const x = ((rnd() * span + t * speed) % span) - 45;
    const y = Math.round(8 + rnd() * MM.horizon * 0.5);
    _mmBlob(g, '#fdf7e6', x, y, 13, 4);
    _mmBlob(g, '#fdf7e6', x - 5, y - 3, 7, 5);
    _mmBlob(g, '#fdf7e6', x + 6, y - 2, 6, 4);
    _mmRect(g, '#e4e7dc', x - 11, y + 3, 23, 1);
  }
}

function _mmGulls(g, t) {
  for (let i = 0; i < 3; i++) {
    const x = ((t * (7 + i * 2) + i * 130) % (MM.W + 40)) - 20;
    const y = MM.horizon * (0.5 + i * 0.12) + Math.sin(t * 0.9 + i) * 4;
    const up = Math.sin(t * 5 + i * 2) > 0 ? 1 : 0;
    _mmRect(g, '#f7f4ea', x, y, 2, 1);
    _mmRect(g, '#f7f4ea', x - 3, y - up, 3, 1);
    _mmRect(g, '#f7f4ea', x + 2, y - up, 3, 1);
    _mmRect(g, '#4a5568', x - 4, y - up, 1, 1);
    _mmRect(g, '#4a5568', x + 5, y - up, 1, 1);
  }
}

function _mmSea(g, t) {
  const { W, horizon, shoreY } = MM;
  const depth = shoreY - horizon - 6;
  const rnd = _mmRand(33);
  const dashes = Math.round(W * depth / 260);
  for (let i = 0; i < dashes; i++) {
    const k = rnd();                       // 0 = far, 1 = near
    const y = horizon + 3 + Math.round(k * depth);
    const x = ((rnd() * W + t * (2 + k * 6)) % W);
    if (Math.sin(t * 1.4 + i) < -0.2) continue;
    _mmRect(g, 'rgba(220,245,235,0.45)', x, y, 2 + k * 6, 1);
  }
  // Sun glitter
  const sx = Math.round(W * 0.82);
  for (let i = 0; i < 26; i++) {
    const y = horizon + 2 + Math.round((i / 26) * depth * 0.8);
    const wob = Math.sin(t * 2.3 + i * 1.7) * (3 + i * 0.4);
    if (Math.sin(t * 3 + i * 2.9) > -0.3) _mmRect(g, '#ffefb4', sx + wob - 2, y, 3 + (i % 3), 1);
  }
}

function _mmSailboat(g, t) {
  const x = Math.round(MM.W * 0.27);
  const y = Math.round(MM.horizon + (MM.shoreY - MM.horizon) * 0.22 + Math.sin(t * 1.3) * 1.5);
  _mmRect(g, '#4b3320', x, y - 22, 1, 22);
  for (let i = 0; i < 18; i++) _mmRect(g, i % 6 < 3 ? '#fff3da' : '#e8745a', x + 2, y - 21 + i, 1 + i * 0.7, 1);
  for (let i = 0; i < 12; i++) _mmRect(g, '#f5e6c4', x - 1 - i * 0.6, y - 15 + i, 1 + i * 0.6, 1);
  _mmRect(g, '#c0392b', x + 1, y - 23, 5, 2);
  _mmRect(g, '#7a4a2a', x - 11, y, 25, 2);
  _mmRect(g, '#5c361d', x - 9, y + 2, 21, 2);
  _mmRect(g, '#3f2513', x - 6, y + 4, 15, 1);
  _mmRect(g, 'rgba(230,250,245,0.7)', x - 14, y + 5, 31, 1);
}

// A fish that leaps out of the water every few seconds, using the game's sheet.
function _mmJumpingFish(g, t, dt) {
  if (!MM.fish) {
    MM.nextFish -= dt;
    if (MM.nextFish <= 0 && typeof FISH !== 'undefined' && IMAGES.fishes) {
      const pick = FISH[Math.floor(Math.random() * 40)];
      MM.fish = {
        sx: pick.sx, sy: pick.sy, age: 0,
        x: MM.W * (0.3 + Math.random() * 0.3),
        y: MM.horizon + (MM.shoreY - MM.horizon) * (0.45 + Math.random() * 0.3),
        dir: Math.random() < 0.5 ? -1 : 1,
      };
    }
    return;
  }
  const f = MM.fish;
  f.age += dt;
  const k = f.age / 1.1;
  const splash = (x, age) => {
    if (age < 0 || age > 0.45) return;
    const r = 3 + age * 24;
    for (const dx of [-r, -r / 2, r / 2, r]) {
      _mmRect(g, '#eafaf5', x + dx, f.y - Math.max(0, Math.sin(age * 7)) * (8 - Math.abs(dx) / 3), 1, 2);
    }
    _mmRect(g, 'rgba(234,250,245,0.7)', x - r, f.y + 1, r * 2, 1);
  };
  splash(f.x, f.age);
  splash(f.x + f.dir * 34, f.age - 1.1);
  if (k <= 1) {
    g.save();
    g.translate(Math.round(f.x + f.dir * 34 * k), Math.round(f.y - Math.sin(k * Math.PI) * 26));
    g.scale(f.dir, 1);
    g.rotate((k - 0.5) * 1.8);
    g.drawImage(IMAGES.fishes, f.sx * 32, f.sy * 32, 32, 32, -10, -10, 20, 20);
    g.restore();
  }
  if (f.age > 1.6) { MM.fish = null; MM.nextFish = 2 + Math.random() * 4; }
}

function _mmFoam(g, t) {
  const surge = Math.sin(t * 0.9) * 3.5;
  for (let x = 0; x < MM.W; x++) {
    const y = _mmShore(x);
    const edge = y + Math.round(surge + Math.sin(x * 0.12 + t * 1.5));
    if (edge > y - 1) _mmRect(g, '#80d0bb', x, y - 1, 1, edge - y + 1);
    _mmRect(g, '#f4fdf6', x, edge, 1, 2);
    if ((x + Math.floor(t * 3)) % 7 < 3) _mmRect(g, 'rgba(244,253,246,0.6)', x, edge - 4, 1, 1);
  }
}

// Wooden pier on the right with the fisher sitting on the end of it.
function _mmDockGeom() {
  // Further out on short screens, where the signs sit two wide and would
  // otherwise hide the bobber.
  const left = Math.round(MM.W * (window.innerHeight <= 520 ? 0.84 : 0.74));
  // Build the pier clear of the highest bit of shoreline near it, so the posts
  // and the bobber are always in the sea, even when the foam rolls out.
  let shore = MM.H;
  for (let x = left - 35; x < MM.W; x++) shore = Math.min(shore, _mmShore(x));
  return { left, top: shore - 27 };
}

function _mmDock(g, t) {
  const { left, top } = _mmDockGeom();
  for (let x = left + 4; x < MM.W; x += 18) {
    _mmRect(g, '#4a2f1b', x, top + 4, 4, 18);
    _mmRect(g, '#6d472a', x, top + 4, 1, 18);
    _mmRect(g, 'rgba(244,253,246,0.5)', x - 2, top + 21 + Math.round(Math.sin(t * 2 + x)), 8, 1);
  }
  _mmRect(g, '#5c3b22', left, top + 4, MM.W - left, 3);
  for (let x = left; x < MM.W; x += 7) {
    _mmRect(g, '#a9774a', x, top, 6, 5);
    _mmRect(g, '#c79460', x, top, 6, 1);
    _mmRect(g, '#7d5533', x + 6, top, 1, 5);
    _mmRect(g, '#4a2f1b', x + 2, top + 2, 1, 1);
  }

  // The fisher himself is a critter (see _mmCritters); the rod stays on the pier
  const px = left + 7, py = top;

  // Rod, line and bobber: they go with him, and come back when he does
  const rodA = MM.rodA == null ? 1 : MM.rodA;
  if (rodA <= 0.02) return;
  g.save();
  g.globalAlpha = rodA;
  const tipX = px - 28, tipY = py - 22;
  for (let i = 0; i <= 22; i++) _mmRect(g, '#4b3320', px - 7 - i * 0.95, py - 4 - i * 0.82, 2, 1);
  const water = top + 14;
  const bobY = water + Math.round(Math.sin(t * 2.2) * 1.2);
  for (let y = tipY; y < bobY - 2; y += 1) _mmRect(g, 'rgba(255,255,255,0.65)', tipX, y, 1, 1);
  // Only the top of the bobber shows: the rest is under the surface
  _mmRect(g, '#e8483a', tipX - 1, bobY - 3, 3, 3);
  _mmRect(g, '#fff6e6', tipX - 2, bobY, 5, 1);
  _mmRect(g, 'rgba(232,72,58,0.3)', tipX - 1, water + 2, 3, 2);
  // Rings spreading out from it
  for (const phase of [0, 0.5]) {
    const k = (t * 0.55 + phase) % 1;
    const r = Math.round(3 + k * 8);
    const ring = `rgba(234,250,245,${(0.85 * (1 - k)).toFixed(2)})`;
    _mmRect(g, ring, tipX - r, water + 1, 3, 1);
    _mmRect(g, ring, tipX + r - 2, water + 1, 3, 1);
    _mmRect(g, ring, tipX - r / 2, water + 1 + Math.ceil(r / 4), r, 1);
  }
  g.restore();
}

function _mmPalm(g, t) {
  const baseX = Math.round(MM.W * 0.09), baseY = Math.round(MM.H * 0.9);
  const height = Math.round(Math.min(MM.H * 0.6, MM.W * 0.42));
  const sway = Math.sin(t * 0.8) * 2;
  _mmBlob(g, 'rgba(120,90,50,0.3)', baseX + 6, baseY + 1, 20, 4);
  let tx = baseX, ty = baseY;
  for (let i = 0; i <= height; i++) {
    const k = i / height;
    tx = baseX + Math.round(k * k * 20 + sway * k);
    ty = baseY - i;
    const w = Math.round(8 - k * 4);
    _mmRect(g, i % 6 < 2 ? '#6e4a2c' : '#96693f', tx - w / 2, ty, w, 1);
    _mmRect(g, '#b98a58', tx - w / 2, ty, 1, 1);
  }
  const frond = (angle, len, color, dark) => {
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const x = tx + Math.cos(angle) * i + sway * k * 2;
      const y = ty + Math.sin(angle) * i + k * k * len * 0.55;
      const w = Math.max(1, Math.round(Math.sin(k * Math.PI) * 6));
      _mmRect(g, color, x, y - 1, 2, 2);
      if (i % 2 === 0) _mmRect(g, dark, x, y + 1, 1, w);
      else _mmRect(g, color, x, y - 1 - w / 2, 1, w / 2);
    }
  };
  const len = Math.round(height * 0.42);
  frond(-2.9, len, '#4f9a4a', '#35743a');
  frond(-0.25, len, '#4f9a4a', '#35743a');
  frond(-2.1, len * 0.9, '#63b455', '#3f8a42');
  frond(-1.0, len * 0.95, '#63b455', '#3f8a42');
  frond(-1.6, len * 0.6, '#7cc65f', '#4f9a4a');
  _mmBlob(g, '#6b4423', tx - 3, ty + 4, 3);
  _mmBlob(g, '#7d522c', tx + 3, ty + 5, 3);
}

// Sandcastle and towel. The frog and crab are alive: see _mmCritters.
function _mmBeachStuff(g, t) {
  const { W, H } = MM;

  const { cx, cy } = _mmCastleBox();
  const rise = MM.castle ? MM.castle.k : 1;
  _mmRect(g, 'rgba(120,90,50,0.3)', cx - 17, cy, 38, 3);
  if (rise < 1) {   // crumbled: a low heap, then it builds itself back up
    _mmBlob(g, '#d9b676', cx + 2, cy - 1, 20, 5);
    _mmBlob(g, '#efd69c', cx - 3, cy - 3, 9, 2);
  }
  g.save();
  g.beginPath(); g.rect(cx - 24, cy - 40 * rise, 56, 40 * rise + 1); g.clip();
  _mmRect(g, '#d9b676', cx - 12, cy - 9, 25, 9);
  for (const dx of [-17, 11]) {
    _mmRect(g, '#d9b676', cx + dx, cy - 15, 8, 15);
    _mmRect(g, '#efd69c', cx + dx, cy - 15, 2, 15);
    for (let i = 0; i < 8; i += 3) _mmRect(g, '#d9b676', cx + dx + i, cy - 17, 2, 2);
  }
  _mmRect(g, '#d9b676', cx - 5, cy - 19, 11, 10);
  for (let i = 0; i < 11; i += 4) _mmRect(g, '#d9b676', cx - 5 + i, cy - 21, 3, 2);
  _mmRect(g, '#8a6a3e', cx - 2, cy - 6, 5, 6);
  _mmRect(g, '#5b4630', cx, cy - 30, 1, 10);
  const flap = Math.round(Math.sin(t * 4));
  _mmRect(g, '#e8483a', cx + 1, cy - 30, 7, 3);
  _mmRect(g, '#e8483a', cx + 8, cy - 30 + flap, 2, 3);
  g.restore();

  const tx = Math.round(W * 0.56), ty = Math.round(H * 0.93);
  for (let i = 0; i < 8; i++) {
    _mmRect(g, i % 2 ? '#fff0d4' : '#e8745a', tx - i, ty + i * 2 - 8, 40, 2);
  }
}

// The fisher, in the same hat and vest as the in-game character. Drawn once
// onto a small canvas so he can be picked up and thrown like the others.
// Origin inside the sprite: px 10, py 26 (his feet end at py + 11).
function _mmFisherSprite() {
  if (MM.fisherCv) return MM.fisherCv;
  const cv = MM.fisherCv = Object.assign(document.createElement('canvas'), { width: 20, height: 38 });
  const g = cv.getContext('2d');
  const px = 10, py = 26;
  _mmRect(g, '#3e4a28', px - 6, py + 1, 3, 9);
  _mmRect(g, '#3e4a28', px - 1, py + 1, 3, 8);
  _mmRect(g, '#1f1f14', px - 7, py + 9, 4, 2);
  _mmRect(g, '#2a1808', px - 5, py - 12, 12, 14);
  _mmRect(g, '#a8916a', px - 4, py - 11, 10, 12);
  _mmRect(g, '#2a6a78', px - 4, py - 11, 3, 8);
  _mmRect(g, '#f0c880', px - 7, py - 5, 4, 3);
  _mmRect(g, '#f0d090', px - 3, py - 19, 8, 8);
  _mmRect(g, '#1a1a2a', px - 2, py - 16, 2, 2);
  _mmRect(g, '#8a7550', px - 5, py - 21, 12, 2);
  _mmRect(g, '#a8916a', px - 3, py - 25, 8, 4);
  _mmRect(g, '#6e5c3e', px - 3, py - 22, 8, 1);
  return cv;
}

// The sandcastle: click it and it crumbles, then builds itself back up.
function _mmCastleBox() {
  return { cx: Math.round(MM.W * 0.8), cy: Math.round(MM.H * 0.9) };
}

function _mmCastleHit(p) {
  const { cx, cy } = _mmCastleBox();
  return p.x > cx - 19 && p.x < cx + 23 && p.y > cy - 33 && p.y < cy + 3;
}

function _mmCastleCrumble() {
  const c = MM.castle || (MM.castle = { k: 1, state: 'up', t: 0 });
  if (c.state !== 'up') return;
  c.state = 'down'; c.t = 0; c.k = 0.3;
  const { cx, cy } = _mmCastleBox();
  const sand = ['#d9b676', '#efd69c', '#c4a060'];
  for (let i = 0; i < 40; i++) {
    const a = -Math.PI * (0.1 + 0.8 * Math.random()), v = 30 + Math.random() * 110;
    MM.drops.push({ x: cx - 14 + Math.random() * 30, y: cy - 8 - Math.random() * 22, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.6,
      life: 0, max: 0.5 + Math.random() * 0.4, size: Math.random() < 0.4 ? 2 : 1, col: sand[i % 3] });
  }
  sfxCastleCrumble();
}

function _mmCastleStep(dt) {
  const c = MM.castle;
  if (!c || c.state === 'up') return;
  c.t += dt;
  if (c.state === 'down') {
    if (c.t > 1.6) { c.state = 'building'; c.t = 0; sfxCastleRebuild(); }
  } else {
    // in blocky steps, like it is being patted into shape
    c.k = Math.min(1, 0.3 + Math.floor(c.t / 1.3 * 7) / 7 * 0.7);
    if (c.t >= 1.3) { c.state = 'up'; c.k = 1; }
  }
}

// Ragdoll parts: each limb is drawn from its own joint and swings on its own.
function _mmFisherParts() {
  if (MM.fisherParts) return MM.fisherParts;
  const mk = (w, h, draw) => { const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(cv.getContext('2d')); return cv; };
  return MM.fisherParts = {
    torso: mk(14, 16, g => {
      _mmRect(g, '#2a1808', 1, 1, 12, 14);
      _mmRect(g, '#a8916a', 2, 2, 10, 12);
      _mmRect(g, '#2a6a78', 2, 2, 3, 8);
    }),
    head: mk(14, 16, g => {
      _mmRect(g, '#f0d090', 3, 7, 8, 8);
      _mmRect(g, '#1a1a2a', 4, 10, 2, 2);
      _mmRect(g, '#8a7550', 1, 5, 12, 2);
      _mmRect(g, '#a8916a', 3, 1, 8, 4);
      _mmRect(g, '#6e5c3e', 3, 4, 8, 1);
    }),
    leg: mk(6, 12, g => {
      _mmRect(g, '#3e4a28', 1, 0, 3, 9);
      _mmRect(g, '#1f1f14', 0, 9, 5, 2);
    }),
    arm: mk(3, 9, g => {
      _mmRect(g, '#a8916a', 0, 0, 3, 7);
      _mmRect(g, '#f0c880', 0, 7, 3, 2);
    }),
  };
}

// Joints are relative to his hip. s = -1 for limbs that hang, +1 for the head,
// which stands up and is held there by a springy neck.
const MM_LIMBS = [
  { id: 'armB', jx: 5, jy: -11, L: 8, s: -1, k: 4, d: 1.2 },
  { id: 'legB', jx: 0, jy: 0, L: 9, s: -1, k: 6, d: 1.5 },
  { id: 'legA', jx: -5, jy: 0, L: 9, s: -1, k: 6, d: 1.5 },
  { id: 'head', jx: 0, jy: -12, L: 7, s: 1, k: 110, d: 6 },
  { id: 'armA', jx: -5, jy: -11, L: 8, s: -1, k: 4, d: 1.2 },
];

function _mmRagdoll(c, dt) {
  const r = c.rag || (c.rag = { on: false });
  if (c.state === 'idle') { r.on = false; return; }
  const sx = c.x, sy = c.y - c.z;
  if (!r.on) {
    r.on = true; r.px = sx; r.py = sy; r.vx = r.vy = r.ax = r.ay = 0; r.w = 0;
    r.l = {}; for (const l of MM_LIMBS) r.l[l.id] = { a: l.s > 0 ? c.angle : -c.angle, w: 0 };
  }
  dt = Math.min(Math.max(dt, 0.001), 0.05);
  const vx = (sx - r.px) / dt, vy = (sy - r.py) / dt;
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  r.ax += (clamp((vx - r.vx) / dt, 1800) - r.ax) * 0.5;
  r.ay += (clamp((vy - r.vy) / dt, 1800) - r.ay) * 0.5;
  r.vx = vx; r.vy = vy; r.px = sx; r.py = sy;

  const ex = -r.ax, ey = MM_GRAVITY - r.ay;       // gravity minus the body's own acceleration
  const n = Math.ceil(dt / 0.008), h = dt / n;
  for (let i = 0; i < n; i++) {
    let a = c.angle;
    if (c.state === 'flying') {
      a += c.spin * h; r.w = c.spin;
    } else {
      a = ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const acc = c.state === 'held' ? (Math.sin(a) * ey + Math.cos(a) * ex) / 12 - 90 * a - 6 * r.w : -80 * a - 12 * r.w;
      r.w += acc * h; a += r.w * h;
    }
    c.angle = a;
    for (const l of MM_LIMBS) {
      const q = r.l[l.id];
      const sn = Math.sin(q.a), cs = Math.cos(q.a);
      const ux = sn, uy = -l.s * cs;
      const rest = l.s > 0 ? a : -a;
      let acc = l.s * (ux * ey - uy * ex) / l.L - l.k * (q.a - rest) - l.d * q.w;
      q.w += acc * h; q.a += q.w * h;
      const lim = l.id === 'head' ? 0.9 : 2.4;
      if (q.a - rest > lim) { q.a = rest + lim; q.w = Math.min(q.w, 0); }
      if (q.a - rest < -lim) { q.a = rest - lim; q.w = Math.max(q.w, 0); }
    }
  }
}

function _mmDrawFisherRagdoll(g, c, x, y) {
  const P = _mmFisherParts(), r = c.rag, a = c.angle, ca = Math.cos(a), sa = Math.sin(a);
  g.translate(x, y + 8);                            // the hip
  for (const l of MM_LIMBS) {
    const q = r.l[l.id];
    g.save();
    g.translate(l.jx * ca - l.jy * sa, l.jx * sa + l.jy * ca);
    if (l.id === 'head') { g.rotate(q.a); g.drawImage(P.head, -7, -15); }
    else { g.rotate(-q.a); const img = l.id.startsWith('leg') ? P.leg : P.arm; g.drawImage(img, l.id.startsWith('leg') ? -2 : -1, 0); }
    g.restore();
    if (l.id === 'legA') { g.save(); g.rotate(a); g.drawImage(P.torso, -7, -14); g.restore(); }
  }
}

// ─── Critters ────────────────────────────────────────────────────────────────
// The frog and the crab can be picked up and flung. They live on a ground point
// (x, y) with a height z above it, so a throw is a little arc: toward the top of
// the screen means toward the sea. Into the sea they splash and float for a
// moment, then find their way home.
const MM_GRAB_R = 15;        // in scene pixels
const MM_GRAVITY = 520;
const MM_MAX_FLING = 330;

function _mmResetCritters() {
  MM.critters = ['frog', 'crab', 'fisher'].map(kind => ({
    kind, off: kind === 'fisher' ? 18 : 6, r: kind === 'fisher' ? 20 : MM_GRAB_R, state: 'idle', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    angle: 0, spin: 0, timer: 0, bounces: 0, face: 0, moving: false, ripple: 0,
    hopping: false, hopT: 0, hx: 0, hy: 0, hdx: 0, hdy: 0,
  }));
  MM.rings = []; MM.drops = [];
  MM.held = null; MM.busy = false;
}

function _mmHome(c, t) {
  if (c.kind === 'fisher') { const d = _mmDockGeom(); return { x: d.left + 7, y: d.top + 11 }; }
  if (c.kind === 'frog') return { x: Math.round(MM.W * 0.2), y: Math.round(MM.H * 0.9) + 14 };
  // The crab scuttles back and forth, pausing at each end, clear of the signs
  const swing = Math.max(-1, Math.min(1, Math.sin(t * 0.35) * 1.4));
  return { x: Math.round(MM.W * 0.33 + swing * MM.W * 0.07), y: Math.round(MM.H * 0.86) + 6, moving: Math.abs(swing) < 1 };
}

const _mmInWater = c => c.y < _mmShore(c.x) - 2;

// 0 = facing the viewer, then counterclockwise in 45 degree steps (a row of the frog sheet)
function _mmFaceRow(dx, dy) {
  const a = Math.atan2(-dx, dy);
  return Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
}

function _mmSplash(x, y) {
  MM.rings.push({ x, y, age: 0 });
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI * (0.15 + 0.7 * Math.random()), s = 40 + Math.random() * 70;
    MM.drops.push({ x, y, vx: Math.cos(a) * s * 0.6, vy: Math.sin(a) * s, life: 0 });
  }
}

function _mmLand(c) {
  c.z = 0;
  if (_mmInWater(c)) {
    c.state = 'floating'; c.timer = 0; c.ripple = 0;
    c.vx = c.vy = c.vz = 0;
    if (c.kind !== 'fisher') c.angle = c.kind === 'crab' ? Math.PI : 0;   // crab belly up, the others bob head and shoulders
    _mmSplash(c.x, c.y);
    sfxSplash();
    return;
  }
  sfxCritterLand();
  if (-c.vz > 45 && c.bounces < 2) {
    c.vz = -c.vz * 0.4; c.vx *= 0.55; c.vy *= 0.55; c.bounces++; c.z = 0.01;
    return;
  }
  c.state = 'sitting'; c.timer = 0;
  if (c.kind !== 'fisher') c.angle = 0;
  c.vx = c.vy = c.vz = 0;
}

function _mmUpdateCritter(c, t, dt) {
  const home = _mmHome(c, t);
  switch (c.state) {
    case 'idle':
      c.x = home.x; c.y = home.y; c.z = 0; c.angle = 0; c.face = 0; c.moving = !!home.moving;
      break;
    case 'flying': {
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.vz -= MM_GRAVITY * dt;
      c.angle += c.spin * dt;
      if (c.x < 6 || c.x > MM.W - 6) { c.x = Math.max(6, Math.min(MM.W - 6, c.x)); c.vx *= -0.5; }
      if (c.y < MM.horizon + 4) { c.y = MM.horizon + 4; c.vy = 0; }
      if (c.y > MM.H - 3) { c.y = MM.H - 3; c.vy *= -0.4; }
      if (c.z <= 0 && c.vz < 0) _mmLand(c);
      break;
    }
    case 'floating':
      c.timer += dt;
      c.ripple += dt;
      if (c.ripple > 0.75) { c.ripple = 0; MM.rings.push({ x: c.x, y: c.y, age: 0.3 }); }
      if (c.timer > 2.2) { c.state = 'returning'; c.angle = 0; c.hopping = false; c.hopT = 0; }
      break;
    case 'sitting':
      c.timer += dt;
      if (c.timer > 2.2) { c.state = 'returning'; c.hopping = false; c.hopT = 0; }
      break;
    case 'returning': {
      const dx = home.x - c.x, dy = home.y - c.y, d = Math.hypot(dx, dy);
      if (d < 2 && !c.hopping) { c.state = 'idle'; break; }
      // Frogs hop; a crab hops too while it is still in the water, then scuttles
      if (c.hopping || c.kind !== 'crab' || _mmInWater(c)) {
        c.hopT += dt;
        if (!c.hopping) {
          if (c.hopT > 0.18) {
            const hd = Math.min(d, 34);
            c.hopping = true; c.hopT = 0; c.hx = c.x; c.hy = c.y;
            c.hdx = dx / d * hd; c.hdy = dy / d * hd;
            c.face = _mmFaceRow(dx, dy);
          }
        } else {
          const k = c.hopT / 0.4;
          if (k >= 1) { c.x = c.hx + c.hdx; c.y = c.hy + c.hdy; c.z = 0; c.hopping = false; c.hopT = 0; }
          else { c.x = c.hx + c.hdx * k; c.y = c.hy + c.hdy * k; c.z = Math.sin(k * Math.PI) * 9; }
        }
      } else {
        const step = Math.min(d, 70 * dt);
        c.x += dx / d * step; c.y += dy / d * step; c.z = 0;
        c.moving = true;
      }
      break;
    }
  }
  if (c.kind === 'fisher') _mmRagdoll(c, dt);
}

function _mmCrabSprite(step, wave) {
  const cv = MM.crabCv || (MM.crabCv = Object.assign(document.createElement('canvas'), { width: 24, height: 16 }));
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 24, 16);
  const x = 12, y = 6;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) _mmRect(g, '#a8382c', x + side * (5 + i * 2), y + 2 + ((i + step) % 2), 1, 3);
    _mmRect(g, '#d9503e', x + side * 7 - 1, y - 4 - wave, 4, 3);
  }
  _mmRect(g, '#d9503e', x - 5, y, 11, 5);
  _mmRect(g, '#f07a5e', x - 4, y, 9, 1);
  for (const side of [-2, 2]) {
    _mmRect(g, '#a8382c', x + side, y - 2, 1, 2);
    _mmRect(g, '#1a1a2a', x + side, y - 3, 1, 1);
  }
  return cv;
}

function _mmDrawCritter(g, c, t) {
  const gx = Math.round(c.x), gy = Math.round(c.y), z = Math.round(c.z);
  const floating = c.state === 'floating';
  const air = c.state === 'flying' || c.state === 'held';

  if (floating) {
    _mmRect(g, 'rgba(234,250,245,0.7)', gx - 8, gy - 1, 16, 1);
  } else if (c.kind === 'fisher' && c.state === 'idle') {
    // sitting on the pier: no shadow
  } else {
    const k = Math.max(0.35, 1 - c.z / 40);
    _mmBlob(g, `rgba(120,90,50,${(0.3 * k).toFixed(2)})`, gx, gy, Math.round((c.kind === 'crab' ? 6 : 9) * k), c.kind === 'crab' ? 1 : 2);
  }

  g.save();
  if (floating) {                       // only the part above the waterline shows
    g.beginPath(); g.rect(gx - 24, gy - 44, 48, 43); g.clip();
  }
  const sink = floating ? (c.kind === 'fisher' ? 13 : 3) + Math.round(Math.sin(t * 5)) : 0;
  if (c.kind === 'frog') {
    const img = IMAGES.frog_green;
    if (img) {
      let row = 0, col;
      if (air) col = 9 + Math.floor(t * 8) % 2;
      else if (c.hopping) { row = c.face; col = 9; }
      else if (c.state === 'returning') { row = c.face; col = 0; }
      else if (floating) col = Math.floor(t * 3) % 3;
      else {
        const croaking = t % 6 > 4.6;
        col = (croaking ? 4 : 0) + Math.floor(t * (croaking ? 6 : 2)) % 3;
      }
      if (c.state === 'flying') row = _mmFaceRow(c.vx, c.vy - c.vz);
      g.drawImage(img, col * 32, row * 32, 32, 32, gx - 16, gy - 30 - z + sink, 32, 32);
    }
  } else if (c.kind === 'fisher') {
    if (c.state === 'idle' || !c.rag || !c.rag.on) {
      g.translate(gx, gy - c.off - z + sink + Math.round(Math.sin(t * 1.6) * 0.6));
      g.drawImage(_mmFisherSprite(), -10, -19);
    } else {
      _mmDrawFisherRagdoll(g, c, gx, gy - c.off - z + sink);
    }
  } else {
    const wave = air ? Math.floor(t * 12) % 2 : (c.moving ? 0 : Math.floor(t * 3) % 2);
    const step = air ? Math.floor(t * 18) % 2 : (c.moving ? Math.floor(t * 9) % 2 : 0);
    g.translate(gx, gy - 5 - z + sink);
    if (c.angle) g.rotate(c.angle);
    g.drawImage(_mmCrabSprite(step, wave), -12, -7);
  }
  g.restore();
}

function _mmCritters(g, t, dt) {
  if (!MM.critters) _mmResetCritters();
  for (const c of MM.critters) _mmUpdateCritter(c, t, dt);

  // Whoever is further down the beach is in front; anything in the air is on top
  const grounded = MM.critters.filter(c => c.state !== 'flying' && c.state !== 'held').sort((a, b) => a.y - b.y);
  const aloft = MM.critters.filter(c => c.state === 'flying' || c.state === 'held');
  for (const c of grounded) _mmDrawCritter(g, c, t);
  for (const c of aloft) _mmDrawCritter(g, c, t);

  for (let i = MM.rings.length - 1; i >= 0; i--) {
    const r = MM.rings[i];
    r.age += dt;
    if (r.age > 0.8) { MM.rings.splice(i, 1); continue; }
    const radius = 3 + r.age * 20, alpha = (1 - r.age / 0.8).toFixed(2);
    for (let a = 0; a < 16; a++) {
      const ang = a / 16 * Math.PI * 2;
      _mmRect(g, `rgba(234,250,245,${alpha})`, r.x + Math.cos(ang) * radius, r.y + Math.sin(ang) * radius * 0.35, 1, 1);
    }
  }
  for (let i = MM.drops.length - 1; i >= 0; i--) {
    const d = MM.drops[i];
    d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 300 * dt;
    if (d.life > (d.max || 0.55)) { MM.drops.splice(i, 1); continue; }
    if (d.col) _mmRect(g, d.col, d.x, d.y, d.size, d.size);
    else _mmRect(g, '#eafaf5', d.x, d.y, 1, 2);
  }
  _mmCastleStep(dt);
  const fisher = MM.critters.find(c => c.kind === 'fisher');
  MM.rodA = fisher.state === 'idle' ? Math.min(1, (MM.rodA == null ? 1 : MM.rodA) + dt * 2.5) : 0;
  MM.busy = MM.rings.length > 0 || MM.drops.length > 0 || (MM.castle && MM.castle.state !== 'up')
    || MM.critters.some(c => c.state === 'held' || c.state === 'flying' || c.state === 'returning') || MM.rodA < 1;
}

// Pointer handling: grab on press, throw on release
function _mmWireCritters(root) {
  root.style.touchAction = 'none';
  const point = e => {
    const r = MM.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * MM.W / r.width, y: (e.clientY - r.top) * MM.H / r.height };
  };
  const centre = c => ({ x: c.x, y: c.y - c.off - c.z });
  const pick = p => {
    let best = null, nearest = Infinity;
    for (const c of MM.critters || []) {
      const m = centre(c), d = Math.hypot(p.x - m.x, p.y - m.y);
      if (d < c.r && d < nearest) { nearest = d; best = c; }
    }
    return best;
  };
  // Keeps the sprite under the pointer; the ground point follows, clamped to the beach
  const carry = (h, p) => {
    const c = h.c, cx = p.x + h.dx, cy = p.y + h.dy;
    c.x = Math.max(4, Math.min(MM.W - 4, cx));
    c.y = Math.max(MM.horizon + 4, Math.min(MM.H - 3, cy + c.off + 12));
    c.z = Math.max(0, c.y - c.off - cy);
    h.samples.push({ t: performance.now(), x: c.x, y: cy });
    while (h.samples.length > 2 && h.samples[0].t < performance.now() - 110) h.samples.shift();
  };
  const release = e => {
    const h = MM.held;
    if (!h || e.pointerId !== h.id) return;
    MM.held = null;
    root.style.cursor = '';
    const c = h.c, s = h.samples, a = s[0], b = s[s.length - 1];
    const span = (b.t - a.t) / 1000;
    let vx = 0, vy = 0;
    if (span > 0.015 && performance.now() - b.t < 80) { vx = (b.x - a.x) / span; vy = (b.y - a.y) / span; }
    const speed = Math.hypot(vx, vy), cap = Math.min(1, MM_MAX_FLING / Math.max(speed, 1));
    const weight = c.kind === 'fisher' ? 0.65 : 1;   // a grown man does not fly as far
    c.vx = vx * 0.55 * cap * weight; c.vy = vy * 0.55 * cap * weight;
    c.vz = speed > 40 ? 70 + Math.min(speed, 600) * 0.12 : 0;
    if (c.kind === 'fisher') c.spin = Math.max(-7, Math.min(7, (c.rag ? c.rag.w : 0) + (vx >= 0 ? 1 : -1) * Math.min(4, speed * 0.01)));
    else c.spin = c.kind === 'crab' ? (vx >= 0 ? 1 : -1) * Math.min(14, speed * 0.03) : 0;
    if (c.kind !== 'fisher') c.angle = 0;
    c.bounces = 0; c.state = 'flying';
    if (speed > 150) sfxCritterFling();
  };

  root.addEventListener('pointerdown', e => {
    if (!MM.open || e.button !== 0 || e.target.closest('.mm-plank, button, a')) return;
    const p = point(e), c = pick(p);
    if (!c) {
      if (_mmCastleHit(p)) { e.preventDefault(); audioUnlock(); _mmCastleCrumble(); }
      return;
    }
    e.preventDefault();
    root.setPointerCapture(e.pointerId);
    audioUnlock();
    sfxCritterGrab(c.kind);
    const m = centre(c);
    c.state = 'held'; c.hopping = false; c.angle = 0;
    MM.held = { c, id: e.pointerId, dx: m.x - p.x, dy: m.y - p.y, samples: [] };
    carry(MM.held, p);
    root.style.cursor = 'grabbing';
  });
  root.addEventListener('pointermove', e => {
    const h = MM.held;
    if (h) { if (e.pointerId === h.id) carry(h, point(e)); return; }
    if (MM.open && e.pointerType === 'mouse') {
      let cur = '';
      if (!e.target.closest('.mm-plank, button, a')) {
        const p = point(e);
        if (pick(p)) cur = 'grab';
        else if (_mmCastleHit(p) && (!MM.castle || MM.castle.state === 'up')) cur = 'pointer';
      }
      root.style.cursor = cur;
    }
  });
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
}

// ─── Logo ────────────────────────────────────────────────────────────────────
// Hand-plotted letters, painted straight onto the sky with a splash of ink.
const MM_GLYPHS = {
  F: ['1111111', '1111111', '1100000', '1100000', '1111110', '1111110', '1100000', '1100000', '1100000', '1100000', '1100000'],
  I: ['111111', '111111', '001100', '001100', '001100', '001100', '001100', '001100', '001100', '111111', '111111'],
  S: ['0111111', '1111111', '1100000', '1100000', '1111110', '0111111', '0000011', '0000011', '0000011', '1111111', '1111110'],
  H: ['1100011', '1100011', '1100011', '1100011', '1111111', '1111111', '1100011', '1100011', '1100011', '1100011', '1100011'],
  N: ['11000011', '11100011', '11100011', '11110011', '11010011', '11011011', '11001011', '11001111', '11000111', '11000111', '11000011'],
  K: ['11000011', '11000111', '11001110', '11011100', '11111000', '11110000', '11111000', '11011100', '11001110', '11000111', '11000011'],
};

// One letter at double size with rounded corners, a dark outline and a shadow.
function _mmLetter(ch, bands) {
  const rows = MM_GLYPHS[ch];
  const w = rows[0].length * 2, h = rows.length * 2;
  const cell = (x, y) => rows[y >> 1]?.[x >> 1] === '1';
  const solid = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h || !cell(x, y)) return false;
    const dx = x % 2 ? 1 : -1, dy = y % 2 ? 1 : -1;
    return cell(x + dx, y) || cell(x, y + dy);   // trims the outer corners
  };
  const near = (x, y) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (solid(x + i, y + j)) return true;
    return false;
  };
  const c = document.createElement('canvas');
  c.width = w + 4; c.height = h + 5;
  const g = c.getContext('2d');
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) if (near(x, y)) _mmRect(g, 'rgba(30,45,75,0.35)', x + 3, y + 4, 1, 1);
  }
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) {
      if (!near(x, y)) continue;
      let color = '#2a1a16';
      if (solid(x, y)) color = solid(x, y - 1) ? bands[Math.floor(y / h * bands.length)] : '#ffffff';
      _mmRect(g, color, x + 1, y + 1, 1, 1);
    }
  }
  return c;
}

function _mmLogoParts() {
  const letters = [];
  let x = 8;
  for (const [word, bands] of [['FISH', ['#fff0b8', '#ffc75a', '#f2764f']], ['INK', ['#ffffff', '#e4f6f4', '#a6d9e0']]]) {
    for (const ch of word) {
      const img = _mmLetter(ch, bands);
      letters.push({ img, x });
      x += img.width - 4 + 3;
    }
    x += 7;
  }
  return letters;
}

function _mmDrawLogo(t) {
  const c = document.getElementById('mmLogo');
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, c.width, c.height);
  const letters = MM.letters || (MM.letters = _mmLogoParts());

  // Ink splash behind "INK"
  const ink = '#2c3568';
  _mmBlob(g, ink, 107, 24, 30, 15);
  for (const [x, y, r] of [[83, 14, 6], [95, 11, 7], [118, 10, 6], [131, 20, 7], [126, 35, 7], [103, 36, 7], [85, 32, 5],
    [77, 8, 2], [141, 8, 2], [146, 29, 1], [76, 41, 1]]) _mmBlob(g, ink, x, y, r);
  for (const [x, len] of [[91, 9], [110, 6], [121, 11]]) {
    const drip = len + Math.round(Math.sin(t * 1.1 + x));
    _mmRect(g, ink, x, 36, 3, drip);
    _mmBlob(g, ink, x + 1, 36 + drip, 2);
  }
  _mmRect(g, '#6672ad', 90, 11, 5, 1);

  letters.forEach((l, i) => g.drawImage(l.img, l.x, 11 + Math.round(Math.sin(t * 2 - i * 0.8))));
}

// Whole-number scaling keeps every logo pixel the same size.
function _mmSizeLogo() {
  const scale = Math.max(2, Math.round(Math.min(window.innerWidth * 0.92 / 150, window.innerHeight * 0.24 / 50)));
  const c = document.getElementById('mmLogo');
  c.style.width = `${150 * scale}px`;
  c.style.height = `${50 * scale}px`;
}

function _mmDraw(dt) {
  const g = MM.ctx, t = MM.t;
  g.imageSmoothingEnabled = false;
  g.drawImage(MM.back, 0, 0);
  _mmClouds(g, t);
  _mmGulls(g, t);
  _mmSea(g, t);
  _mmSailboat(g, t);
  _mmJumpingFish(g, t, dt);
  _mmFoam(g, t);
  _mmDock(g, t);
  _mmPalm(g, t);
  _mmBeachStuff(g, t);
  _mmCritters(g, t, dt);
  _mmDrawLogo(t);
}

function _mmResize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const scale = Math.max(2, Math.round(Math.min(vw / 360, vh / 220)));
  MM.W = Math.ceil(vw / scale);
  MM.H = Math.ceil(vh / scale);
  MM.canvas.width = MM.W;
  MM.canvas.height = MM.H;
  MM.canvas.style.width = `${MM.W * scale}px`;
  MM.canvas.style.height = `${MM.H * scale}px`;
  MM.horizon = Math.round(MM.H * 0.4);
  MM.shoreY = Math.round(MM.H * 0.67);
  _mmPaintBackdrop();
  _mmResetCritters();
  _mmSizeLogo();
  _mmDraw(0);
}

function _mmLoop(ts) {
  if (!MM.open) return;
  MM.raf = requestAnimationFrame(_mmLoop);
  const dt = Math.min((ts - (MM.last || ts)) / 1000, 0.1);
  // The scene is slow and chunky, 30 frames a second is plenty.
  // (unless something is being flung: that wants every frame)
  if (!MM.busy && MM.last && dt < 1 / 31) return;
  MM.last = ts;
  MM.t += dt;
  _mmDraw(dt);
}

// ─── Wooden signs ────────────────────────────────────────────────────────────
// Each button gets its own plank texture: uneven edges, grain, two nails and an
// optional pointed end, so no two signs look stamped from the same mould.
function _mmPlankTexture(seed, point) {
  const w = 96, h = 22, tip = 9;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const rnd = _mmRand(seed);
  const base = ['#b9814b', '#c28c52', '#ad7743'][seed % 3];

  const top = [], bottom = [];
  for (let x = 0; x < w; x++) {
    top[x] = 1 + (rnd() > 0.88 ? 1 : 0);
    bottom[x] = h - 2 - (rnd() > 0.88 ? 1 : 0);
  }
  const span = (y) => {
    const slant = Math.round(Math.abs(y - h / 2) * tip / (h / 2));
    const left = point === 'left' ? slant : Math.floor(rnd() * 3);
    const right = point === 'right' ? w - slant : w - Math.floor(rnd() * 3);
    return [left, right];
  };
  const rows = [];
  for (let y = 0; y < h; y++) rows[y] = span(y);

  const inside = (x, y) => y >= top[x] && y <= bottom[x] && x >= rows[y][0] && x < rows[y][1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1 < 0 ? 0 : x - 1, y) || !inside(Math.min(w - 1, x + 1), y)
        || y === 0 || y === h - 1 || !inside(x, y - 1) || !inside(x, y + 1)
        || x === 0 || x === w - 1;
      let color = base;
      if (edge) color = '#4a2c17';
      else if (y <= top[x] + 2) color = '#d9a76a';
      else if (y >= bottom[x] - 2) color = '#8d5a31';
      _mmRect(g, color, x, y, 1, 1);
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = 8 + Math.floor(rnd() * (w - 30)), y = 5 + Math.floor(rnd() * (h - 10));
    _mmRect(g, rnd() > 0.35 ? 'rgba(100,60,30,0.45)' : 'rgba(235,190,130,0.5)', x, y, 4 + rnd() * 14, 1);
  }
  const knotX = rnd() > 0.5 ? 16 + rnd() * 6 : w - 26 + rnd() * 6;
  _mmRect(g, '#7a4a28', knotX, h - 8, 5, 3);
  _mmRect(g, '#5a331a', knotX + 1, h - 7, 3, 1);
  for (const x of [8, w - 12]) {
    _mmRect(g, '#3b3b42', x, h / 2 - 1, 3, 3);
    _mmRect(g, '#c9ccd4', x, h / 2 - 1, 1, 1);
    _mmRect(g, 'rgba(60,35,15,0.5)', x + 1, h / 2 + 2, 3, 1);
  }
  return c.toDataURL();
}

// ─── Opening and closing ─────────────────────────────────────────────────────
const MM_PANELS = ['leaderboardPanel', 'howToPanel', 'mmControlsPanel', 'soundPanel'];
// In-game panels that Esc should shut before it brings the menu back
const MM_GAME_PANELS = ['soundPanel', 'gameMenuPanel', 'machinesPanel', 'leaderboardPanel', 'howToPanel'];

function openMenuInGame() {
  MM_GAME_PANELS.forEach(id => document.getElementById(id)?.classList.add('hidden'));
  for (const k in KEYS) KEYS[k] = false;   // don't keep walking behind the menu
  if (typeof resetJoystick === 'function') resetJoystick();
  document.activeElement?.blur();
  showMainMenu(closeMainMenu, true);
}

// Phones have no Esc key, so they get a button (shown by CSS on touch screens)
document.getElementById('menuOpenBtn').addEventListener('click', e => {
  e.stopPropagation();
  if (!MM.open && firstFrameDrawn) openMenuInGame();
});

// A wooden knock for anything pressed while the menu is up
document.addEventListener('click', e => {
  if (MM.open && e.target.closest('.mm-plank, .menu-close, .start-screen-btn, .start-screen-btn-ghost, .start-screen-back, .sound-row input')) {
    sfxMenuClick();
  }
}, true);

// Esc during play brings the beach menu back, but only once there is nothing
// else for Esc to close. Capture phase, so this sees the game as it was before
// the other Escape handlers run. The factory keeps working behind the menu.
window.addEventListener('keydown', e => {
  // firstFrameDrawn (main.js) is false until the game itself is running
  if (e.key !== 'Escape' || e.repeat || MM.open || !firstFrameDrawn) return;

  // These have their own Esc handling: leave the key to them
  if (buildMode.active || petPlaceMode.active || frogPlaceMode.active || blockPopup.open
    || _frogPopupUid !== null || bulkSelect.active
    || document.getElementById('bsPanel').classList.contains('bs-open')) return;

  const panels = MM_GAME_PANELS.map(id => document.getElementById(id))
    .filter(p => p && !p.classList.contains('hidden'));
  if (panels.length) { panels.forEach(p => p.classList.add('hidden')); return; }
  if (blueprint.selecting || blueprint.pasting) {
    blueprint.selecting = blueprint.pasting = false;
    return;
  }

  // Immediate: the open menu has its own Esc listener on this same target,
  // which would otherwise close the menu again on the very same key press.
  e.stopImmediatePropagation();
  audioUnlock();
  openMenuInGame();
}, true);

function _mmClosePanels(except) {
  for (const id of MM_PANELS) {
    if (id !== except) document.getElementById(id)?.classList.add('hidden');
  }
}

function _mmTogglePanel(id, onOpen) {
  const panel = document.getElementById(id);
  if (!panel) return;
  _mmClosePanels(id);
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden') && onOpen) onOpen();
}

function _mmRenderControls() {
  const box = document.getElementById('mmControlsContent');
  box.innerHTML = '';
  appendControlGroups(box);
}

function _mmWire(root) {
  root.querySelectorAll('.mm-plank').forEach((el, i) => {
    el.style.backgroundImage = `url(${_mmPlankTexture(11 + i * 5, el.dataset.point)})`;
    el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') sfxMenuHover(); });
  });
  const on = (id, fn) => document.getElementById(id).addEventListener('click', e => {
    // The panels close themselves on outside clicks - don't let the click that
    // opened one reach those listeners.
    e.stopPropagation();
    fn();
  });
  on('mmPlayBtn', () => {
    _mmClosePanels();
    // From the title the account cards come next, so the signs get out of the
    // way. Mid-game they fade out together with the beach.
    if (!MM.midGame) root.classList.add('playing');
    document.activeElement?.blur();
    MM.onPlay?.();
  });
  on('mmHowToBtn', () => _mmTogglePanel('howToPanel', renderHowTo));
  on('mmLeaderboardBtn', () => _mmTogglePanel('leaderboardPanel', renderLeaderboardPanel));
  on('mmSoundBtn', () => _mmTogglePanel('soundPanel'));
  on('mmControlsBtn', () => _mmTogglePanel('mmControlsPanel', _mmRenderControls));
  on('mmControlsCloseBtn', () => _mmClosePanels());

  // Keep game shortcuts (B, Tab, ...) from acting on the world behind the menu.
  window.addEventListener('keydown', e => {
    if (!MM.open || root.classList.contains('playing')) return;
    if (e.key === 'Escape') {
      const panelOpen = MM_PANELS.some(id => !document.getElementById(id).classList.contains('hidden'));
      if (panelOpen) _mmClosePanels();
      else if (MM.midGame && !e.repeat) closeMainMenu();
    }
    audioUnlock();
    e.stopPropagation();
  }, true);
}

// Without a name the leaderboard panel offers to make one, which would skip
// the account screen that comes after Play. Only show it to named players.
function _mmShowBoardSign(root) {
  const named = !!getLeaderboardName();
  document.getElementById('mmLeaderboardBtn').hidden = !named;
  root.classList.toggle('no-board', !named);
}

// midGame: opened with Esc while playing, so Esc also closes it again
function showMainMenu(onPlay, midGame = false) {
  const root = document.getElementById('mainMenu');
  MM.canvas = document.getElementById('beachCanvas');
  MM.ctx = MM.canvas.getContext('2d');
  MM.onPlay = onPlay;
  MM.midGame = midGame;
  MM.open = true;
  MM.loading = false;
  MM.last = 0;
  cancelAnimationFrame(MM.raf);            // the loading screen's loop, if it is still running
  clearTimeout(MM.hideTimer);              // reopened while still fading out

  const returning = game.fishSold > 0 || game.lifetimeEarned > 0;
  document.getElementById('mmPlayBtn').textContent =
    midGame ? 'Back to Fishing' : returning ? 'Keep Fishing' : 'Start Fishing';
  document.getElementById('mmVersion').textContent = `v${GAME_VERSION}`;
  _mmShowBoardSign(root);

  root.classList.remove('hidden', 'leaving', 'playing', 'loading');
  document.body.classList.add('menu-open');
  if (!MM.wired) { MM.wired = true; _mmWire(root); }
  _mmResize();

  if (midGame) sfxMenuOpen();            // no sound is possible before a first click

  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!still) MM.raf = requestAnimationFrame(_mmLoop);
}

// Safe to call when the menu was never shown.
function closeMainMenu() {
  if (!MM.open) return;
  MM.open = false;
  const wasLoading = MM.loading;
  if (!wasLoading) sfxMenuClose();         // leaving the loading screen is silent
  MM.loading = false;
  cancelAnimationFrame(MM.raf);
  _mmClosePanels();
  document.body.classList.remove('menu-open');
  const root = document.getElementById('mainMenu');
  // Going from the title into the game, the beach breaks up into pixels that
  // shrink away. Anywhere else (Esc back to the game, reduced motion) it just fades.
  if (!MM.midGame && !wasLoading && _mmPixelReveal()) {
    root.classList.add('hidden');
    return;
  }
  root.classList.add('leaving');
  MM.hideTimer = setTimeout(() => root.classList.add('hidden'), 500);
}

// The last frame of the beach is laid over the game in chunky blocks, which
// shrink away from the middle outwards (with some noise) to show the game.
function _mmPixelReveal() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  if (!MM.canvas || !MM.W) return false;
  document.getElementById('mmReveal')?.remove();
  const vw = window.innerWidth, vh = window.innerHeight;
  const rect = MM.canvas.getBoundingClientRect();
  const scale = Math.max(1, Math.round(rect.width / MM.W));
  const cell = scale * 4;
  const cols = Math.ceil(vw / cell), rows = Math.ceil(vh / cell);

  const cv = document.createElement('canvas');
  cv.id = 'mmReveal';
  cv.width = vw; cv.height = vh;
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99;pointer-events:none;image-rendering:pixelated';
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(MM.canvas, rect.left, rect.top, rect.width, rect.height);
  const snap = Object.assign(document.createElement('canvas'), { width: vw, height: vh });
  snap.getContext('2d').drawImage(cv, 0, 0);
  document.body.appendChild(cv);

  // When each block starts to shrink (0..1): near the middle first
  const start = new Float32Array(cols * rows), done = new Uint8Array(cols * rows);
  let max = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const d = Math.hypot((i + 0.5 - cols / 2) / cols, (j + 0.5 - rows / 2) / rows * (rows / cols));
      const v = d + Math.random() * 0.12;
      start[j * cols + i] = v; if (v > max) max = v;
    }
  }
  for (let k = 0; k < start.length; k++) start[k] = start[k] / max * 0.78;

  sfxPixelReveal();
  const SPAN = 0.22, TOTAL = 1100;
  let last = null, elapsed = 0;            // counted frame by frame, so a stall while the game starts up does not eat the effect
  const finish = () => { cv.remove(); };
  const step = now => {
    if (!cv.isConnected) return;
    elapsed += last === null ? 0 : Math.min(now - last, 50);
    last = now;
    const p = Math.min(1, elapsed / TOTAL);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (done[k]) continue;
        const a = (p - start[k]) / SPAN;
        if (a < 0) continue;
        const x = i * cell, y = j * cell;
        g.clearRect(x, y, cell, cell);
        if (a >= 1) { done[k] = 1; continue; }
        const size = Math.ceil(cell * (1 - Math.floor(a * 4) / 4));   // 4 chunky steps
        const o = Math.floor((cell - size) / 2);
        g.drawImage(snap, x + o, y + o, size, size, x + o, y + o, size, size);
      }
    }
    if (p >= 1) finish(); else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(finish, TOTAL + 4000);        // in case frames stop (background tab)
  window.addEventListener('resize', finish, { once: true });
  return true;
}

// ─── Loading ─────────────────────────────────────────────────────────────────
// The title screen is up while the game loads, with a plank progress bar where
// the signs go. showMainMenu then swaps the bar for the signs, and closeMainMenu
// fades it all out when the game starts without a title (after a restart).
function startMenuLoading() {
  MM.canvas = document.getElementById('beachCanvas');
  MM.ctx = MM.canvas.getContext('2d');
  MM.open = true;
  MM.loading = true;
  document.body.classList.add('menu-open');
  _mmShowBoardSign(document.getElementById('mainMenu'));   // same layout as the title, so the logo stays put
  document.getElementById('mmLoadBar').style.backgroundImage = `url(${_mmPlankTexture(23, 'none')})`;
  _mmResize();
  window.addEventListener('resize', () => { if (MM.open) _mmResize(); });
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    _mmWireCritters(document.getElementById('mainMenu'));
    MM.raf = requestAnimationFrame(_mmLoop);
  }
}
startMenuLoading();
