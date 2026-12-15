// Fish INK Factory - game loop

const GAME_VERSION = '1.15.2';

let canvas, ctx;
let lastTime = 0;
let firstFrameDrawn = false;

function loadImages(cb, onProgress) {
  const srcs = {
    fishes: 'img/fishes.png', gear: 'img/fishing_gear.png',
    washer: 'img/washer.png', smoker: 'img/smoker.png',
    icer: 'img/icer.png', stamper: 'img/stamper.png',
    icerActive: 'img/icer_active.png', stamperActive: 'img/stamper_active.png',
    crate: 'img/crate.png', sellcrate: 'img/sellcrate.png',
    dronepad: 'img/dronepad.png', drone: 'img/drone.png',
    // Drone skins sold in the Shop (the keys are their item ids)
    drone_red: 'img/drone-varis/drone_1.png', drone_night: 'img/drone-varis/drone_2.png',
    drone_guard: 'img/drone-varis/drone_3.png', drone_cage: 'img/drone-varis/drone_4.png',
    droneDeliveryBase: 'img/drone-deliv-base.png',
    droneDeliveryShip1: 'img/drone-deliv-ship1.png',
    droneDeliveryShip2: 'img/drone-deliv-ship2.png',
    packer: 'img/packer.png',
    smartRouterLeft: 'img/smart-router-left.png',
    smartRouterRight: 'img/smart-router-right.png',
    smartRouterStraight: 'img/smart-router-straight.png',
    smartRouterBase: 'img/smart-router-base.png',
    recycler0: 'img/recycler-0.png', recycler1: 'img/recycler-1.png',
    recycler2: 'img/recycler-2.png', recycler3: 'img/recycler-3.png',
    recycler4: 'img/recycler-4.png',
    belt0: 'img/belt-0.png', belt1: 'img/belt-1.png',
    belt2: 'img/belt-2.png', belt3: 'img/belt-3.png',
    belt4: 'img/belt-4.png', belt5: 'img/belt-5.png',
    teleporterBase0: 'img/teleporter-base-0.png', teleporterBase1: 'img/teleporter-base-1.png',
    teleporterBase2: 'img/teleporter-base-2.png', teleporterBase3: 'img/teleporter-base-3.png',
    teleporterBase4: 'img/teleporter-base-4.png', teleporterBase5: 'img/teleporter-base-5.png',
    teleporterActive0: 'img/teleporter-active-0.png', teleporterActive1: 'img/teleporter-active-1.png',
    teleporterActive2: 'img/teleporter-active-2.png', teleporterActive3: 'img/teleporter-active-3.png',
    teleporterActive4: 'img/teleporter-active-4.png', teleporterActive5: 'img/teleporter-active-5.png',
    splitter0: 'img/splitter-0.png', splitter1: 'img/splitter-1.png',
    splitter2: 'img/splitter-2.png', splitter3: 'img/splitter-3.png',
    sorter0: 'img/sorter-0.png', sorter1: 'img/sorter-1.png',
    sorter2: 'img/sorter-2.png', sorter3: 'img/sorter-3.png',
    sorter4: 'img/sorter-4.png', sorter5: 'img/sorter-5.png',
    iconMoney: 'img/icon-money.png', rod: 'img/rod.png',
    pots: 'img/pots.png', // treasure pots: 4 colours x (intact, mid-smash, broken), 32px cells
    boatSheet: 'img/boat0001-sheet.png',
    // Axolotl pet spritesheets
    axo_pink:         'img/axolotl/pink.png',
    axo_albino:       'img/axolotl/albino.png',
    axo_brown:        'img/axolotl/brown.png',
    axo_tan:          'img/axolotl/tan.png',
    axo_yellow:       'img/axolotl/yellow.png',
    axo_blue00:       'img/axolotl/blue00.png',
    axo_blue01:       'img/axolotl/blue01.png',
    axo_red:          'img/axolotl/red.png',
    axo_dark_orange:  'img/axolotl/dark-orange.png',
    axo_yellow_green: 'img/axolotl/yellow-green.png',
    axo_black:        'img/axolotl/black.png',
    axo_greyscale:    'img/axolotl/greyscale.png',
    axo_swamp_green:  'img/axolotl/swamp-green.png',
    axo_rose_pink:    'img/axolotl/rose-pink.png',
    axo_dark_purple:  'img/axolotl/dark-purple.png',
    axo_retrogreen:   'img/axolotl/retrogreen.png',
    // Frog pet spritesheets
    frog_green:        'img/frogs/green.png',
    frog_blue:         'img/frogs/blue.png',
    frog_brown:        'img/frogs/brown.png',
    frog_purple:       'img/frogs/purple.png',
    frog_gameboy_green:'img/frogs/gameboy_green.png',
    frog_gameboy_bw:   'img/frogs/gameboy_bw.png',
  };
  const total = Object.keys(srcs).length;
  let loaded = 0;
  const tick = () => { loaded++; if (onProgress) onProgress(loaded, total); if (loaded === total) cb(); };
  for (const [key, src] of Object.entries(srcs)) {
    const img = new Image();
    img.onload  = () => { IMAGES[key] = img; tick(); };
    img.onerror = () => { console.warn('Could not load', src); tick(); };
    img.src = src;
  }
}

