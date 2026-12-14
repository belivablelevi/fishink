// Fish INK - developer console commands.
//
// These only exist when the game is opened from your own computer
// (localhost / 127.0.0.1). On the live site this file does nothing, so players
// can't use it. Open DevTools (F12), pick the Console tab and type dev.help().
//
// Anything that changes your game marks this browser as holding test data.
// From then on cloud saves and leaderboard scores are not sent, so made-up
// money can never reach a real account. dev.clean() wipes the local save and
// clears the mark.

(function () {
  const host = location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') return;

  const TAINT_KEY = 'fishink_dev_tainted';
  const taint = () => {
    if (localStorage.getItem(TAINT_KEY)) return;
    localStorage.setItem(TAINT_KEY, '1');
    console.log('%cTest data: cloud saves and leaderboard are paused in this browser. dev.clean() resets that.', 'color:#e8a030');
  };
  const done = msg => { taint(); if (typeof saveGameNow === 'function') saveGameNow(); console.log(msg); };
  const money = n => '$' + (typeof formatMoney === 'function' ? formatMoney(n) : n);

  const dev = {
    help() {
      console.log([
        'dev.money(n)             add cash (default 100,000)',
        'dev.lifetime(n)          raise lifetime earnings to at least n (default 1,000,000)',
        'dev.fish(name, size, n)  hold a fish, e.g. dev.fish("Koi", "Large", 3). No name = random',
        'dev.time(when)           "day", "dusk" or "night"',
        'dev.casinoReset()        clear booth cooldowns and the flip limit',
        'dev.wharf()              go to the Wharf   (dev.home() to come back)',
        'dev.clean()             wipe this browser\'s local save and the test-data mark, then reload',
      ].join('\n'));
    },

    money(n = 100000) {
      n = Number(n);
      if (!(n > 0)) return console.log('Usage: dev.money(50000)');
      game.cash += n;
      cashGuard.grant(n);
      done(`+${money(n)}. Cash is now ${money(game.cash)}`);
    },

    lifetime(n = 1000000) {
      n = Number(n);
      if (!(n > 0)) return console.log('Usage: dev.lifetime(1000000)');
      game.lifetimeEarned = Math.max(game.lifetimeEarned, n);
      done(`Lifetime earnings are now ${money(game.lifetimeEarned)}`);
    },

    fish(name, size = 'Medium', n = 1) {
      const sz = SIZES.find(s => s.name.toLowerCase() === String(size).toLowerCase());
      if (!sz) return console.log('Sizes: ' + SIZES.map(s => s.name).join(', '));
      let made = 0;
      for (let i = 0; i < n; i++) {
        if (heldFish.length >= effectiveMaxHeld()) { console.log('Hands are full'); break; }
        let f;
        if (name) {
          const spec = FISH.find(s => s.species.toLowerCase() === String(name).toLowerCase())
                    || FISH.find(s => s.species.toLowerCase().includes(String(name).toLowerCase()));
          if (!spec) return console.log(`No fish matching "${name}"`);
          f = { species: spec.species, category: spec.category, size: sz.name,
                value: Math.round(spec.value * sz.mult * 10) / 10, color: spec.color,
                sx: spec.sx, sy: spec.sy, mults: [], region: spec.region,
                wigglePhase: Math.random() * Math.PI * 2, progress: 0 };
        } else {
          f = randomFish(effectiveGlobalLuckMult());
          f.progress = 0;
        }
        heldFish.push(f); made++;
      }
      done(`Holding ${heldFish.length} fish (${made} added)`);
    },

    time(when = 'night') {
      const p = { day: 0.3, dusk: 0.5, night: 0.85 }[when];
      if (p === undefined) return console.log('Use "day", "dusk" or "night"');
      game.devDayShift = p * DAY_CYCLE_SECONDS - (game.time % DAY_CYCLE_SECONDS);
      game.dayTime = p * DAY_CYCLE_SECONDS;
      console.log('Time set to ' + when);
    },


    casinoReset() {
      if (game.casino) { game.casino.cd = {}; game.casino.flips = []; }
      console.log('Booth cooldowns cleared');
    },

    wharf() { if (typeof enterWharf === 'function') enterWharf(); },
    home()  { if (typeof leaveWharf === 'function') leaveWharf(); },

    clean() {
      restarting = true;
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(TAINT_KEY);
      location.reload();
    },
  };

  window.dev = dev;
  console.log('%cDev commands ready: type dev.help()', 'color:#4dca7c');
})();

// Whether this browser holds test data (see above). The cloud and leaderboard
// code check this before sending anything.
function devDataTainted() {
  try { return !!localStorage.getItem('fishink_dev_tainted'); } catch { return false; }
}
