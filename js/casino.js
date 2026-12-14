// Fish INK - Wager Wharf: the game booths in the Wharf plaza.
//
// Four games, played with cash or with fish you are holding:
//   Fish Flip    call Koi or Carp. 48.5% to double a cash bet or a held fish.
//   Reel Slots   three reels of fish. Returns 92.3% over time, about 1 spin
//                in 5 pays something.
//   Mystery Net  pick 1 of 5 nets. Returns 92% over time; the catch is paid
//                as cash, so it can't be run through a Packer for extra.
//   Rarity Rise  stake a held fish for a chance at a fish one rarity higher.
//                Worth 90% of the stake on average.
//
// Leaderboard safety:
//   - Winnings never count toward lifetime earnings: awardCasinoCash adds cash
//     (and tells cashGuard) but skips game.lifetimeEarned.
//   - Fish that come out of a game carry lifeFrac, the share of their sale
//     price that may count toward lifetime earnings (see fishLifeFrac in
//     sim.js). A duplicated fish counts for nothing; a risen fish counts only
//     as much as the fish that was staked.
//   - Every round is decided and paid the moment you press the button, then
//     saved, so closing the page mid-animation changes nothing.

const CASINO_UNLOCK  = 25000;   // lifetime earnings needed to play
const CASINO_MIN_BET = 25;

const CASINO_GAMES = [
  { id: 'flip',  name: 'Fish Flip',   cd: 3000,  blurb: 'Call the coin: Koi or Carp. Win and your stake doubles.' },
  { id: 'slots', name: 'Reel Slots',  cd: 2500,  blurb: 'Three of a kind pays. Any Axolotl pays something.' },
  { id: 'net',   name: 'Mystery Net', cd: 60000, blurb: 'Pick a net. Whatever is inside is paid out as cash.' },
  { id: 'rise',  name: 'Rarity Rise', cd: 5000,  blurb: 'Stake a fish you hold for a shot at the next rarity.' },
];
const CASINO_GAME_INDEX = Object.fromEntries(CASINO_GAMES.map((g, i) => [g.id, i]));

const FLIP_WIN = 0.485, FLIP_CAP = 40, FLIP_WINDOW = 10 * 60 * 1000;
const FLIP_SIDES = ['Koi', 'Common Carp'];

// Reel strip: 20 stops, the same on all three reels. With these counts the
// slots return 92.3% and 21% of spins pay (worked out exactly, not sampled).
const SLOT_SYMS = [
  { sp: 'European Anchovy', pay: 5 },
  { sp: 'Clownfish',        pay: 10 },
  { sp: 'Koi',              pay: 18 },
  { sp: 'Lionfish',         pay: 75 },
  { sp: 'Striped Marlin',   pay: 300 },
  { sp: 'Axolotl',          pay: 1000 },
];
const SLOT_AXO = SLOT_SYMS.length - 1;
// 7 Anchovy, 5 Clownfish, 4 Koi, 2 Lionfish, 1 Marlin, 1 Axolotl, spread out
const SLOT_STRIP = [0, 1, 2, 0, 3, 1, 0, 2, 5, 0, 1, 2, 0, 4, 1, 0, 2, 3, 1, 0];

// Mystery Net prizes. Returns 92% of the stake on average.
const NET_TABLE = [
  { m: 0,   p: 0.25,  cat: null },          // an old boot
  { m: 0.5, p: 0.30,  cat: 'Common' },
  { m: 1,   p: 0.25,  cat: 'Common' },
  { m: 2,   p: 0.15,  cat: 'Uncommon' },
  { m: 4,   p: 0.045, cat: 'Rare' },
  { m: 8,   p: 0.005, cat: 'Epic' },
];

const RISE_EDGE = 0.9;   // chance = 0.9 x stake value / average value of the next tier

const CAS = {
  game: null,        // id of the open booth
  bet: 100,
  stake: 'cash',     // Fish Flip: 'cash' or 'fish'
  pick: 0,           // index into heldFish for fish stakes
  busy: false,       // an animation is playing
  result: null,      // { text, tone } shown under the game
  reels: [0, 0, 0],  // current reel positions, in stops
  coinSide: 0,
  netReveal: null,   // { i, entry, fish }
  riseFish: null,    // the fish shown on the pedestal after a round
  timer: 0,
  raf: 0,
};

// ── State, limits and money ──────────────────────────────────────────────────

