// Fish INK - Wharf multiplayer over Supabase Realtime (beta).
//
// Each Wharf room is one Realtime channel, wharf-1 to wharf-10:
//   presence  who is here: { n: name, l: look, x, y, f: facing, at: join time }.
//             Re-sent every 10 s as a heartbeat (with the current position,
//             so people who join later see everyone in the right place) and
//             whenever your look changes.
//   broadcast mv { id, x, y, f, m }  position, at most 4 a second, only while moving
//             em { id, e }           emote index
//             qc { id, i }           quick-chat phrase index (no free text exists)
//
// The id is a one-way hash of the save id, never the save id itself: the save
// id is what the cloud save is keyed on, so it must not be shared.
//
// Everything received is checked: unknown ids and kinds are ignored, numbers
// are clamped to the map, looks go through sanitizeLook, names through the
// leaderboard name filter. Anyone sending more than 10 messages a second is
// ignored for that second. Known beta limit: on public channels a client
// could pretend to be another id. Private channels with Realtime
// Authorization fix that, and are planned for when anything has stakes.

const MP_SEND_INTERVAL = 250;      // ms between position messages (4 a second)
const MP_HEARTBEAT     = 10000;    // ms between presence refreshes
const MP_STALE         = 20000;    // ms of silence before a player is dropped
const MP_MAX_ROOMS     = 10;
const MP_RECV_LIMIT    = 10;       // messages a second from one sender
const MP_EMOTE_GAP     = 1000;
const MP_PHRASE_GAP    = 2000;
const MP_WIN_GAP       = 4000;   // big-win shout-outs from the game booths
const MP_WIN_MULTS     = [10, 18, 75, 300, 1000];
const MP_BACKOFF       = [1000, 2000, 4000, 8000];
const MP_BLOCK_KEY     = 'fishink_wharf_blocked';
const MP_FACINGS       = ['down', 'up', 'left', 'right'];

const MP = {
  cap: 20,               // players per room (a property so tests can lower it)
  ch: null, room: 1, state: 'offline',
  pid: null, joinedAt: 0, roomChecked: false,
  peers: new Map(),
  blocked: new Set(),
  lastMv: 0, sentMoving: false, lastBeat: 0, lastLookSend: 0, lookTimer: null,
  lastEmote: 0, lastPhrase: 0, lastWin: 0,
  retries: 0, retryTimer: null, wanted: false,
};

try { for (const id of JSON.parse(localStorage.getItem(MP_BLOCK_KEY) || '[]')) if (typeof id === 'string') MP.blocked.add(id.slice(0, 32)); } catch {}