// The loading bar. Callers say where the bar should get to and what is going
// on (to); the bar eases there instead of jumping, and while a slow step (the
// cloud save) is running it keeps creeping toward that step's ceiling, so it
// never looks frozen. It only reaches 100% when loading is really done.
function startLoadingAnimation() {
  const fill = document.getElementById('loadingBarFill');
  const text = document.getElementById('loadingText');
  const bar  = document.getElementById('mmLoadBar');
  let target = 0.04, cap = 0.2, shown = 0.04, label = 'Loading', raf = 0, last = 0;
  const draw = () => {
    if (fill) fill.style.width = `${(shown * 100).toFixed(1)}%`;
    if (text) text.textContent = `${label} ${Math.round(shown * 100)}%`;
    if (bar && bar.parentElement) bar.parentElement.setAttribute('aria-valuenow', String(Math.round(shown * 100)));
  };
  const tick = ts => {
    const dt = Math.min(0.1, (ts - (last || ts)) / 1000);
    last = ts;
    // Creep toward the ceiling of the current step while we wait
    if (target < cap) target += (cap - target) * dt * 0.25;
    shown += (target - shown) * Math.min(1, dt * 7);
    if (target - shown < 0.0005) shown = target;
    draw();
    raf = requestAnimationFrame(tick);
  };
  draw();
  raf = requestAnimationFrame(tick);
  return {
    // frac: 0..1 where the bar should get to. cap: how far it may creep while this step runs.
    to(frac, lbl, creepTo) {
      target = Math.max(target, Math.min(1, frac));
      cap = Math.max(target, creepTo == null ? target : Math.min(0.99, creepTo));
      if (lbl) label = lbl;
    },
    stop() { cancelAnimationFrame(raf); shown = target; draw(); },
  };
}

// Real asset loading finishes almost instantly off disk - hold the screen
// open just long enough to avoid a jarring instant flash.
const MIN_LOADING_MS = 350;

