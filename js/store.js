// Fish INK Factory - the Shop window: Pearl packs and cosmetics.
// While SHOP_LIVE (wallet.js) is false everything can be looked at and nothing
// can be bought.

// What the window lists. The server keeps its own copy with the real prices
// (supabase/shop.sql): change both together.
const SHOP_PACKS = [
  { sku: 'pearls_100',   name: 'Handful',        pearls: 100,   price: '$0.99' },
  { sku: 'pearls_550',   name: 'Pouch',          pearls: 550,   price: '$4.99' },
  { sku: 'pearls_1200',  name: 'Chest',          pearls: 1200,  price: '$9.99' },
  { sku: 'pearls_2600',  name: 'Treasure',       pearls: 2600,  price: '$19.99' },
  { sku: 'pearls_7000',  name: 'Hoard',          pearls: 7000,  price: '$49.99' },
  { sku: 'pearls_15000', name: "Kraken's Vault", pearls: 15000, price: '$99.99' },
];

const SHOP_COSMETICS = {
  drone: {
    price: 150,
    bundle: { sku: 'drone_all', name: 'All 4 drone skins', price: 500 },
    items: [
      { sku: 'drone_red',   name: 'Red',         img: 'img/drone-varis/drone_1.png' },
      { sku: 'drone_night', name: 'Night',       img: 'img/drone-varis/drone_2.png' },
      { sku: 'drone_guard', name: 'Night Guard', img: 'img/drone-varis/drone_3.png' },
      { sku: 'drone_cage',  name: 'Night Cage',  img: 'img/drone-varis/drone_4.png' },
    ],
  },
  bobber: {
    price: 50,
    bundle: { sku: 'bobber_all', name: 'All 8 float colours', price: 250 },
    items: [
      { sku: 'bobber_blue',   name: 'Blue' },
      { sku: 'bobber_teal',   name: 'Teal' },
      { sku: 'bobber_green',  name: 'Green' },
      { sku: 'bobber_purple', name: 'Purple' },
      { sku: 'bobber_pink',   name: 'Pink' },
      { sku: 'bobber_gold',   name: 'Gold' },
      { sku: 'bobber_black',  name: 'Black' },
      { sku: 'bobber_white',  name: 'White' },
    ],
  },
};

const SHOP_TABS = [['pearls', 'Pearls'], ['drone', 'Drone skins'], ['bobber', 'Floats']];
const SHOP = { tab: 'pearls', confirm: null, busy: false };

const SHOP_ERRORS = {
  not_enough_pearls: 'Not enough Pearls',
  already_owned: 'You already have that',
  sign_in_first: 'Sign in with Google first',
  not_for_sale: "That isn't for sale right now",
};

function _shopPanel() { return document.getElementById('shopPanel'); }
function shopIsOpen() { const p = _shopPanel(); return !!p && !p.classList.contains('hidden'); }
function renderShopIfOpen() { if (shopIsOpen()) renderShop(); }

function _shopEl(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function _shopCard(preview, name, button) {
  const card = _shopEl('div', 'shop-card');
  if (preview) card.appendChild(preview);
  card.append(_shopEl('div', 'shop-name', name), button);
  return card;
}

function _shopButton(label, action, sku, enabled, title) {
  const b = _shopEl('button', 'wd-btn shop-buy', label);
  b.type = 'button';
  b.disabled = !enabled;
  b.dataset.action = action;
  b.dataset.sku = sku;
  if (title) b.title = title;
  return b;
}

// A buy button for something priced in Pearls. It asks twice before spending.
function _shopPearlButton(sku, price) {
  const label = `${price} Pearls`;
  if (!SHOP_LIVE) return _shopButton(label, 'spend', sku, false, 'Not open yet');
  if (!WALLET.signedIn) return _shopButton(label, 'spend', sku, false, 'Sign in with Google to buy');
  if (WALLET.pearls < price) return _shopButton(label, 'spend', sku, false, 'Not enough Pearls');
  return _shopButton(SHOP.confirm === sku ? `Spend ${price}?` : label, 'spend', sku, !SHOP.busy);
}

function _shopFloatPreview(sku) {
  const colors = { ...BOBBER_COLORS, ...BOBBER_RAMPS[sku] };
  const cv = document.createElement('canvas');
  cv.width = BOBBER_SPRITE[0].length;
  cv.height = BOBBER_SPRITE.length;
  const g = cv.getContext('2d');
  BOBBER_SPRITE.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!colors[row[x]]) continue;
      g.fillStyle = colors[row[x]];
      g.fillRect(x, y, 1, 1);
    }
  });
  cv.className = 'shop-float';
  const box = _shopEl('div', 'shop-preview');
  box.appendChild(cv);
  return box;
}