function _casState() {
  const s = game.casino && typeof game.casino === 'object' ? game.casino : (game.casino = {});
  if (!Number.isFinite(s.net)) s.net = 0;
  if (!Number.isFinite(s.played)) s.played = 0;
  if (!Number.isFinite(s.best)) s.best = 0;
  if (!s.cd || typeof s.cd !== 'object') s.cd = {};
  if (!Array.isArray(s.flips)) s.flips = [];
  return s;
}

function casinoUnlocked() { return (game.lifetimeEarned || 0) >= CASINO_UNLOCK; }

// Max bet: 50% of lifetime earnings, at least $50, and never
// more than a quarter of the cash you have right now.
function casinoMaxBet() {
  const cap = Math.max(50, (game.lifetimeEarned || 0) * 0.5);
  return Math.floor(Math.min(cap, game.cash * 0.25));
}

function _casRand() {
  if (window.crypto && crypto.getRandomValues) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
  }
  return Math.random();
}

function _casCooldownLeft(id) {
  const g = CASINO_GAMES[CASINO_GAME_INDEX[id]];
  const last = _casState().cd[id] || 0;
  return Math.max(0, last + g.cd - Date.now());
}

function _casFlipsLeft() {
  const s = _casState(), now = Date.now();
  s.flips = s.flips.filter(t => now - t < FLIP_WINDOW);
  return FLIP_CAP - s.flips.length;
}

// Pays casino winnings: real cash, but never lifetime earnings.
function awardCasinoCash(amount) {
  if (!(amount > 0)) return;
  game.cash += amount;
  cashGuard.grant(amount);
}

function _casTakeStake(amount) {
  game.cash -= amount;
  _casState().net -= amount;
}

function _casPay(amount) {
  awardCasinoCash(amount);
  _casState().net += amount;
}

function _casFinish(id, mult) {
  const s = _casState();
  s.cd[id] = Date.now();
  s.played++;
  if (mult > s.best) s.best = mult;
  if (mult >= 10) {
    if (typeof mpBigWin === 'function') mpBigWin(CASINO_GAME_INDEX[id], mult);
    if (typeof wharfShowWin === 'function') wharfShowWin(WH.me, CASINO_GAME_INDEX[id], mult);
  }
  saveGame();
}

// Sale value of a fish before upgrades: what the game itself calls value.
function _casFishValue(f) { return Math.max(0, Number(f && f.value) || 0); }
// The same fish as cash at today's sell multipliers, for display only.
function _casFishCash(f) {
  const m = (typeof effectiveSellMult === 'function' ? effectiveSellMult() : 1)
          * (typeof researchSellMult === 'function' ? researchSellMult() : 1);
  return _casFishValue(f) * m;
}

function _casSpec(name) { return FISH.find(f => f.species === name); }

// A fish made by a game. It is not added to the Fish Index: discoveries (and
// their cash bonuses) only come from fishing.
function _casMakeFish(spec, sizeName, lifeFrac) {
  const size = SIZES.find(s => s.name === sizeName) || SIZES[2];
  return {
    species: spec.species, category: spec.category, size: size.name,
    value: Math.round(spec.value * size.mult * 10) / 10,
    color: spec.color, sx: spec.sx, sy: spec.sy, mults: [],
    region: spec.region, wigglePhase: _casRand() * Math.PI * 2,
    lifeFrac: Math.max(0, Math.min(1, lifeFrac)),
  };
}

function _casCurrentLifeFrac(f) {
  return typeof fishLifeFrac === 'function' ? fishLifeFrac(f) : 1;
}

function _casHandsFull() {
  return heldFish.length >= (typeof effectiveMaxHeld === 'function' ? effectiveMaxHeld() : 1);
}

// Fish you can stake: anything you are holding that isn't a bundle
function _casStakeable() {
  return heldFish.map((f, i) => ({ f, i })).filter(({ f }) => !f.isBundle);
}

// ── The games ────────────────────────────────────────────────────────────────

function _casCheckBet(id) {
  if (!casinoUnlocked()) return 'The Wager Wharf opens at $25,000 lifetime earnings.';
  const left = _casCooldownLeft(id);
  if (left > 0) return `Ready in ${Math.ceil(left / 1000)}s.`;
  return null;
}