function init() {
  console.log(`%cFishInk Factory v${GAME_VERSION}`, 'color:#70cd18;font-weight:bold;font-size:14px');
  canvas = document.getElementById('canvas');
  ctx    = canvas.getContext('2d');

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  if (!loadGame()) { buildWorld(); applyStartingIslandRings(); resetPlayerSpawn(); }
  initMouseHandlers(canvas);
  initTouchControls(canvas);

  const loadingAnim = startLoadingAnimation();
  const loadStart = performance.now();

  const finishLoading = async () => {
    initBuildMenu();
    initBuildHud();
    initSoundMenu();
    initGameMenu();
    initMachinesMenu();
    initLeaderboardMenu();
    initBulkSelect();
    loadingAnim.to(0.7, 'Setting up', 0.74);

    // Try to load a cloud save for returning players. We do this before
    // runStartScreens so the data is applied before any UI touches the game state.
    // Skip after a prestige reset: the stale pre-prestige cloud save must not
    // overwrite the intentionally fresh local start.
    const skipCloud = localStorage.getItem('fishink_skip_cloud');
    localStorage.removeItem('fishink_skip_cloud');

    const cloudWork = !skipCloud && isLeaderboardConfigured() && (!!localStorage.getItem(GOOGLE_LINK_PENDING_KEY) || (typeof cloudUsername === 'function' && !!cloudUsername()));
    if (cloudWork) loadingAnim.to(0.76, 'Getting your save', 0.96);

    // If this device just came back from an OAuth redirect that was started
    // by an EXISTING recovery-code player linking their account (rather than
    // a fresh sign-up/sign-in), handle that first - it must not fall into the
    // fresh-signup lookup below, which would treat it as a brand-new identity.
    let existingAccountAuthLinked = false;
    const linkPending = localStorage.getItem(GOOGLE_LINK_PENDING_KEY);
    if (linkPending) {
      localStorage.removeItem(GOOGLE_LINK_PENDING_KEY);
      if (typeof cloudGetGoogleSession === 'function') {
        try {
          const session = await cloudGetGoogleSession();
          if (session) {
            const linkResult = await cloudLinkGoogleAccount(session);
            existingAccountAuthLinked = !!linkResult.ok;
            if (linkResult.ok) {
              if (typeof queueToast === 'function') queueToast('Google account linked!', '#4dca7c');
            } else {
              console.warn('Google account link failed', linkResult.error);
              if (typeof queueToast === 'function') queueToast(`Google link failed: ${linkResult.error || 'unknown error'}`, '#e85d4a');
            }
          }
        } catch (e) { console.warn('Google link resolution failed', e); }
      }
      // Falls through to the normal cloud pull below - this is still the
      // same existing account, its save still needs loading as usual.
    }

    // Resolve a Google OAuth session (set after the redirect back from
    // cloudSignInWithGoogle()) before the legacy username/recovery-code cloud
    // pull below, and before runStartScreens decides which start screen to show.
    //
    // This must run on EVERY boot where a session might exist, not just when
    // getLeaderboardName() is empty - cloudGetGoogleSession() is also what
    // populates the module-level _googleSession cache that cloudLoadSave()
    // needs below to authenticate as this player. Without it, a returning
    // Google-linked player's row is invisible to the plain anon-key query
    // (RLS only permits `authenticated` requests matching auth.uid()), so
    // cloudLoadSave() finds nothing and the player looks unlinked again.
    let resolvedViaGoogle = false;
    if (!linkPending && !skipCloud && typeof cloudGetGoogleSession === 'function' && isLeaderboardConfigured()) {
      try {
        const session = await cloudGetGoogleSession();
        if (session && !getLeaderboardName()) {
          const existing = await cloudFindPlayerByAuthId(session.user.id, session);
          if (existing) {
            localStorage.setItem(LEADERBOARD_ID_KEY,  existing.client_id);
            localStorage.setItem(LEADERBOARD_NAME_KEY, existing.username);
            if (existing.save_data && Object.keys(existing.save_data).length > 0) {
              try {
                const data = existing.save_data;
                for (let v = (data.version || 1); v < SAVE_VERSION; v++) SAVE_MIGRATIONS[v]?.(data);
                deserializeGame(data);
                localStorage.setItem(SAVE_KEY, JSON.stringify(data));
              } catch (e) { console.warn('Failed to apply Google-linked save', e); }
            }
            resolvedViaGoogle = true;
          } else {
            // First time this Google identity has signed in - the googleName
            // start screen (startscreen.js) will pick this up and create the row.
            _pendingGoogleSession = session;
          }
        }
      } catch (e) { /* offline - fall through to the normal account-setup screen */ }
    }

    if (!resolvedViaGoogle && !skipCloud && typeof cloudLoadSave === 'function' && cloudUsername() && isLeaderboardConfigured()) {
      try {
        const cloud = await cloudLoadSave();
        if (cloud) existingAccountAuthLinked = existingAccountAuthLinked || !!cloud.auth_user_id;
        if (cloud?.save_data && Object.keys(cloud.save_data).length > 0) {
          try {
            const localRaw  = localStorage.getItem(SAVE_KEY);
            const localData = localRaw ? JSON.parse(localRaw) : null;
            const cloudTs   = cloud.updated_at ? new Date(cloud.updated_at).getTime() : 0;
            const localTs   = localData?.savedAt ? new Date(localData.savedAt).getTime() : 0;
            if (cloudTs > localTs) {
              const data = cloud.save_data;
              for (let v = (data.version || 1); v < SAVE_VERSION; v++) SAVE_MIGRATIONS[v]?.(data);
              deserializeGame(data);
              localStorage.setItem(SAVE_KEY, JSON.stringify(data));
            }
            // Local is newer or equal - cloud will catch up on next push
          } catch (e) { console.warn('Cloud save apply failed', e); }
        }
      } catch (e) { /* offline - local save already loaded */ }
    }

    // Read by the linkGooglePrompt start screen (startscreen.js) to decide
    // whether to nudge an existing recovery-code player to link Google.
    _existingAccountAuthLinked = existingAccountAuthLinked;

    checkForUpdate();

    loadingAnim.to(1, 'Ready');
    setTimeout(() => {
      loadingAnim.stop();
      const startGame = () => runStartScreens(() => {
        closeMainMenu();
        cashGuard.init(game.cash);
        if (!game.tutorialDone) startTutorial();
        else if (!game.automationTutorialDone) startPhase2Tutorial();
        requestAnimationFrame(loop);
        // Keep leaderboard in sync while a tab stays open.
        setInterval(submitLeaderboardScore, 2 * 60 * 1000);
      });

      // Go straight back in after a restart or prestige reload, and after a
      // Google redirect: the player already pressed play to get there.
      if (skipCloud || linkPending || resolvedViaGoogle || _pendingGoogleSession) {
        startGame();
        return;
      }
      showMainMenu(startGame);
    }, 450);
  };

  // Build menu's swatches snapshot drawBlock() into <canvas> previews, so it
  // must init after images load - otherwise the washer/smoker previews would
  // freeze on the procedural fallback drawn before the sprites were ready.
  loadImages(() => {
    const elapsed = performance.now() - loadStart;
    const remaining = MIN_LOADING_MS - elapsed;
    if (remaining > 0) setTimeout(finishLoading, remaining);
    else finishLoading();
  }, (loaded, total) => {
    // The art is the first 65% of the bar; setting up and the cloud save fill the rest
    loadingAnim.to(0.65 * loaded / total, 'Loading art', 0.65 * (loaded + 1) / total);
  });
}

