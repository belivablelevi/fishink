// Fish INK - the Wharf (Beta): a shared stone plaza by the water where
// players meet, with the Wager Wharf game booths (js/casino.js).
//
// This file is the scene's behaviour: the local avatar's movement and
// collision, the camera, the booths, the text labels and the Wharf bar. The
// world data and static art are in js/wharfmap.js, props, ambient life and
// lighting in js/wharfart.js, and the network side (rooms, other players,
// rate limits, blocking) in js/mp.js.
//
// The Wharf has its own avatar position (WH.me). The island player (player.wx,
// player.wy) is left exactly where it was, so saves, sounds and the factory
// carry on as normal while you are away.
//
// All text (name tags, chat bubbles, booth and shop signs) is plain HTML laid
// over the canvas, so it stays sharp at any screen pixel ratio.

const WHARF_BOOTH_REACH = 26;   // px from the booth's edge that counts as "at" it

// Emotes (keys 1 to 4) and quick-chat phrases. Only these indexes ever go over
// the network, so nobody can send free text.
const WHARF_EMOTES = [
  { id: 'wave',  name: 'Wave',  color: '#f0c090', px: ['.x.x.x..', '.x.x.x..', '.x.x.x.x', '.xxxxxxx', '.xxxxxx.', '.xxxxxx.', '..xxxx..', '..xxxx..'] },
  { id: 'cheer', name: 'Cheer', color: '#ffd27a', px: ['...x...', '...x...', 'xxxxxxx', '.xxxxx.', '..xxx..', '.xx.xx.', '.x...x.'] },
  { id: 'laugh', name: 'Laugh', color: '#ffd27a', px: ['.xxxxx.', 'xxkxkxx', 'xxxxxxx', 'xkxxxkx', 'xxkkkxx', '.xxxxx.'] },
  { id: 'heart', name: 'Heart', color: '#e05c5c', px: ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'] },
];
const WHARF_PHRASES = ['Hi!', 'Nice catch!', 'Good luck!', 'GG', 'Follow me', 'Bye!'];
const WHARF_EMOTE_LIFE = 2.5, WHARF_PHRASE_LIFE = 4, WHARF_WIN_LIFE = 5;

const WH = {
  active: false,
  me: { x: 0, y: 0, facing: 'down', walkPhase: 0, walkAmp: 0, moving: false, emote: null, phrase: null, win: null },
  booths: null,
  near: null,       // the booth you are standing at, if any
  sayOpen: false,
};

function wharfActive() { return WH.active; }

function wharfTile(c, r) {
  if (c < 0 || r < 0 || c >= WHARF_COLS || r >= WHARF_ROWS) return '~';
  return WHARF_GROUND[r][c];
}
// Ground you can stand on, with nothing built on it
function wharfWalkableTile(c, r) {
  const ch = wharfTile(c, r);
  return (ch === '.' || ch === '|') && !WH_BLOCK[r * WHARF_COLS + c];
}

function wharfCanMoveTo(x, y) {
  for (const [cx, cy] of [[x - PLAYER_HALF, y - PLAYER_HALF], [x + PLAYER_HALF, y - PLAYER_HALF],
                          [x - PLAYER_HALF, y + PLAYER_HALF], [x + PLAYER_HALF, y + PLAYER_HALF]]) {
    if (!wharfWalkableTile(Math.floor(cx / TILE_SIZE), Math.floor(cy / TILE_SIZE))) return false;
  }
  return true;
}

// Clamp a position from the network to somewhere sensible on the map.
function wharfClampPos(x, y) {
  return {
    x: Math.max(PLAYER_HALF, Math.min(WHARF_W - PLAYER_HALF, Number(x) || 0)),
    y: Math.max(WHARF_TOP * TILE_SIZE, Math.min(WHARF_H - PLAYER_HALF, Number(y) || 0)),
  };
}

// The game booths are the props with a `game` (see WHARF_OBJECTS)
function wharfBooths() {
  return WH.booths || (WH.booths = WHARF_OBJECTS.filter(o => o.game));
}

function _whBoothDist(b, x, y) {
  const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1);
  return Math.hypot(dx, dy);
}

function _whNearestBooth(x, y) {
  let best = null, bd = Infinity;
  for (const b of wharfBooths()) {
    const d = _whBoothDist(b, x, y);
    if (d < bd) { bd = d; best = b; }
  }
  return bd <= WHARF_BOOTH_REACH ? best : null;
}