function _casCheckCash(bet) {
  const max = casinoMaxBet();
  if (max < CASINO_MIN_BET) return `You need at least $${CASINO_MIN_BET * 4} in cash to play.`;
  if (!(bet >= CASINO_MIN_BET)) return `The smallest bet is $${CASINO_MIN_BET}.`;
  if (bet > max) return `Your max bet right now is $${formatMoney(max)}.`;
  return null;
}

// Fish Flip. side: 0 = Koi, 1 = Carp
function casinoFlip(side) {
  const why = _casCheckBet('flip');
  if (why) return _casSay(why, 'bad');
  if (_casFlipsLeft() <= 0) return _casSay('That is 40 flips in 10 minutes. Take a short break.', 'bad');
  const s = _casState();
  const coin = _casRand() < FLIP_WIN ? side : 1 - side;
  const won = coin === side;

  if (CAS.stake === 'fish') {
    const pick = heldFish[CAS.pick];
    if (!pick || pick.isBundle) return _casSay('Pick a fish to stake.', 'bad');
    if (won && _casHandsFull()) return _casSay('Free up a hand first: a win gives you a second fish.', 'bad');
    const val = _casFishCash(pick);
    if (won) {
      heldFish.push({ ..._casMakeFish(_casSpec(pick.species) || pick, pick.size, 0), value: pick.value, mults: (pick.mults || []).slice() });
      s.net += val;
      CAS.result = { text: `${FLIP_SIDES[coin]}! You won a second ${pick.size} ${pick.species}.`, tone: 'win' };
    } else {
      heldFish.splice(CAS.pick, 1);
      s.net -= val;
      CAS.result = { text: `${FLIP_SIDES[coin]}. The ${pick.species} swims away.`, tone: 'lose' };
    }
  } else {
    const bet = Math.floor(CAS.bet);
    const bad = _casCheckCash(bet);
    if (bad) return _casSay(bad, 'bad');
    _casTakeStake(bet);
    if (won) _casPay(bet * 2);
    CAS.result = won
      ? { text: `${FLIP_SIDES[coin]}! You won $${formatMoney(bet * 2)}.`, tone: 'win' }
      : { text: `${FLIP_SIDES[coin]}. You lost $${formatMoney(bet)}.`, tone: 'lose' };
  }
  s.flips.push(Date.now());
  _casFinish('flip', won ? 2 : 0);
  _casAnimate('flip', { coin, won });
}

function slotPayout(r) {
  const axo = r.filter(i => i === SLOT_AXO).length;
  if (axo === 3) return SLOT_SYMS[SLOT_AXO].pay;
  if (axo === 2) return 5;
  if (axo === 1) return 1;
  return r[0] === r[1] && r[1] === r[2] ? SLOT_SYMS[r[0]].pay : 0;
}

function casinoSpin() {
  const why = _casCheckBet('slots');
  if (why) return _casSay(why, 'bad');
  const bet = Math.floor(CAS.bet);
  const bad = _casCheckCash(bet);
  if (bad) return _casSay(bad, 'bad');
  const stops = [0, 1, 2].map(() => Math.floor(_casRand() * SLOT_STRIP.length));
  const syms = stops.map(s => SLOT_STRIP[s]);
  const mult = slotPayout(syms);
  _casTakeStake(bet);
  if (mult > 0) _casPay(bet * mult);
  CAS.result = mult === 0 ? { text: `No match. You lost $${formatMoney(bet)}.`, tone: 'lose' }
    : mult === 1 ? { text: 'One Axolotl: your bet comes back.', tone: 'even' }
    : { text: `${mult}x! You won $${formatMoney(bet * mult)}.`, tone: 'win' };
  _casFinish('slots', mult);
  _casAnimate('slots', { stops, mult });
}

function casinoNet(i) {
  const why = _casCheckBet('net');
  if (why) return _casSay(why, 'bad');
  const bet = Math.floor(CAS.bet);
  const bad = _casCheckCash(bet);
  if (bad) return _casSay(bad, 'bad');
  let r = _casRand(), entry = NET_TABLE[NET_TABLE.length - 1];
  for (const e of NET_TABLE) { r -= e.p; if (r < 0) { entry = e; break; } }
  _casTakeStake(bet);
  const pay = Math.round(bet * entry.m);
  if (pay > 0) _casPay(pay);
  let fish = null;
  if (entry.cat) {
    const pool = FISH.filter(f => f.category === entry.cat && f.region === undefined);
    fish = pool[Math.floor(_casRand() * pool.length)];
  }
  CAS.netReveal = { i, entry, fish };
  CAS.result = !fish ? { text: `An old boot. You lost $${formatMoney(bet)}.`, tone: 'lose' }
    : { text: `${/^[aeiou]/i.test(fish.species) ? 'An' : 'A'} ${fish.species}! Sold for $${formatMoney(pay)} (${entry.m}x).`, tone: entry.m > 1 ? 'win' : entry.m === 1 ? 'even' : 'lose' };
  _casFinish('net', entry.m);
  _casAnimate('net', { i });
}

