// Fish INK Factory - the player's look: the parts list, saving, and drawing the
// blocky fisher from rectangles (drawBlockPerson, further down).

const LOOK_KEY = 'fishink_look';
// Size of the little canvas used for a standing frame, and where his feet are on it.
const PSHEET = { cw: 32, ch: 48, ax: 16, ay: 44 };

// The default skin tone and hair colour (the first of each list).
const SKIN_KEY = ['#fff2c8', '#f0d090', '#d4aa6a', '#7e5530'];
const HAIR_KEY = ['#9a6a44', '#7a5030', '#5a3820', '#2e1a0c'];

const PLAYER_PARTS = {
  skins: [
    { id: 'sand',      name: 'Sand',      ramp: SKIN_KEY },
    { id: 'porcelain', name: 'Porcelain', ramp: ['#fff0e6', '#f8d8c8', '#e0b0a0', '#8a5a50'] },
    { id: 'peach',     name: 'Peach',     ramp: ['#ffe0c8', '#f4c09c', '#d6967a', '#8a4e38'] },
    { id: 'tan',       name: 'Tan',       ramp: ['#f2cca0', '#d8a878', '#b88458', '#6a4026'] },
    { id: 'olive',     name: 'Olive',     ramp: ['#e0b888', '#c09060', '#9a7044', '#5a3a1e'] },
    { id: 'brown',     name: 'Brown',     ramp: ['#c08a62', '#a06c48', '#7e5234', '#46281a'] },
    { id: 'deep',      name: 'Deep',      ramp: ['#9a6644', '#7a4c30', '#5c3620', '#30180c'] },
    { id: 'ebony',     name: 'Ebony',     ramp: ['#6e4630', '#563420', '#3e2414', '#1e0e06'] },
  ],
  hairStyles: [
    { id: 'short',    name: 'Short' },
    { id: 'messy',    name: 'Messy' },
    { id: 'long',     name: 'Long' },
    { id: 'ponytail', name: 'Ponytail' },
    { id: 'buzz',     name: 'Buzz' },
    { id: 'bald',     name: 'Bald' },
  ],
  hairColors: [
    { id: 'brown',     name: 'Brown',      ramp: HAIR_KEY },
    { id: 'black',     name: 'Black',      ramp: ['#4a4a52', '#2e2e34', '#1c1c20', '#0a0a0c'] },
    { id: 'darkbrown', name: 'Dark brown', ramp: ['#6a4a34', '#4e3424', '#36221a', '#1a0e08'] },
    { id: 'auburn',    name: 'Auburn',     ramp: ['#b0583a', '#8a3e26', '#642a1a', '#32120a'] },
    { id: 'ginger',    name: 'Ginger',     ramp: ['#f09040', '#d06a28', '#a04a18', '#5a2408'] },
    { id: 'blonde',    name: 'Blonde',     ramp: ['#f8e0a0', '#e0c070', '#b89648', '#6a5220'] },
    { id: 'platinum',  name: 'Platinum',   ramp: ['#f8f4e8', '#e0dccc', '#b8b4a4', '#6a6860'] },
    { id: 'grey',      name: 'Grey',       ramp: ['#c8c8cc', '#a0a0a6', '#78787e', '#404046'] },
    { id: 'teal',      name: 'Teal',       ramp: ['#70d8d0', '#40b0a8', '#288078', '#10403c'] },
    { id: 'pink',      name: 'Pink',       ramp: ['#ffb0d0', '#f080b0', '#c05888', '#602844'] },
  ],
  facial: [
    { id: 'none',      name: 'None' },
    { id: 'stubble',   name: 'Stubble' },
    { id: 'moustache', name: 'Moustache' },
    { id: 'beard',     name: 'Beard' },
  ],
  // top: [brim, crown] colours for the hat seen from above in the boat.
  hats: [
    { id: 'none',      name: 'No hat' },
    { id: 'bucket',    name: 'Bucket hat', top: ['#8a7550', '#a8916a'] },
    { id: 'cap',       name: 'Cap', top: ['#9a2e26', '#d0443a'] },
    { id: 'beanie',    name: 'Beanie', top: ['#263c6a', '#34508a'] },
    { id: 'souwester', name: "Sou'wester", top: ['#c89a1a', '#f2c230'] },
    { id: 'straw',     name: 'Straw hat', top: ['#c4a456', '#e8cc7a'] },
  ],
  accessories: [
    { id: 'none',       name: 'None' },
    { id: 'glasses',    name: 'Glasses' },
    { id: 'sunglasses', name: 'Sunglasses' },
    { id: 'scarf',      name: 'Scarf' },
  ],
  // Pieces cut from the facing-down standing frame for the title screen
  // ragdoll: [x, y, w, h] in the cell, plus the joint inside each piece. hip is
  // the point (in the cell) the pieces hang from.
  ragdoll: {
    hip:   [16, 35],
    head:  { rect: [8, 5, 16, 17],  joint: [8, 16] },
    torso: { rect: [9, 19, 14, 16], joint: [7, 16] },
    armA:  { rect: [7, 22, 4, 9],   joint: [2, 0] },
    armB:  { rect: [21, 22, 4, 9],  joint: [2, 0] },
    legA:  { rect: [9, 35, 6, 10],  joint: [3, 0] },
    legB:  { rect: [17, 35, 6, 10], joint: [3, 0] },
  },
};