function _shopImagePreview(src, name) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = name;
  img.className = 'shop-drone';
  const box = _shopEl('div', 'shop-preview');
  box.appendChild(img);
  return box;
}

function _shopCosmeticCards(slot, grid) {
  const set = SHOP_COSMETICS[slot];
  for (const item of set.items) {
    const preview = item.img ? _shopImagePreview(item.img, item.name) : _shopFloatPreview(item.sku);
    let button;
    if (walletOwns(item.sku)) {
      const on = equippedCosmetic(slot) === item.sku;
      button = _shopButton(on ? 'In use' : 'Use', 'equip', item.sku, true, on ? 'Click to take it off' : '');
      if (on) button.classList.add('primary');
    } else {
      button = _shopPearlButton(item.sku, set.price);
    }
    grid.appendChild(_shopCard(preview, item.name, button));
  }
  // The bundle is only worth showing while it beats buying the rest one by one
  const missing = set.items.filter(i => !walletOwns(i.sku)).length;
  if (missing * set.price > set.bundle.price) {
    const card = _shopCard(null, set.bundle.name, _shopPearlButton(set.bundle.sku, set.bundle.price));
    card.classList.add('shop-bundle');
    grid.appendChild(card);
  }
}

function renderShop() {
  const body = document.getElementById('shopBody');
  body.innerHTML = '';

  const tabs = _shopEl('div', 'shop-tabs');
  for (const [id, label] of SHOP_TABS) {
    const b = _shopEl('button', 'wd-chip' + (SHOP.tab === id ? ' selected' : ''), label);
    b.type = 'button';
    b.dataset.action = 'tab';
    b.dataset.sku = id;
    tabs.appendChild(b);
  }
  if (SHOP_LIVE && WALLET.signedIn) {
    tabs.appendChild(_shopEl('span', 'shop-balance', `${WALLET.pearls.toLocaleString('en-US')} Pearls`));
  }
  body.appendChild(tabs);

  if (!SHOP_LIVE) {
    body.appendChild(_shopEl('div', 'shop-note', "The Shop isn't open yet. Have a look around: nothing can be bought for now."));
  } else if (!WALLET.signedIn) {
    const note = _shopEl('div', 'shop-note');
    note.appendChild(_shopButton('Sign in with Google to buy', 'signin', '', true));
    body.appendChild(note);
  } else if (SHOP.tab === 'pearls') {
    body.appendChild(_shopEl('div', 'shop-note', 'Your first Pearl pack gives double Pearls.'));
  }

  const grid = _shopEl('div', 'shop-grid');
  if (SHOP.tab === 'pearls') {
    for (const p of SHOP_PACKS) {
      const open = SHOP_LIVE && WALLET.signedIn && !SHOP.busy;
      const button = _shopButton(p.price, 'pack', p.sku, open, SHOP_LIVE ? '' : 'Not open yet');
      const amount = _shopEl('div', 'shop-preview shop-amount', p.pearls.toLocaleString('en-US'));
      grid.appendChild(_shopCard(amount, p.name, button));
    }
  } else {
    _shopCosmeticCards(SHOP.tab, grid);
  }
  body.appendChild(grid);

  const legal = _shopEl('div', 'shop-note shop-legal');
  for (const [href, label] of [['terms.html', 'Terms'], ['privacy.html', 'Privacy'], ['refunds.html', 'Refunds']]) {
    const a = _shopEl('a', '', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    legal.appendChild(a);
  }
  body.appendChild(legal);
}

// ── Buying ───────────────────────────────────────────────────────────────────

async function _shopBuyPack(sku) {
  // Open the tab straight from the click, or the browser blocks it. Stripe
  // also refuses to load inside an embedded frame, so it needs its own tab.
  const tab = window.open('', '_blank');
  if (!tab) { queueToast('Allow pop-ups to open the payment page', '#e85d4a'); return; }
  tab.opener = null;
  SHOP.busy = true;
  renderShop();
  let url = null;
  try {
    const { data, error } = await _sb.functions.invoke('create-checkout', { body: { sku } });
    if (!error) url = data?.url;
  } catch { /* handled below */ }
  SHOP.busy = false;
  if (url) tab.location.href = url;
  else { tab.close(); queueToast("Couldn't start the payment. Nothing was charged.", '#e85d4a'); }
  renderShopIfOpen();
}

async function _shopSpend(sku) {
  if (SHOP.confirm !== sku) { SHOP.confirm = sku; renderShop(); return; }
  SHOP.confirm = null;
  SHOP.busy = true;
  renderShop();
  let problem = null;
  try {
    const { error } = await _sb.rpc('shop_buy', { p_sku: sku });
    if (error) problem = SHOP_ERRORS[error.message] || "Couldn't buy that. No Pearls were spent.";
  } catch { problem = "Couldn't reach the Shop"; }
  await walletRefresh();
  SHOP.busy = false;
  queueToast(problem || 'Bought!', problem ? '#e85d4a' : '#4dca7c');
  renderShopIfOpen();
}

function _shopSignIn() {
  // A recovery-code account gets Google added to it, so its save stays
  if (localStorage.getItem(CLOUD_RECOVERY_KEY)) localStorage.setItem(GOOGLE_LINK_PENDING_KEY, '1');
  saveGameNow();
  cloudSignInWithGoogle();
}

function _shopEquip(sku) {
  const slot = sku.split('_')[0];
  equipCosmetic(slot, equippedCosmetic(slot) === sku ? null : sku);
  renderShop();
}

// ── Opening and closing ──────────────────────────────────────────────────────

function openShop() {
  const p = _shopPanel();
  if (!p) return;
  MM_GAME_PANELS.forEach(id => { if (id !== 'shopPanel') document.getElementById(id)?.classList.add('hidden'); });
  for (const k in KEYS) KEYS[k] = false;   // don't keep walking behind the panel
  if (typeof resetJoystick === 'function') resetJoystick();
  SHOP.confirm = null;
  p.classList.remove('hidden');
  renderShop();
  walletRefresh();
}

function closeShop() { _shopPanel()?.classList.add('hidden'); }
function toggleShop() { if (shopIsOpen()) closeShop(); else openShop(); }

(function wireShop() {
  const on = (id, fn) => document.getElementById(id)?.addEventListener('click', e => { e.stopPropagation(); fn(e); });
  on('shopBtn', toggleShop);
  on('shopCloseBtn', closeShop);

  const actions = {
    tab: id => { SHOP.tab = id; SHOP.confirm = null; renderShop(); },
    pack: sku => { if (SHOP_LIVE) _shopBuyPack(sku); },
    spend: sku => { if (SHOP_LIVE) _shopSpend(sku); },
    equip: _shopEquip,
    signin: () => { if (SHOP_LIVE) _shopSignIn(); },
  };
  document.getElementById('shopBody')?.addEventListener('click', e => {
    const b = e.target.closest('[data-action]');
    if (b && !b.disabled) actions[b.dataset.action](b.dataset.sku);
  });

  // Stop clicks inside the panel from reaching the game or the outside-click close
  _shopPanel()?.addEventListener('click', e => e.stopPropagation());
  document.addEventListener('click', () => { if (shopIsOpen()) closeShop(); });
  // While it is open, game shortcuts (B, Tab, E, ...) must not act on the world.
  // Escape is left alone: the menu code closes open panels with it.
  window.addEventListener('keydown', e => {
    if (!shopIsOpen() || e.key === 'Escape') return;
    e.stopPropagation();
  }, true);
  // Coming back from the payment tab: pick up the new Pearls
  window.addEventListener('focus', () => walletRefresh());
  walletRefresh();
})();