// Rarity Rise odds for a held fish, or null if it can't rise
function riseOdds(f) {
  if (!f || f.isBundle) return null;
  const ci = CATEGORY_NAMES.indexOf(f.category);
  if (ci < 0 || ci >= CATEGORY_NAMES.length - 1) return null;
  const next = CATEGORY_NAMES[ci + 1];
  const pool = FISH.filter(s => s.category === next && s.region === undefined);
  if (!pool.length) return null;
  const size = SIZES.find(s => s.name === f.size) || SIZES[2];
  const avg = pool.reduce((t, s) => t + s.value, 0) / pool.length * size.mult;
  return { next, pool, chance: Math.min(RISE_EDGE, RISE_EDGE * _casFishValue(f) / avg) };
}

function casinoRise() {
  const why = _casCheckBet('rise');
  if (why) return _casSay(why, 'bad');
  const f = heldFish[CAS.pick];
  const odds = riseOdds(f);
  if (!odds) return _casSay(f ? 'Legendary fish are as rare as it gets.' : 'Pick a fish to stake.', 'bad');
  const s = _casState();
  const won = _casRand() < odds.chance;
  const before = _casFishCash(f);
  if (won) {
    const spec = odds.pool[Math.floor(_casRand() * odds.pool.length)];
    // The new fish only counts for as much lifetime as the fish you staked
    const credit = _casCurrentLifeFrac(f) * _casFishValue(f);
    const made = _casMakeFish(spec, f.size, 0);
    made.lifeFrac = made.value > 0 ? Math.min(1, credit / made.value) : 0;
    heldFish[CAS.pick] = made;
    s.net += _casFishCash(made) - before;
    CAS.riseFish = made;
    CAS.result = { text: `It rose! ${f.species} became a ${made.size} ${made.species} (${odds.next}).`, tone: 'win' };
  } else {
    heldFish.splice(CAS.pick, 1);
    s.net -= before;
    CAS.riseFish = null;
    CAS.pick = 0;
    CAS.result = { text: `It fizzled. The ${f.species} is gone.`, tone: 'lose' };
  }
  _casFinish('rise', won ? 2 : 0);
  _casAnimate('rise', { won, from: f });
}

// ── Panel ────────────────────────────────────────────────────────────────────

const _casPanel = () => document.getElementById('casinoPanel');
function casinoIsOpen() { const p = _casPanel(); return !!p && !p.classList.contains('hidden'); }

function openCasino(id) {
  const p = _casPanel();
  if (!p || CASINO_GAME_INDEX[id] === undefined) return;
  if (typeof MM_GAME_PANELS !== 'undefined')
    MM_GAME_PANELS.forEach(pid => { if (pid !== 'casinoPanel') document.getElementById(pid)?.classList.add('hidden'); });
  for (const k in KEYS) KEYS[k] = false;
  if (typeof resetJoystick === 'function') resetJoystick();
  CAS.game = id;
  CAS.result = null;
  CAS.netReveal = null;
  CAS.riseFish = null;
  CAS.busy = false;
  if (CAS.pick >= heldFish.length) CAS.pick = 0;
  const max = casinoMaxBet();
  CAS.bet = Math.max(CASINO_MIN_BET, Math.min(CAS.bet, max));
  p.classList.remove('hidden');
  renderCasino();
  clearInterval(CAS.timer);
  CAS.timer = setInterval(() => { if (!casinoIsOpen()) { clearInterval(CAS.timer); return; } _casTick(); }, 250);
}

function closeCasino() {
  _casPanel()?.classList.add('hidden');
  clearInterval(CAS.timer);
  cancelAnimationFrame(CAS.raf);
  CAS.busy = false;
}