const DEFAULT_LOOK = { v: 1, skin: 'sand', hair: 'short', hairColor: 'brown', facial: 'none', hat: 'bucket', acc: 'none' };
const LOOK_SLOTS = { skin: 'skins', hair: 'hairStyles', hairColor: 'hairColors', facial: 'facial', hat: 'hats', acc: 'accessories' };

function lookPart(slot, id) {
  return PLAYER_PARTS[LOOK_SLOTS[slot]].find(p => p.id === id) || null;
}

// Anything unknown or malformed becomes the default, so a bad save or a look
// sent by another player can never break drawing.
function sanitizeLook(o) {
  const out = { v: 1, t: o && Number.isFinite(o.t) ? o.t : 0 };
  for (const slot in LOOK_SLOTS) {
    const id = o && typeof o[slot] === 'string' ? o[slot] : null;
    out[slot] = id && lookPart(slot, id) ? id : DEFAULT_LOOK[slot];
  }
  return out;
}

function lookKeyOf(look) {
  return `${look.skin}.${look.hair}.${look.hairColor}.${look.facial}.${look.hat}.${look.acc}`;
}

function loadLook() {
  try { return sanitizeLook(JSON.parse(localStorage.getItem(LOOK_KEY) || 'null')); }
  catch { return { ...DEFAULT_LOOK }; }
}

let playerLook = loadLook();

// The one place the look changes: stores it, refreshes everything drawn from
// it, and tells the Wharf room if the player is in one. The look also rides
// along in the game save (serializeGame), so it reaches the cloud on the next
// regular save; `t` lets the newer of the two copies win on load.
function setPlayerLook(look, opts = {}) {
  playerLook = sanitizeLook(look);
  if (!opts.fromSave) playerLook.t = Date.now();
  try { localStorage.setItem(LOOK_KEY, JSON.stringify(playerLook)); } catch {}
  if (typeof MM !== 'undefined') { MM.fisherCv = null; MM.fisherParts = null; }
  if (typeof mpLookChanged === 'function') mpLookChanged();
}

// Called with the look stored in a save: only used if it is newer.
function applySavedLook(saved) {
  if (!saved || typeof saved !== 'object') return;
  const s = sanitizeLook(saved);
  if (s.t > (playerLook.t || 0)) setPlayerLook(s, { fromSave: true });
}

function clearSavedLook() {
  try { localStorage.removeItem(LOOK_KEY); } catch {}
  playerLook = { ...DEFAULT_LOOK };
}

// ── Drawing: the blocky fisher ───────────────────────────────────────────────
// The character is drawn from rectangles (no image files), so every part of
// the look is just a colour or a few rectangles. drawBlockPerson() is the one
// place that knows how he is built.

