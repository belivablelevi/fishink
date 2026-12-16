// Fish INK Factory - the Wardrobe: pick the player's skin tone, hair, face,
// hat and accessory. Every change applies (and saves) right away.
// Opened from the hanger button (top left) or the Wardrobe sign on the title.

const WD = { dir: 'down', walking: false, t: 0, raf: 0, last: 0 };
const WD_DIRS = ['down', 'left', 'up', 'right'];

// The rows shown in the panel, in order: [look slot, label, 'swatch'|'chip']
const WD_ROWS = [
  ['skin', 'Skin tone', 'swatch'],
  ['hair', 'Hair', 'chip'],
  ['hairColor', 'Hair colour', 'swatch'],
  ['facial', 'Face', 'chip'],
  ['hat', 'Hat', 'chip'],
  ['acc', 'Accessory', 'chip'],
];

function _wdPanel() { return document.getElementById('wardrobePanel'); }
function wardrobeIsOpen() { const p = _wdPanel(); return !!p && !p.classList.contains('hidden'); }

// Builds the option rows. Called each time the panel opens.
function renderWardrobe() {
  const box = document.getElementById('wardrobeOptions');
  box.innerHTML = '';
  for (const [slot, label, kind] of WD_ROWS) {
    const group = document.createElement('div');
    group.className = 'wd-group';
    const head = document.createElement('div');
    head.className = 'wd-group-label';
    head.textContent = label;
    const row = document.createElement('div');
    row.className = 'wd-chips';
    for (const part of PLAYER_PARTS[LOOK_SLOTS[slot]]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.slot = slot;
      btn.dataset.id = part.id;
      btn.title = part.name;
      if (kind === 'swatch') {
        btn.className = 'wd-swatch';
        btn.style.background = part.ramp[1];
        btn.setAttribute('aria-label', part.name);
      } else {
        btn.className = 'wd-chip';
        btn.textContent = part.name;
      }
      row.appendChild(btn);
    }
    group.append(head, row);
    box.appendChild(group);
  }
  _wdSyncSelected();
  _wdStartPreview();
}

function _wdSyncSelected() {
  document.querySelectorAll('#wardrobeOptions [data-slot]').forEach(b => {
    const on = playerLook[b.dataset.slot] === b.dataset.id;
    b.classList.toggle('selected', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function _wdSet(changes) {
  setPlayerLook({ ...playerLook, ...changes });
  _wdSyncSelected();
}

function _wdRandom() {
  const pick = list => list[Math.floor(Math.random() * list.length)].id;
  const P = PLAYER_PARTS;
  _wdSet({
    skin: pick(P.skins), hair: pick(P.hairStyles), hairColor: pick(P.hairColors),
    facial: Math.random() < 0.5 ? 'none' : pick(P.facial),
    hat: Math.random() < 0.25 ? 'none' : pick(P.hats),
    acc: Math.random() < 0.5 ? 'none' : pick(P.accessories),
  });
}

// ── Live preview ─────────────────────────────────────────────────────────────

function _wdStartPreview() {
  cancelAnimationFrame(WD.raf);
  WD.last = 0;
  const step = ts => {
    if (!wardrobeIsOpen()) { WD.raf = 0; return; }
    const dt = WD.last ? Math.min(0.1, (ts - WD.last) / 1000) : 0;
    WD.last = ts;
    WD.t += dt;
    _wdDrawPreview();
    WD.raf = requestAnimationFrame(step);
  };
  WD.raf = requestAnimationFrame(step);
}

function _wdDrawPreview() {
  const cv = document.getElementById('wardrobeCanvas');
  if (!cv) return;
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  g.imageSmoothingEnabled = false;
  const s = cv.width / PSHEET.cw;
  g.setTransform(s, 0, 0, s, 0, 0);
  const anim = WD.walking
    ? { state: 'walk', phase: WD.t * (PLAYER_SPEED / 14) }
    : { state: 'idle' };
  drawCharacter(g, playerLook, PSHEET.ax, PSHEET.ay - 10, WD.dir, anim);
}

function _wdTurn(step) {
  const i = WD_DIRS.indexOf(WD.dir);
  WD.dir = WD_DIRS[(i + step + WD_DIRS.length) % WD_DIRS.length];
}

// ── Opening and closing ──────────────────────────────────────────────────────

function openWardrobe() {
  const p = _wdPanel();
  if (!p) return;
  if (typeof MM_GAME_PANELS !== 'undefined' && !(typeof MM !== 'undefined' && MM.open)) {
    MM_GAME_PANELS.forEach(id => { if (id !== 'wardrobePanel') document.getElementById(id)?.classList.add('hidden'); });
  }
  for (const k in KEYS) KEYS[k] = false;   // don't keep walking behind the panel
  if (typeof resetJoystick === 'function') resetJoystick();
  p.classList.remove('hidden');
  renderWardrobe();
}

function closeWardrobe() {
  _wdPanel()?.classList.add('hidden');
}

function toggleWardrobe() {
  if (wardrobeIsOpen()) closeWardrobe(); else openWardrobe();
}

(function wireWardrobe() {
  const on = (id, fn) => document.getElementById(id)?.addEventListener('click', e => { e.stopPropagation(); fn(e); });
  on('wardrobeBtn', toggleWardrobe);
  on('wardrobeCloseBtn', closeWardrobe);
  on('wdDone', closeWardrobe);
  on('wdRandom', _wdRandom);
  on('wdReset', () => _wdSet({ ...DEFAULT_LOOK }));
  on('wdTurnL', () => _wdTurn(-1));
  on('wdTurnR', () => _wdTurn(1));
  on('wdWalk', e => {
    WD.walking = !WD.walking;
    e.currentTarget.textContent = WD.walking ? 'Stand' : 'Walk';
  });
  document.getElementById('wardrobeOptions')?.addEventListener('click', e => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    e.stopPropagation();
    _wdSet({ [b.dataset.slot]: b.dataset.id });
  });
  // Stop clicks inside the panel from reaching the game or the outside-click close
  _wdPanel()?.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => { if (wardrobeIsOpen()) closeWardrobe(); });
  // While it is open, game shortcuts (B, Tab, E, ...) must not act on the world.
  // Escape is left alone: the menu code closes open panels with it.
  window.addEventListener('keydown', e => {
    if (!wardrobeIsOpen() || e.key === 'Escape') return;
    if (e.key === 'ArrowLeft') _wdTurn(-1);
    if (e.key === 'ArrowRight') _wdTurn(1);
    e.stopPropagation();
  }, true);
})();