function _casSay(text, tone) {
  CAS.result = { text, tone };
  _casRenderResult();
  if (tone === 'bad' && typeof sfxFail === 'function') sfxFail();
}

function _casEsc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// A small canvas with one fish sprite on it
function _casFishCanvas(f, px) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  cv.className = 'cas-fish';
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (f) drawFishSprite(g, f, px / 2, px / 2, px);
  return cv;
}

function _casBetRow() {
  const max = casinoMaxBet();
  return `<div class="cas-bet">
    <span class="cas-label">Bet</span>
    <button type="button" class="wd-btn" data-bet="min">Min</button>
    <button type="button" class="wd-btn" data-bet="half">&frac12;</button>
    <span class="cas-amt">$<input id="casBetInput" type="number" min="${CASINO_MIN_BET}" step="1" value="${Math.floor(CAS.bet)}" inputmode="numeric"></span>
    <button type="button" class="wd-btn" data-bet="double">x2</button>
    <button type="button" class="wd-btn" data-bet="max">Max</button>
    <span class="cas-max">max $${formatMoney(Math.max(0, max))}</span>
  </div>`;
}

function _casFishPicker(filterFn, emptyText) {
  const list = _casStakeable().filter(({ f }) => !filterFn || filterFn(f));
  if (!list.length) return `<div class="cas-empty">${_casEsc(emptyText)}</div>`;
  if (!list.some(({ i }) => i === CAS.pick)) CAS.pick = list[0].i;
  return `<div class="cas-fishes" id="casFishes">${list.map(({ f, i }) =>
    `<button type="button" class="cas-fishbtn${i === CAS.pick ? ' selected' : ''}" data-fish="${i}" style="--cat:${CATEGORY_COLOR[f.category] || '#9aa0a8'}">
      <span class="cas-fishslot" data-fishslot="${i}"></span>
      <span class="cas-fishname">${_casEsc(f.size)} ${_casEsc(f.species)}</span>
      <span class="cas-fishval">$${formatMoney(_casFishCash(f))}</span>
    </button>`).join('')}</div>`;
}

function renderCasino() {
  const p = _casPanel();
  if (!p || !CAS.game) return;
  const g = CASINO_GAMES[CASINO_GAME_INDEX[CAS.game]];
  document.getElementById('casinoTitle').textContent = g.name.toUpperCase();
  const body = document.getElementById('casinoBody');

  if (!casinoUnlocked()) {
    const pct = Math.min(100, (game.lifetimeEarned || 0) / CASINO_UNLOCK * 100);
    body.innerHTML = `<div class="cas-locked">
      <div class="cas-lock-title">Opens at $${formatMoney(CASINO_UNLOCK)} lifetime earnings</div>
      <div class="cas-progress"><div style="width:${pct.toFixed(1)}%"></div></div>
      <div class="cas-lock-sub">You have earned $${formatMoney(game.lifetimeEarned || 0)} so far. Keep that factory running!</div>
    </div>`;
    _casRenderTop();
    return;
  }

  let html = `<div class="cas-blurb">${_casEsc(g.blurb)}</div>`;
  if (CAS.game === 'flip') {
    html += `<div class="cas-stage"><canvas id="casCoin" width="96" height="96"></canvas></div>
      <div class="cas-tabs">
        <button type="button" class="wd-chip${CAS.stake === 'cash' ? ' selected' : ''}" data-stake="cash">Bet cash</button>
        <button type="button" class="wd-chip${CAS.stake === 'fish' ? ' selected' : ''}" data-stake="fish">Bet a fish</button>
      </div>
      ${CAS.stake === 'cash' ? _casBetRow() : _casFishPicker(null, 'You are not holding any fish. Catch one on your island, then come back.')}
      <div class="cas-actions">
        <button type="button" class="wd-btn primary cas-go" data-go="flip0">Call Koi</button>
        <button type="button" class="wd-btn primary cas-go" data-go="flip1">Call Carp</button>
      </div>
      <div class="cas-note" id="casNote"></div>`;
  } else if (CAS.game === 'slots') {
    html += `<div class="cas-stage"><canvas id="casReels" width="216" height="132"></canvas></div>
      <div class="cas-pays" id="casPays"></div>
      ${_casBetRow()}
      <div class="cas-actions"><button type="button" class="wd-btn primary cas-go" data-go="spin">Spin</button></div>
      <div class="cas-note" id="casNote"></div>`;
  } else if (CAS.game === 'net') {
    html += `<div class="cas-nets" id="casNets">${[0, 1, 2, 3, 4].map(i =>
      `<button type="button" class="cas-net" data-go="net${i}" aria-label="Net ${i + 1}"><span class="cas-netfish" data-netslot="${i}"></span></button>`).join('')}</div>
      ${_casBetRow()}
      <div class="cas-note" id="casNote"></div>`;
  } else if (CAS.game === 'rise') {
    html += `<div class="cas-stage"><canvas id="casAltar" width="120" height="96"></canvas></div>
      ${_casFishPicker(f => riseOdds(f), 'Hold a Common, Uncommon, Rare or Epic fish to try a rise.')}
      <div class="cas-odds" id="casOdds"></div>
      <div class="cas-actions"><button type="button" class="wd-btn primary cas-go" data-go="rise">Rise!</button></div>
      <div class="cas-note" id="casNote"></div>`;
  }
  html += `<div class="cas-result" id="casResult"></div>`;
  body.innerHTML = html;

  body.querySelectorAll('[data-fishslot]').forEach(el => {
    const f = heldFish[Number(el.dataset.fishslot)];
    if (f) el.appendChild(_casFishCanvas(f, 32));
  });
  if (CAS.game === 'slots') {
    document.getElementById('casPays').innerHTML = SLOT_SYMS.map((sy, i) =>
      `<span class="cas-pay"><span data-payslot="${i}"></span>x3 = ${sy.pay}x</span>`).join('')
      + '<span class="cas-pay"><span data-payslot="5"></span>x2 = 5x</span><span class="cas-pay"><span data-payslot="5"></span>x1 = 1x</span>';
    document.querySelectorAll('[data-payslot]').forEach(el => el.appendChild(_casFishCanvas(_casSpec(SLOT_SYMS[Number(el.dataset.payslot)].sp), 20)));
  }
  if (CAS.game === 'net' && CAS.netReveal) _casShowNet(1);
  _casRenderTop();
  _casRenderResult();
  _casDrawStatic();
  _casTick();
}

