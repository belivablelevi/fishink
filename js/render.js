// Fish INK Factory - rendering

const FISH_CELL = 32;
const IMAGES = {};

const COLORS = {
  water:       '#1a4a6e',
  waterShimmer:'#2a6a9e',
  shore:       '#c8a87a',
  ground:      '#2a3a20',
  groundAlt:   '#253618',
  wall:        '#1a1a2a',
  gridLine:    'rgba(255,255,255,0.04)',
  belt:        '#2e2e3a',
  beltEdge:    '#484860',
  beltChevron: 'rgba(140,180,230,0.55)',
  fisher:      '#3a6a4a',
  washer:      '#2a5a8a',
  smoker:      '#5a3a2a',
  icer:        '#2a6a7a',
  stamper:     '#6a4a1a',
  seller:      '#2a8a3a',
  player:      '#e8c87a',
  playerShirt: '#4a7ac8',
  accent:      '#e8a030',
  mint:        '#4dca7c',
  red:         '#e85d4a',
};

const MACHINE_COLORS = {
  [B_WASHER]:  COLORS.washer,
  [B_SMOKER]:  COLORS.smoker,
  [B_ICER]:    COLORS.icer,
  [B_STAMPER]: COLORS.stamper,
};

let beltAnim = 0;

// ── Terrain layer cache ──────────────────────────────────────────────────────
// The procedural terrain (grass speckles, sand grains, edge dithers) never
// changes between edits, so it's rendered ONCE into a world-sized offscreen
// canvas (with the subtle grid lines baked in) and blitted each frame instead
// of re-synthesizing thousands of Math.sin + fillRect calls per frame. The
// animated water sparkle stays dynamic via the _twinkles list collected during
// rebuild (see drawWaterTwinkles).
let _terrainCanvas = null;
let _terrainCtx = null;
let _terrainCacheDirty = true;
const _twinkles = []; // { x, y, phase } in world pixels - sparse water sparkle sites

function invalidateTerrainCache() { _terrainCacheDirty = true; }

function _paintGridLines(g, c0, r0, c1, r1) {
  g.strokeStyle = COLORS.gridLine;
  g.lineWidth = 0.5;
  for (let c = c0; c <= c1; c++) {
    const x = c * TILE_SIZE;
    g.beginPath(); g.moveTo(x, r0 * TILE_SIZE); g.lineTo(x, r1 * TILE_SIZE); g.stroke();
  }
  for (let r = r0; r <= r1; r++) {
    const y = r * TILE_SIZE;
    g.beginPath(); g.moveTo(c0 * TILE_SIZE, y); g.lineTo(c1 * TILE_SIZE, y); g.stroke();
  }
}

function rebuildTerrainCache() {
  const w = WORLD_COLS * TILE_SIZE, h = WORLD_ROWS * TILE_SIZE;
  if (!_terrainCanvas || _terrainCanvas.width !== w || _terrainCanvas.height !== h) {
    _terrainCanvas = document.createElement('canvas');
    _terrainCanvas.width  = w;
    _terrainCanvas.height = h;
    _terrainCtx = _terrainCanvas.getContext('2d');
  }
  _terrainCtx.imageSmoothingEnabled = false;
  _twinkles.length = 0;
  _islandOwner = islandOwners();
  for (let r = 0; r < WORLD_ROWS; r++) {
    for (let c = 0; c < WORLD_COLS; c++) {
      const t = terrain[r][c];
      drawTile(_terrainCtx, t, c * TILE_SIZE, r * TILE_SIZE, c, r, groundAt(c, r));
      // Same hash gates drawWaterTile's old inline sparkle used - collected
      // here once so the per-frame overlay only visits actual sparkle sites.
      if (t === T_WATER && tileHash(c, r, 90) > 0.85) {
        _twinkles.push({
          x: c * TILE_SIZE + 4 + tileHash(c, r, 91) * (TILE_SIZE - 8),
          y: r * TILE_SIZE + 4 + tileHash(c, r, 92) * (TILE_SIZE - 8),
          phase: tileHash(c, r, 93) * Math.PI * 2,
        });
      }
    }
  }
  _paintGridLines(_terrainCtx, 0, 0, WORLD_COLS, WORLD_ROWS);
  _terrainCacheDirty = false;
}

// Repaints a single edited tile plus its 3×3 neighborhood into the cache -
// the edge-blend dither of each neighbor depends on this tile's type, and
// repainting the full 3×3 block (then re-stroking the grid lines clipped to
// it) leaves no seams or double-drawn lines. Twinkle sites are untouched:
// tile edits never convert water, so the collected list stays valid.
function repaintTerrainTile(c, r) {
  if (!_terrainCanvas || _terrainCacheDirty) return; // full rebuild pending anyway
  const g = _terrainCtx;
  const c0 = Math.max(0, c - 1), c1 = Math.min(WORLD_COLS - 1, c + 1);
  const r0 = Math.max(0, r - 1), r1 = Math.min(WORLD_ROWS - 1, r + 1);
  for (let rr = r0; rr <= r1; rr++)
    for (let cc = c0; cc <= c1; cc++)
      drawTile(g, terrain[rr][cc], cc * TILE_SIZE, rr * TILE_SIZE, cc, rr, groundAt(cc, rr));
  g.save();
  g.beginPath();
  g.rect(c0 * TILE_SIZE, r0 * TILE_SIZE, (c1 - c0 + 1) * TILE_SIZE, (r1 - r0 + 1) * TILE_SIZE);
  g.clip();
  _paintGridLines(g, c0, r0, c1 + 1, r1 + 1);
  g.restore();
}

// Animated water sparkle - the only dynamic part of the terrain layer.
function drawWaterTwinkles(ctx, c0, c1, r0, r1) {
  const x0 = c0 * TILE_SIZE, x1 = (c1 + 1) * TILE_SIZE;
  const y0 = r0 * TILE_SIZE, y1 = (r1 + 1) * TILE_SIZE;
  for (const tw of _twinkles) {
    if (tw.x < x0 || tw.x >= x1 || tw.y < y0 || tw.y >= y1) continue;
    const twinkle = (Math.sin(game.time * 2.2 + tw.phase) + 1) / 2;
    if (twinkle > 0.75) {
      ctx.fillStyle = `rgba(255,255,255,${(twinkle - 0.75) * 2})`;
      ctx.fillRect(tw.x - cam.x, tw.y - cam.y, 1.5, 1.5);
    }
  }
}

function draw(ctx, canvas, dt) {
  beltAnim = (beltAnim + dt * effectiveBeltSpeed() * TILE_SIZE) % TILE_SIZE;

  const cw = canvas.width, ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  // Pixel-art game: sprites are drawn nearest-neighbor everywhere. Set once
  // per frame (before save() so it survives restore()) instead of per sprite.
  ctx.imageSmoothingEnabled = false;

  ctx.save();
  ctx.scale(ZOOM, ZOOM);
  const vw = cw / ZOOM, vh = ch / ZOOM;

  // The Wharf (js/wharf.js) is its own scene; the factory keeps running unseen
  if (typeof wharfActive === 'function' && wharfActive()) {
    drawWharf(ctx, vw, vh);
    ctx.restore();
    drawDayNightOverlay(ctx, canvas);   // the same day and night as the island
    drawWharfLights(ctx);               // lamps and windows shine through it
    drawWharfOverlay(ctx);
    drawHUD(ctx, canvas, dt);
    drawRareFlash(ctx, canvas, dt);
    drawToasts(ctx, canvas, dt);
    return;
  }

  const c0 = Math.max(0, Math.floor(cam.x / TILE_SIZE));
  const r0 = Math.max(0, Math.floor(cam.y / TILE_SIZE));
  const c1 = Math.min(WORLD_COLS - 1, Math.ceil((cam.x + vw) / TILE_SIZE));
  const r1 = Math.min(WORLD_ROWS - 1, Math.ceil((cam.y + vh) / TILE_SIZE));

  // Ocean backdrop fills the whole viewport first - at low zoom the view can
  // be wider than the world itself, so without this the area past the map's
  // edge would show empty canvas instead of surrounding sea.
  ctx.fillStyle = COLORS.water;
  ctx.fillRect(0, 0, vw, vh);

  // Terrain + grid - one blit from the cached layer
  if (_terrainCacheDirty || !_terrainCanvas ||
      _terrainCanvas.width  !== WORLD_COLS * TILE_SIZE ||
      _terrainCanvas.height !== WORLD_ROWS * TILE_SIZE) {
    rebuildTerrainCache();
  }
  {
    const bx = c0 * TILE_SIZE, by = r0 * TILE_SIZE;
    const bw = (c1 - c0 + 1) * TILE_SIZE, bh = (r1 - r0 + 1) * TILE_SIZE;
    if (bw > 0 && bh > 0) {
      ctx.drawImage(_terrainCanvas, bx, by, bw, bh, bx - cam.x, by - cam.y, bw, bh);
    }
  }
  drawWaterTwinkles(ctx, c0, c1, r0, r1);

  // Blocks (no fish drawn here)
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const b = blockAt(c, r);
      if (b !== B_NONE) drawBlock(ctx, b, c * TILE_SIZE - cam.x, r * TILE_SIZE - cam.y, c, r);
    }

  // Machine panel hover highlight - pulse the hovered tile above blocks
  if (_highlightedMachineTile) {
    const { c, r } = _highlightedMachineTile;
    const sx = c * TILE_SIZE - cam.x, sy = r * TILE_SIZE - cam.y;
    const pulse = 0.18 + 0.1 * Math.sin(performance.now() / 220);
    ctx.fillStyle = `rgba(255,210,80,${pulse.toFixed(3)})`;
    ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
    ctx.strokeStyle = 'rgba(255,210,80,0.85)';
    ctx.lineWidth = 1.5 / ZOOM;
    ctx.strokeRect(sx + 0.75, sy + 0.75, TILE_SIZE - 1.5, TILE_SIZE - 1.5);
  }

  // Water-body pets - drawn above tiles+blocks so water shimmer never overlaps
  drawWaterPets(ctx, c0, c1, r0, r1);

  // Land frogs - drawn on top of terrain
  drawFrogs(ctx);

  // Pet placement mode overlay - teal pulse on valid target tiles
  if (typeof petPlaceMode !== 'undefined' && petPlaceMode.active) {
    drawPetPlaceOverlay(ctx, c0, c1, r0, r1);
  }

  // Frog placement mode overlay - green pulse on valid land tiles
  if (typeof frogPlaceMode !== 'undefined' && frogPlaceMode.active) {
    drawFrogPlaceOverlay(ctx, c0, c1, r0, r1);
  }

  // Fish - separate pass so they render above all blocks at interpolated positions
  drawAllFish(ctx, c0, c1, r0, r1);

  // Island chests and worker boats - drawn over terrain, under particles
  drawChests(ctx);
  drawWorkers(ctx);

  // Shipping boat - fixed dock the Drone Delivery network sends fish to
  drawBoat(ctx);

  // Fishing Drones in flight - not tied to a single tile, drawn world-wide
  drawDrones(ctx);

  // Delivery drones in flight toward the boat - cosmetic only
  drawDeliveryFlights(ctx);

  // Catch particles (splash/sparkle) - drawn last so they sit on top of everything else
  drawParticles(ctx);

  // Build ghost
  if (buildMode.active) {
    const { c, r } = tileFromMouse(mouseCanvas.x, mouseCanvas.y);

    if (buildMode.boxMode && boxDragStart) {
      // Dragging a box - highlight the whole pending rectangle instead of a
      // single tile, green for a place-drag, red for a remove-drag.
      const c0 = Math.min(boxDragStart.c, c), c1 = Math.max(boxDragStart.c, c);
      const r0 = Math.min(boxDragStart.r, r), r1 = Math.max(boxDragStart.r, r);
      const sx = c0 * TILE_SIZE - cam.x, sy = r0 * TILE_SIZE - cam.y;
      const w  = (c1 - c0 + 1) * TILE_SIZE, h = (r1 - r0 + 1) * TILE_SIZE;
      const removing = boxDragButton === 2;
      ctx.fillStyle   = removing ? 'rgba(232,93,74,0.18)' : 'rgba(77,202,124,0.18)';
      ctx.fillRect(sx, sy, w, h);
      ctx.strokeStyle = removing ? '#e85d4a' : '#4dca7c';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, sy + 1, w - 2, h - 2);
    } else {
      const sx = c * TILE_SIZE - cam.x, sy = r * TILE_SIZE - cam.y;
      const ok = canPlaceBlock(buildMode.selectedId, c, r, buildMode.beltDir) && game.cash >= BLOCK_COSTS[buildMode.selectedId];
      ctx.globalAlpha = 0.5;
      // Any directional transport block (belt, splitter, sorter, recycler,
      // smart router) shows the pending rotation (buildMode.beltDir) rather
      // than whatever the actual tile underneath happens to have stored.
      if (IS_TRANSPORT(buildMode.selectedId)) drawBlock(ctx, buildMode.selectedId, sx, sy, c, r, buildMode.beltDir);
      else drawBlock(ctx, buildMode.selectedId, sx, sy, c, r);
      ctx.globalAlpha = 1;
      // Box mode tints the single-tile cursor sky-blue so it's clear dragging
      // will place/remove a rectangle, not just this tile.
      ctx.strokeStyle = buildMode.boxMode ? '#7ec8e3' : (ok ? '#4dca7c' : '#e85d4a');
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx + 1, sy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
  }

  // Blueprint copy/paste overlay - independent of buildMode, distinct color
  // from the box-drag ghost above so the two tools are never visually confused.
  if (blueprint.selecting && bpDragStart) {
    const { c, r } = tileFromMouse(mouseCanvas.x, mouseCanvas.y);
    const c0 = Math.min(bpDragStart.c, c), c1 = Math.max(bpDragStart.c, c);
    const r0 = Math.min(bpDragStart.r, r), r1 = Math.max(bpDragStart.r, r);
    const sx = c0 * TILE_SIZE - cam.x, sy = r0 * TILE_SIZE - cam.y;
    const w  = (c1 - c0 + 1) * TILE_SIZE, h = (r1 - r0 + 1) * TILE_SIZE;
    ctx.fillStyle = 'rgba(189,131,232,0.18)';
    ctx.fillRect(sx, sy, w, h);
    ctx.strokeStyle = '#bd83e8';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, w - 2, h - 2);
  } else if (blueprint.pasting && activeBlueprint()) {
    const { c, r } = tileFromMouse(mouseCanvas.x, mouseCanvas.y);
    const sx = c * TILE_SIZE - cam.x, sy = r * TILE_SIZE - cam.y;
    // Preview reflects pasteRotation on top of the stored (always-unrotated)
    // clipboard - see getRotatedClipboard() in blueprint.js.
    const clip = getRotatedClipboard();
    const w = clip.w * TILE_SIZE, h = clip.h * TILE_SIZE;
    ctx.fillStyle = 'rgba(189,131,232,0.18)';
    ctx.fillRect(sx, sy, w, h);
    ctx.strokeStyle = '#bd83e8';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, w - 2, h - 2);
    ctx.globalAlpha = 0.6;
    for (const t of clip.tiles) {
      if (t.id === B_NONE) continue;
      const tx = sx + t.dc * TILE_SIZE, ty = sy + t.dr * TILE_SIZE;
      drawBlock(ctx, t.id, tx, ty, c + t.dc, r + t.dr, t.dir);
    }
    ctx.globalAlpha = 1;
  }

  // Player (on top of everything)
  drawPlayer(ctx);

  // Fishing rod - drawn after (on top of) the player, anchored to the
  // casting hand position drawPlayer just computed, so it reads as actually
  // being held rather than floating behind the body.
  drawFishingRod(ctx);

  // Floating catch labels - drawn in world space so coordinates match naturally
  drawFloatTexts(ctx);

  ctx.restore();

  // Atmosphere overlays (screen-space, drawn over the world but under the HUD)
  drawDayNightOverlay(ctx, canvas);

  // HUD (unscaled)
  drawHUD(ctx, canvas, dt);
  // The build menu covers the bottom of the screen, so the held fish bar would peek out under it
  if (!TUT.active && !document.body.classList.contains('build-menu-open')) drawHeldFish(ctx, canvas);
  drawRareFlash(ctx, canvas, dt);
  drawToasts(ctx, canvas, dt);
  drawHoverTooltip(ctx, canvas);
  drawContextChips(ctx, canvas);
  drawTutorialArrow(ctx, canvas);
}