function resizeCanvas() {
  canvas.width  = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight;
  CANVAS_W = canvas.width;
  CANVAS_H = canvas.height;
  // A bigger window raises the minimum zoom needed to keep the view inside
  // the map - re-clamp immediately so a resize while already zoomed out
  // doesn't leave you past the new, stricter limit until the next scroll.
  ZOOM = Math.min(ZOOM_MAX, Math.max(minZoomForViewport(), ZOOM));
}

function loop(ts) {
  if (!lastTime) { lastTime = ts; requestAnimationFrame(loop); return; }
  const dt = Math.min((ts - lastTime) / 1000, 0.1);
  lastTime = ts;

  // A thrown error inside any one frame must not kill the rAF chain - that
  // would permanently freeze updatePlayer/simUpdate too (e.g. stuck mid-cast
  // with movement locked out), not just stop rendering.
  try {
    updatePlayer(dt);
    simUpdate(dt);
    draw(ctx, canvas, dt);
    updateBuildMenuLive();
    updateMachinesPanelLive();
    tickSwimStates(dt);
    tickFrogStates(dt);
    updateBuildHud();
    updateBlockPopupLive();
  } catch (err) {
    console.error('Frame error (continuing):', err);
  }

  // Set once the game has painted real pixels (the Esc menu waits for this)
  firstFrameDrawn = true;

  requestAnimationFrame(loop);
}

async function checkForUpdate() {
  try {
    const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = await res.json();
    if (version && version !== GAME_VERSION) {
      saveGame();
      // Awaited - same keepalive:false-vs-immediate-reload race as
      // restartGame() in save.js; this function is already async.
      if (typeof cloudPushSaveImmediate === 'function') await cloudPushSaveImmediate();
      location.reload(true);
    }
  } catch (e) { /* offline - skip silently */ }
}

window.addEventListener('load', init);