function _casRenderTop() {
  const s = _casState();
  const cash = document.getElementById('casCash');
  if (cash) cash.textContent = `$${formatMoney(game.cash)}`;
  const net = document.getElementById('casNet');
  if (net) {
    net.textContent = `${s.net >= 0 ? '+' : '-'}$${formatMoney(Math.abs(s.net))}`;
    net.className = s.net >= 0 ? 'up' : 'down';
  }
}

function _casRenderResult() {
  const el = document.getElementById('casResult');
  if (!el) return;
  el.textContent = CAS.busy ? '' : (CAS.result ? CAS.result.text : '');
  el.dataset.tone = CAS.result ? CAS.result.tone : '';
}

// Cooldowns, flip counter and odds, refreshed 4 times a second
function _casTick() {
  if (!CAS.game || !casinoUnlocked()) return;
  const left = _casCooldownLeft(CAS.game);
  const note = document.getElementById('casNote');
  let text = '';
  if (left > 0) text = `Ready in ${Math.ceil(left / 1000)}s`;
  if (CAS.game === 'flip') text += (text ? ' · ' : '') + `${_casFlipsLeft()} of ${FLIP_CAP} flips left this 10 min`;
  if (CAS.game === 'net' && left <= 0) text = 'Pick a net';
  if (note && note.textContent !== text) note.textContent = text;
  const lock = CAS.busy || left > 0;
  document.querySelectorAll('#casinoBody .cas-go, #casinoBody .cas-net').forEach(b => { b.disabled = lock; });
  if (CAS.game === 'rise') {
    const o = riseOdds(heldFish[CAS.pick]);
    const el = document.getElementById('casOdds');
    const t = o ? `Chance to rise to ${o.next}: ${Math.round(o.chance * 100)}%` : '';
    if (el && el.textContent !== t) el.textContent = t;
  }
  _casRenderTop();
}

// ── Drawing and animation ────────────────────────────────────────────────────

