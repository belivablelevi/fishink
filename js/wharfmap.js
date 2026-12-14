// Fish INK - the Wharf's world: map data and the static art. It is built the
// way the game's own islands are: a union of circles carved out of the sea,
// sand on every shore tile, and the very same grass, sand and water tiles
// (js/render.js). One big round island in the middle you can walk on, and
// small islands round it that you can only look at.
// The booths and lighting are in js/wharfart.js; the avatar, camera, labels
// and Wharf bar are in js/wharf.js.

const WHARF_COLS = 40, WHARF_ROWS = 26, WHARF_TOP = 0;
const WHARF_W = WHARF_COLS * TILE_SIZE, WHARF_H = WHARF_ROWS * TILE_SIZE;
const WHARF_SPAWN = { c: 20, r: 13 };

const WH_CENTRE = { c: 20, r: 13 }, WH_RADIUS = 9.5;
// Look-only islands: [centre column, centre row, radius]
const WH_MINI = [
  [4, 4, 3.2], [35, 3.5, 3.4], [2, 12.5, 2.4], [37, 11.5, 3], [5, 21, 3.2], [33.5, 21, 3.8],
  [13.5, 23.8, 2.2], [26, 24, 2.4], [20, 1.4, 1.6], [9, 1.6, 1.8], [30, 1.4, 1.6],
];

// Same union-of-circles carving as the main island; a mini island gets a
// second, smaller lobe so it is not a perfect disc.
const WH_TERRAIN = (() => {
  const t = [];
  // padded to the game's world size so tileAt() can look past the edge safely
  for (let r = 0; r < Math.max(WHARF_ROWS, WORLD_ROWS); r++) t.push(new Uint8Array(Math.max(WHARF_COLS, WORLD_COLS)).fill(T_WATER));
  const carve = circles => {
    for (let r = 0; r < WHARF_ROWS; r++) for (let c = 0; c < WHARF_COLS; c++)
      for (const k of circles) {
        const dx = c + 0.5 - k[0], dy = r + 0.5 - k[1];
        if (dx * dx + dy * dy <= k[2] * k[2]) { t[r][c] = T_EMPTY; break; }
      }
  };
  carve([[WH_CENTRE.c, WH_CENTRE.r, WH_RADIUS]]);
  for (const [cx, cy, rad] of WH_MINI) carve([[cx, cy, rad], [cx + rad * 0.6, cy - rad * 0.35, rad * 0.7]]);
  // Shore: land touching water, exactly as grid.js marks it
  const at = (c, r) => (c < 0 || r < 0 || c >= WHARF_COLS || r >= WHARF_ROWS) ? T_WATER : t[r][c];
  const shore = [];
  for (let r = 0; r < WHARF_ROWS; r++) for (let c = 0; c < WHARF_COLS; c++) {
    if (t[r][c] === T_EMPTY && (at(c - 1, r) === T_WATER || at(c + 1, r) === T_WATER || at(c, r - 1) === T_WATER || at(c, r + 1) === T_WATER)) shore.push([c, r]);
  }
  for (const [c, r] of shore) t[r][c] = T_SHORE;
  return t;
})();

// '.' walkable   '~' not: open water, or one of the look-only islands
const WHARF_GROUND = (() => {
  const rows = [];
  for (let r = 0; r < WHARF_ROWS; r++) {
    let s = '';
    for (let c = 0; c < WHARF_COLS; c++) {
      const dx = c + 0.5 - WH_CENTRE.c, dy = r + 0.5 - WH_CENTRE.r;
      s += (WH_TERRAIN[r][c] !== T_WATER && dx * dx + dy * dy <= WH_RADIUS * WH_RADIUS) ? '.' : '~';
    }
    rows.push(s);
  }
  return rows;
})();

// Everything standing on the ground. c, r, w, h are tiles and are also the
// footprint you can't walk through. `game` marks a Wager Wharf booth and `th`
// is how tall it stands (where its sign hangs).
const WHARF_OBJECTS = [
  { k: 'slots',  game: 'slots', c: 14, r: 9,  w: 3, h: 1, th: 68 },
  { k: 'table',  game: 'flip',  c: 13, r: 15, w: 2, h: 1, th: 84 },
  { k: 'stall',  game: 'net',   c: 23, r: 8,  w: 3, h: 1, th: 78 },
  { k: 'altar',  game: 'rise',  c: 25, r: 14, w: 2, h: 2, th: 78 },
  { k: 'lighthouse', c: 33, r: 20, w: 2, h: 2 },
].map(o => {
  const T = TILE_SIZE;
  return { ...o, x0: o.c * T, y0: o.r * T, x1: (o.c + o.w) * T, y1: (o.r + o.h) * T,
           cx: (o.c + o.w / 2) * T, top: (o.r + o.h) * T - (o.th || 0) };
});

// Tiles you can't walk through because something stands there
const WH_BLOCK = (() => {
  const b = new Uint8Array(WHARF_COLS * WHARF_ROWS);
  for (const o of WHARF_OBJECTS) {
    for (let r = o.r; r < o.r + o.h; r++) for (let c = o.c; c < o.c + o.w; c++) b[r * WHARF_COLS + c] = 1;
  }
  return b;
})();

// ── Small drawing helpers (crisp: no antialiased arcs) ───────────────────────

function _whHash(a, b, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const _whC = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function _whEll(g, cx, cy, rx, ry, col) {
  g.fillStyle = col;
  cx = Math.round(cx); cy = Math.round(cy);
  for (let dy = -ry; dy <= ry; dy++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
    g.fillRect(cx - w, cy + dy, w * 2, 1);
  }
}

// A cast shadow: light from the top left, so it falls right and down
const WH_SHADOW = 'rgba(38,28,72,0.25)';
function _whShadowRect(g, x, y, w, h) { g.fillStyle = WH_SHADOW; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function _whShadowEll(g, cx, cy, rx, ry) { _whEll(g, cx, cy, rx, ry, WH_SHADOW); }

// ── The static layers ─────────────────────────────────────────────────────────
// Drawn with the game's own tile painters. They look at the neighbours through
// tileAt(), so for the moment of drawing the global terrain is this map's.

function _whPaintTiles(wantWater) {
  const T = TILE_SIZE;
  const cv = document.createElement('canvas'); cv.width = WHARF_W; cv.height = WHARF_H;
  const g = cv.getContext('2d');
  const saved = terrain;
  terrain = WH_TERRAIN;
  try {
    for (let r = 0; r < WHARF_ROWS; r++) for (let c = 0; c < WHARF_COLS; c++) {
      const t = WH_TERRAIN[r][c];
      if ((t === T_WATER) !== wantWater) continue;
      drawTile(g, t, c * T, r * T, c, r);
    }
  } finally { terrain = saved; }
  return cv;
}

function _whBuildWater() { return _whPaintTiles(true); }
function _whBuildGround() { return _whPaintTiles(false); }