function _whGameName(id) {
  const g = typeof CASINO_GAMES !== 'undefined' ? CASINO_GAMES.find(x => x.id === id) : null;
  return g ? g.name : id;
}

function wharfUseBooth(b) {
  if (!b || typeof openCasino !== 'function') return;
  if (_whBoothDist(b, WH.me.x, WH.me.y) > WHARF_BOOTH_REACH) {
    queueToast(`Walk up to ${_whGameName(b.game)} to play`, '#9aa0a8');
    return;
  }
  _whSay(false);
  openCasino(b.game);
}

// ── Enter / leave ────────────────────────────────────────────────────────────

function enterWharf() {
  if (WH.active) return;
  if (typeof TUT !== 'undefined' && TUT.active) { queueToast('Finish the tutorial first, then visit the Wharf', '#9aa0a8'); return; }
  if (manualCast.active) return;

  // Put away anything that acts on the island
  if (buildMode.active) exitBuildMode();
  if (petPlaceMode.active) exitPetPlaceMode();
  if (frogPlaceMode.active) exitFrogPlaceMode();
  if (typeof exitBulkSelectMode === 'function') exitBulkSelectMode();
  if (typeof closeBlockPopup === 'function') closeBlockPopup();
  blueprint.selecting = blueprint.pasting = false;
  if (typeof MM_GAME_PANELS !== 'undefined')
    for (const id of MM_GAME_PANELS) if (id !== 'wardrobePanel') document.getElementById(id)?.classList.add('hidden');
  for (const k in KEYS) KEYS[k] = false;
  if (typeof resetJoystick === 'function') resetJoystick();

  const me = WH.me;
  me.x = (WHARF_SPAWN.c + (Math.random() * 4 - 2)) * TILE_SIZE;
  me.y = WHARF_SPAWN.r * TILE_SIZE + TILE_SIZE / 2;
  me.facing = 'down'; me.walkAmp = 0; me.moving = false; me.emote = me.phrase = me.win = null;

  WH.active = true;
  WH.near = null;
  document.body.classList.add('in-wharf');
  document.getElementById('wharfBar')?.classList.remove('hidden');
  document.getElementById('wharfLabels')?.classList.remove('hidden');
  _whSay(false);
  wharfUpdateCamera();
  if (typeof mpJoin === 'function') mpJoin();
  wharfRenderStatus();
}

function leaveWharf() {
  if (!WH.active) return;
  if (typeof mpLeave === 'function') mpLeave();
  if (typeof closeCasino === 'function') closeCasino();
  WH.active = false;
  document.body.classList.remove('in-wharf');
  document.getElementById('wharfBar')?.classList.add('hidden');
  document.getElementById('wharfLabels')?.classList.add('hidden');
  _whLabelsClear();
  _whBlockPop(null);
  _whSay(false);
  for (const k in KEYS) KEYS[k] = false;
  updateCamera();
}

// ── Per frame (called from updatePlayer instead of island movement) ──────────

function wharfUpdate(dt) {
  const me = WH.me;
  const kx = ((KEYS['d'] || KEYS['D'] || KEYS['ArrowRight']) ? 1 : 0) - ((KEYS['a'] || KEYS['A'] || KEYS['ArrowLeft']) ? 1 : 0);
  const ky = ((KEYS['s'] || KEYS['S'] || KEYS['ArrowDown'])  ? 1 : 0) - ((KEYS['w'] || KEYS['W'] || KEYS['ArrowUp'])   ? 1 : 0);
  const frozen = (typeof wardrobeIsOpen === 'function' && wardrobeIsOpen())
              || (typeof casinoIsOpen === 'function' && casinoIsOpen());
  const dx = frozen ? 0 : (kx !== 0 ? kx : joystickVector.x);
  const dy = frozen ? 0 : (ky !== 0 ? ky : joystickVector.y);

  let moved = false;
  if (dx !== 0 || dy !== 0) {
    const len = Math.hypot(dx, dy) || 1;
    const spd = PLAYER_SPEED * dt;
    const nx = me.x + (dx / len) * spd, ny = me.y + (dy / len) * spd;
    if (wharfCanMoveTo(nx, me.y)) { me.x = nx; moved = true; }
    if (wharfCanMoveTo(me.x, ny)) { me.y = ny; moved = true; }
    if      (dx > 0) me.facing = 'right';
    else if (dx < 0) me.facing = 'left';
    else if (dy > 0) me.facing = 'down';
    else             me.facing = 'up';
  }
  me.moving = moved;
  if (moved) me.walkPhase += dt * (PLAYER_SPEED / 14);
  me.walkAmp += ((moved ? 1 : 0) - me.walkAmp) * Math.min(1, dt * 10);
  _whAge(me, dt);
  WH.near = _whNearestBooth(me.x, me.y);

  wharfUpdateCamera();
  if (typeof mpTick === 'function') mpTick(dt, me);
}