function _casDrawCoin(side, squash) {
  const cv = document.getElementById('casCoin');
  if (!cv) return;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, 96, 96);
  const sy = Math.max(0.06, Math.abs(squash));
  g.save();
  g.translate(48, 48); g.scale(1, sy);
  g.fillStyle = '#8a5a12'; g.beginPath(); g.arc(0, 2, 40, 0, Math.PI * 2); g.fill();
  g.fillStyle = side === 0 ? '#f0c030' : '#d8d0b8'; g.beginPath(); g.arc(0, 0, 40, 0, Math.PI * 2); g.fill();
  g.strokeStyle = side === 0 ? '#c8961c' : '#a89c80'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 33, 0, Math.PI * 2); g.stroke();
  const spec = _casSpec(FLIP_SIDES[side]);
  if (spec) drawFishSprite(g, spec, 0, 0, 44);
  g.restore();
}

function _casDrawReels(pos) {
  const cv = document.getElementById('casReels');
  if (!cv) return;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  const W = 216, H = 132, rw = 64, gap = 12, rowH = 44, x0 = (W - (rw * 3 + gap * 2)) / 2;
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (rw + gap);
    g.fillStyle = '#efe6d0'; g.fillRect(x, 0, rw, H);
    g.save(); g.beginPath(); g.rect(x, 0, rw, H); g.clip();
    const p = pos[i], base = Math.floor(p), frac = p - base;
    for (let k = -2; k <= 2; k++) {
      const idx = SLOT_STRIP[((base + k) % 20 + 20) % 20];
      const cy = H / 2 + (k - frac) * rowH;
      drawFishSprite(g, _casSpec(SLOT_SYMS[idx].sp), x + rw / 2, cy, 40);
    }
    g.restore();
    const shade = g.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(20,14,8,0.55)'); shade.addColorStop(0.3, 'rgba(20,14,8,0)');
    shade.addColorStop(0.7, 'rgba(20,14,8,0)'); shade.addColorStop(1, 'rgba(20,14,8,0.55)');
    g.fillStyle = shade; g.fillRect(x, 0, rw, H);
  }
  g.fillStyle = 'rgba(232,160,48,0.9)';
  g.fillRect(0, H / 2 - 1, 6, 2); g.fillRect(W - 6, H / 2 - 1, 6, 2);
  g.fillStyle = 'rgba(232,160,48,0.35)'; g.fillRect(x0 - 4, H / 2 - rowH / 2, W - 2 * x0 + 8, 1); g.fillRect(x0 - 4, H / 2 + rowH / 2, W - 2 * x0 + 8, 1);
}

function _casDrawAltar(f, glow) {
  const cv = document.getElementById('casAltar');
  if (!cv) return;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, 120, 96);
  if (glow > 0) {
    const col = f ? CATEGORY_COLOR[f.category] || '#a78bfa' : '#a78bfa';
    const rg = g.createRadialGradient(60, 40, 4, 60, 40, 46);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = Math.min(1, glow); g.fillStyle = rg; g.fillRect(0, 0, 120, 96); g.globalAlpha = 1;
  }
  g.fillStyle = '#6e767e'; g.fillRect(34, 66, 52, 10);
  g.fillStyle = '#868e96'; g.fillRect(34, 66, 52, 2);
  g.fillStyle = '#5a6068'; g.fillRect(42, 76, 36, 14);
  g.fillStyle = '#4e545c'; g.fillRect(30, 88, 60, 6);
  const f2 = f || heldFish[CAS.pick];
  if (f2) drawFishSprite(g, f2, 60, 42, 48);
}

function _casShowNet(open) {
  const r = CAS.netReveal;
  document.querySelectorAll('#casNets .cas-net').forEach((b, i) => {
    b.classList.toggle('chosen', !!r && i === r.i);
    b.classList.toggle('shake', !!r && i === r.i && open < 1);
    const slot = b.querySelector('.cas-netfish');
    slot.innerHTML = '';
    if (r && i === r.i && open >= 1) {
      if (r.fish) slot.appendChild(_casFishCanvas(r.fish, 36));
      else slot.innerHTML = '<span class="cas-boot" aria-label="Old boot"></span>';
    }
  });
}

function _casDrawStatic() {
  if (CAS.game === 'flip') _casDrawCoin(CAS.coinSide, 1);
  if (CAS.game === 'slots') _casDrawReels(CAS.reels);
  if (CAS.game === 'rise') _casDrawAltar(CAS.riseFish, CAS.riseFish ? 0.5 : 0);
}