// ─── Floating catch labels ───────────────────────────────────────────────────
// Called inside the ctx.scale(ZOOM,ZOOM) world transform, so ft.wx/wy are
// plain world pixels with cam offset - same as drawPlayer, drawParticles, etc.
function drawFloatTexts(ctx) {
  if (!floatTexts.length) return;
  ctx.save();
  ctx.font = '500 6px "Press Start 2P", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of floatTexts) {
    const t = ft.life / FLOAT_TEXT_LIFE; // 1 → 0
    const alpha = t < 0.4 ? t / 0.4 : 1;
    const x = ft.wx - cam.x;
    const y = ft.wy - cam.y;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 2 / ZOOM;
    ctx.strokeText(ft.text, x, y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, x, y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// ─── Tutorial arrow ──────────────────────────────────────────────────────────
// Points at whatever the active tutorial step wants the player to go to (the
// nearest water/belt/seller - see tutorialTargets() in tutorial.js).
// Bobs in place above the target when it's on screen; otherwise clamps to the
// screen edge and rotates to point off toward it, like a quest-marker compass.
function drawTutorialArrow(ctx, canvas) {
  for (const target of tutorialTargets()) drawTutorialArrowAt(ctx, canvas, target);
}

function drawTutorialArrowAt(ctx, canvas, target) {
  const cw = canvas.width, ch = canvas.height;
  const sx = (target.wx - cam.x) * ZOOM;
  const sy = (target.wy - cam.y) * ZOOM;
  const margin = 40;
  const dx = sx - cw / 2, dy = sy - ch / 2;
  const scaleX = dx !== 0 ? (cw / 2 - margin) / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? (ch / 2 - margin) / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY, 1);
  const onScreen = scale >= 1;
  const ax = cw / 2 + dx * scale;
  const ay = ch / 2 + dy * scale;
  const bob = onScreen ? Math.sin(performance.now() / 200) * 6 : 0;

  // Pulsing highlight box on the target tile itself, so the exact tile reads
  // at a glance instead of just "somewhere under that arrow".
  if (onScreen) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 320);
    const half = TILE_SIZE * ZOOM / 2 - 2 + pulse * 3;
    ctx.save();
    ctx.fillStyle = `rgba(240,208,96,${(0.10 + 0.12 * pulse).toFixed(3)})`;
    ctx.strokeStyle = `rgba(240,208,96,${(0.6 + 0.35 * pulse).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(240,208,96,0.8)';
    ctx.shadowBlur = 10 + pulse * 8;
    roundRect(ctx, ax - half, ay - half, half * 2, half * 2, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(ax, onScreen ? ay - 30 + bob : ay);
  if (!onScreen) ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
  ctx.fillStyle = '#f0d060';
  ctx.strokeStyle = 'rgba(60,36,0,0.85)';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(0, 13); ctx.lineTo(-10, -6); ctx.lineTo(10, -6); ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Label chip above the bobbing arrow (only when the target is on screen -
  // an edge-clamped arrow has no room and is rotated anyway).
  if (onScreen && target.label) drawLabelChip(ctx, ax, ay - 30 + bob - 22, target.label);
}

// Dark rounded chip with a gold border and outlined white text, in the game's
// UI font (Chakra Petch, heaviest loaded weight). `cx, cy` is the chip centre in
// screen pixels. Shared by the tutorial arrows and the contextual key hints.
function drawLabelChip(ctx, cx, cy, text) {
  ctx.save();
  ctx.font = '700 14px "Chakra Petch", sans-serif';
  ctx.letterSpacing = '0.5px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = 'rgba(10,18,16,0.94)';
  ctx.strokeStyle = '#f0d060';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - 12, w, 24, 3);
  ctx.fill();
  ctx.stroke();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(text, cx, cy + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, cx, cy + 1);
  ctx.restore();
}

// Key hints that appear where the player is pointing, so features are found by
// doing rather than by reading: "R: rotate" while placing a belt (until they
// have rotated once) and "E: Upgrade $N" over a machine they can afford.
function drawContextChips(ctx, canvas) {
  const touch = typeof IS_TOUCH !== 'undefined' && IS_TOUCH;

  // Standing still on a beach with a boat available and never having used it:
  // say so. (Nothing else in the game tells you about the boat.)
  if (!touch && !buildMode.active && !player.inBoat && !game.boatUsed && offshoreIslands && offshoreIslands.length > 0
      && typeof TUT !== 'undefined' && !TUT.active && player.walkAmp < 0.1
      && tileAt(Math.floor(player.wx / TILE_SIZE), Math.floor(player.wy / TILE_SIZE)) === T_SHORE) {
    const px = (player.wx - cam.x) * ZOOM, py = (player.wy - cam.y) * ZOOM;
    drawLabelChip(ctx, px, py - 74, 'F: sail to other islands');
  }


  // A pot within reach asks to be broken, wherever the mouse is
  const pot = !buildMode.active && !blockPopup.open ? potInReach() : null;
  if (pot) {
    const x = ((pot.c + 0.5) * TILE_SIZE - cam.x) * ZOOM;
    const y = ((pot.r + 0.5) * TILE_SIZE - 22 - cam.y) * ZOOM - 12;
    drawLabelChip(ctx, x, y, (touch ? 'Interact' : 'E') + ': Break pot');
  }

  if (!hoverTile || blockPopup.open) return;
  const tileTopY = (hoverTile.r * TILE_SIZE - cam.y) * ZOOM;
  const cx = ((hoverTile.c + 0.5) * TILE_SIZE - cam.x) * ZOOM;

  if (buildMode.active) {
    if (!buildMode.menuOpen && !buildMode.boxMode && IS_TRANSPORT(buildMode.selectedId) && !game.rotatedOnce) {
      drawLabelChip(ctx, cx, tileTopY + TILE_SIZE * ZOOM + 18, touch ? 'Tap Rotate to turn it' : 'R: rotate the belt'); // below the tile so it never covers the tutorial's own label above it
    }
    return;
  }
  const id = blockAt(hoverTile.c, hoverTile.r);
  if (!IS_UPGRADABLE(id)) return;
  // The tutorial's own upgrade step already labels the Fisher.
  if (typeof TUT !== 'undefined' && TUT.active && currentStep() && currentStep().id === 'upgrade') return;
  const st = stateAt(hoverTile.c, hoverTile.r);
  const cost = st ? machineUpgradeCost(id, st.level || 0) : null;
  if (cost == null || game.cash < cost) return;
  drawLabelChip(ctx, cx, tileTopY - 16, (touch ? 'Interact' : 'E') + ': Upgrade $' + cost);
}

// ─── Hover tooltips ──────────────────────────────────────────────────────────
const HOVER_TOOLTIP_DELAY = 300; // ms - avoids flashing tooltips while panning the mouse across tiles

// What the hover tooltip shows for a block: a title, a description (wrapped
// when drawn), short stat lines, and the upgrade line (a cost, 'Max level', or
// undefined when the block can't be upgraded).
function tooltipModel(id, c, r) {
  const m = { title: BLOCK_NAMES[id], desc: BLOCK_DESCS[id] || '', stats: [], upgrade: undefined };
  const st = stateAt(c, r);
  if (!st) return m;
  if (IS_UPGRADABLE(id)) {
    const cost = machineUpgradeCost(id, st.level || 0);
    if (st.level > 0) m.stats.push(`Level ${st.level}`);
    m.upgrade = cost == null ? 'Max level' : cost;
  }
  if (id === B_SORTER) {
    m.stats.push(st.sortMode === 'size'
      ? `Mode: by size (${SIZES[st.sortThreshold].name})`
      : `Mode: by rarity (${st.sortCategory})`);
  }
  if (id === B_SMART_ROUTER) {
    const ex = st.routerExits || [true, true, true];
    m.stats.push(`Mode: ${st.routerMode === 'overflow' ? 'overflow' : 'balance'}, ${ex.filter(v => v !== false).length} exits`);
  }
  if (IS_CRATE(id)) m.stats.push(`Holding ${st.carrying.length}/20`);
  if (IS_PACKER(id)) m.stats.push(`Packing ${st.carrying.length}/${st.packTarget}`);
  if (id === B_RECYCLER && st.recycleRarities.length > 0) {
    m.stats.push(`Salvaging: ${st.recycleRarities.join(', ')}`);
  }
  return m;
}

// Greedy word wrap for canvas text (ctx.font must already be set).
function wrapCanvasText(ctx, text, maxW) {
  const out = [];
  let line = '';
  for (const word of String(text).split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (line && ctx.measureText(t).width > maxW) { out.push(line); line = word; }
    else line = t;
  }
  if (line) out.push(line);
  return out;
}

// Tooltip lines for things in the world that aren't blocks: the offshore
// islands' treasure pots. Returns null when (c, r) isn't one.
function worldTooltipLines(c, r) {
  if (!offshoreIslands || offshoreIslands.length <= 1) return null;
  const touch = typeof IS_TOUCH !== 'undefined' && IS_TOUCH;
  for (let i = 1; i < offshoreIslands.length; i++) {
    const isl = offshoreIslands[i];
    const ct = chestTile(isl);
    if (ct.c !== c || ct.r !== r) continue;
    const gates = [5000, 25000, 100000];
    const gate = gates[Math.min(i - 1, gates.length - 1)];
    const lines = ['Treasure Pot'];
    if ((game.lifetimeEarned || 0) < gate) {
      lines.push(`Broken: earn $${gate.toLocaleString()} in total to mend it.`);
    } else {
      const ch = game.islandChests && game.islandChests[`${isl.cx},${isl.cy}`];
      if (!ch || game.time >= ch.nextOpen) {
        lines.push(touch ? 'Whole and ready! Stand next to it and press Interact to smash it open.' : 'Whole and ready! Stand next to it and press E to smash it open.');
      } else {
        const secs = Math.ceil(ch.nextOpen - game.time);
        lines.push(`Broken. It mends itself in ${Math.floor(secs / 60)}m ${secs % 60}s.`);
      }
      lines.push('Pays a share of your cash and a permanent income bonus.');
    }
    if (typeof REGION_NAMES !== 'undefined' && REGION_NAMES[i]) lines.push(`Fishing here: ${REGION_NAMES[i]} species`);
    return lines;
  }
  return null;
}

function drawHoverTooltip(ctx, canvas) {
  if (buildMode.active || blueprint.selecting || blueprint.pasting) return;
  if (!hoverTile || performance.now() - hoverStart < HOVER_TOOLTIP_DELAY) return;
  const { c, r } = hoverTile;
  const id = blockAt(c, r);
  const worldLines = worldTooltipLines(c, r);
  if (id === B_NONE && !worldLines) return;
  const touch = typeof IS_TOUCH !== 'undefined' && IS_TOUCH;
  const model = worldLines
    ? { title: worldLines[0], desc: worldLines.slice(1).join(' '), stats: [], upgrade: undefined }
    : tooltipModel(id, c, r);

  // A narrow card in the game's own UI font: the description wraps into a few
  // short lines instead of one very wide strip.
  const MAXW = 240, padX = 14, padY = 11, descH = 18, statH = 17;
  const F = '"Chakra Petch", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = `500 13px ${F}`;
  const descLines = model.desc ? wrapCanvasText(ctx, model.desc, MAXW) : [];
  ctx.font = `700 12px ${F}`;
  const statLines = model.stats.slice();
  let upgradeText = null;
  if (model.upgrade !== undefined) {
    upgradeText = model.upgrade === 'Max level' ? 'Max level' : (touch ? `Interact: Upgrade $${model.upgrade}` : `Upgrade $${model.upgrade}`);
  }
  let w = 0;
  ctx.font = `700 15px ${F}`; w = Math.max(w, ctx.measureText(model.title).width);
  ctx.font = `500 13px ${F}`; for (const l of descLines) w = Math.max(w, ctx.measureText(l).width);
  ctx.font = `700 12px ${F}`; for (const l of statLines) w = Math.max(w, ctx.measureText(l).width);
  if (upgradeText) w = Math.max(w, ctx.measureText(upgradeText).width + (touch || model.upgrade === 'Max level' ? 0 : 26));
  const boxW = Math.min(MAXW, w) + padX * 2;
  const boxH = padY * 2 + 20 + descLines.length * descH + (descLines.length ? 4 : 0)
             + statLines.length * statH + (upgradeText ? statH + 6 : 0);

  let x = mouseCanvas.x + 18, y = mouseCanvas.y + 4;
  x = Math.min(x, canvas.width - boxW - 8);
  y = Math.min(y, canvas.height - boxH - 8);

  ctx.fillStyle = 'rgba(10,18,16,0.96)';
  roundRect(ctx, x, y, boxW, boxH, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(240,208,96,0.4)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, boxW, boxH, 8); ctx.stroke();

  let ty = y + padY;
  ctx.fillStyle = '#f0d060';
  ctx.font = `700 15px ${F}`;
  ctx.fillText(model.title, x + padX, ty);
  ty += 20 + (descLines.length ? 4 : 0);
  ctx.fillStyle = '#e6efe9';
  ctx.font = `500 13px ${F}`;
  for (const l of descLines) { ctx.fillText(l, x + padX, ty); ty += descH; }
  ctx.fillStyle = '#9fdcc0';
  ctx.font = `700 12px ${F}`;
  for (const l of statLines) { ctx.fillText(l, x + padX, ty); ty += statH; }
  if (upgradeText) {
    ty += 6;
    let tx = x + padX;
    if (!touch && model.upgrade !== 'Max level') {
      // "E" keycap, matching the tutorial's key badges
      ctx.fillStyle = '#e8a030';
      roundRect(ctx, tx, ty - 1, 20, 18, 4); ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.font = `800 12px ${F}`;
      ctx.textAlign = 'center';
      ctx.fillText('E', tx + 10, ty + 1);
      ctx.textAlign = 'left';
      tx += 26;
    }
    ctx.fillStyle = model.upgrade === 'Max level' ? '#b8c8c0' : '#6ee7a0';
    ctx.font = `700 12px ${F}`;
    ctx.fillText(upgradeText, tx, ty + 1);
  }
}

// ─── Day/night lighting ──────────────────────────────────────────────────────
// Smooth continuous overlay - every segment boundary has matching alpha so
// there are no jumps. smoothstep eases each ramp in and out.
function drawDayNightOverlay(ctx, canvas) {
  const p = game.dayTime / DAY_CYCLE_SECONDS; // 0..1 across one full day
  const ss = t => t * t * (3 - 2 * t);       // smoothstep easer
  let color, alpha;

  if (p < 0.05) {                             // deep night (start)
    color = '20,30,60'; alpha = 0.35;
  } else if (p < 0.18) {                      // dawn: night dims, warm glow fades
    const t = ss((p - 0.05) / 0.13);
    const r = Math.round(20  + t * 210);
    const g = Math.round(30  + t * 120);
    const b = Math.round(60  + t * 20);
    color = `${r},${g},${b}`; alpha = 0.35 * (1 - t);
  } else if (p < 0.42) {                      // day: clear
    color = '0,0,0'; alpha = 0;
  } else if (p < 0.52) {                      // dusk approaching
    const t = ss((p - 0.42) / 0.10);
    color = '230,130,70'; alpha = 0.20 * t;
  } else if (p < 0.60) {                      // dusk peak
    color = '230,130,70'; alpha = 0.20;
  } else if (p < 0.75) {                      // evening: warm fades to blue
    const t = ss((p - 0.60) / 0.15);
    const r = Math.round(230 - t * 210);
    const g = Math.round(130 - t * 100);
    const b = Math.round(70  + t * -10);
    color = `${r},${g},${b}`; alpha = 0.20 + t * 0.05;
  } else if (p < 0.92) {                      // night settling in
    const t = ss((p - 0.75) / 0.17);
    color = '20,30,60'; alpha = 0.25 + t * 0.10;
  } else {                                     // deep night (end)
    color = '20,30,60'; alpha = 0.35;
  }

  if (alpha <= 0) return;
  ctx.fillStyle = `rgba(${color},${alpha})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ─── Terrain ─────────────────────────────────────────────────────────────────

// Deterministic 0..1 hash from two ints - same tile always renders the same way
function tileHash(c, r, salt) {
  let x = Math.sin(c * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

// Ground colours. Home (and any island without fish of its own) is HOME_GROUND.
const HOME_GROUND = {
  sand: ['#cfa86f', '#d6b079', '#c8a065', '#dcb886'],
  sandDark: 'rgba(110,80,45,0.35)', sandLight: 'rgba(255,235,195,0.4)',
  grass: '#436b2c',
  bush: ['rgba(30,55,60,0.55)', 'rgba(45,75,55,0.5)'],
  speck: ['rgba(90,125,45,0.4)', 'rgba(30,55,20,0.35)'],
  onSand: 'rgba(80,120,50,0.4)', onGrass: 'rgba(206,170,115,0.4)',
};

function _tintedGround(sand, grass, onSand, onGrass) {
  return {
    ...HOME_GROUND, sand, grass, onSand, onGrass,
    sandDark: 'rgba(60,40,45,0.28)', sandLight: 'rgba(255,245,235,0.35)',
    bush: ['rgba(0,0,0,0.28)', 'rgba(0,0,0,0.18)'],
    speck: ['rgba(255,255,255,0.11)', 'rgba(0,0,0,0.22)'],
  };
}

// One for each offshore island that has its own fish, in offshoreIslands order
const ISLAND_GROUND = [
  // 0: the workers' island (Kelp Forest waters): grey gravel
  { ...HOME_GROUND, gravel: true, grass: '#77746d',
    sand: ['#a39f96', '#a9a59c', '#9d9990', '#afaba2'],
    sandDark: 'rgba(55,52,48,0.35)', sandLight: 'rgba(235,232,224,0.4)',
    onSand: 'rgba(95,92,86,0.5)', onGrass: 'rgba(178,174,164,0.45)' },
  // 1: Tide Pools: wet green sand and sea-teal grass
  _tintedGround(['#b4bd96', '#bbc49d', '#adb68f', '#c1caa4'], '#2c6a60', 'rgba(44,106,96,0.45)', 'rgba(180,189,150,0.4)'),
  // 2: Coral Rubble: pink sand and dry olive grass
  _tintedGround(['#d99a89', '#dfa391', '#d29180', '#e5ab9a'], '#70622f', 'rgba(112,98,47,0.45)', 'rgba(217,154,137,0.45)'),
  // 3: Murky Deep: dusk purple
  _tintedGround(['#8c7d93', '#928399', '#85768c', '#98899f'], '#40395a', 'rgba(64,57,90,0.45)', 'rgba(140,125,147,0.45)'),
];

let _islandOwner = null; // from islandOwners(), redone with the terrain cache

function groundAt(c, r) {
  const i = _islandOwner ? _islandOwner[r * WORLD_COLS + c] : -1;
  return ISLAND_GROUND[i] || HOME_GROUND;
}

// Hand-drawn sand tile: solid base + scattered grain speckles, no sprite assets.
function drawSandTile(ctx, sx, sy, S, c, r, ground) {
  const shades = ground.sand;
  ctx.fillStyle = shades[Math.floor(tileHash(c, r, 1) * shades.length)];
  ctx.fillRect(sx, sy, S, S);

  for (let i = 0; i < 7; i++) {
    const gx = sx + 2 + tileHash(c, r, i * 2 + 10) * (S - 4);
    const gy = sy + 2 + tileHash(c, r, i * 2 + 11) * (S - 4);
    const dark = tileHash(c, r, i * 2 + 12) > 0.5;
    ctx.fillStyle = dark ? ground.sandDark : ground.sandLight;
    ctx.fillRect(gx, gy, 1.5, 1.5);
  }

  drawEdgeBlend(ctx, sx, sy, S, c, r, T_EMPTY, ground.onSand);
}

// Smooth continuous noise (sum of sines) - value at any real (x,y) is the same
// regardless of which tile reads it, so patches drawn from it never seam.
function fieldNoise(x, y) {
  const n = Math.sin(x * 1.3 + y * 2.1) +
            Math.sin(x * 2.7 - y * 1.7) * 0.5 +
            Math.sin(x * 0.6 + y * 0.9) * 0.7;
  return (n + 2.2) / 4.4; // ~0..1
}

// Scatters a few speckles of `color` near whichever edges border a tile of
// `neighborType`, so two adjacent terrain types dither into each other
// instead of meeting at a hard line. Deterministic per tile via tileHash.
function drawEdgeBlend(ctx, sx, sy, S, c, r, neighborType, color) {
  ctx.fillStyle = color;
  const band = 5;
  const edges = [
    { match: tileAt(c - 1, r) === neighborType, x0: 0, x1: band, y0: 0, y1: S },
    { match: tileAt(c + 1, r) === neighborType, x0: S - band, x1: S, y0: 0, y1: S },
    { match: tileAt(c, r - 1) === neighborType, x0: 0, x1: S, y0: 0, y1: band },
    { match: tileAt(c, r + 1) === neighborType, x0: 0, x1: S, y0: S - band, y1: S },
  ];
  let salt = 200;
  for (const e of edges) {
    if (!e.match) { salt += 6; continue; }
    for (let i = 0; i < 5; i++) {
      const px = sx + e.x0 + tileHash(c, r, salt + i * 2) * (e.x1 - e.x0);
      const py = sy + e.y0 + tileHash(c, r, salt + i * 2 + 1) * (e.y1 - e.y0);
      ctx.fillRect(px, py, 1.5, 1.5);
    }
    salt += 6;
  }
}

// Hand-drawn grass tile, styled after a reference pixel-art field: flat base +
// soft speckle dither + larger fuzzy bush patches (continuous noise, multi-tile,
// no per-tile seams) + occasional small flower clusters.
const FLOWER_PALETTE = ['#f3c98a', '#e8748a', '#fdf1d6'];
// The inland tile of a gravel island: flat stones of uneven sizes, each with a
// shadow along its foot
const GRAVEL_STONES = ['#605d57', '#8a877f', '#9c988f', '#6a675f'];
function drawGravelTile(ctx, sx, sy, S, c, r, ground) {
  ctx.fillStyle = ground.grass;
  ctx.fillRect(sx, sy, S, S);
  for (let i = 0; i < 13; i++) {
    const w = tileHash(c, r, i * 5 + 300) > 0.6 ? 4 : tileHash(c, r, i * 5 + 301) > 0.5 ? 3 : 2;
    const x = sx + Math.floor(tileHash(c, r, i * 5 + 302) * (S - w));
    const y = sy + Math.floor(tileHash(c, r, i * 5 + 303) * (S - 3));
    ctx.fillStyle = GRAVEL_STONES[Math.floor(tileHash(c, r, i * 5 + 304) * GRAVEL_STONES.length)];
    ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = 'rgba(40,37,33,0.45)';
    ctx.fillRect(x, y + 2, w, 1);
  }
  drawEdgeBlend(ctx, sx, sy, S, c, r, T_SHORE, ground.onGrass);
}

function drawGrassTile(ctx, sx, sy, S, c, r, ground) {
  if (ground.gravel) { drawGravelTile(ctx, sx, sy, S, c, r, ground); return; }
  ctx.fillStyle = ground.grass;
  ctx.fillRect(sx, sy, S, S);

  // Bush patch strength at this tile, from a low-frequency noise field so
  // patches span several tiles and fade in/out smoothly across borders.
  const bush = fieldNoise(c * 0.22, r * 0.22);
  const speckleCount = bush > 0.6 ? 14 : 6;
  const bushy = bush > 0.6;

  for (let i = 0; i < speckleCount; i++) {
    const px = sx + 1 + tileHash(c, r, i * 2 + 30) * (S - 2);
    const py = sy + 1 + tileHash(c, r, i * 2 + 31) * (S - 2);
    const toneRoll = tileHash(c, r, i * 2 + 32);
    let color;
    if (bushy && toneRoll > 0.35) {
      color = ground.bush[toneRoll > 0.7 ? 0 : 1];
    } else {
      color = ground.speck[toneRoll > 0.5 ? 0 : 1];
    }
    ctx.fillStyle = color;
    ctx.fillRect(px, py, 1.5, 1.5);
  }

  // Rare flower cluster, placed via the same hash so it's stable per tile.
  if (tileHash(c, r, 77) > 0.985) {
    const fx = sx + 5 + tileHash(c, r, 78) * (S - 10);
    const fy = sy + 5 + tileHash(c, r, 79) * (S - 10);
    const palette = FLOWER_PALETTE;
    for (let i = 0; i < 4; i++) {
      const ox = (tileHash(c, r, i * 2 + 80) - 0.5) * 5;
      const oy = (tileHash(c, r, i * 2 + 81) - 0.5) * 5;
      ctx.fillStyle = palette[Math.floor(tileHash(c, r, i + 85) * palette.length)];
      ctx.fillRect(fx + ox, fy + oy, 1.5, 1.5);
    }
  }

  // Sparse decorative rock cluster, drawn procedurally (small flat-shaded
  // pebble blocks + a shadow speckle + a highlight speckle) to match the
  // hand-drawn look of the speckles/flowers above rather than a sprite.
  if (tileHash(c, r, 140) > 0.96) {
    const cx = sx + 5 + tileHash(c, r, 141) * (S - 10);
    const cy = sy + 5 + tileHash(c, r, 142) * (S - 10);
    const pebbleCount = 2 + Math.floor(tileHash(c, r, 143) * 3); // 2-4 pebbles
    for (let i = 0; i < pebbleCount; i++) {
      const ox = (tileHash(c, r, i * 3 + 144) - 0.5) * 7;
      const oy = (tileHash(c, r, i * 3 + 145) - 0.5) * 5;
      const size = 2 + tileHash(c, r, i * 3 + 146) * 2;
      ctx.fillStyle = '#8a8378';
      ctx.fillRect(cx + ox - size / 2, cy + oy - size / 2, size, size);
      ctx.fillStyle = 'rgba(50,45,40,0.5)';
      ctx.fillRect(cx + ox - size / 2, cy + oy + size / 2 - 1, size, 1);
      ctx.fillStyle = 'rgba(210,205,195,0.6)';
      ctx.fillRect(cx + ox - size / 2, cy + oy - size / 2, 1, 1);
    }
  }

  drawEdgeBlend(ctx, sx, sy, S, c, r, T_SHORE, ground.onGrass);
}

// Hand-drawn water tile: flat shade (no gradient - avoids per-tile seams).
// The rare animated sparkle lives in drawWaterTwinkles - this tile is baked
// into the static terrain cache, so nothing time-varying can render here.
const WATER_SHADES = ['#1a4a6e', '#1b4c70', '#194869', '#1c4e72'];
function drawWaterTile(ctx, sx, sy, S, c, r) {
  const shades = WATER_SHADES;
  ctx.fillStyle = shades[Math.floor(tileHash(c, r, 41) * shades.length)];
  ctx.fillRect(sx, sy, S, S);

  // Water-body pets are drawn in a separate post-pass (drawWaterPets) so they
  // always appear above tile shimmer. Nothing to render here.
}

function drawTile(ctx, t, sx, sy, c, r, ground = HOME_GROUND) {
  const S = TILE_SIZE;

  if (t === T_WATER) {
    drawWaterTile(ctx, sx, sy, S, c, r);

  } else if (t === T_SHORE) {
    drawSandTile(ctx, sx, sy, S, c, r, ground);

  } else if (t === T_EMPTY) {
    drawGrassTile(ctx, sx, sy, S, c, r, ground);

  } else if (t === T_CONCRETE) {
    ctx.fillStyle = (c + r) % 2 === 0 ? '#3c3c48' : '#363642';
    ctx.fillRect(sx, sy, S, S);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(sx + 0.5, sy + 0.5, S - 1, S - 1);

  } else if (t === T_WALL) {
    ctx.fillStyle = COLORS.wall;
    ctx.fillRect(sx, sy, S, S);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(sx, sy, S, 2);
  }
}

// ─── Blocks ───────────────────────────────────────────────────────────────────

// Small "Lv N" tag in a block's top-right corner - shown once a placed
// instance has been upgraded at least once, so a stock block stays clean.
function drawLevelBadge(ctx, sx, sy, S, level) {
  if (!level) return;
  ctx.fillStyle = 'rgba(10,18,16,0.85)';
  ctx.fillRect(sx + S - 15, sy + 1, 14, 10);
  ctx.fillStyle = COLORS.accent;
  ctx.font = 'bold 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(level), sx + S - 8, sy + 6.5);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// Shared per-frame constants hoisted out of drawBlock's hot loops.
const STUB_SIDES = [[-1, 0, 'left'], [1, 0, 'right'], [0, -1, 'top'], [0, 1, 'bottom']];
const CONCRETE_BOLTS = [[5, 5], [TILE_SIZE - 5, 5], [5, TILE_SIZE - 5], [TILE_SIZE - 5, TILE_SIZE - 5]];

// forceDir overrides whatever dir is actually stored at (c, r) - used by the
// build ghost so a transport block's pending rotation (buildMode.beltDir)
// shows up before it's actually placed, since stateAt(c, r) for an empty
// tile has no dir of its own to read.
function drawBlock(ctx, id, sx, sy, c, r, forceDir) {
  const S = TILE_SIZE;
  const st = stateAt(c, r);

  if (IS_BELT(id)) {
    const beltDir = BELT_DIRS[forceDir != null ? forceDir : (st && st.dir) || 0];
    drawBelt(ctx, beltDir, sx, sy, S);
    if (id === B_BELT2) drawExpressTrim(ctx, beltDir, sx, sy, S);

  } else if (id === B_SPLITTER) {
    const dirIdx = forceDir != null ? forceDir : (st && st.dir) || 0;
    drawSplitterBelt(ctx, BELT_DIRS[dirIdx], dirIdx, (st && st.altOut) || false, sx, sy, S);

  } else if (id === B_SORTER) {
    const dirIdx = forceDir != null ? forceDir : (st && st.dir) || 0;
    drawSorterBelt(ctx, BELT_DIRS[dirIdx], dirIdx, sx, sy, S);

  } else if (id === B_TELEPORTER) {
    const dirIdx = forceDir != null ? forceDir : (st && st.dir) || 0;
    const hasTarget = !!(st && st.teleportTarget && blockAt(st.teleportTarget.c, st.teleportTarget.r) === B_TELEPORTER);
    drawTeleporterBelt(ctx, BELT_DIRS[dirIdx], dirIdx, hasTarget, sx, sy, S, c, r);

  } else if (id === B_POND) {
    drawPond(ctx, sx, sy, S, c, r);

  } else if (id === B_CRATE || id === B_FISH_DEPOT) {
    // The worker island's depot is drawn as an ordinary storage crate
    const fill = st ? st.carrying.length / (id === B_FISH_DEPOT ? DEPOT_CAPACITY : CRATE_CAPACITY) : 0;
    if (IMAGES.crate) {
      ctx.drawImage(IMAGES.crate, sx + 1, sy + 1, S - 2, S - 2);
    } else {
      ctx.fillStyle = '#5a4226';
      ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
      ctx.fillStyle = '#7a5c38';
      ctx.fillRect(sx + 2, sy + 2, S - 4, 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 2.5, sy + 2.5, S - 5, S - 5);
      // Slatted crate lines
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.5;
      for (const fx of [sx + S * 0.33, sx + S * 0.66]) {
        ctx.beginPath(); ctx.moveTo(fx, sy + 4); ctx.lineTo(fx, sy + S - 4); ctx.stroke();
      }
    }
    // Fill-level bar instead of a progress bar - this block isn't "processing"
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(sx + 3, sy + S - 6, S - 6, 3);
    ctx.fillStyle = fill >= 1 ? '#e85d4a' : '#e8a030';
    ctx.fillRect(sx + 3, sy + S - 6, (S - 6) * fill, 3);

  } else if (id === B_RECYCLER) {
    const dirIdx = forceDir != null ? forceDir : (st && st.dir) || 0;
    const pulse  = st && st.flashAnim > game.time;
    const rarities = (st && st.recycleRarities) || [];
    drawBelt(ctx, BELT_DIRS[dirIdx], sx, sy, S);
    // Sprite is a symmetric 8-point glyph with a gray dot per rarity slot
    // (sprite_0..4 = 0..4 dots lit) - no rotation needed, just pick by count.
    const recyclerSprite = IMAGES['recycler' + Math.min(rarities.length, 4)];
    if (recyclerSprite) {
      if (pulse) { ctx.fillStyle = 'rgba(216,240,160,0.25)'; ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4); }
      // Drawn a touch larger than the belt tile and recentered, so the
      // glyph (and its dots, scaled along with it) reads a little bigger.
      const boxSize = (S - 4) * 1.06;
      const boxX = sx + (S - boxSize) / 2;
      const boxY = sy + (S - boxSize) / 2;
      ctx.drawImage(recyclerSprite, boxX, boxY, boxSize, boxSize);
      drawRecyclerDots(ctx, boxX, boxY, boxSize, rarities);
    } else {
      drawRecyclerIcon(ctx, sx + S / 2, sy + S / 2, rarities, pulse, S);
    }
    drawLevelBadge(ctx, sx, sy, S, st && st.level);

  } else if (id === B_SMART_ROUTER) {
    const dirIdx = forceDir != null ? forceDir : (st && st.dir) || 0;
    // Plain plate, not drawBelt's single-direction scrolling chevrons - this
    // block can send a fish out any of 3 sides, so a one-way arrow stream
    // would misleadingly suggest it only ever flows one way.
    drawJunctionBase(ctx, sx, sy, S);
    // Pick the sprite matching the live route choice (straight/right/left of
    // facing, same relative scheme nextCellFor uses in sim.js: dir, dir+1 is
    // a right turn, dir+3 is a left turn), then rotate it from its drawn
    // orientation (forward = right, the engine's default facing) to match
    // the router's actual facing dir.
    // No fish has set a route yet, or it's been 0.8s since the last one did -
    // show the idle/base icon (highlights the input side) instead of leaving
    // a stale direction lit forever.
    const routeStale = !st || st.routeDir == null || game.time - (st.routeSetAt || 0) > 0.8;
    let sprite;
    if (routeStale) {
      sprite = IMAGES.smartRouterBase;
    } else if (st.routeDir === (dirIdx + 1) % 4) {
      sprite = IMAGES.smartRouterRight;
    } else if (st.routeDir === (dirIdx + 3) % 4) {
      sprite = IMAGES.smartRouterLeft;
    } else {
      sprite = IMAGES.smartRouterStraight;
    }
    if (sprite) {
      const d = BELT_DIRS[dirIdx];
      const angle = Math.atan2(d.dy, d.dx);
      ctx.save();
      ctx.translate(sx + S / 2, sy + S / 2);
      ctx.rotate(angle);
      ctx.drawImage(sprite, -(S - 4) / 2, -(S - 4) / 2, S - 4, S - 4);
      ctx.restore();
    } else {
      drawSmartRouterIcon(ctx, sx + S / 2, sy + S / 2, dirIdx, S);
    }
    // A bar across the edge of any exit that has been switched off
    if (st && st.routerExits) {
      ctx.fillStyle = '#c0392b';
      [dirIdx, (dirIdx + 1) % 4, (dirIdx + 3) % 4].forEach((d, i) => {
        if (st.routerExits[i] !== false) return;
        const v = BELT_DIRS[d], w = S * 0.5, t = 3;
        const mx = sx + S / 2 + v.dx * (S / 2 - t / 2), my = sy + S / 2 + v.dy * (S / 2 - t / 2);
        if (v.dx) ctx.fillRect(mx - t / 2, my - w / 2, t, w); else ctx.fillRect(mx - w / 2, my - t / 2, w, t);
      });
    }

  } else if (IS_PACKER(id)) {
    const target = (st && st.packTarget) || 5;
    const fill = st ? st.carrying.length / target : 0;
    const pulse = st && st.processing;
    if (IMAGES.packer) {
      ctx.drawImage(IMAGES.packer, sx + 1, sy + 1, S - 2, S - 2);
      if (pulse) {
        ctx.fillStyle = 'rgba(232,160,48,0.25)';
        ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
      }
    } else {
      ctx.fillStyle = pulse ? '#7a5c30' : '#5a4226';
      ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
      ctx.fillStyle = pulse ? 'rgba(232,160,48,0.5)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(sx + 2, sy + 2, S - 4, 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 2.5, sy + 2.5, S - 5, S - 5);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(sx + 3, sy + S - 6, S - 6, 3);
    ctx.fillStyle = pulse ? '#e8a030' : '#a78bfa';
    ctx.fillRect(sx + 3, sy + S - 6, (S - 6) * Math.min(1, fill), 3);
    drawLevelBadge(ctx, sx, sy, S, st && st.level);

  } else if (id === B_FISHER) {
    // Tile base
    ctx.fillStyle = COLORS.fisher;
    ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
    // Diagonal highlight
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(sx + 2, sy + 2, S - 4, 6);
    // Small wooden post base the rod is mounted on
    ctx.fillStyle = '#5a4226';
    ctx.fillRect(sx + 6, sy + S - 9, 5, 6);
    // Rod icon - cropped from the shared fishing_gear sheet. Its top row holds
    // 5 color variants left-to-right (wood/tan/gray/red/black); higher upgrade
    // levels step through them so a leveled-up Fisher visibly looks better.
    if (IMAGES.gear) {
      const GEAR_CELL = 32;
      const rodCol = Math.min((st && st.level) || 0, 4);
      ctx.drawImage(IMAGES.gear, rodCol * GEAR_CELL, 0, GEAR_CELL, GEAR_CELL, sx + 4, sy + 2, S - 8, S - 8);
    } else {
      ctx.strokeStyle = '#b08840';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx + 7, sy + S - 7); ctx.lineTo(sx + S - 5, sy + 7); ctx.stroke();
      ctx.strokeStyle = '#7ab8e8';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx + S - 5, sy + 7); ctx.lineTo(sx + S - 5, sy + 16); ctx.stroke();
      // Small fish silhouette dangling on the line
      ctx.fillStyle = '#c8d8a0';
      ctx.beginPath();
      ctx.ellipse(sx + S - 5, sy + 18, 2.5, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = 'butt';
    }
    // Progress bar
    if (st) {
      const t = fisherTimers[`${c},${r}`] || 0;
      const p = 1 - t / (effectiveFisherInterval() * machineSpeedMult(st.level || 0));
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(sx + 3, sy + S - 6, S - 6, 3);
      ctx.fillStyle = '#4dca7c';
      ctx.fillRect(sx + 3, sy + S - 6, (S - 6) * p, 3);
    }
    drawLevelBadge(ctx, sx, sy, S, st && st.level);

  } else if (IS_MACHINE(id)) {
    // Icer/Stamper swap to an "active" sprite frame from the asset pack while
    // actually processing a fish, instead of just sitting on one static pose.
    const active = st && st.processing;
    const sprite = id === B_WASHER ? IMAGES.washer : id === B_SMOKER ? IMAGES.smoker
                 : id === B_ICER   ? (active ? IMAGES.icerActive    : IMAGES.icer)
                 : id === B_STAMPER ? (active ? IMAGES.stamperActive : IMAGES.stamper)
                 : null;
    if (sprite) {
      // Hand-supplied pixel-art sprite (tightly cropped to its content)
      // stands in for the procedural icon
      ctx.drawImage(sprite, sx + 1, sy + 1, S - 2, S - 2);
    } else {
      const col = MACHINE_COLORS[id] || '#444';
      ctx.fillStyle = col;
      ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(sx + 1, sy + 1, S - 2, 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 1.5, sy + 1.5, S - 3, S - 3);
      // Distinct per-machine icon instead of a shared gear glyph
      drawMachineIcon(ctx, id, sx + S / 2, sy + S / 2 - 2);
    }
    if (id === B_WASHER) {
      // Little conveyor nubs on whichever sides actually feed a real belt
      for (const [dc, dr, side] of STUB_SIDES) {
        if (IS_TRANSPORT(blockAt(c + dc, r + dr))) drawConveyorStub(ctx, sx, sy, S, side);
      }
    }
    if (st && st.processing) {
      const def = machineDef(id);
      const p = 1 - st.timer / (def.processTime * machineSpeedMult(st.level || 0));
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(sx + 3, sy + S - 6, S - 6, 3);
      ctx.fillStyle = COLORS.accent;
      ctx.fillRect(sx + 3, sy + S - 6, (S - 6) * p, 3);
    }
    if (st && st.bypassFlash > 0) {
      const a = st.bypassFlash / 0.45;
      ctx.fillStyle = `rgba(220,60,60,${(a * 0.55).toFixed(2)})`;
      ctx.fillRect(sx, sy, S, S);
    }
    drawLevelBadge(ctx, sx, sy, S, st && st.level);
    // Machine fish drawn in drawAllFish

  } else if (id === B_CONCRETE) {
    ctx.fillStyle = '#3c3c48';
    ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(sx + 1.5, sy + 1.5, S - 3, S - 3);
    // Expansion-joint cross and corner bolts for an industrial-floor feel
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(sx + S / 2, sy + 1); ctx.lineTo(sx + S / 2, sy + S - 1);
    ctx.moveTo(sx + 1, sy + S / 2); ctx.lineTo(sx + S - 1, sy + S / 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (const [ox, oy] of CONCRETE_BOLTS) {
      ctx.beginPath(); ctx.arc(sx + ox, sy + oy, 1, 0, Math.PI * 2); ctx.fill();
    }

  } else if (id === B_SELLER) {
    const pulse = st && st.flashAnim > game.time;

    if (IMAGES.sellcrate) {
      ctx.drawImage(IMAGES.sellcrate, sx + 1, sy + 1, S - 2, S - 2);
      if (pulse) {
        ctx.fillStyle = 'rgba(255,227,122,0.25)';
        ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
      }
    } else {
      // Plain crate body
      ctx.fillStyle = '#1f6b34';
      ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(sx + 2, sy + 2, S - 4, 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 2.5, sy + 2.5, S - 5, S - 5);
      // Corner strapping
      ctx.fillStyle = '#143d1e';
      ctx.fillRect(sx + 2, sy + 2, 3, S - 4);
      ctx.fillRect(sx + S - 5, sy + 2, 3, S - 4);

      // "SELL" label sticker on the front face, glowing while a sale is fresh
      ctx.fillStyle = pulse ? '#fff3c0' : '#eee6c8';
      ctx.fillRect(sx + 5, sy + S / 2 - 7, S - 10, 14);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 5.5, sy + S / 2 - 6.5, S - 11, 13);
      ctx.fillStyle = '#1f6b34';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SELL', sx + S / 2, sy + S / 2 + 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }

    // Little conveyor nubs on whichever sides actually feed a real belt
    for (const [dc, dr, side] of STUB_SIDES) {
      if (IS_TRANSPORT(blockAt(c + dc, r + dr))) drawConveyorStub(ctx, sx, sy, S, side);
    }

    // Coin pops up and fades out right after a sale lands
    if (pulse) {
      const k = 1 - (st.flashAnim - game.time) / 0.5; // 0..1 since the sale
      const cy = sy + S / 2 - 10 - k * 16;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath();
      ctx.arc(sx + S / 2, cy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a5a10';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('$', sx + S / 2, cy + 0.5);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

  } else if (id === B_DRONE_FISHER) {
    // The drone itself is drawn by drawDrones() while it's away on a trip;
    // here we just draw the landing pad (dimmed while the drone is out).
    const away  = st && st.dronePhase !== DRONE_UNLOAD;
    const pulse = st && st.flashAnim > game.time;
    if (IMAGES.dronepad) {
      ctx.globalAlpha = away ? 0.6 : 1;
      ctx.drawImage(IMAGES.dronepad, sx + 1, sy + 1, S - 2, S - 2);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#1e3a44';
      ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(sx + 2, sy + 2, S - 4, 6);
      drawHelipadMarking(ctx, sx + S / 2, sy + S / 2, away ? 'rgba(93,208,232,0.35)' : '#5ad0e8');
    }
    if (!away) drawDroneSprite(ctx, sx + S / 2, sy + S / 2, pulse);
    if (st && st.carrying.length > 0) {
      ctx.fillStyle = '#9fe8ff';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`x${st.carrying.length}`, sx + S / 2, sy + 3);
    }
    drawLevelBadge(ctx, sx, sy, S, st && st.level);

  } else if (id === B_DRONE_DELIVERY) {
    const pulse = st && st.flashAnim > game.time;
    if (IMAGES.droneDeliveryBase) {
      // Liftoff animation plays once per sale: base -> ship1 -> ship2 -> ship1 -> base,
      // paced across the same 0.5s window the pulse flash uses (sim.js sets flashAnim = now + 0.5).
      let frame = IMAGES.droneDeliveryBase;
      if (pulse) {
        const k = 1 - (st.flashAnim - game.time) / 0.5;
        if (k < 0.25)      frame = IMAGES.droneDeliveryShip1;
        else if (k < 0.5)  frame = IMAGES.droneDeliveryShip2;
        else if (k < 0.75) frame = IMAGES.droneDeliveryShip1;
      }
      ctx.drawImage(frame, sx + 1, sy + 1, S - 2, S - 2);
    } else {
      ctx.fillStyle = '#3a2444';
      ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(sx + 2, sy + 2, S - 4, 6);
      drawHelipadMarking(ctx, sx + S / 2, sy + S / 2, pulse ? 'rgba(240,200,255,0.5)' : 'rgba(184,107,220,0.4)');
      ctx.strokeStyle = pulse ? '#f0c8ff' : '#b86bdc';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      const cx = sx + S / 2, cy = sy + S / 2 + 3, lift = pulse ? 6 : 0;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 6 - lift);
      ctx.lineTo(cx, cy - 6 - lift);
      ctx.lineTo(cx - 4, cy - 2 - lift);
      ctx.moveTo(cx, cy - 6 - lift);
      ctx.lineTo(cx + 4, cy - 2 - lift);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    drawLevelBadge(ctx, sx, sy, S, st && st.level);
  }
}

// Distinct icon per processing machine so the four no longer read as the
// same gear glyph in a different color.
function drawMachineIcon(ctx, id, cx, cy) {
  if (id === B_WASHER) {
    // Droplet + wave line
    ctx.fillStyle = '#bfe6ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.bezierCurveTo(cx + 5, cy - 1, cx + 5, cy + 5, cx, cy + 7);
    ctx.bezierCurveTo(cx - 5, cy + 5, cx - 5, cy - 1, cx, cy - 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,80,120,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 3, cy + 2); ctx.lineTo(cx + 3, cy + 2); ctx.stroke();

  } else if (id === B_SMOKER) {
    // Chimney stack + curling smoke wisps
    ctx.fillStyle = '#caa882';
    ctx.fillRect(cx - 3, cy + 1, 6, 6);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const off = i * 5 - 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + off, cy);
      ctx.quadraticCurveTo(cx + off + 3, cy - 5, cx + off - 1, cy - 9);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

  } else if (id === B_ICER) {
    // Six-armed snowflake
    ctx.strokeStyle = '#cdf3ff';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let a = 0; a < 6; a++) {
      const ang = a * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * 7, cy + Math.sin(ang) * 7);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

  } else if (id === B_STAMPER) {
    // Round wax-seal stamp with a checkmark
    ctx.fillStyle = '#e8c060';
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6a4a1a';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 2.5, cy);
    ctx.lineTo(cx - 0.5, cy + 2);
    ctx.lineTo(cx + 3, cy - 2.5);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

// Small two-pronged fork glyph shared by Splitter/Sorter - visually marks a
// belt tile as "routes to one of two sides" instead of a plain straight run.
// Shared directional arrow (shaft + filled triangular head) used by the
// Splitter/Sorter icons below to show an actual outgoing direction instead
// of an abstract glyph - the arrow always points exactly where the fish goes.
function drawDirArrow(ctx, cx, cy, dir, len, color, lineWidth, headSize) {
  const ex = cx + dir.dx * len, ey = cy + dir.dy * len;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.lineCap = 'butt';
  drawArrowHead(ctx, ex, ey, dir, color, headSize);
}

// Filled triangular arrowhead pointing along `dir`, tip at (ex, ey) - split
// out of drawDirArrow so callers that draw their own shaft (e.g. the Smart
// Router's through-line) can still get a matching head.
function drawArrowHead(ctx, ex, ey, dir, color, headSize) {
  const ang = Math.atan2(dir.dy, dir.dx);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ex + Math.cos(ang) * headSize, ey + Math.sin(ang) * headSize);
  ctx.lineTo(ex - Math.cos(ang - 0.5) * headSize, ey - Math.sin(ang - 0.5) * headSize);
  ctx.lineTo(ex - Math.cos(ang + 0.5) * headSize, ey - Math.sin(ang + 0.5) * headSize);
  ctx.closePath();
  ctx.fill();
}

// Splitter: draws both possible exits (straight-ahead vs. one turn) as two
// distinctly colored arrows so the routing is obvious at a glance, and
// brightens whichever one the *next* item will actually take (altOut).
function drawSplitterIcon(ctx, cx, cy, dirIdx, altOut, S) {
  const straight = BELT_DIRS[dirIdx];
  const turn     = BELT_DIRS[(dirIdx + 1) % 4];
  const len = S * 0.32;
  drawDirArrow(ctx, cx, cy, straight, len, altOut ? 'rgba(232,196,63,0.35)' : '#e8c43f', altOut ? 1.5 : 2.5, altOut ? 2.5 : 4);
  drawDirArrow(ctx, cx, cy, turn,     len, altOut ? '#5ad0e8' : 'rgba(90,208,232,0.35)', altOut ? 2.5 : 1.5, altOut ? 4 : 2.5);
}

// Sorter: "big fish" exit one way (thick orange arrow), "small fish" exit
// the opposite way (thin blue arrow), split by a center divider line along
// the perpendicular axis - so each side visually owns one output direction.
function drawSorterIcon(ctx, cx, cy, dirIdx, S) {
  const big   = BELT_DIRS[dirIdx];
  const small = BELT_DIRS[(dirIdx + 2) % 4];
  const horizontal = big.dx !== 0;

  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (horizontal) { ctx.moveTo(cx, cy - S / 2 + 3); ctx.lineTo(cx, cy + S / 2 - 3); }
  else            { ctx.moveTo(cx - S / 2 + 3, cy); ctx.lineTo(cx + S / 2 - 3, cy); }
  ctx.stroke();

  drawDirArrow(ctx, cx, cy, big,   S * 0.34, '#e8a030', 3,   4.5);
  drawDirArrow(ctx, cx, cy, small, S * 0.30, '#5aa8e8', 1.6, 2.5);
}

// Teleporter: two concentric rings (purple outer, sky-blue inner) with a
// slowly rotating inner swirl while it has a valid destination, plus the
// same output-direction arrow convention as Sorter/Smart Router. With no
// destination set (or one that was auto-cleared because the target tile
// stopped being a Teleporter), both rings desaturate to gray and the swirl
// stops, so a broken link reads as "broken" at a glance without opening
// the settings popup.
// Teleporter's own belt skin - drawn exactly like drawBelt (rotated per
// direction, frame chosen off the shared beltAnim clock) rather than as a
// separate icon overlay, swapping its whole 6-frame set between unlinked
// (dark) and linked (cyan-glow) instead of just recoloring a procedural icon.
const TELEPORTER_BASE_KEYS   = ['teleporterBase0', 'teleporterBase1', 'teleporterBase2', 'teleporterBase3', 'teleporterBase4', 'teleporterBase5'];
const TELEPORTER_ACTIVE_KEYS = ['teleporterActive0', 'teleporterActive1', 'teleporterActive2', 'teleporterActive3', 'teleporterActive4', 'teleporterActive5'];

// Returns the 1-based display number for a teleporter at (tc, tr), sorted
// in row-major order across all placed teleporters. Numbering is cached and
// only recomputed when teleporter membership changes (teleporterRev bumps in
// grid.js) - the old per-frame full-world scan was O(teleporters × world).
let _teleNums = new Map();
let _teleNumsRev = -1;

function teleporterDisplayNum(tc, tr) {
  if (_teleNumsRev !== teleporterRev) {
    _teleNums.clear();
    // Registry keys sort ascending exactly into row-major order.
    const keys = Array.from(blockIndex.teleporters).sort((a, b) => a - b);
    for (let i = 0; i < keys.length; i++) _teleNums.set(keys[i], i + 1);
    _teleNumsRev = teleporterRev;
  }
  return _teleNums.get(regKey(tc, tr)) || _teleNums.size + 1;
}

function drawTeleporterBelt(ctx, dir, dirIdx, hasTarget, sx, sy, S, c, r) {
  const keys = hasTarget ? TELEPORTER_ACTIVE_KEYS : TELEPORTER_BASE_KEYS;
  const frameIdx = Math.floor((beltAnim / TILE_SIZE) * keys.length) % keys.length;
  const sprite = IMAGES[keys[frameIdx]];
  if (sprite) {
    const angle = Math.atan2(dir.dy, dir.dx);
    const drawSize = S + 2;
    ctx.save();
    ctx.translate(sx + S / 2, sy + S / 2);
    ctx.rotate(angle);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
  } else {
    // Fallback: original belt + procedural ring icon.
    drawBelt(ctx, dir, sx, sy, S);
    drawTeleporterIcon(ctx, sx + S / 2, sy + S / 2, dirIdx, hasTarget, S);
  }

  // Number badge in top-left corner - "T1", "T2", etc.
  if (c != null && r != null) {
    const n = teleporterDisplayNum(c, r);
    const label = 'T' + n;
    const bw = 4 + label.length * 5;
    ctx.fillStyle = 'rgba(10,18,30,0.82)';
    ctx.fillRect(sx + 1, sy + 1, bw, 10);
    ctx.fillStyle = '#7ee8fa';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx + 3, sy + 6.5);
    ctx.textBaseline = 'alphabetic';
  }
}

// Splitter: same treatment as the Teleporter above - a dedicated 4-frame
// animated skin replaces the belt-underneath + fork-icon-overlay combo
// entirely, sharing the same beltAnim clock and per-direction rotation. Only
// one art set was supplied (no separate altOut variant), so the "which exit
// is active" cue the procedural icon used to show is dropped along with it.
const SPLITTER_KEYS = ['splitter0', 'splitter1', 'splitter2', 'splitter3'];

function drawSplitterBelt(ctx, dir, dirIdx, altOut, sx, sy, S) {
  const frameIdx = Math.floor((beltAnim / TILE_SIZE) * SPLITTER_KEYS.length) % SPLITTER_KEYS.length;
  const sprite = IMAGES[SPLITTER_KEYS[frameIdx]];
  if (sprite) {
    const angle = Math.atan2(dir.dy, dir.dx);
    const drawSize = S + 2;
    ctx.save();
    ctx.translate(sx + S / 2, sy + S / 2);
    ctx.rotate(angle);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    return;
  }

  // Fallback: original belt + procedural fork icon, only reachable if the
  // splitter sprites fail to load.
  drawBelt(ctx, dir, sx, sy, S);
  drawSplitterIcon(ctx, sx + S / 2, sy + S / 2, dirIdx, altOut, S);
}

// Sorter: same treatment as the Splitter/Teleporter above - a dedicated
// 6-frame animated skin (matching belt-0..5's frame count) replaces the
// belt-underneath + orange/blue-arrow-icon-overlay combo entirely. The new
// art has no per-output color distinction, so (like the Splitter) the
// "which side is matching vs. non-matching" cue the procedural icon used to
// show is dropped along with it.
const SORTER_KEYS = ['sorter0', 'sorter1', 'sorter2', 'sorter3', 'sorter4', 'sorter5'];

function drawSorterBelt(ctx, dir, dirIdx, sx, sy, S) {
  const frameIdx = Math.floor((beltAnim / TILE_SIZE) * SORTER_KEYS.length) % SORTER_KEYS.length;
  const sprite = IMAGES[SORTER_KEYS[frameIdx]];
  if (sprite) {
    const angle = Math.atan2(dir.dy, dir.dx);
    const drawSize = S + 2;
    ctx.save();
    ctx.translate(sx + S / 2, sy + S / 2);
    ctx.rotate(angle);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    return;
  }

  // Fallback: original belt + procedural orange/blue arrow icon, only
  // reachable if the sorter sprites fail to load.
  drawBelt(ctx, dir, sx, sy, S);
  drawSorterIcon(ctx, sx + S / 2, sy + S / 2, dirIdx, S);
}

// Teleporter: two concentric rings (purple outer, sky-blue inner) with a
// slowly rotating inner swirl while it has a valid destination, plus the
// same output-direction arrow convention as Sorter/Smart Router. With no
// destination set (or one that was auto-cleared because the target tile
// stopped being a Teleporter), both rings desaturate to gray and the swirl
// stops, so a broken link reads as "broken" at a glance without opening
// the settings popup.
function drawTeleporterIcon(ctx, cx, cy, dirIdx, hasTarget, S) {
  const outerColor = hasTarget ? '#a78bfa' : '#6b6b78';
  const innerColor = hasTarget ? '#7ec8e3' : '#888892';

  ctx.strokeStyle = outerColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = innerColor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.22, 0, Math.PI * 2);
  ctx.stroke();

  if (hasTarget) {
    const spin = game.time * 2.2;
    ctx.strokeStyle = innerColor;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a0 = spin + i * Math.PI;
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.14, a0, a0 + Math.PI * 0.7);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  drawDirArrow(ctx, cx, cy, BELT_DIRS[dirIdx], S * 0.3, outerColor, 2, 3.5);
}

// Pixel positions (fraction of the 32x32 recycler sprite) of each baked-in
// gray dot, keyed by which arm tip it sits on - reverse-engineered from the
// sprite_1..4 source PNGs since each dot count uses a different fixed
// arrangement (count 3 swaps one diagonal for the top arm) rather than
// simply adding one more dot to the previous arrangement.
const RECYCLER_DOT_POS = {
  N:  [0.517, 0.221], NE: [0.746, 0.287], SE: [0.718, 0.718],
  SW: [0.287, 0.71], NW: [0.287, 0.287],
};
// Which arm tips light up for each rarity count, in clockwise-from-top
// order - this is the order rarities[] maps onto when recoloring the dots.
const RECYCLER_DOT_ORDER = {
  1: ['NE'], 2: ['NE', 'SW'], 3: ['N', 'SE', 'SW'], 4: ['NE', 'SE', 'SW', 'NW'],
};

// Paints over the recycler sprite's baked-in gray dots with the actual
// CATEGORY_COLOR of each selected rarity, in the fixed arm-tip layout that
// matching sprite (sprite_1..4) uses for that dot count.
function drawRecyclerDots(ctx, boxX, boxY, boxSize, rarities) {
  const count = Math.min(rarities.length, 4);
  if (count === 0) return;
  const order = RECYCLER_DOT_ORDER[count];
  const dotRad = boxSize * 0.0735;
  for (let i = 0; i < count; i++) {
    const pos = RECYCLER_DOT_POS[order[i]];
    ctx.fillStyle = CATEGORY_COLOR[rarities[i]] || '#fff';
    ctx.beginPath();
    ctx.arc(boxX + pos[0] * boxSize, boxY + pos[1] * boxSize, dotRad, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Recycler: a small recycling-arrows glyph, ringed by one dot per rarity
// currently set to be salvaged (CATEGORY_COLOR) - empty selection (default,
// nothing chosen yet) shows no dots, so it visually reads as a plain belt
// until configured via the E-key popup.
function drawRecyclerIcon(ctx, cx, cy, rarities, pulse, S) {
  ctx.strokeStyle = pulse ? '#d8f0a0' : '#9aca5a';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  const rad = S * 0.19;
  for (let i = 0; i < 3; i++) {
    const a0 = i * (Math.PI * 2 / 3) + game.time * (pulse ? 1.5 : 0);
    const a1 = a0 + Math.PI * 2 / 3 - 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, a0, a1);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  if (rarities.length === 0) return;
  const dotRad = S * 0.36;
  rarities.forEach((cat, i) => {
    const a = -Math.PI / 2 + i * (Math.PI * 2 / Math.max(rarities.length, 1));
    ctx.fillStyle = CATEGORY_COLOR[cat] || '#fff';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * dotRad, cy + Math.sin(a) * dotRad, 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Smart Router's plate - same footprint as a belt (filled square, dark
// outline) but with no directional chevrons, since this block isn't a
// one-way belt; see drawSmartRouterIcon below for the actual flow glyph.
function drawJunctionBase(ctx, sx, sy, S) {
  ctx.fillStyle = COLORS.belt;
  ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 2.5, sy + 2.5, S - 5, S - 5);
}

// Smart Router: a 3-pronged junction glyph (forward/right/left of its facing)
// reading as "this belt can bail out to either side", unlike the Splitter's
// fixed two-way alternation or the Sorter's fixed size split.
function drawSmartRouterIcon(ctx, cx, cy, dirIdx, S) {
  const dirs = [dirIdx, (dirIdx + 1) % 4, (dirIdx + 3) % 4];
  const len = S * 0.3;
  for (const d of dirs) {
    drawDirArrow(ctx, cx, cy, BELT_DIRS[d], len, '#5ad0e8', 2, 3.5);
  }
  ctx.fillStyle = '#5ad0e8';
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, Math.PI * 2);
  ctx.fill();
}

// Helipad-style ring + cross marking shared by both drone pads.
function drawHelipadMarking(ctx, cx, cy, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 4, cy); ctx.lineTo(cx + 4, cy);
  ctx.moveTo(cx, cy - 4); ctx.lineTo(cx, cy + 4);
  ctx.stroke();
}

// Small conveyor nub drawn just inside a machine's own tile edge, hinting at
// a physical link wherever a real belt sits on that side - kept within the
// tile's own bounds so the neighboring belt (drawn separately) never has to
// overdraw it.
function drawConveyorStub(ctx, sx, sy, S, side) {
  const stub = 5, w = 8;
  let x, y, rw, rh;
  if (side === 'left')   { x = sx + 1;         y = sy + S / 2 - w / 2; rw = stub; rh = w; }
  if (side === 'right')  { x = sx + S - 1 - stub; y = sy + S / 2 - w / 2; rw = stub; rh = w; }
  if (side === 'top')    { x = sx + S / 2 - w / 2; y = sy + 1;         rw = w; rh = stub; }
  if (side === 'bottom') { x = sx + S / 2 - w / 2; y = sy + S - 1 - stub; rw = w; rh = stub; }

  ctx.fillStyle = COLORS.belt;
  ctx.fillRect(x, y, rw, rh);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.arc(x + rw / 2, y + rh / 2, 1, 0, Math.PI * 2);
  ctx.fill();
}

// One drawn-moving-right orientation, 4-frame loop - rotated per direction
// the same way the Smart Router icon is, instead of needing 4 sprites per
// direction. Frame choice rides the existing beltAnim clock so the animation
// speed/cycle matches the procedural fallback below exactly.
const BELT_FRAME_KEYS = ['belt0', 'belt1', 'belt2', 'belt3', 'belt4', 'belt5'];

// TEMP DEV TOGGLE - set via window.cheat.procBelt(true) in the console to see
// the original procedural fallback for comparison against the sprite. Remove
// once no longer needed.
let DEBUG_FORCE_PROC_BELT = false;

// Brass rails and a lane divider over a plain belt: the Express Belt tier
function drawExpressTrim(ctx, dir, sx, sy, S) {
  const horiz = dir.dx !== 0;
  ctx.fillStyle = '#d9a83a';
  if (horiz) {
    ctx.fillRect(sx + 1, sy + 1, S - 2, 3);
    ctx.fillRect(sx + 1, sy + S - 4, S - 2, 3);
  } else {
    ctx.fillRect(sx + 1, sy + 1, 3, S - 2);
    ctx.fillRect(sx + S - 4, sy + 1, 3, S - 2);
  }
  ctx.fillStyle = '#f6d982';
  if (horiz) {
    ctx.fillRect(sx + 1, sy + 1, S - 2, 1);
    ctx.fillRect(sx + 1, sy + S - 4, S - 2, 1);
  } else {
    ctx.fillRect(sx + 1, sy + 1, 1, S - 2);
    ctx.fillRect(sx + S - 4, sy + 1, 1, S - 2);
  }
  ctx.fillStyle = 'rgba(246,217,130,0.55)';
  for (let i = 4; i < S - 4; i += 6) {
    if (horiz) ctx.fillRect(sx + i, sy + S / 2 - 1, 3, 2);
    else       ctx.fillRect(sx + S / 2 - 1, sy + i, 2, 3);
  }
}

function drawBelt(ctx, dir, sx, sy, S) {
  const frameIdx = Math.floor((beltAnim / TILE_SIZE) * BELT_FRAME_KEYS.length) % BELT_FRAME_KEYS.length;
  const sprite = DEBUG_FORCE_PROC_BELT ? null : IMAGES[BELT_FRAME_KEYS[frameIdx]];
  if (sprite) {
    const angle = Math.atan2(dir.dy, dir.dx);
    ctx.save();
    ctx.translate(sx + S / 2, sy + S / 2);
    ctx.rotate(angle);
    const drawSize = S + 2;
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    return;
  }

  // Base
  ctx.fillStyle = COLORS.belt;
  ctx.fillRect(sx + 2, sy + 2, S - 4, S - 4);

  // Raised edge (slight 3-D feel)
  ctx.fillStyle = COLORS.beltEdge;
  if (dir.dx !== 0) {
    ctx.fillRect(sx + 2, sy + 2,     S - 4, 2);
    ctx.fillRect(sx + 2, sy + S - 4, S - 4, 2);
  } else {
    ctx.fillRect(sx + 2,     sy + 2, 2, S - 4);
    ctx.fillRect(sx + S - 4, sy + 2, 2, S - 4);
  }

  // Roller bolts at the entry/exit edges for a more mechanical look
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  if (dir.dx !== 0) {
    ctx.beginPath(); ctx.arc(sx + 5, sy + S / 2, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + S - 5, sy + S / 2, 1.3, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(sx + S / 2, sy + 5, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + S / 2, sy + S - 5, 1.3, 0, Math.PI * 2); ctx.fill();
  }

  // Scrolling chevrons
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx + 3, sy + 3, S - 6, S - 6);
  ctx.clip();

  ctx.strokeStyle = COLORS.beltChevron;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';

  const step = 11;
  const chevSize = 4; // half-width of chevron arms

  if (dir.dx !== 0) {
    const off = (dir.dx > 0 ? beltAnim : TILE_SIZE - beltAnim) % step;
    const cy = sy + S / 2;
    for (let x = sx - step + off; x < sx + S + step; x += step) {
      const tip = x + 4 * dir.dx;
      ctx.beginPath();
      ctx.moveTo(x, cy - chevSize);
      ctx.lineTo(tip, cy);
      ctx.lineTo(x, cy + chevSize);
      ctx.stroke();
    }
  } else {
    const off = (dir.dy > 0 ? beltAnim : TILE_SIZE - beltAnim) % step;
    const cx = sx + S / 2;
    for (let y = sy - step + off; y < sy + S + step; y += step) {
      const tip = y + 4 * dir.dy;
      ctx.beginPath();
      ctx.moveTo(cx - chevSize, y);
      ctx.lineTo(cx, tip);
      ctx.lineTo(cx + chevSize, y);
      ctx.stroke();
    }
  }

  ctx.lineCap = 'butt';
  ctx.restore();
}

// ─── Fish rendering (interpolated positions) ──────────────────────────────────

function drawAllFish(ctx, c0, c1, r0, r1) {
  // Draw fish on belts at their smooth interpolated world position
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const id = blockAt(c, r);
      if (!IS_TRANSPORT(id)) continue;
      const st = stateAt(c, r);
      if (!st || !st.item) continue;

      for (const fish of (st.item2 ? [st.item2, st.item] : [st.item])) {
        const p    = fish.progress || 0;
        const { nc, nr } = nextCellFor(c, r, id, st, fish);
        const wx   = (c + 0.5 + (nc - c) * p) * TILE_SIZE - cam.x;
        const wy   = (r + 0.5 + (nr - r) * p) * TILE_SIZE - cam.y;
        // Idle wiggle gives each belt fish a bit of personality - out of phase
        // with every other fish via its own randomized wigglePhase.
        const wob  = Math.sin(game.time * 4 + (fish.wigglePhase || 0)) * 1.5;
        drawFishSprite(ctx, fish, wx, wy + wob, 22);
      }
    }
  }

  // Machine fish (fixed positions, no interpolation needed)
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const id = blockAt(c, r);
      if (!IS_MACHINE(id)) continue;
      const st = stateAt(c, r);
      if (!st) continue;
      const sx = c * TILE_SIZE - cam.x, sy = r * TILE_SIZE - cam.y;
      const S  = TILE_SIZE;
      if (st.inputItem) drawFishSprite(ctx, st.inputItem, sx + 10,     sy + S / 2, 18);
      if (st.item)      drawFishSprite(ctx, st.item,      sx + S - 10, sy + S / 2, 18);
    }
  }
}

function drawDroneSprite(ctx, cx, cy, pulse) {
  const skin = (typeof shopDroneImage === 'function' && shopDroneImage()) || IMAGES.drone;
  if (skin) {
    const size = pulse ? 30 : 28;
    ctx.drawImage(skin, Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
  } else {
    ctx.fillStyle = pulse ? '#9fe8ff' : '#5ad0e8';
    ctx.beginPath(); ctx.arc(cx, cy, pulse ? 6 : 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pulse ? '#dffaff' : '#bdeeff';
    ctx.lineWidth = 1.5;
    for (const [dx, dy] of [[-8,-8],[8,-8],[-8,8],[8,8]]) {
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + dx * 0.7, cy + dy * 0.7); ctx.stroke();
    }
  }
}

// Draws a wooden pier at each offshore island's dock position.
// Treasure pots on non-worker offshore islands. A pot you can claim stands whole
// and glows gold; one you can't (still sealed behind its earnings requirement,
// or mending after being claimed) lies broken. Claiming one shows a brief
// mid-smash frame (smashPot) before it settles into the broken pile.
// Glow colour per pot atlas column (sage, red, lilac, orange), sampled from img/pots.png
const POT_GLOW = ['168,180,140', '224,112,106', '154,122,168', '224,160,80'];
const _potSmashAt = {}; // pot key -> performance.now() when it was last smashed
function smashPot(key) { _potSmashAt[key] = performance.now(); }

function drawChests(ctx) {
  if (!offshoreIslands || offshoreIslands.length <= 1) return;
  const S = TILE_SIZE;
  const VW = ctx.canvas.width / ZOOM;
  const VH = ctx.canvas.height / ZOOM;

  const CHEST_EARN_GATES = [5000, 25000, 100000];
  for (let i = 1; i < offshoreIslands.length; i++) {
    const isl = offshoreIslands[i];
    const ct = chestTile(isl);
    const sx = (ct.c + 0.5) * S - cam.x;
    const sy = (ct.r + 0.5) * S - cam.y;
    if (sx < -S * 3 || sx > VW + S * 3 || sy < -S * 3 || sy > VH + S * 3) continue;

    const idx = Math.min(i - 1, CHEST_EARN_GATES.length - 1);
    const locked = (game.lifetimeEarned || 0) < CHEST_EARN_GATES[idx];
    const key  = `${isl.cx},${isl.cy}`;
    const chst = game.islandChests && game.islandChests[key];
    const ready = !locked && (!chst || game.time >= chst.nextOpen);

    const px = Math.round(sx), py = Math.round(sy);
    if (ready) {
      // Soft pool of light in the pot's own colour (never gold), kept faint
      const pulse = 0.13 + 0.05 * Math.sin(performance.now() / 550);
      ctx.fillStyle = `rgba(${POT_GLOW[(i - 1) % 4]},${pulse.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py + 6, 11, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!IMAGES.pots) continue;
    const smashed = _potSmashAt[key];
    const row = ready ? 0 : (smashed !== undefined && performance.now() - smashed < 350 ? 1 : 2);
    const col = (i - 1) % 4; // one colour per island
    // Cell art rests its feet on row 30; put that just below the tile centre.
    ctx.drawImage(IMAGES.pots, col * 32, row * 32, 32, 32, px - 16, py + 8 - 30, 32, 32);
  }
}

// The worker island's landing: a flagpole with a swallow-tailed pennant that
// has a little fish on it, and a barrel at its foot. Drawn
// from plain pixel rectangles so it sits with the rest of the pixel art.
// (bx, by) is where the pole meets the ground.
function drawWorkerLanding(ctx, bx, by) {
  const px = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

  // Shadows
  px('rgba(0,0,0,0.22)', bx - 6, by - 1, 26, 3);

  // Barrel
  px('#3a2616', bx + 6, by - 11, 9, 11);
  px('#8a5a34', bx + 7, by - 10, 7, 9);
  px('#a9774a', bx + 7, by - 10, 2, 9);
  px('#3d3226', bx + 6, by - 8, 9, 1);
  px('#3d3226', bx + 6, by - 4, 9, 1);
  px('#2a1a0e', bx + 7, by - 11, 7, 1);

  // Stones round the foot of the pole
  px('#6f6b66', bx - 4, by - 3, 8, 3);
  px('#9a9690', bx - 3, by - 3, 6, 2);
  px('#c4c0b8', bx - 3, by - 3, 2, 1);

  // Pole
  px('#4a2f1b', bx - 1, by - 30, 3, 28);
  px('#7a5632', bx - 1, by - 30, 2, 28);
  px('#a47a4a', bx - 1, by - 30, 1, 28);
  px('#8a6a3e', bx - 2, by - 24, 5, 1);
  // Brass ball on top
  px('#a8801f', bx - 2, by - 34, 5, 4);
  px('#e8c43f', bx - 1, by - 34, 3, 3);
  px('#fff2a8', bx - 1, by - 34, 1, 1);

  // Pennant, rippling from the pole out to the tail
  const FISH = ['..XXX....', '.XXXXXX.X', 'XXEXXXXXX', '.XXXXXX.X', '..XXX....'];
  const t = performance.now() / 1000;
  const len = 19, top = by - 29, hgt = 12;
  const colTop = [], colH = [];
  for (let i = 0; i < len; i++) {
    const wave = Math.round(Math.sin(t * 3 - i * 0.5) * (i / len) * 2);
    const taper = Math.round(i * 0.14);
    const y0 = top + wave + taper, h = hgt - taper * 2;
    colTop.push(y0); colH.push(h);
    const x = bx + 2 + i;
    const notch = i > len - 5 ? (i - (len - 5)) * 1.5 : 0;     // swallow tail
    const cutTop = y0 + Math.floor(h / 2 - notch), cutBot = y0 + Math.ceil(h / 2 + notch);
    if (notch > 0) {
      px('#d9503e', x, y0, 1, cutTop - y0);
      px('#d9503e', x, cutBot, 1, y0 + h - cutBot);
    } else {
      px('#d9503e', x, y0, 1, h);
    }
    px('#f07a5e', x, y0, 1, 1);
    px('#a8382c', x, y0 + h - 1, 1, 1);
  }
  px('#7a5632', bx + 2, top - 1, 2, hgt + 2);                   // where it is tied on
  for (let r = 0; r < FISH.length; r++) {
    for (let c = 0; c < FISH[r].length; c++) {
      const ch = FISH[r][c];
      if (ch === '.') continue;
      const i = 5 + c;
      px(ch === 'E' ? '#a8382c' : '#f6e7c1', bx + 2 + i, colTop[i] + Math.floor(colH[i] / 2) - 2 + r, 1, 1);
    }
  }
}

// Worker boats (when outbound/fishing/inbound) and idle worker sprites
// on the worker island (offshoreIslands[0]).
function drawWorkers(ctx) {
  const S = TILE_SIZE;
  const VW = ctx.canvas.width / ZOOM;
  const VH = ctx.canvas.height / ZOOM;

  // Worker island flag - always visible so players can find the island
  const wisl = offshoreIslands && offshoreIslands[0];
  if (wisl) {
    const fx = (wisl.cx + 0.5) * S - cam.x - 4;
    const fy = (wisl.cy - 0.5) * S - cam.y;
    if (fx > -S * 2 && fx < VW + S * 2 && fy > -S * 2 && fy < VH + S * 2) {
      drawWorkerLanding(ctx, Math.round(fx), Math.round(fy + 18));
    }
  }

  if (!game.workers || !game.workers.length) return;

  for (const w of game.workers) {
    const sx = w.wx - cam.x;
    const sy = w.wy - cam.y;
    if (sx < -S * 2 || sx > VW + S * 2 || sy < -S * 2 || sy > VH + S * 2) continue;

    if (w.state === 'idle') {
      const ws = _workerWalkCache.get(w.uid);
      const walkPhase = (ws && ws.walkTimer <= 0) ? ws.walkPhase : 0;
      const facing    = ws ? ws.facing : 1;
      _drawMiniPlayer(ctx, sx, sy, workerLook(w.uid), walkPhase, facing);
    } else if (_workerOnLand(w)) {
      // Still on the island: walk to the shore (or back to the depot) on foot
      _drawMiniPlayer(ctx, sx, sy, workerLook(w.uid), (performance.now() / 260) % 1, w.targetWx < w.wx ? -1 : 1);
    } else {
      // Out on the water: scaled-down player boat
      const angle = Math.atan2(w.targetWy - w.wy, w.targetWx - w.wx);
      // Draw scaled boat hull
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(0.62, 0.62);
      drawBoatHull(ctx, 0, 0, angle);
      // Their own hat (or hair) seen from above
      const look = workerLook(w.uid);
      const hatOff = TILE_SIZE * 1.6 * 0.08;
      const hx = -Math.cos(angle) * hatOff;
      const hy = -Math.sin(angle) * hatOff;
      ctx.fillStyle = look.hatA || look.hair; // brim
      ctx.beginPath(); ctx.arc(hx, hy, look.hat === 'straw' ? 6.5 : 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = look.hatB || look.hair; // crown
      ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2a1808'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(hx, hy, 4.8, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      if (w.state === 'fishing') {
        // Line from the boat out to a little float
        const lineAng = angle + Math.PI / 4;
        const lx = sx + Math.cos(angle) * 10;
        const ly = sy + Math.sin(angle) * 10;
        drawWorkerFloat(ctx, lx, ly, lx + Math.cos(lineAng) * 11, ly + Math.sin(lineAng) * 11, w.uid);
      }
    }
    if (w.state === 'inbound') drawWorkerFishBadge(ctx, sx, sy, w);
  }
}

// A fisherman's float: the same shape of thing as the player's, made small.
// Each one bobs on its own beat. Red top, cream belly, mustard tip.
const WORKER_FLOAT = [
  '..t..',
  '..o..',
  '.ooo.',
  'ohrro',
  'orrro',
  'owwso',
];
function drawWorkerFloat(ctx, lx, ly, fx, fy, uid) {
  const x = Math.round(fx);
  const water = Math.round(fy) + 3;
  const top = water - 6 + Math.round(Math.sin(game.time * 3 + uid * 2.1) * 0.8);

  ctx.strokeStyle = 'rgba(210,230,255,0.7)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(lx, ly);
  ctx.lineTo(x + 0.5, top + 1);
  ctx.stroke();

  // One ripple spreading out from where it sits
  const u = (game.time * 0.8 + uid * 0.37) % 1;
  ctx.fillStyle = '#d6ecf5';
  ctx.globalAlpha = u < 0.5 ? 0.6 : 0.25;
  const rx = 3 + Math.floor(u * 4);
  _plotRing(ctx, x, water, rx, Math.max(1, Math.round(rx * 0.4)), 0, Math.PI * 2);
  ctx.globalAlpha = 1;

  for (let r = 0; r < WORKER_FLOAT.length && top + r < water; r++) {
    for (let c = 0; c < 5; c++) {
      const col = BOBBER_COLORS[WORKER_FLOAT[r][c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x - 2 + c, top + r, 1, 1);
    }
  }
  ctx.fillStyle = '#bfe3ee';
  ctx.fillRect(x - 3, water, 7, 1);
}

// Boats are only for water: a worker is on foot while their tile is land.
function _workerOnLand(w) {
  return _isLand(tileAt(Math.floor(w.wx / TILE_SIZE), Math.floor(w.wy / TILE_SIZE)));
}

// Catch count above a worker coming home
function drawWorkerFishBadge(ctx, sx, sy, w) {
  if (!w.fish || !w.fish.length) return;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.beginPath();
  ctx.roundRect(sx - 9, sy - 24, 18, 9, 2);
  ctx.fill();
  ctx.fillStyle = '#4dca7c';
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`+${w.fish.length}`, sx, sy - 17);
  ctx.textAlign = 'left';
}

// Each hired fisherman looks different. The look comes from their uid, so it
// stays the same across saves, and any five hired in a row never match.
const WORKER_LOOKS = [
  { skin: '#f0d090', vest: '#a8784a', shirt: '#7a5c38', legs: '#5c4a30', hat: 'bucket', hatA: '#8a7550', hatB: '#a8916a', eyes: 'dots',    face: null,      hair: '#5a3a22', scale: 0.52 },
  { skin: '#c98d5c', vest: '#4d7a86', shirt: '#35545e', legs: '#3c3a4a', hat: 'beanie', hatA: '#8e3b2e', hatB: '#b4523c', eyes: 'glasses', face: null,      hair: '#24160e', scale: 0.48 },
  { skin: '#f4c8a0', vest: '#7d8f4a', shirt: '#59673a', legs: '#54412c', hat: 'none',   hatA: null,      hatB: null,      eyes: 'patch',   face: 'beard',   hair: '#b9562a', scale: 0.56 },
  { skin: '#8d5a3a', vest: '#c29a3c', shirt: '#8f6f28', legs: '#2f3f52', hat: 'cap',    hatA: '#2f4f7a', hatB: '#44689a', eyes: 'wide',    face: 'stache',  hair: '#171210', scale: 0.53 },
  { skin: '#e8b888', vest: '#8a5a86', shirt: '#63405f', legs: '#4a4038', hat: 'straw',  hatA: '#b98f3e', hatB: '#d9b35a', eyes: 'sleepy',  face: null,      hair: '#d8c070', scale: 0.46 },
  { skin: '#d9a070', vest: '#a4483a', shirt: '#73322a', legs: '#3a3a34', hat: 'cap',    hatA: '#3f5a36', hatB: '#587a4a', eyes: 'dots',    face: 'beard',   hair: '#8c8c8c', scale: 0.50 },
  { skin: '#f4d0ac', vest: '#c46a2e', shirt: '#8c4a1e', legs: '#38465a', hat: 'none',   hatA: null,      hatB: null,      eyes: 'glasses', face: null,      hair: '#24160e', scale: 0.47 },
];
function workerLook(uid) { return WORKER_LOOKS[((uid || 1) - 1) % WORKER_LOOKS.length]; }

// Draws a miniature fisherman centered at (sx, sy).
// walkPhase: 0–1 walk cycle (0 = standing still). facing: 1=right, -1=left.
function _drawMiniPlayer(ctx, sx, sy, look, walkPhase, facing) {
  // Whole-body bob: peaks once per step, 2 screen-px max - subtle but readable
  const bob = walkPhase ? Math.abs(Math.sin(walkPhase * Math.PI * 2)) * 2 : 0;
  const scale = look.scale;
  const box = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const INK = '#2a1808';
  ctx.save();
  ctx.translate(sx, sy + bob);
  ctx.scale(facing === -1 ? -scale : scale, scale);
  // Legs
  box(look.legs, -4, 4, 3, 8);
  box(look.legs,  1, 4, 3, 8);
  // Body / vest
  box(INK, -7, -9, 14, 14);
  box(look.vest, -6, -8, 12, 13);
  box(look.shirt, -3, -6, 6, 11);
  // Arms
  box(look.skin, -9, -7, 3, 10);
  box(look.skin,  6, -7, 3, 10);
  // Head
  box(INK, -7, -21, 14, 13);
  box(look.skin, -6, -20, 12, 11);
  // Hair shows round the sides
  box(look.hair, -6, -20, 2, look.hat === 'none' ? 8 : 5);
  if (look.hat === 'none') { box(look.hair, -6, -22, 12, 4); box(look.hair, -2, -24, 5, 2); }
  // Eyes, set toward the way they face
  if (look.eyes === 'patch') {
    box(INK, -5, -17, 11, 1); box(INK, -2, -17, 4, 4); box(INK, 3, -16, 2, 3);
  } else if (look.eyes === 'glasses') {
    box('#c89a3a', -3, -17, 4, 4); box('#c89a3a', 2, -17, 4, 4); box('#e8f4ff', -2, -16, 2, 2); box('#e8f4ff', 3, -16, 2, 2);
    box(INK, -1, -15, 1, 1); box(INK, 4, -15, 1, 1);
  } else if (look.eyes === 'wide') {
    box('#ffffff', -2, -17, 3, 4); box('#ffffff', 3, -17, 3, 4); box(INK, -1, -16, 2, 2); box(INK, 4, -16, 2, 2);
  } else if (look.eyes === 'sleepy') {
    box(INK, -2, -15, 3, 1); box(INK, 3, -15, 3, 1);
  } else {
    box(INK, -1, -16, 2, 3); box(INK, 3, -16, 2, 3);
  }
  // Facial hair
  if (look.face === 'beard') { box(look.hair, -4, -12, 10, 4); box(look.hair, -2, -8, 6, 2); }
  if (look.face === 'stache') box(look.hair, -1, -12, 7, 2);
  // Hat
  if (look.hat === 'bucket') {
    box(INK, -8, -23, 16, 4); box(look.hatA, -7, -22, 14, 2);
    box(INK, -5, -29, 10, 7); box(look.hatB, -4, -28, 8, 6);
  } else if (look.hat === 'beanie') {
    box(INK, -7, -27, 14, 8); box(look.hatB, -6, -26, 12, 4); box(look.hatA, -6, -22, 12, 2);
    box(INK, -2, -30, 5, 4); box(look.hatA, -1, -29, 3, 2);
  } else if (look.hat === 'cap') {
    box(INK, -7, -26, 14, 7); box(look.hatB, -6, -25, 12, 5);
    box(INK, 5, -22, 6, 3); box(look.hatA, 5, -21, 5, 1);
  } else if (look.hat === 'straw') {
    box(INK, -11, -23, 22, 4); box(look.hatB, -10, -22, 20, 2);
    box(INK, -5, -28, 11, 6); box(look.hatB, -4, -27, 9, 5); box('#8e3b2e', -4, -24, 9, 2);
  }
  ctx.restore();
}

// Fixed shipping boat that the Drone Delivery network sends fish to - sits
// at BOAT_C/BOAT_R, a corner of open ocean carveIslandBlob() never reaches.
// Hand-drawn cargo ship - bow points right, stern (with the bridge + drone
// pad) sits at the left so the pad reads as the "delivery window" facing
// back toward the mainland.
function drawBoat(ctx) {
  const cx = (BOAT_C + 0.5) * TILE_SIZE - cam.x;
  const cy = (BOAT_R + 0.5) * TILE_SIZE - cam.y;
  const L = TILE_SIZE * 3.1;   // bow-to-stern length
  const Hh = TILE_SIZE * 0.62; // hull half-height at midship

  const bowX  = cx + L / 2;
  const sternX = cx - L / 2;

  // Gentle wake ripples ahead of the bow - purely decorative, sits under everything
  const t = game.time;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.6 + i * 0.7) % 1;
    const rx = bowX + 6 + phase * 22;
    const ry = cy + Math.sin(i * 2) * 3;
    ctx.globalAlpha = 1 - phase;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 5 + phase * 7, 2 + phase * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // ── Hull ──────────────────────────────────────────────────────────────────
  // White upper hull, pointed bow, flat stern, red boot-stripe along the waterline
  ctx.fillStyle = '#d8dce0';
  ctx.beginPath();
  ctx.moveTo(sternX,         cy - Hh);
  ctx.lineTo(bowX - Hh * 0.9, cy - Hh);
  ctx.quadraticCurveTo(bowX + 4, cy - Hh * 0.3, bowX, cy);
  ctx.quadraticCurveTo(bowX + 4, cy + Hh * 0.3, bowX - Hh * 0.9, cy + Hh);
  ctx.lineTo(sternX, cy + Hh);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Red boot-stripe (lower hull band)
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#b8392f';
  ctx.fillRect(sternX, cy + Hh * 0.45, L, Hh);
  ctx.restore();

  // Re-stroke the hull outline on top of the stripe fill for a crisp edge
  ctx.beginPath();
  ctx.moveTo(sternX,         cy - Hh);
  ctx.lineTo(bowX - Hh * 0.9, cy - Hh);
  ctx.quadraticCurveTo(bowX + 4, cy - Hh * 0.3, bowX, cy);
  ctx.quadraticCurveTo(bowX + 4, cy + Hh * 0.3, bowX - Hh * 0.9, cy + Hh);
  ctx.lineTo(sternX, cy + Hh);
  ctx.closePath();
  ctx.stroke();

  // Deck plating, slightly inset from the hull top edge
  ctx.fillStyle = '#9098a0';
  ctx.fillRect(sternX + 2, cy - Hh + 2, L - Hh * 1.3, Hh * 0.4);

  // ── Cargo containers (the "cargo" in cargo ship) ───────────────────────────
  const containerColors = ['#3a7ab8', '#c47a2a', '#4a9a5a', '#b85a8a'];
  const cw = TILE_SIZE * 0.42, ch = Hh * 0.62;
  const containerStartX = cx - L * 0.06;
  for (let i = 0; i < containerColors.length; i++) {
    const bx = containerStartX + i * (cw + 2);
    ctx.fillStyle = containerColors[i];
    ctx.fillRect(bx, cy - Hh + 4, cw, ch);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(bx, cy - Hh + 4, cw, ch);
    // corrugation lines
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    for (let lx = bx + 3; lx < bx + cw - 1; lx += 4) {
      ctx.beginPath(); ctx.moveTo(lx, cy - Hh + 5); ctx.lineTo(lx, cy - Hh + 3 + ch); ctx.stroke();
    }
  }

  // ── Bridge / wheelhouse at the stern ────────────────────────────────────────
  const bw = TILE_SIZE * 0.66, bh = Hh * 1.5;
  const bx = sternX + 4;
  ctx.fillStyle = '#e8eaec';
  ctx.fillRect(bx, cy - bh / 2, bw, bh);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, cy - bh / 2, bw, bh);
  // bridge windows
  ctx.fillStyle = '#5ad0e8';
  ctx.fillRect(bx + 3, cy - bh / 2 + 3, bw - 6, 5);
  // mast + antenna
  ctx.strokeStyle = '#888';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(bx + bw / 2, cy - bh / 2);
  ctx.lineTo(bx + bw / 2, cy - bh / 2 - 12);
  ctx.stroke();
  const blink = (Math.sin(t * 5) + 1) / 2 > 0.5;
  ctx.fillStyle = blink ? '#ff5a4a' : '#7a2a22';
  ctx.beginPath(); ctx.arc(bx + bw / 2, cy - bh / 2 - 12, 1.4, 0, Math.PI * 2); ctx.fill();

  // ── Drone pad - clear deck space just forward of the bridge ────────────────
  const padX = bx + bw + TILE_SIZE * 0.55;
  if (IMAGES.dronepad) {
    ctx.drawImage(IMAGES.dronepad, padX - 16, cy - 16, 32, 32);
  } else {
    drawHelipadMarking(ctx, padX, cy, '#5ad0e8');
  }
}

// Cosmetic-only flight: a small drone glyph gliding from a Drone Delivery
// station to the boat right after a sale lands - the payout already
// happened in droneSellFish, so nothing here can affect game state.
function drawDeliveryFlights(ctx) {
  for (const f of deliveryFlights) {
    const dx = BOAT_C - f.fromC, dy = BOAT_R - f.fromR;
    const len = Math.hypot(dx, dy) || 1;
    // Unit vector perpendicular to the flight path, scaled by the flight's
    // fixed random offset - keeps each drone on its own parallel lane.
    const px = -dy / len, py = dx / len;
    const wx = f.fromC + 0.5 + (BOAT_C + 0.5 - f.fromC - 0.5) * f.t;
    const wy = f.fromR + 0.5 + (BOAT_R + 0.5 - f.fromR - 0.5) * f.t;
    const sx = wx * TILE_SIZE - cam.x + px * f.offset;
    const sy = wy * TILE_SIZE - cam.y + py * f.offset;
    drawDroneSprite(ctx, sx, sy, false);
  }
}

// Catch particles - splash (blue/white circles) and sparkle (gold diamonds),
// both fading out over their lifetime. `particles` is the shared array
// maintained by sim.js's spawnParticles/tickParticles.
function drawParticles(ctx) {
  for (const p of particles) {
    const sx = p.x - cam.x, sy = p.y - cam.y;
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    if (p.kind === 'sparkle') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = `rgba(255,215,80,${alpha})`;
      ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    } else {
      ctx.fillStyle = `rgba(180,220,255,${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Drones in flight aren't tied to a single tile, so they're drawn in their
// own full-grid pass rather than from drawBlock (which only fires for the
// tile the pad sits on).
function drawDrones(ctx) {
  for (const key of blockIndex.droneFishers) {
    const c = key & REG_MASK, r = key >> REG_SHIFT;
    const st = stateAt(c, r);
    if (!st || st.waterC === null) continue;

    let wx, wy;
    if (st.dronePhase === DRONE_OUT) {
      wx = c + (st.waterC - c) * st.droneT;
      wy = r + (st.waterR - r) * st.droneT;
    } else if (st.dronePhase === DRONE_FISHING) {
      wx = st.waterC;
      wy = st.waterR + Math.sin(game.time * 6) * 0.08;
    } else if (st.dronePhase === DRONE_BACK) {
      wx = st.waterC + (c - st.waterC) * st.droneT;
      wy = st.waterR + (r - st.waterR) * st.droneT;
    } else {
      continue; // unloading - drawn sitting on the pad in drawBlock
    }

    const sx = (wx + 0.5) * TILE_SIZE - cam.x;
    const sy = (wy + 0.5) * TILE_SIZE - cam.y;
    drawDroneSprite(ctx, sx, sy, false);
  }
}

// Legendary glow, pre-rendered once per fish sprite cell. Canvas shadowBlur
// is one of the most expensive 2D ops, and the old code paid it per legendary
// fish per frame; instead the blurred silhouette is baked into an offscreen
// canvas (via the classic shadow-offset trick so only the glow lands on it)
// and the old animated blur-radius pulse becomes a cheap alpha pulse.
const _legendGlowCache = new Map();

function _legendaryGlow(fish) {
  const key = fish.sx * 64 + fish.sy;
  let cv = _legendGlowCache.get(key);
  if (cv === undefined) {
    const img = IMAGES.fishes;
    if (!img) return null; // don't cache - retry once the sheet loads
    const pad = FISH_CELL / 2;
    cv = document.createElement('canvas');
    cv.width = cv.height = FISH_CELL + pad * 2;
    const g = cv.getContext('2d');
    g.shadowColor = '#f0c030';
    g.shadowBlur = 9;
    g.shadowOffsetX = 1000; // push the source off-canvas; only its shadow lands
    // Drawn twice so the baked glow reads as strongly as the old blur at peak.
    for (let i = 0; i < 2; i++) {
      g.drawImage(img, fish.sx * FISH_CELL, fish.sy * FISH_CELL, FISH_CELL, FISH_CELL,
                  pad - 1000, pad, FISH_CELL, FISH_CELL);
    }
    _legendGlowCache.set(key, cv);
  }
  return cv;
}

function drawFishSprite(ctx, fish, cx, cy, size) {
  const img = IMAGES.fishes;
  if (fish.category === 'Legendary') {
    const glow = _legendaryGlow(fish);
    if (glow) {
      const gs = size * 2; // glow canvas is 2× the fish cell (padding for the blur)
      const pulse = (Math.sin(game.time * 2.2 + (fish.wigglePhase || 0)) + 1) / 2;
      ctx.globalAlpha = 0.55 + 0.45 * pulse;
      ctx.drawImage(glow, Math.round(cx - gs / 2), Math.round(cy - gs / 2), gs, gs);
      ctx.globalAlpha = 1;
    }
  }
  if (img) {
    ctx.drawImage(img,
      fish.sx * FISH_CELL, fish.sy * FISH_CELL, FISH_CELL, FISH_CELL,
      Math.round(cx - size / 2), Math.round(cy - size / 2), size, size);
  } else {
    ctx.fillStyle = fish.color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, size / 2, size / 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ─── Fishing rod ──────────────────────────────────────────────────────────────

// Hand anchor for the rod sprite - set by drawPlayer (called just before
// this) each frame a cast is active, so the rod tracks the actual casting
// hand instead of a separate facing-based guess.
let playerRodHand = null;

function drawFishingRod(ctx) {
  if (!manualCast.active) return;

  // Rod stays anchored to the player (locked in place during a cast).
  const px = player.wx - cam.x;
  const py = player.wy - cam.y;

  // Handle sits at the casting hand; tip extends further out along the same
  // shoulder→hand direction. Falls back to a facing-based guess on the off
  // chance drawPlayer hasn't run yet this frame.
  let rx0, ry0, rx1, ry1;
  if (playerRodHand) {
    rx0 = playerRodHand.x; ry0 = playerRodHand.y;
    const dlen = Math.sqrt(playerRodHand.dirX ** 2 + playerRodHand.dirY ** 2) || 1;
    const ROD_REACH = 40;
    rx1 = rx0 + (playerRodHand.dirX / dlen) * ROD_REACH;
    ry1 = ry0 + (playerRodHand.dirY / dlen) * ROD_REACH;
  } else {
    rx0 = px + 5;  ry0 = py - 6;
    rx1 = px + 20; ry1 = py - 44;
    if (player.facing === 'left') {
      rx0 = px - 5;  ry0 = py - 6;
      rx1 = px - 20; ry1 = py - 44;
    } else if (player.facing === 'up') {
      rx0 = px + 2;  ry0 = py - 8;
      rx1 = px + 6;  ry1 = py - 46;
    } else if (player.facing === 'down') {
      rx0 = px + 5;  ry0 = py - 4;
      rx1 = px + 16; ry1 = py - 28;
    }
  }

  // Bobber sits at the world position that was clicked, not at a fixed
  // offset from the player - bobbing gently in place there.
  // The waterline stays put; only the float rides on it. In the last ~0.7s of
  // the cast a fish is nibbling, so the float twitches and is tugged under.
  const castDur     = manualCast.duration || effectiveCastTime();
  const castElapsed = castDur - manualCast.timer;
  const biting      = manualCast.timer < 0.7;
  const dip = biting ? (0.5 + 0.5 * Math.sin(game.time * 26)) * (1.2 + 2.4 * (1 - manualCast.timer / 0.7)) : 0;
  // Whole-pixel positions so the pixel-art float never lands between pixels.
  const bx = Math.round(manualCast.wx - cam.x + Math.sin(game.time * 1.5) * 0.6);
  const surfaceY = Math.round(manualCast.wy - cam.y + 3);
  const by = Math.round(surfaceY + 1 + Math.sin(game.time * 4) * 0.9 + dip);
  const topY = by - 9; // top of the float's antenna - where the line ties on

  // Line from rod tip → control point → float (slight arc). Drawn before the
  // rod sprite below so the rod's art renders on top of it near the tip,
  // instead of the thin line floating visibly over the rod.
  const cpx = (rx1 + bx) / 2 + 6;
  const cpy = (ry1 + topY) / 2 - 8;
  ctx.strokeStyle = 'rgba(210,230,255,0.7)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(rx1, ry1);
  ctx.quadraticCurveTo(cpx, cpy, bx, topY);
  ctx.stroke();

  // Rod body - drawn from img/rod.png. The sprite's own handle/tip pixel
  // coords (measured directly off the source art) define its intrinsic
  // angle/length, which we rotate+scale to match the handle→tip vector above.
  // The art is shaded as if lit from one side, so facing left also mirrors
  // it horizontally (not just rotates) - a plain rotation would point it the
  // right way but with its shading backwards, reading as flipped on its face.
  const rdx = rx1 - rx0, rdy = ry1 - ry0;
  const rlen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
  if (IMAGES.rod) {
    const ROD_HANDLE = { x: 10, y: 148 };
    const ROD_TIP    = { x: 55, y: 5 };
    const sdx = ROD_TIP.x - ROD_HANDLE.x, sdy = ROD_TIP.y - ROD_HANDLE.y;
    const spriteLen = Math.sqrt(sdx * sdx + sdy * sdy);
    const scale = rlen / spriteLen;
    const targetAngle = Math.atan2(rdy, rdx);
    const spriteAngle = Math.atan2(sdy, sdx);
    const mirror = player.facing === 'left';
    const angle = mirror ? (Math.PI - spriteAngle - targetAngle) : (targetAngle - spriteAngle);
    ctx.save();
    ctx.translate(rx0, ry0);
    if (mirror) ctx.scale(-1, 1);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.drawImage(IMAGES.rod, -ROD_HANDLE.x, -ROD_HANDLE.y);
    ctx.restore();
  }

  drawBobber(ctx, bx, by, surfaceY, castElapsed, castDur, biting);
  ctx.lineCap = 'butt';
}

// Pixel-art fishing float sitting in the water. Everything here is drawn from
// whole-pixel rects (no arcs/strokes), on integer coordinates, so it stays as
// chunky and hard-edged as the rest of the sprites. Palette is the game's own
// muted earth tones: terracotta dome + cream belly, the same dark-brown
// outline the player sprite uses, and the UI's mustard accent for the tip.
// `by` is the float's reference row, `surfaceY` the waterline (both integers).
const BOBBER_SPRITE = [
  '...t...',
  '...a...',
  '...a...',
  '..ooo..',
  '.ohrro.',
  'orrrrro',
  'orrrrdo',
  'owwwwso',
  '.owwwo.',
  '..ooo..',
];
const BOBBER_COLORS = {
  o: '#2a1808', a: '#2a1808', t: '#e8a030',
  r: '#d0602c', h: '#f0a060', d: '#a4441f',
  w: '#ecdcb0', s: '#bba57a',
};

// Plots the outline of an ellipse (or an arc of it) as single pixels.
function _plotRing(ctx, cx, cy, rx, ry, a0, a1) {
  const n = Math.max(12, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry) * 1.6));
  const seen = new Set();
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    const x = Math.round(cx + Math.cos(a) * rx), y = Math.round(cy + Math.sin(a) * ry);
    const k = x * 4096 + y;
    if (seen.has(k)) continue;
    seen.add(k);
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawBobber(ctx, bx, by, surfaceY, elapsed, dur, biting) {
  ctx.save();
  const t = game.time;
  const TAU = Math.PI * 2;

  // Ripples: two pixel rings spreading out. Fade is stepped (3 levels) rather
  // than smooth, to match the game's hard-edged look.
  const speed = biting ? 2.6 : 0.85;
  ctx.fillStyle = '#d6ecf5';
  for (let k = 0; k < 2; k++) {
    const u = (t * speed + k * 0.5) % 1;
    ctx.globalAlpha = u < 0.4 ? 0.75 : u < 0.75 ? 0.45 : 0.2;
    const rx = 3 + Math.floor(u * (biting ? 11 : 8));
    _plotRing(ctx, bx, surfaceY, rx, Math.max(1, Math.round(rx * 0.4)), 0, TAU);
  }

  // Landing splash: a wider ring plus square droplets thrown up.
  if (elapsed < 0.35) {
    const u = Math.max(0, elapsed) / 0.35;
    ctx.globalAlpha = u < 0.5 ? 0.9 : 0.5;
    ctx.fillStyle = '#f2fbff';
    const rx = 4 + Math.floor(u * 12);
    _plotRing(ctx, bx, surfaceY, rx, Math.max(1, Math.round(rx * 0.4)), 0, TAU);
    ctx.globalAlpha = 1 - u * 0.7;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4;
      ctx.fillRect(Math.round(bx + Math.cos(a) * u * 8), Math.round(surfaceY - Math.sin(u * Math.PI) * (5 + (i % 3) * 2)), 1, 1 + (i % 2));
    }
  }

  // Cast progress: a ring of pixels on the water that fills as the fish nears.
  const progress = Math.min(1, Math.max(0, elapsed / dur));
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = '#ffffff';
  _plotRing(ctx, bx, surfaceY, 10, 4, 0, TAU);
  ctx.globalAlpha = 1;
  ctx.fillStyle = biting ? '#e8a030' : '#4dca7c';
  if (progress > 0.01) _plotRing(ctx, bx, surfaceY, 10, 4, -Math.PI / 2, -Math.PI / 2 + TAU * progress);

  // The float: rows below the waterline are simply not drawn, so its belly
  // reads as submerged (and sinks further as it's tugged under).
  // A colour bought in the Shop, if one is switched on
  const colors = (typeof shopBobberColors === 'function' && shopBobberColors()) || BOBBER_COLORS;
  const top = by - 9;
  for (let r = 0; r < BOBBER_SPRITE.length; r++) {
    const y = top + r;
    if (y >= surfaceY) break;
    const row = BOBBER_SPRITE[r];
    for (let c = 0; c < row.length; c++) {
      const col = colors[row[c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(bx - 3 + c, y, 1, 1);
    }
  }

  // Waterline pixels where the float meets the water, and a stepped reflection.
  ctx.fillStyle = '#bfe3ee';
  ctx.fillRect(bx - 4, surfaceY, 9, 1);
  ctx.fillStyle = '#7fb6cf';
  ctx.fillRect(bx - 5, surfaceY, 1, 1);
  ctx.fillRect(bx + 5, surfaceY, 1, 1);
  ctx.fillStyle = colors.r;
  ctx.globalAlpha = 0.4;
  ctx.fillRect(bx - 2, surfaceY + 1, 5, 1);
  ctx.globalAlpha = 0.22;
  ctx.fillRect(bx - 1, surfaceY + 2, 3, 1);

  ctx.restore();
}

// ─── Player ───────────────────────────────────────────────────────────────────

function drawPlayer(ctx) {
  const px  = player.wx - cam.x;
  const py  = player.wy - cam.y;

  if (player.inBoat) { drawPlayerBoat(ctx, px, py); return; }

  // The blocky fisher in the player's own look (js/look.js). walkPhase advances
  // smoothly while moving and walkAmp eases back to 0 on stopping, so the
  // stride fades out instead of snapping to a neutral pose.
  const hand = drawCharacter(ctx, playerLook, px, py, player.facing, {
    state: manualCast.active ? 'cast' : 'walk', phase: player.walkPhase, amp: player.walkAmp,
  });
  playerRodHand = hand;
}

// ─── HUD ─────────────────────────────────────────────────────────────────────

const cashAnim = { displayed: 0, prev: 0, pulse: 0 };
// Screen-space rect of the cash pill - recalculated on resize, not every frame.
const cashPillRect = { right: 0, top: 0, bottom: 0 };
let _cashPillDirty = true; // set to true when layout may have changed
window.addEventListener('resize', () => { _cashPillDirty = true; });

function drawHUD(ctx, canvas, dt) {
  const cw = canvas.width, ch = canvas.height;

  // Smooth cash + pulse animation when cash increases
  cashAnim.displayed += (game.cash - cashAnim.displayed) * 0.12;
  if (Math.abs(game.cash - cashAnim.displayed) < 0.01) cashAnim.displayed = game.cash;
  if (game.cash > cashAnim.prev) cashAnim.pulse = 0.35;
  cashAnim.prev = game.cash;
  if (cashAnim.pulse > 0) cashAnim.pulse = Math.max(0, cashAnim.pulse - dt * 1.4);

  // Cash pill - DOM element so it always renders above the tutorial overlay
  const cashLabel = formatMoney(cashAnim.displayed);
  const cashHudEl  = document.getElementById('cashHud');
  const cashHudVal = document.getElementById('cashHudValue');
  if (cashHudEl) {
    const nextPulse = cashAnim.pulse > 0.05;
    if (cashHudEl.classList.contains('cash-hud-pulse') !== nextPulse) {
      cashHudEl.classList.toggle('cash-hud-pulse', nextPulse);
      _cashPillDirty = true;
    }
  }
  if (cashHudVal) {
    if (cashHudVal.textContent !== cashLabel) {
      cashHudVal.textContent = cashLabel;
      _cashPillDirty = true; // text width change may shift the pill's right edge
    }
  }
  if (cashHudEl && _cashPillDirty) {
    const r = cashHudEl.getBoundingClientRect();
    cashPillRect.right  = r.right;
    cashPillRect.top    = r.top;
    cashPillRect.bottom = r.bottom;
    _cashPillDirty = false;
  }

  // Corner hint - only show placement controls while in build mode
  if (buildMode.active && !document.body.classList.contains('build-menu-open')) {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText('Left-click place  |  Right-click remove/cancel  |  [B] Toggle menu', cw - 14, ch - 10);
  }

  // Sold / lifetime / day clock: plain HTML text, so it stays sharp at any pixel ratio
  updateStatsHud();
}

let _statsHudEls = null, _statsHudKey = '';
function updateStatsHud() {
  if (!_statsHudEls) {
    _statsHudEls = ['statsSold', 'statsLifetime', 'statsClock'].map(id => document.getElementById(id));
    if (_statsHudEls.some(e => !e)) { _statsHudEls = null; return; }
  }
  const vals = [`${game.fishSold}`, `$${formatMoney(game.lifetimeEarned)}`, formatTime(game.dayTime)];
  const key = vals.join('|');
  if (key === _statsHudKey) return;
  _statsHudKey = key;
  vals.forEach((v, i) => { _statsHudEls[i].textContent = v; });
}

function formatTime(s) {
  const h = Math.floor(s / (DAY_CYCLE_SECONDS / 24));
  return `Day ${Math.floor(game.time / DAY_CYCLE_SECONDS) + 1}  ${String(6 + h % 24).padStart(2, '0')}:00`;
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, 3);                 // crisp, barely rounded corners
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y,   x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ─── Held fish panel ─────────────────────────────────────────────────────────

function drawHeldFish(ctx, canvas) {
  const count  = heldFish.length;
  const size   = 40, pad = 6;
  const cw = canvas.width, ch = canvas.height;
  const panelW = count > 0 ? count * (size + pad) + pad : 180;
  const panelH = size + 12;
  const px = (cw - panelW) / 2;
  const py = ch - panelH - 14;

  const nearBelt = nearbyBeltTile();

  ctx.fillStyle = 'rgba(8,14,8,0.85)';
  roundRect(ctx, px, py, panelW, panelH, 10); ctx.fill();
  ctx.strokeStyle = count > 0 && nearBelt ? 'rgba(77,202,124,0.7)' : 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, px, py, panelW, panelH, 10); ctx.stroke();

  for (let i = 0; i < count; i++) {
    drawFishSprite(ctx, heldFish[i], px + pad + i * (size + pad) + size / 2, py + panelH / 2, size);
  }
}

// ─── Toasts ──────────────────────────────────────────────────────────────────

function drawToasts(ctx, canvas, dt) {
  let y = canvas.height - 76;
  for (let i = toasts.length - 1; i >= 0; i--) {
    const t = toasts[i];
    t.life -= dt;
    if (t.life <= 0) { toasts.splice(i, 1); continue; }
    t.age = (t.age || 0) + dt;

    const isMilestone = t.type === 'achievement'; // the larger gold-framed style

    // Eased opacity: ease-in over 0.1s, ease-out over 0.35s
    const entryAlpha = Math.min(1, t.age / 0.1);
    const exitAlpha  = t.life < 0.35 ? t.life / 0.35 : 1;
    const alpha      = entryAlpha * exitAlpha;

    // Slide in from left: starts 18px off, arrives at 0 by 0.12s
    const slideOffset = Math.max(0, (1 - t.age / 0.12)) * 18;

    ctx.globalAlpha = alpha;

    if (isMilestone) {
      ctx.font = 'bold 14px "Segoe UI", system-ui, sans-serif';
    } else {
      ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    }

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const tw = t.tw ?? (t.tw = ctx.measureText(t.msg).width);
    const padX = isMilestone ? 12 : 10;
    const h    = isMilestone ? 30 : 26;
    const x    = 16 - slideOffset;

    ctx.fillStyle = isMilestone ? 'rgba(30,22,0,0.88)' : 'rgba(8,16,8,0.82)';
    roundRect(ctx, x, y - h / 2, tw + padX * 2, h, 6); ctx.fill();

    if (isMilestone) {
      ctx.strokeStyle = t.color + '60';
      ctx.lineWidth = 1;
      roundRect(ctx, x, y - h / 2, tw + padX * 2, h, 6); ctx.stroke();
    }

    ctx.fillStyle = t.color;
    ctx.fillText(t.msg, x + padX, y);
    y -= isMilestone ? 38 : 32;
    ctx.globalAlpha = 1;
  }
}

// ─── Rare-catch vignette flash ────────────────────────────────────────────────

function drawRareFlash(ctx, canvas, dt) {
  if (rareFlashIntensity <= 0) return;
  rareFlashIntensity = Math.max(0, rareFlashIntensity - dt * 3.5);
  const alpha = rareFlashIntensity * 0.28;
  const grad = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, canvas.height * 0.15,
    canvas.width / 2, canvas.height / 2, canvas.height * 0.75
  );
  grad.addColorStop(0, `rgba(240,200,0,0)`);
  grad.addColorStop(1, `rgba(240,180,0,${alpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ── Axolotl Pond ─────────────────────────────────────────────────────────────

// uid → pet lookup shared by drawPond (per pond tile!) and drawWaterPets.
// Rebuilt only when the pets roster actually changes (buy/sell/save-load
// all change the array length or replace the array), not per call.
const _petMap = new Map();
let _petMapSrc = null;
let _petMapLen = -1;

function petByUid(uid) {
  const pets = game.pets;
  if (_petMapSrc !== pets || _petMapLen !== pets.length) {
    _petMap.clear();
    for (const p of pets) _petMap.set(p.uid, p);
    _petMapSrc = pets;
    _petMapLen = pets.length;
  }
  return _petMap.get(uid);
}

function drawPond(ctx, sx, sy, S, c, r) {
  // Water fill
  ctx.fillStyle = '#1a5c7a';
  ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
  // Highlight shimmer at top
  ctx.fillStyle = 'rgba(100,210,255,0.18)';
  ctx.fillRect(sx + 2, sy + 2, S - 4, 4);
  // Subtle inner border
  ctx.strokeStyle = 'rgba(100,200,255,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(sx + 1.5, sy + 1.5, S - 3, S - 3);

  const st = r != null && stateAt(c, r);
  if (!st || !st.pondPets || st.pondPets.length === 0) {
    ctx.fillStyle = 'rgba(100,200,255,0.35)';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POND', sx + S / 2, sy + S / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return;
  }

  // Draw each swimming pet
  const SW = 12;
  for (const uid of st.pondPets) {
    const pet = petByUid(uid);
    if (!pet) continue;
    const ss = _getSwimState(uid, c, r);
    if (!ss) continue;
    const img = IMAGES[axoImgKey(pet.variant)];
    if (!img) continue;
    const srcX = ss.frame * AXO_FRAME_W;
    const srcY = (ss.row ?? 0) * AXO_FRAME_H;
    ctx.drawImage(img, srcX, srcY, AXO_FRAME_W, AXO_FRAME_H, sx + ss.px, sy + ss.py, SW, SW);
  }
}

// Draws a teal pulsing highlight on every valid pet-placement tile (natural water
// body tiles + B_POND blocks) while petPlaceMode is active. The currently-hovered
// valid tile also shows a white "+" cursor so the player can see where they'll drop.
function drawPetPlaceOverlay(ctx, c0, c1, r0, r1) {
  const pulse = (Math.sin(game.time * 4) + 1) / 2;
  const baseAlpha = 0.18 + pulse * 0.14;

  // Only highlight ponds that still have capacity
  const validBlockKeys = new Set();
  const validWaterKeys = new Set();
  for (const p of listAvailablePonds()) {
    if (p.count < p.capacity) {
      if (p.type === 'block') validBlockKeys.add(`${p.c},${p.r}`);
      else validWaterKeys.add(p.key);
    }
  }

  ctx.save();
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const t = tileAt(c, r);
      const b = blockAt(c, r);
      const sx = c * TILE_SIZE - cam.x;
      const sy = r * TILE_SIZE - cam.y;
      const S  = TILE_SIZE;

      let valid = false;
      if (b === B_POND) valid = validBlockKeys.has(`${c},${r}`);
      else if (t === T_WATER) {
        const anchor = waterBodyAnchor(c, r);
        if (anchor) valid = validWaterKeys.has(anchor);
      }

      if (!valid) continue;

      // Teal pulse
      ctx.fillStyle = `rgba(64,224,208,${baseAlpha})`;
      ctx.fillRect(sx, sy, S, S);

      // Brighter border on hover
      if (hoverTile && hoverTile.c === c && hoverTile.r === r) {
        ctx.strokeStyle = `rgba(100,255,230,0.9)`;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 1, sy + 1, S - 2, S - 2);
        // "+" drop icon
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `bold ${S * 0.45}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', sx + S / 2, sy + S / 2);
      }
    }
  }

  // HUD hint at top of screen
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  const hw = 260, hh = 22, hx = (ctx.canvas.width - hw) / 2, hy = 8;
  ctx.fillRect(hx, hy, hw, hh);
  ctx.fillStyle = '#7ff0e0';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Click a pond or tank to place  ·  Esc / right-click to cancel', ctx.canvas.width / 2, hy + hh / 2);
  ctx.restore();
}

// Draws all natural-water-body pets in a single post-pass so they always appear
// above tile shimmer and block graphics.
function drawWaterPets(ctx, c0, c1, r0, r1) {
  if (typeof game === 'undefined' || !game.waterPonds) return;
  const sw = 12;
  const seenAnchors = _waterPetAnchorScratch;
  seenAnchors.clear();
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (tileAt(c, r) !== T_WATER) continue;
      const anchor = waterBodyAnchor(c, r);
      if (!anchor || seenAnchors.has(anchor)) continue;
      seenAnchors.add(anchor);
      const uids = game.waterPonds[anchor];
      if (!uids || !uids.length) continue;
      const [ancC, ancR] = anchor.split(',').map(Number);
      for (const uid of uids) {
        const pet = petByUid(uid);
        if (!pet) continue;
        const img = IMAGES[axoImgKey(pet.variant)];
        if (!img) continue;
        const ss = _getSwimState(uid, ancC, ancR);
        if (!ss || ss.type !== 'water') continue;
        const wx = ss.wx, wy = ss.wy;
        const petC = Math.floor(wx / TILE_SIZE);
        const petR = Math.floor(wy / TILE_SIZE);
        if (petC < c0 || petC > c1 || petR < r0 || petR > r1) continue;
        const sx = wx - cam.x;
        const sy = wy - cam.y;
        const srcX = ss.frame * AXO_FRAME_W;
        const srcY = (ss.row ?? 0) * AXO_FRAME_H;
        ctx.drawImage(img, srcX, srcY, AXO_FRAME_W, AXO_FRAME_H, sx, sy, sw, sw);
      }
    }
  }
}
const _waterPetAnchorScratch = new Set();

// ── Player boat (top-down view) ───────────────────────────────────────────────

// Sheet: 7 cols × 7 rows, 64×64 px per frame, 48 valid frames (last slot empty).
// Frame 0 = pointing right; frames advance clockwise through 360°.
const BOAT_SHEET_COLS   = 7;
const BOAT_SHEET_FRAMES = 48;
const BOAT_FRAME_PX     = 64;

function drawBoatHull(ctx, screenX, screenY, angle) {
  const sheet = IMAGES.boatSheet;
  if (!sheet) return;

  // Frame 0 points up (north = -π/2 in game coords), so shift by +π/2
  const norm = (((angle + Math.PI / 2) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const fi   = Math.round(norm / (Math.PI * 2) * BOAT_SHEET_FRAMES) % BOAT_SHEET_FRAMES;
  const srcX = (fi % BOAT_SHEET_COLS) * BOAT_FRAME_PX;
  const srcY = Math.floor(fi / BOAT_SHEET_COLS) * BOAT_FRAME_PX;

  const S = TILE_SIZE * 1.6;
  ctx.drawImage(sheet, srcX, srcY, BOAT_FRAME_PX, BOAT_FRAME_PX,
    screenX - S * 0.5, screenY - S * 0.5, S, S);
}

// Renders the player as a top-down boat with their hat (or hair) visible inside.
function drawPlayerBoat(ctx, px, py) {
  const angle = player.boatAngle;
  const S = TILE_SIZE;

  // V-shaped wake spreading from the stern while moving
  if (player.moving) {
    ctx.save();
    const sternX = px - Math.cos(angle) * S * 0.5;
    const sternY = py - Math.sin(angle) * S * 0.5;
    const perpA = angle + Math.PI / 2;
    ctx.strokeStyle = 'rgba(200,230,255,0.55)';
    ctx.lineWidth = 1.2;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 3; i++) {
        const ph = (game.time * 0.95 + i * 0.38) % 1;
        ctx.globalAlpha = (1 - ph) * 0.75;
        ctx.beginPath();
        ctx.moveTo(sternX, sternY);
        ctx.lineTo(
          sternX - Math.cos(angle) * ph * S * 1.1 + Math.cos(perpA) * side * ph * S * 0.55,
          sternY - Math.sin(angle) * ph * S * 1.1 + Math.sin(perpA) * side * ph * S * 0.55
        );
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Hull (top-down wooden boat)
  drawBoatHull(ctx, px, py, angle);

  // Player's bucket hat seen from directly above: brim circle + crown circle
  // Positioned slightly toward the stern so it looks like they're seated
  const hatX = px - Math.cos(angle) * S * 0.1;
  const hatY = py - Math.sin(angle) * S * 0.1;

  const [brim, crown] = lookTopColors(playerLook);
  const hasHat = playerLook.hat !== 'none';
  ctx.fillStyle = brim;
  ctx.beginPath(); ctx.arc(hatX, hatY, hasHat ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = crown;
  ctx.beginPath(); ctx.arc(hatX, hatY, hasHat ? 3.8 : 3.2, 0, Math.PI * 2); ctx.fill();
  if (hasHat) {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; // band
    ctx.beginPath(); ctx.arc(hatX, hatY, 5, 0, Math.PI * 2); ctx.stroke();
  }
}

// ─── Frog pets ────────────────────────────────────────────────────────────────

function drawFrogs(ctx) {
  if (!game.frogs || !game.frogs.length) return;
  for (const frog of game.frogs) {
    if (frog.wx === -9999) continue;
    const img = IMAGES[frogImgKey(frog.variant)];
    if (!img) continue;
    const s = _getFrogState(frog.uid, frog.wx, frog.wy);
    let anim;
    if (s.shockTimer > 0)       anim = FROG_ANIM.shock;
    else if (s.phase === 'croak') anim = FROG_ANIM.croak;
    else if (s.phase === 'hop')   anim = FROG_ANIM.hop;
    else                          anim = FROG_ANIM.idle;
    const srcX = (anim.col + s.frame) * FROG_FRAME_W;
    const srcY = (anim.row + s.dir)   * FROG_FRAME_H;
    // Rise 10px at the midpoint of each hop for a natural jump arc
    const arcY = s.phase === 'hop' ? -10 * Math.sin(Math.PI * s.hopProgress) : 0;
    ctx.drawImage(img, srcX, srcY, FROG_FRAME_W, FROG_FRAME_H,
                  s.wx - cam.x, s.wy - cam.y + arcY, FROG_SIZE, FROG_SIZE);
  }
}

function drawFrogPlaceOverlay(ctx, c0, c1, r0, r1) {
  const pulse = (Math.sin(game.time * 4) + 1) / 2;
  const alpha = 0.15 + pulse * 0.15;
  const S = TILE_SIZE;
  ctx.save();
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const t = tileAt(c, r);
      if ((t !== T_EMPTY && t !== T_SHORE) || blockAt(c, r) !== B_NONE) continue;
      const sx = c * S - cam.x, sy = r * S - cam.y;
      ctx.fillStyle = `rgba(100,220,100,${alpha})`;
      ctx.fillRect(sx, sy, S, S);
      if (hoverTile && hoverTile.c === c && hoverTile.r === r) {
        ctx.fillStyle = 'rgba(160,255,160,0.35)';
        ctx.fillRect(sx, sy, S, S);
      }
    }
  }
  // Cancel hint
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(CANVAS_W/2 - 120, 10, 240, 26);
  ctx.fillStyle = '#fff';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Click land to place frog · Esc to cancel', CANVAS_W/2, 27);
  ctx.textAlign = 'left';
  ctx.restore();
}