function _whAge(p, dt) {
  if (p.emote && (p.emote.t -= dt) <= 0) p.emote = null;
  if (p.phrase && (p.phrase.t -= dt) <= 0) p.phrase = null;
  if (p.win && (p.win.t -= dt) <= 0) p.win = null;
}

function wharfUpdateCamera() {
  const vw = CANVAS_W / ZOOM, vh = CANVAS_H / ZOOM;
  const axis = (pos, view, size) => view >= size
    ? (size - view) / 2
    : Math.max(0, Math.min(pos - view / 2, size - view));
  cam.x = Math.round(axis(WH.me.x, vw, WHARF_W));
  cam.y = Math.round(axis(WH.me.y, vh, WHARF_H));
}

// Shows an emote or phrase over the local player and sends it to the room.
function wharfEmote(i) {
  if (!WHARF_EMOTES[i]) return;
  if (typeof mpEmote === 'function' && !mpEmote(i)) return; // rate limited
  WH.me.emote = { i, t: WHARF_EMOTE_LIFE };
}
function wharfPhrase(i) {
  if (!WHARF_PHRASES[i]) return;
  if (typeof mpPhrase === 'function' && !mpPhrase(i)) return;
  WH.me.phrase = { i, t: WHARF_PHRASE_LIFE };
  _whSay(false);
}
// A big win (10x or more) shows over the winner for everyone in the room
function wharfShowWin(p, g, m) {
  if (p) p.win = { g, m, t: WHARF_WIN_LIFE };
}

function _whDrawPerson(ctx, look, p) {
  const x = p.x, y = p.y;   // world pixels: drawWharf shifts the canvas by the camera
  drawCharacter(ctx, look, x, y, p.facing, { state: 'walk', phase: p.walkPhase, amp: p.walkAmp });
}

// ── Text labels (HTML over the canvas) ───────────────────────────────────────

const _whLbl = { root: null, map: new Map(), seen: new Set(), ox: null, oy: null };

function _whLabel(key, cls, text, x, y) {
  let el = _whLbl.map.get(key);
  if (!el) {
    el = document.createElement('div');
    _whLbl.root.appendChild(el);
    _whLbl.map.set(key, el);
  }
  if (el._cls !== cls) { el.className = cls; el._cls = cls; }
  if (el._text !== text) { el.textContent = text; el._text = text; }
  const tf = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
  if (el._tf !== tf) { el.style.transform = tf; el._tf = tf; }
  _whLbl.seen.add(key);
  return el;
}

function _whFade(el, a) {
  const v = a >= 1 ? '' : a.toFixed(2);
  if (el._op !== v) { el.style.opacity = v; el._op = v; }
}

function _whLabelsClear() {
  for (const el of _whLbl.map.values()) el.remove();
  _whLbl.map.clear();
}

const WH_TAG_H = 17, WH_BUBBLE_H = 22;

