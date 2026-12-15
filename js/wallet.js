// Fish INK Factory - what this player owns from the Shop: Pearls and cosmetics.
// Only the server can add either one (supabase/shop.sql). This file reads them
// and remembers which owned cosmetic is switched on.

// Buying stays off until Stripe is linked. See supabase/README.md.
const SHOP_LIVE = false;

const COSMETIC_KEY = 'fishink_cosmetics';
const WALLET = { pearls: 0, owned: new Set(), signedIn: false };

// Float colours that can be bought: body, highlight and shadow
const BOBBER_RAMPS = {
  bobber_blue:   { r: '#3f78b8', h: '#86b4e0', d: '#2a5586' },
  bobber_teal:   { r: '#2f9a90', h: '#7ed0c2', d: '#1f6c66' },
  bobber_green:  { r: '#5a9a3c', h: '#a4d070', d: '#3d6e28' },
  bobber_purple: { r: '#8458a8', h: '#bd94d8', d: '#5c3a7a' },
  bobber_pink:   { r: '#d4688c', h: '#f4a8bc', d: '#a04466' },
  bobber_gold:   { r: '#d8a428', h: '#f6da70', d: '#9c7212' },
  bobber_black:  { r: '#423c48', h: '#7a7284', d: '#28222e' },
  bobber_white:  { r: '#d8d4c8', h: '#f8f6ee', d: '#a8a296' },
};

let _equipped = (() => {
  try { return JSON.parse(localStorage.getItem(COSMETIC_KEY)) || {}; } catch { return {}; }
})();

function walletOwns(id) { return WALLET.owned.has(id); }

// The cosmetic switched on for a slot ('drone' or 'bobber'), only if owned
function equippedCosmetic(slot) {
  const id = _equipped[slot];
  return id && WALLET.owned.has(id) ? id : null;
}

function equipCosmetic(slot, id) {
  if (id) _equipped[slot] = id; else delete _equipped[slot];
  try { localStorage.setItem(COSMETIC_KEY, JSON.stringify(_equipped)); } catch { /* storage full */ }
}

// Used by render.js. Both return null when nothing special is switched on.
function shopDroneImage() {
  const id = equippedCosmetic('drone');
  return (id && IMAGES[id]) || null;
}

function shopBobberColors() {
  const ramp = BOBBER_RAMPS[equippedCosmetic('bobber')];
  return ramp ? { ...BOBBER_COLORS, ...ramp } : null;
}

// Reads this player's Pearls and items. The database only returns their own rows.
async function walletRefresh() {
  if (!SHOP_LIVE || !_sb) return;
  try {
    const session = await cloudGetGoogleSession();
    WALLET.signedIn = !!session;
    if (!session) {
      WALLET.pearls = 0;
      WALLET.owned = new Set();
    } else {
      const [wallet, items] = await Promise.all([
        _sb.from('shop_wallets').select('pearls').maybeSingle(),
        _sb.from('shop_entitlements').select('item_id'),
      ]);
      // Offline or a server error: keep what we had
      if (!wallet.error) WALLET.pearls = wallet.data?.pearls ?? 0;
      if (!items.error) WALLET.owned = new Set(items.data.map(r => r.item_id));
    }
  } catch (e) { console.warn('walletRefresh failed', e); }
  if (typeof renderShopIfOpen === 'function') renderShopIfOpen();
}