function _casAnimate(kind, info) {
  CAS.busy = true;
  _casRenderResult();
  _casTick();
  cancelAnimationFrame(CAS.raf);
  const t0 = performance.now();
  const done = () => {
    CAS.busy = false;
    const tone = CAS.result && CAS.result.tone;
    if (tone === 'win' && typeof sfxCoin === 'function') sfxCoin(1, true);
    else if (tone === 'lose' && typeof sfxFail === 'function') sfxFail();
    renderCasino();
  };

  if (kind === 'flip') {
    const dur = 1100, turns = 7 + info.coin;   // ends on the right face
    const step = now => {
      if (!casinoIsOpen()) return;
      const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      const a = e * turns * Math.PI;
      CAS.coinSide = Math.floor(a / Math.PI + 0.5) % 2;
      _casDrawCoin(CAS.coinSide, Math.cos(a));
      if (t < 1) CAS.raf = requestAnimationFrame(step);
      else { CAS.coinSide = info.coin; done(); }
    };
    CAS.raf = requestAnimationFrame(step);
  } else if (kind === 'slots') {
    const from = CAS.reels.slice();
    const to = info.stops.map((s, i) => {
      const base = Math.ceil(from[i] / 20) * 20;
      return base + 20 * (2 + i) + s;
    });
    const ends = [900, 1250, 1600];
    const step = now => {
      if (!casinoIsOpen()) return;
      const el = now - t0;
      const pos = [0, 1, 2].map(i => {
        const t = Math.min(1, el / ends[i]), e = 1 - Math.pow(1 - t, 3);
        return from[i] + (to[i] - from[i]) * e;
      });
      _casDrawReels(pos);
      if (el < ends[2]) CAS.raf = requestAnimationFrame(step);
      else { CAS.reels = info.stops.slice(); _casDrawReels(CAS.reels); done(); }
    };
    CAS.raf = requestAnimationFrame(step);
  } else if (kind === 'net') {
    _casShowNet(0);
    setTimeout(() => { if (casinoIsOpen()) done(); }, 700);
  } else if (kind === 'rise') {
    const dur = 900;
    const step = now => {
      if (!casinoIsOpen()) return;
      const t = Math.min(1, (now - t0) / dur);
      _casDrawAltar(info.from, Math.sin(t * Math.PI) * 1.2);
      if (t < 1) CAS.raf = requestAnimationFrame(step);
      else done();
    };
    CAS.raf = requestAnimationFrame(step);
  }
}

// ── Wiring ───────────────────────────────────────────────────────────────────

(function wireCasino() {
  const p = _casPanel();
  if (!p) return;
  const setBet = v => {
    const max = casinoMaxBet();
    CAS.bet = Math.max(CASINO_MIN_BET, Math.min(Math.max(CASINO_MIN_BET, max), Math.floor(v) || CASINO_MIN_BET));
    const inp = document.getElementById('casBetInput');
    if (inp) inp.value = CAS.bet;
  };
  document.getElementById('casinoCloseBtn')?.addEventListener('click', e => { e.stopPropagation(); closeCasino(); });
  p.addEventListener('click', e => {
    e.stopPropagation();
    if (CAS.busy) return;
    const b = e.target.closest('button');
    if (!b) return;
    const max = casinoMaxBet();
    if (b.dataset.bet) {
      const v = { min: CASINO_MIN_BET, half: CAS.bet / 2, double: CAS.bet * 2, max }[b.dataset.bet];
      setBet(v);
    } else if (b.dataset.stake) {
      CAS.stake = b.dataset.stake; CAS.result = null; renderCasino();
    } else if (b.dataset.fish !== undefined) {
      CAS.pick = Number(b.dataset.fish); CAS.riseFish = null; renderCasino();
    } else if (b.dataset.go) {
      const go = b.dataset.go;
      if (go === 'flip0' || go === 'flip1') casinoFlip(Number(go.slice(4)));
      else if (go === 'spin') casinoSpin();
      else if (go.startsWith('net')) casinoNet(Number(go.slice(3)));
      else if (go === 'rise') casinoRise();
    }
  });
  p.addEventListener('change', e => { if (e.target.id === 'casBetInput') setBet(Number(e.target.value)); });
  // Typing a bet must not walk the player or fire emotes. Escape is left to
  // the menu code, which closes open panels.
  window.addEventListener('keydown', e => {
    if (!casinoIsOpen() || e.key === 'Escape') return;
    if (e.key === 'Enter' && e.target && e.target.id === 'casBetInput') setBet(Number(e.target.value));
    e.stopPropagation();
  }, true);
})();