function _mix(a, b, t) {
  const x = _hexRgb(a), y = _hexRgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function _hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

const OUTLINE = '#2a1808';

// g: any 2D context. (px, py) is the middle of his body, so his feet land at
// py + 9 and his shadow at py + 10. dir: down, up, left or right. pose:
// { amp: 0..1 how hard he is walking, phase: stride, cast: rod out }.
// Returns the casting hand in the same space (or null).
function drawBlockPerson(g, look, px, py, dir, pose) {
  const amp = pose.amp || 0, phase = pose.phase || 0;
  const swing = Math.sin(phase) * amp;
  const bob = Math.abs(Math.sin(phase)) * amp * 1.2;
  const legSwing = swing * 2.0, armSwing = swing * 1.4;
  const legLift = Math.max(0, Math.sin(phase)) * amp;
  const legLiftB = Math.max(0, -Math.sin(phase)) * amp;

  const sk = lookPart('skin', look.skin).ramp;
  const hr = lookPart('hairColor', look.hairColor).ramp;
  const skin = sk[1], hand = _mix(sk[1], sk[2], 0.12);
  const side = dir === 'left' || dir === 'right';
  const m = dir === 'left' ? -1 : 1;
  const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // Head-level rectangles, relative to the body. H is plain; S mirrors for a
  // head turned to the left (the face points to +x when facing right).
  const H = (c, x, y, w, h) => R(c, px + x, py + y + bob, w, h);
  const S = (c, x, y, w, h) => R(c, m > 0 ? px + x : px - x - w, py + y + bob, w, h);

  // Shadow, a touch smaller on each step
  g.fillStyle = 'rgba(0,0,0,0.22)';
  g.beginPath(); g.ellipse(px, py + 10, 8 - amp * 0.6, 3, 0, 0, Math.PI * 2); g.fill();

  // Legs: rubber boots swung from the hip
  const leg = (hipX, angle, lift) => {
    g.save();
    g.translate(hipX, py + 1 + bob);
    g.rotate(angle * 0.06);
    R('#3e4a28', -2, -lift, 4, 8);
    R('#7a8a3a', -2, -lift, 4, 2);
    R('#1f1f14', -2, 6 - lift, 4, 2);
    g.restore();
  };
  leg(px - 4, legSwing, legLift);
  leg(px + 4, -legSwing, legLiftB);

  // Body: teal shirt under a khaki vest with chest pockets
  H(OUTLINE, -7, -15, 14, 16);
  H('#2a6a78', -6, -14, 12, 14);
  H('#a8916a', -6, -14, 12, 11);
  H('#8a7550', -5, -11, 3, 3);
  H('#8a7550', 2, -11, 3, 3);

  // Arms: sleeve, then hand. Casting holds the rod in a fixed two-handed grip.
  const arm = (sx, rot) => {
    g.save();
    g.translate(sx, py - 12 + bob);
    g.rotate(rot);
    R('#2a6a78', -1.5, 0, 3, 4);
    R(hand, -1.5, 4, 3, 4);
    g.restore();
  };
  let castHand = null;
  if (pose.cast) {
    const rodSide = dir === 'left' ? -1 : 1;
    const sx = px + 7.5 * rodSide, sy = py - 12 + bob;
    const rot = -2.0 * rodSide;
    arm(sx, rot);
    arm(px - 7.5 * rodSide, -0.8 * rodSide);
    const hdx = -8 * Math.sin(rot), hdy = 8 * Math.cos(rot);
    castHand = { x: sx + hdx, y: sy + hdy, dirX: hdx, dirY: hdy };
  } else {
    arm(px - 7.5, armSwing * 0.3);
    arm(px + 7.5, -armSwing * 0.3);
  }

  // Head
  H(OUTLINE, -5, -24, 10, 10);
  H(skin, -4, -22, 8, 8);
  const showFace = dir !== 'up';
  if (showFace) {
    const eye = '#1a1a2a';
    if (side) S(eye, 2, -20, 2, 2);
    else { H(eye, -2, -19, 2, 2); H(eye, 1, -19, 2, 2); }
  }

  // Everything below is drawn the way the body is: a dark outline, flat fills,
  // one lighter row on top and one darker row underneath. shape() draws a group
  // of rectangles with an outline around the whole group.
  const put = side ? S : H;
  const shape = (rects, fill, ol) => {
    if (ol) for (const [x, y, w, h] of rects) put(ol, x - 1, y - 1, w + 2, h + 2);
    for (const [x, y, w, h] of rects) put(fill, x, y, w, h);
  };
  const hd = hr[3], hm = hr[1], hh = hr[0], hs = hr[2];

  // Facial hair
  const facial = look.facial;
  if (showFace && facial !== 'none') {
    if (facial === 'stubble') {
      // A flat shadow over the jaw
      const jaw = _mix(skin, hr[3], 0.22);
      if (side) put(jaw, -1, -16, 5, 2); else put(jaw, -4, -16, 8, 2);
    } else if (facial === 'moustache') {
      if (side) { put(hm, 1, -16, 4, 1); put(hm, 2, -15, 2, 1); }
      else { put(hm, -3, -16, 6, 1); put(hm, -3, -15, 2, 1); put(hm, 1, -15, 2, 1); }
    } else if (facial === 'beard') {
      if (side) { shape([[-2, -18, 6, 3], [-1, -15, 5, 3]], hm, hd); put(hs, -1, -13, 5, 1); }
      else {
        shape([[-4, -18, 8, 3], [-3, -15, 6, 3]], hm, hd);
        put('#7a3a2a', -1, -16, 2, 1);
        put(hs, -3, -13, 6, 1);
      }
    }
  }

  // Hair
  const style = look.hair;
  if (style === 'buzz') {
    if (dir === 'up') put(hs, -4, -24, 8, 7);
    else if (side) { put(hs, -4, -24, 8, 2); put(hs, -4, -22, 3, 4); }
    else { put(hs, -4, -24, 8, 2); put(hs, -4, -22, 1, 2); put(hs, 3, -22, 1, 2); }
  } else if (style !== 'bald') {
    let r;
    if (dir === 'down') {
      r = [[-5, -25, 10, 3], [-5, -22, 2, 3], [3, -22, 2, 3]];
      if (style === 'messy') r.push([-6, -27, 3, 3], [0, -28, 3, 4], [3, -27, 3, 3], [-6, -23, 1, 3], [5, -24, 1, 3], [-3, -22, 3, 2], [1, -22, 2, 1]);
      if (style === 'long') r.push([-5, -22, 2, 10], [3, -22, 2, 10]);
      if (style === 'ponytail') r.push([5, -23, 3, 9]);
    } else if (dir === 'up') {
      r = [[-5, -25, 10, 10]];
      if (style === 'messy') r.push([-6, -27, 3, 3], [0, -28, 3, 4], [3, -27, 3, 3], [-6, -22, 1, 4], [5, -22, 1, 4], [-4, -15, 3, 2], [1, -15, 3, 1]);
      if (style === 'long') r.push([-5, -15, 10, 4]);
      if (style === 'ponytail') r.push([-1, -16, 3, 9]);
    } else {
      r = [[-5, -25, 10, 3], [-5, -22, 5, 6]];
      if (style === 'messy') r.push([-6, -27, 3, 3], [0, -28, 3, 4], [3, -22, 2, 2], [-6, -21, 1, 4]);
      if (style === 'long') r.push([-6, -21, 6, 10]);
      if (style === 'ponytail') r.push([-8, -21, 3, 9]);
    }
    shape(r, hm, hd);
    put(hh, dir === 'down' ? -3 : dir === 'up' ? -3 : -2, -25, 3, 1);
    if (style === 'ponytail') {
      if (dir === 'down') put('#d04a3a', 5, -22, 3, 1);
      else if (dir === 'up') put('#d04a3a', -1, -16, 3, 1);
      else put('#d04a3a', -8, -21, 3, 1);
    }
    if (style === 'long') {
      if (dir === 'down') { put(hs, -5, -13, 2, 1); put(hs, 3, -13, 2, 1); }
      else if (dir === 'up') put(hs, -5, -12, 10, 1);
      else put(hs, -6, -12, 6, 1);
    }
  }

  // Glasses and sunglasses
  const acc = look.acc;
  if (acc === 'glasses' || acc === 'sunglasses') {
    const dark = acc === 'sunglasses', c = dark ? '#1c1c22' : '#c89a3a';
    if (dir === 'up') put(c, -4, -20, 8, 1);
    else {
      const lens = (x, y) => {
        if (dark) { put(c, x, y, 4, 3); put('#6a7ea0', x + 1, y, 1, 1); }
        else { put(c, x, y, 4, 1); put(c, x, y + 3, 4, 1); put(c, x, y, 1, 4); put(c, x + 3, y, 1, 4); }
      };
      if (side) { lens(1, -20); put(c, -4, -20, 5, 1); }
      else { lens(-3, -20); lens(0, -20); put(c, -4, -20, 1, 1); put(c, 4, -20, 1, 1); }
    }
  }
  if (acc === 'scarf') {
    shape([[-5, -14, 10, 3]], '#c8452e', '#4a1810');
    put('#e8d8b0', -5, -13, 10, 1);
    put('#8a3020', -5, -12, 10, 1);
    shape([[2, -11, 3, 6]], '#c8452e', '#4a1810');
    put('#e8d8b0', 2, -9, 3, 1);
    put('#8a3020', 2, -6, 3, 1);
  }

  // Hat
  const hat = lookPart('hat', look.hat);
  if (hat && hat.top) {
    const brim = hat.top[0], crown = hat.top[1];
    const ol = _mix(brim, '#000000', 0.6), hl = _mix(crown, '#ffffff', 0.3);
    const dk = _mix(brim, '#000000', 0.25);
    const id = hat.id;
    const dome = () => { shape([[-4, -29, 8, 5]], crown, ol); put(hl, -3, -29, 3, 1); };
    if (id === 'cap') {
      dome();
      if (dir === 'down') shape([[-5, -24, 10, 2]], brim, ol);
      else if (dir === 'up') { put(dk, -4, -25, 8, 1); put(dk, -2, -24, 4, 1); }
      else { shape([[4, -24, 5, 2]], brim, ol); put(dk, -4, -25, 8, 1); }
    } else if (id === 'beanie') {
      dome();
      shape([[-5, -25, 10, 3]], brim, ol);
      for (const x of [-4, -2, 0, 2]) put(dk, x, -25, 1, 3);
      shape([[-1, -32, 3, 3]], '#e8e0d0', ol);
    } else if (id === 'souwester') {
      dome();
      if (dir === 'down') { shape([[-8, -25, 16, 2]], brim, ol); put(dk, -5, -23, 1, 6); put(dk, 4, -23, 1, 6); }
      else if (dir === 'up') { shape([[-8, -25, 16, 6]], brim, ol); put(dk, -8, -20, 16, 1); }
      else { shape([[2, -25, 7, 2], [-8, -25, 9, 4]], brim, ol); put(dk, -8, -22, 9, 1); }
    } else if (id === 'straw') {
      dome();
      shape([[-8, -25, 16, 2]], brim, ol);
      for (let x = -7; x < 8; x += 2) put(dk, x, -24, 1, 1);
      put('#b0392c', -4, -27, 8, 1);
    } else {
      // bucket hat
      dome();
      shape([[-6, -25, 12, 2]], brim, ol);
      put(dk, -6, -24, 12, 1);
      put(dk, -4, -27, 8, 1);
    }
  }
  return castHand;
}

// Draws a character with his feet at (x, y + 10), the same ground line the
// old player used. anim: { state: 'idle'|'walk'|'cast', phase, amp }. Returns
// the casting hand in world space (or null), which drawFishingRod uses to
// place the rod.
function drawCharacter(ctx, look, x, y, dir, anim, opts = {}) {
  const amp = anim.amp != null ? anim.amp : (anim.state === 'walk' ? 1 : 0);
  ctx.save();
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  const hand = drawBlockPerson(ctx, look, x, y, dir, { amp, phase: anim.phase || 0, cast: anim.state === 'cast' });
  ctx.restore();
  return hand;
}

// One standing frame of a look on its own canvas (title screen). The body sits
// at (ax, ay - 10) of a PSHEET.cw by PSHEET.ch cell, so his feet are on the ay line.
function lookStandingFrame(look, dir = 'down') {
  const cv = document.createElement('canvas');
  cv.width = PSHEET.cw; cv.height = PSHEET.ch;
  drawBlockPerson(cv.getContext('2d'), look, PSHEET.ax, PSHEET.ay - 10, dir, {});
  return cv;
}

// Hat colours seen from above (boat). No hat shows the top of the hair.
function lookTopColors(look) {
  const hat = lookPart('hat', look.hat);
  if (hat && hat.top) return hat.top;
  if (look.hair === 'bald') { const s = lookPart('skin', look.skin).ramp; return [s[2], s[1]]; }
  const r = lookPart('hairColor', look.hairColor).ramp;
  return [r[2], r[1]];
}