async function _mpPublicId() {
  if (MP.pid) return MP.pid;
  try {
    const bytes = new TextEncoder().encode('fishink-wharf-v1:' + cloudId());
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    MP.pid = Array.from(hash.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // No WebCrypto (plain http): a random id for this visit only
    MP.pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  }
  return MP.pid;
}

function _mpGuestName(id) {
  return 'Guest ' + String(parseInt(String(id).slice(0, 4), 16) % 10000 || 0).padStart(4, '0');
}

function _mpCleanName(name, id) {
  const s = typeof name === 'string' ? name.trim() : '';
  if (!s || s.length > 20 || !/^[\x20-\x7E]+$/.test(s)) return _mpGuestName(id);
  if (typeof nameIsClean === 'function' && !nameIsClean(s)) return _mpGuestName(id);
  return s;
}

function mpMyName() { return _mpCleanName(getLeaderboardName(), MP.pid || '0000'); }

function _mpLean(look) {
  const { skin, hair, hairColor, facial, hat, acc } = look;
  return { skin, hair, hairColor, facial, hat, acc };
}

function _mpPresence() {
  const me = WH.me;
  return { n: mpMyName(), l: _mpLean(playerLook), x: Math.round(me.x), y: Math.round(me.y), f: me.facing, at: MP.joinedAt };
}

// ── Join, leave, reconnect ──────────────────────────────────────────────────

async function mpJoin(room = 1) {
  MP.wanted = true;
  if (typeof _sb === 'undefined' || !_sb) { _mpSetState('offline'); return; }
  await _mpPublicId();
  if (!MP.wanted) return;
  _mpOpen(room);
}

function _mpOpen(room) {
  _mpClose();
  MP.room = room;
  MP.roomChecked = false;
  MP.joinedAt = Date.now();
  _mpSetState(MP.retries ? 'retrying' : 'connecting');

  const ch = _sb.channel('wharf-' + room, {
    config: { presence: { key: MP.pid }, broadcast: { self: false, ack: false } },
  });
  MP.ch = ch;
  ch.on('presence', { event: 'sync' }, () => { if (MP.ch === ch) _mpSync(); });
  ch.on('presence', { event: 'join' }, ({ key }) => {
    if (MP.ch !== ch) return;
    const p = MP.peers.get(key);
    if (p) p.lastSeen = performance.now();
    // Someone new: let them see where we are now, after a small random delay
    // so a room does not answer all at once.
    else if (key !== MP.pid) setTimeout(() => { if (MP.ch === ch) _mpSendMv(true); }, 200 + Math.random() * 600);
  });
  for (const kind of ['mv', 'em', 'qc', 'bw']) {
    ch.on('broadcast', { event: kind }, msg => { if (MP.ch === ch) _mpRecv(kind, msg && msg.payload); });
  }
  ch.subscribe(async status => {
    if (MP.ch !== ch) return;
    if (status === 'SUBSCRIBED') {
      MP.retries = 0;
      _mpSetState('live');
      MP.lastBeat = performance.now();
      try { await ch.track(_mpPresence()); } catch {}
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      _mpRetry();
    }
  });
}

function _mpClose() {
  clearTimeout(MP.retryTimer);
  const ch = MP.ch;
  MP.ch = null;
  MP.peers.clear();
  if (ch) { try { ch.untrack(); } catch {} try { _sb.removeChannel(ch); } catch {} }
}

function _mpRetry() {
  if (!MP.wanted) return;
  const room = MP.room;
  _mpClose();
  _mpSetState('retrying');
  const wait = MP_BACKOFF[Math.min(MP.retries, MP_BACKOFF.length - 1)];
  MP.retries++;
  MP.retryTimer = setTimeout(() => { if (MP.wanted) _mpOpen(room); }, wait);
}

function mpLeave() {
  MP.wanted = false;
  MP.retries = 0;
  _mpClose();
  _mpSetState('offline');
}

function _mpSetState(s) {
  MP.state = s;
  if (typeof wharfRenderStatus === 'function') wharfRenderStatus();
}

function mpStatus() {
  let count = 1;
  for (const p of MP.peers.values()) if (!MP.blocked.has(p.id)) count++;
  return { state: MP.state, room: MP.room, count };
}

// ── Presence ────────────────────────────────────────────────────────────────

function _mpSync() {
  const state = MP.ch.presenceState();
  const keys = Object.keys(state);

  // Rooms hold MP.cap players. The latest arrivals past the cap move on.
  if (!MP.roomChecked && keys.includes(MP.pid)) {
    MP.roomChecked = true;
    const order = keys.map(k => {
      const metas = state[k] || [];
      return { k, at: Number(metas[metas.length - 1]?.at) || 0 };
    }).sort((a, b) => a.at - b.at || (a.k < b.k ? -1 : 1));
    if (order.findIndex(o => o.k === MP.pid) >= MP.cap) {
      if (MP.room < MP_MAX_ROOMS) { _mpOpen(MP.room + 1); return; }
      MP.wanted = false; _mpClose(); _mpSetState('full'); return;
    }
  }

  const now = performance.now();
  for (const k of keys) {
    if (k === MP.pid || typeof k !== 'string' || k.length > 32) continue;
    const metas = state[k] || [];
    const m = metas[metas.length - 1];
    if (!m) continue;
    let p = MP.peers.get(k);
    const pos = wharfClampPos(m.x, m.y);
    if (!p) {
      p = { id: k, x: pos.x, y: pos.y, tx: pos.x, ty: pos.y, facing: 'down', walkPhase: 0, walkAmp: 0,
            moving: false, emote: null, phrase: null, lastMv: 0, idleOff: Math.random() * 3, rate: { s: 0, n: 0 } };
      MP.peers.set(k, p);
    } else if (now - p.lastMv > 2000) {
      p.tx = pos.x; p.ty = pos.y;
    }
    p.name = _mpCleanName(m.n, k);
    p.look = sanitizeLook(m.l);
    if (MP_FACINGS.includes(m.f) && !p.moving) p.facing = m.f;
    p.lastSeen = now;
  }
  for (const k of [...MP.peers.keys()]) if (!keys.includes(k)) MP.peers.delete(k);
  wharfRenderStatus();
}

// Called by setPlayerLook (js/look.js). Bunched up so Randomize spam sends one update.
function mpLookChanged() {
  if (MP.state !== 'live' || !MP.ch) return;
  clearTimeout(MP.lookTimer);
  const wait = Math.max(0, 600 - (performance.now() - MP.lastLookSend));
  MP.lookTimer = setTimeout(() => {
    if (MP.state !== 'live' || !MP.ch) return;
    MP.lastLookSend = MP.lastBeat = performance.now();
    MP.ch.track(_mpPresence()).catch(() => {});
  }, wait);
}

// ── Sending ─────────────────────────────────────────────────────────────────

function _mpSend(event, payload) {
  // Only on a joined channel: otherwise supabase-js falls back to HTTP
  if (MP.state !== 'live' || !MP.ch) return false;
  MP.ch.send({ type: 'broadcast', event, payload: { id: MP.pid, ...payload } }).catch(() => {});
  return true;
}

function _mpSendMv(force) {
  const me = WH.me;
  if (!force && !me.moving && !MP.sentMoving) return;
  MP.lastMv = performance.now();
  MP.sentMoving = me.moving;
  _mpSend('mv', { x: Math.round(me.x), y: Math.round(me.y), f: me.facing, m: me.moving ? 1 : 0 });
}

function mpEmote(i) {
  const now = performance.now();
  if (now - MP.lastEmote < MP_EMOTE_GAP) return false;
  MP.lastEmote = now;
  _mpSend('em', { e: i });
  return true;
}

function mpPhrase(i) {
  const now = performance.now();
  if (now - MP.lastPhrase < MP_PHRASE_GAP) return false;
  MP.lastPhrase = now;
  _mpSend('qc', { i });
  return true;
}

// Tells the room about a 10x-or-better win at a game booth
function mpBigWin(g, m) {
  const now = performance.now();
  if (now - MP.lastWin < MP_WIN_GAP) return false;
  MP.lastWin = now;
  _mpSend('bw', { g, m });
  return true;
}

// ── Receiving ───────────────────────────────────────────────────────────────

function _mpRecv(kind, d) {
  if (!d || typeof d.id !== 'string' || d.id === MP.pid) return;
  const p = MP.peers.get(d.id);
  if (!p) return; // only people in the room's presence
  const sec = Math.floor(performance.now() / 1000);
  if (p.rate.s !== sec) { p.rate.s = sec; p.rate.n = 0; }
  if (++p.rate.n > MP_RECV_LIMIT) return;
  p.lastSeen = performance.now();

  if (kind === 'mv') {
    const pos = wharfClampPos(d.x, d.y);
    // A big jump (spawn, reconnect) snaps instead of sliding across the map
    if (Math.hypot(pos.x - p.x, pos.y - p.y) > 6 * TILE_SIZE) { p.x = pos.x; p.y = pos.y; }
    p.tx = pos.x; p.ty = pos.y;
    if (MP_FACINGS.includes(d.f)) p.facing = d.f;
    p.lastMv = performance.now();
  } else if (kind === 'em') {
    const i = Number(d.e);
    if (Number.isInteger(i) && WHARF_EMOTES[i]) p.emote = { i, t: WHARF_EMOTE_LIFE };
  } else if (kind === 'qc') {
    const i = Number(d.i);
    if (Number.isInteger(i) && WHARF_PHRASES[i]) p.phrase = { i, t: WHARF_PHRASE_LIFE };
  } else if (kind === 'bw') {
    const g = Number(d.g), m = Number(d.m);
    if (Number.isInteger(g) && typeof CASINO_GAMES !== 'undefined' && CASINO_GAMES[g] && MP_WIN_MULTS.includes(m)) wharfShowWin(p, g, m);
  }
}

// ── Per frame ───────────────────────────────────────────────────────────────

function mpTick(dt) {
  const now = performance.now();
  if (MP.state === 'live') {
    if (WH.me.moving ? now - MP.lastMv >= MP_SEND_INTERVAL : MP.sentMoving) _mpSendMv(false);
    if (now - MP.lastBeat >= MP_HEARTBEAT) {
      MP.lastBeat = now;
      MP.ch.track(_mpPresence()).catch(() => {});
    }
  }

  // Other players walk toward their last reported spot at walking pace, a
  // little faster when they have fallen behind, so 4 updates a second still
  // look like smooth walking.
  for (const p of MP.peers.values()) {
    if (now - p.lastSeen > MP_STALE) { MP.peers.delete(p.id); continue; }
    const dx = p.tx - p.x, dy = p.ty - p.y, dist = Math.hypot(dx, dy);
    let moved = false;
    if (dist > 0.5) {
      const step = Math.max(PLAYER_SPEED * 0.9, dist * 4) * dt;
      if (step >= dist) { p.x = p.tx; p.y = p.ty; } else { p.x += dx / dist * step; p.y += dy / dist * step; }
      moved = true;
    }
    p.moving = moved;
    if (moved) p.walkPhase += dt * (PLAYER_SPEED / 14);
    p.walkAmp += ((moved ? 1 : 0) - p.walkAmp) * Math.min(1, dt * 10);
    _whAge(p, dt);
  }
  wharfRenderStatus();
}

// Players to draw: everyone in the room except blocked ones.
function mpPeers() {
  const out = [];
  for (const p of MP.peers.values()) if (!MP.blocked.has(p.id) && p.look) out.push(p);
  return out;
}

// ── Block ───────────────────────────────────────────────────────────────────

function _mpSaveBlocked() {
  try { localStorage.setItem(MP_BLOCK_KEY, JSON.stringify([...MP.blocked].slice(-200))); } catch {}
}
function mpBlock(id) {
  if (typeof id !== 'string') return;
  MP.blocked.add(id);
  _mpSaveBlocked();
  queueToast('Player hidden. You can undo this from the Wharf bar.', '#9aa0a8');
}
function mpUnblockAll() { MP.blocked.clear(); _mpSaveBlocked(); }
function mpBlockedCount() { return MP.blocked.size; }