// Screen-space layer: HTML name tags, bubbles and signs, plus the pixel emote
// icons, which are drawn on the canvas at a whole-number scale.
function drawWharfOverlay(ctx) {
  const root = _whLbl.root || (_whLbl.root = document.getElementById('wharfLabels'));
  if (!root) return;
  const rect = canvas.getBoundingClientRect();
  if (_whLbl.ox !== rect.left || _whLbl.oy !== rect.top) {
    root.style.left = rect.left + 'px'; root.style.top = rect.top + 'px';
    _whLbl.ox = rect.left; _whLbl.oy = rect.top;
  }
  _whLbl.seen.clear();
  const sx = wx => (wx - cam.x) * ZOOM, sy = wy => (wy - cam.y) * ZOOM;
  const touch = document.body.classList.contains('touch-active');

  // Booth signs; the one you are standing at says how to play
  for (const b of wharfBooths()) {
    const near = WH.near === b;
    const name = _whGameName(b.game);
    const text = near ? `${name} · ${touch ? 'tap to play' : 'E to play'}` : name;
    const el = _whLabel('b-' + b.game, near ? 'wh-booth near' : 'wh-booth', text, sx(b.cx), sy(b.top) - 4);
    el.dataset.booth = b.game;
  }

  const items = [{ p: WH.me, name: typeof mpMyName === 'function' ? mpMyName() : 'You', self: true, id: 'me' }];
  if (typeof mpPeers === 'function') for (const p of mpPeers()) items.push({ p, name: p.name, self: false, id: p.id });
  ctx.save();
  for (const { p, name, self, id } of items) {
    const x = sx(p.x), headY = Math.round(sy(p.y - 36));
    const tag = _whLabel('t-' + id, self ? 'wh-tag self' : 'wh-tag', name, x, headY);
    if (!self) tag.dataset.pid = id; else delete tag.dataset.pid;
    let top = headY - WH_TAG_H - 4;
    if (p.win) {
      const text = `Won ${p.win.m}x at ${_whGameName(CASINO_GAMES[p.win.g] ? CASINO_GAMES[p.win.g].id : '')}!`;
      _whFade(_whLabel('w-' + id, 'wh-bubble win', text, x, top), Math.min(1, p.win.t * 3));
      top -= WH_BUBBLE_H + 4;
    }
    if (p.phrase) {
      _whFade(_whLabel('p-' + id, 'wh-bubble', WHARF_PHRASES[p.phrase.i] || '', x, top), Math.min(1, p.phrase.t * 3));
      top -= WH_BUBBLE_H + 4;
    }
    // Emote, pops in then floats up
    if (p.emote) {
      const em = WHARF_EMOTES[p.emote.i];
      const age = WHARF_EMOTE_LIFE - p.emote.t;
      const s = age < 0.15 ? 3 : 4;
      const lift = Math.min(6, age * 8);
      ctx.globalAlpha = Math.min(1, p.emote.t * 3);
      _whDrawIcon(ctx, em, x, top - 16 - lift, s);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  for (const [key, el] of _whLbl.map) if (!_whLbl.seen.has(key)) { el.remove(); _whLbl.map.delete(key); }
}

function _whDrawIcon(ctx, em, cx, cy, s) {
  const rows = em.px, w = rows[0].length * s, h = rows.length * s;
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  ctx.fillStyle = 'rgba(10,18,16,0.7)';
  ctx.fillRect(x0 - s, y0 - s, w + 2 * s, h + 2 * s);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      ctx.fillStyle = ch === 'k' ? '#2a1a10' : em.color;
      ctx.fillRect(x0 + x * s, y0 + y * s, s, s);
    }
  });
}

// ── Clicks: booths on the canvas (name tags and signs are HTML) ─────────────

function wharfClick(e) {
  if (e.button !== 0) return;
  _whSay(false);
  _whBlockPop(null);
  const rect = canvas.getBoundingClientRect();
  const wx = (e.clientX - rect.left) / ZOOM + cam.x, wy = (e.clientY - rect.top) / ZOOM + cam.y;
  const b = wharfBooths().find(b => wx >= b.x0 - 4 && wx <= b.x1 + 4 && wy >= b.top && wy <= b.y1 + 4);
  if (b) wharfUseBooth(b);
}

let _whBlockTarget = null;
function _whBlockPop(id, x, y) {
  const el = document.getElementById('wharfBlockPop');
  if (!el) return;
  _whBlockTarget = id;
  if (!id) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x - r.width / 2)) + 'px';
  el.style.top  = Math.max(8, Math.min(window.innerHeight - r.height - 8, y + 12)) + 'px';
}

// ── Wharf bar ────────────────────────────────────────────────────────────────

function wharfRenderStatus() {
  const el = document.getElementById('wharfStatus');
  if (!el) return;
  const s = typeof mpStatus === 'function' ? mpStatus() : { state: 'offline' };
  const dot = document.getElementById('wharfDot');
  const text = {
    connecting: 'Connecting...',
    retrying: 'Reconnecting...',
    full: 'The Wharf is full, try later',
    offline: 'Offline, only you here',
    live: `Room ${s.room} · ${s.count} here`,
  }[s.state] || '';
  if (el.textContent !== text) el.textContent = text;
  if (dot && dot.dataset.state !== s.state) dot.dataset.state = s.state;
  const ub = document.getElementById('wharfUnblockBtn');
  if (ub) {
    const n = typeof mpBlockedCount === 'function' ? mpBlockedCount() : 0;
    const label = `Unblock all (${n})`;
    if (ub.hidden !== (n === 0)) ub.hidden = n === 0;
    if (ub.textContent !== label) ub.textContent = label;
  }
}

function _whSay(open) {
  WH.sayOpen = open;
  document.getElementById('wharfPhrases')?.classList.toggle('hidden', !open);
  document.getElementById('wharfSayBtn')?.classList.toggle('active', open);
}

(function initWharfUI() {
  const bar = document.getElementById('wharfBar');
  if (!bar) return;
  const emotes = document.getElementById('wharfEmotes');
  WHARF_EMOTES.forEach((em, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wharf-emote'; b.title = `${em.name} (${i + 1})`;
    const cv = document.createElement('canvas');
    cv.width = 30; cv.height = 30;
    const g = cv.getContext('2d');
    const s = 3, w = em.px[0].length * s, h = em.px.length * s;
    em.px.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
      if (row[x] === '.') continue;
      g.fillStyle = row[x] === 'k' ? '#2a1a10' : em.color;
      g.fillRect((30 - w) / 2 + x * s, (30 - h) / 2 + y * s, s, s);
    } });
    b.appendChild(cv);
    const k = document.createElement('span'); k.className = 'wharf-key'; k.textContent = String(i + 1);
    b.appendChild(k);
    b.addEventListener('click', e => { e.stopPropagation(); wharfEmote(i); });
    emotes.appendChild(b);
  });
  const phrases = document.getElementById('wharfPhrases');
  WHARF_PHRASES.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'wharf-phrase'; b.textContent = p;
    b.addEventListener('click', e => { e.stopPropagation(); wharfPhrase(i); });
    phrases.appendChild(b);
  });
  document.getElementById('wharfSayBtn').addEventListener('click', e => { e.stopPropagation(); _whSay(!WH.sayOpen); });
  document.getElementById('wharfLeaveBtn').addEventListener('click', e => { e.stopPropagation(); leaveWharf(); });
  document.getElementById('wharfBtn')?.addEventListener('click', e => { e.stopPropagation(); enterWharf(); });
  document.getElementById('wharfUnblockBtn').addEventListener('click', e => {
    e.stopPropagation();
    if (typeof mpUnblockAll === 'function') mpUnblockAll();
    wharfRenderStatus();
  });
  document.getElementById('wharfBlockYes').addEventListener('click', e => {
    e.stopPropagation();
    if (_whBlockTarget && typeof mpBlock === 'function') mpBlock(_whBlockTarget);
    _whBlockPop(null);
    wharfRenderStatus();
  });
  document.getElementById('wharfBlockNo').addEventListener('click', e => { e.stopPropagation(); _whBlockPop(null); });
  bar.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => { if (WH.active && WH.sayOpen) _whSay(false); });

  // Name tags (to block) and booth signs (to play) are the clickable labels
  document.getElementById('wharfLabels')?.addEventListener('click', e => {
    const tag = e.target.closest('[data-pid]'), booth = e.target.closest('[data-booth]');
    if (!tag && !booth) {
      return;
    }
    e.stopPropagation();
    _whSay(false);
    if (tag) _whBlockPop(tag.dataset.pid, e.clientX, e.clientY);
    else wharfUseBooth(wharfBooths().find(b => b.game === booth.dataset.booth));
  });

  // In the Wharf only movement, Escape (the menu), E (play the booth you are
  // at) and 1 to 4 (emotes) do anything; island shortcuts (B, Tab, F, ...)
  // are swallowed.
  const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'W', 'A', 'S', 'D', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', e => {
    if (!WH.active) return;
    if (e.key === 'Escape') return;
    if (typeof MM !== 'undefined' && MM.open) return;
    if (typeof wardrobeIsOpen === 'function' && wardrobeIsOpen()) return;
    if (typeof casinoIsOpen === 'function' && casinoIsOpen()) return;
    if (MOVE_KEYS.has(e.key)) return;
    if (!e.repeat && (e.key === 'e' || e.key === 'E') && WH.near) wharfUseBooth(WH.near);
    else if (!e.repeat && e.key >= '1' && e.key <= '4') wharfEmote(Number(e.key) - 1);
    e.stopPropagation();
  }, true);
})();
