// Fish INK Factory - save/load (localStorage), separate from device audio prefs

const SAVE_KEY = 'fishink_save';
const SAVE_VERSION = 3;

// Each entry mutates `data` in place from its key's version to key+1.
const SAVE_MIGRATIONS = {
  1: (data) => {
    delete data.contracts;
    if (data.game) delete data.game.contractsClaimed;
    if (data.game?.unlockedAchievements) {
      data.game.unlockedAchievements = data.game.unlockedAchievements.filter(id => id !== 'contracts10');
    }
  },
  2: (data) => {
    // workerIslandFish replaced by B_FISH_DEPOT block state; drop the stale array
    if (data.game) delete data.game.workerIslandFish;
  },
};

function serializeGame() {
  return {
    version: SAVE_VERSION,
    game: {
      cash: game.cash,
      lifetimeEarned: game.lifetimeEarned,
      fishSold: game.fishSold,
      rareCatches: game.rareCatches,
      blocksPlaced: game.blocksPlaced,
      maxMachineLevel: game.maxMachineLevel,
      time: game.time,
      dayTime: game.dayTime,
      fishIndex: Array.from(game.fishIndex),
      fishIndexBonuses: Array.from(game.fishIndexBonuses),
      unlockedAchievements: Array.from(game.unlockedAchievements),
      tutorialDone: game.tutorialDone,
      upgradeTipDone: game.upgradeTipDone,
      researchTipDone: game.researchTipDone,
      automationTutorialDone: game.automationTutorialDone,
      rotatedOnce: game.rotatedOnce, boatUsed: game.boatUsed, exploreOffered: game.exploreOffered,
      oceanToastShown: game.oceanToastShown, chestToastShown: game.chestToastShown,
    },
    upgradeLevels,
    researchLevels,
    blueprintCurrent: blueprint.current,
    heldFish,
    STARTER_C, STARTER_R,
    offshoreIslands,
    terrain: terrain.map(row => Array.from(row)),
    blocks: blocks.map(row => Array.from(row)),
    cellState,
    player: { wx: player.wx, wy: player.wy, facing: player.facing, inBoat: player.inBoat, boatAngle: player.boatAngle },
    pets: game.pets,
    petNextUid: game.petNextUid,
    petPullsTotal: game.petPullsTotal,
    waterPonds: game.waterPonds,
    petAutoSell: game.petAutoSell,
    frogs: (game.frogs || []).map(f => {
      const s = _frogStates[f.uid];
      return s ? Object.assign({}, f, { wx: s.wx, wy: s.wy }) : f;
    }),
    frogNextUid: game.frogNextUid,
    workers: (game.workers || []).map(w => ({ ...w, fish: w.fish || [] })),
    workerNextUid: game.workerNextUid || 1,
    islandChests: game.islandChests || {},
    chestIncomeBonus: game.chestIncomeBonus || 0,
    islandLevel: game.islandLevel || 0,
    blockDefaults: game.blockDefaults,
    look: playerLook,
    casino: game.casino || null,
    savedAt: new Date().toISOString(),
  };
}

function deserializeGame(data) {
  applySavedLook(data.look);
  Object.assign(game, data.game);
  // Wager Wharf results (js/casino.js): cooldowns, flip count, net
  game.casino = data.casino && typeof data.casino === 'object' ? data.casino : null;
  game.fishIndex = new Set(data.game.fishIndex);
  game.fishIndexBonuses = new Set(data.game.fishIndexBonuses);
  game.unlockedAchievements = new Set(data.game.unlockedAchievements || []);
  game.tutorialDone           = data.game.tutorialDone || false;
  game.upgradeTipDone         = data.game.upgradeTipDone || false;
  game.researchTipDone        = data.game.researchTipDone || false;
  game.automationTutorialDone = data.game.automationTutorialDone || false;
  game.rotatedOnce     = data.game.rotatedOnce     || false;
  game.boatUsed        = data.game.boatUsed        || false;
  game.exploreOffered  = data.game.exploreOffered  || false;
  game.oceanToastShown = data.game.oceanToastShown || false;
  game.chestToastShown = data.game.chestToastShown || false;
  game.rareCatches     = data.game.rareCatches || 0;
  game.blocksPlaced    = data.game.blocksPlaced || 0;
  game.maxMachineLevel = data.game.maxMachineLevel || 0;

  Object.assign(upgradeLevels, data.upgradeLevels);
  Object.assign(researchLevels, data.researchLevels || {});

  // blueprintCurrent is the current single-slot format; blueprintLibrary/
  // blueprintActiveId is a save from before the multi-slot "library" (whose
  // management UI was never actually reachable in-game) got collapsed back
  // down to one clipboard slot - pull whatever was active out of it.
  blueprint.current = data.blueprintCurrent
    || (data.blueprintLibrary || []).find(b => b.id === data.blueprintActiveId)
    || null;
  blueprint.pasting   = false;
  blueprint.selecting = false;
  blueprint.pasteRotation = 0;

  heldFish.length = 0;
  heldFish.push(...data.heldFish);

  STARTER_C = data.STARTER_C;
  STARTER_R = data.STARTER_R;

  offshoreIslands = data.offshoreIslands || [];

  // Restore world dimensions from the saved arrays before iterating them.
  if (data.terrain && data.terrain.length) {
    WORLD_ROWS = data.terrain.length;
    WORLD_COLS = data.terrain[0].length;
  }

  terrain   = data.terrain.map(row => Uint8Array.from(row));
  blocks    = data.blocks.map(row => Uint8Array.from(row));
  cellState = data.cellState;

  autoFisherCount = 0;
  for (const key in fisherTimers) delete fisherTimers[key];
  for (let r = 0; r < WORLD_ROWS; r++)
    for (let c = 0; c < WORLD_COLS; c++) {
      if (IS_AUTO_FISHER(blocks[r][c])) autoFisherCount++;
      // fisherTimers only gets seeded when a Fisher is freshly placed
      // (buyAndPlace) - a loaded save needs it rebuilt here, or every
      // restored Fisher sits dead forever since simUpdate only iterates
      // keys already present in fisherTimers.
      if (blocks[r][c] === B_FISHER) fisherTimers[`${c},${r}`] = effectiveFisherInterval();
    }

  player.wx     = data.player.wx;
  player.wy     = data.player.wy;
  player.facing = data.player.facing;
  player.inBoat     = data.player.inBoat     || false;
  player.boatAngle  = data.player.boatAngle  ?? -Math.PI / 2;

  game.pets         = data.pets         || [];
  game.petNextUid   = data.petNextUid   || (game.pets.reduce((m, p) => Math.max(m, p.uid), 0) + 1);
  game.petPullsTotal= data.petPullsTotal|| 0;
  game.waterPonds   = data.waterPonds   || {};
  game.petAutoSell  = Object.assign({ common: false, uncommon: false, rare: false, legendary: false }, data.petAutoSell || {});
  game.frogs        = data.frogs        || [];
  game.frogNextUid  = data.frogNextUid  || (game.frogs.reduce((m, f) => Math.max(m, f.uid), 0) + 1);
  game.workers      = (data.workers || []).map(w => ({ ...w, fish: w.fish || [] }));
  game.workerNextUid    = data.workerNextUid    || (game.workers.reduce((m, w) => Math.max(m, w.uid), 0) + 1);
  game.islandChests     = data.islandChests     || {};
  game.chestIncomeBonus = data.chestIncomeBonus || 0;
  game.islandLevel      = data.islandLevel      || 0;
  game.blockDefaults    = data.blockDefaults    || {};
  ensureWorkerIslandDepot(); // backfills B_FISH_DEPOT for saves that predate the depot block

  // The world just got replaced wholesale - rebuild the active-block registry
  // and repaint the cached terrain layer from the loaded arrays.
  rebuildBlockIndex();
  if (typeof invalidateTerrainCache === 'function') invalidateTerrainCache();
}

// serializeGame deep-copies the whole world and JSON.stringifies it - heavy
// enough that firing it synchronously on EVERY place/remove/upgrade caused
// visible hitches while rapid-building (blueprint stamping was the worst).
// saveGame() now coalesces bursts: the actual write lands once things have
// been quiet for a second. saveGameNow() is the immediate flush for the
// paths that must not wait (tab close, autosave cadence).
let _saveTimer = null;

function saveGame() {
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveGameNow, 1000);
}

function saveGameNow() {
  clearTimeout(_saveTimer);
  _saveTimer = null;
  // A pending debounced save must never resurrect state that restartGame/
  // cloudSignOut just wiped from localStorage.
  if (restarting) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(serializeGame()));
  } catch (e) {
    console.warn('Save failed', e);
  }
  if (typeof cloudPushSave === 'function') cloudPushSave();
}

function hasSave() {
  return !!localStorage.getItem(SAVE_KEY);
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data.version > SAVE_VERSION) {
      localStorage.removeItem(SAVE_KEY);
      queueToast('Save was from a newer version, starting fresh', '#e8a030');
      return false;
    }
    for (let v = data.version; v < SAVE_VERSION; v++) SAVE_MIGRATIONS[v]?.(data);
    deserializeGame(data);
    return true;
  } catch (e) {
    console.warn('Load failed', e);
    localStorage.removeItem(SAVE_KEY);
    queueToast('Save was corrupted, starting fresh', '#e85d4a');
    return false;
  }
}

let restarting = false;

// Full wipe - clears the run save AND prestige data. Used by the Restart Game
// button so the player gets a completely clean slate.
async function restartGame() {
  restarting = true;
  if (typeof submitLeaderboardScore === 'function') submitLeaderboardScore();
  game.lifetimeEarned = 0;
  localStorage.removeItem(SAVE_KEY);
  localStorage.setItem('fishink_skip_cloud', '1');
  localStorage.removeItem(PRESTIGE_KEY); // prestige.js declares this constant
  // Awaited - cloudPushSaveImmediate() now defaults to keepalive:false (see
  // its own comment in cloud.js), so an un-awaited call here would just get
  // cut off by the reload on the very next line, same failure mode as the
  // sign-out bug this was originally fixed for.
  if (typeof cloudPushSaveImmediate === 'function') await cloudPushSaveImmediate();
  location.reload();
}

// Soft run-reset - clears only the run save, leaving prestige tokens/upgrades
// intact. Used exclusively by doPrestige() so the tokens it just banked
// aren't immediately wiped by the reload.
function resetRun() {
  restarting = true;
  game.lifetimeEarned = 0;
  if (typeof submitLeaderboardScore === 'function') submitLeaderboardScore();
  localStorage.removeItem(SAVE_KEY);
  // Tell the next boot to skip cloud-load: otherwise cloudLoadSave() would
  // return the stale pre-prestige save and re-apply it over the fresh start.
  localStorage.setItem('fishink_skip_cloud', '1');
  location.reload();
}

// Without the restarting guard, reload()'s beforeunload would re-save the
// (still in-memory, pre-wipe) game state right back into localStorage,
// undoing restartGame()'s removeItem before the page actually unloads.
window.addEventListener('beforeunload', () => {
  if (restarting) return;
  saveGameNow(); // flush immediately - a debounced save would never fire
  // keepalive:true here specifically - this IS a real page unload, the one
  // case a normal fetch would get aborted outright. Every other call site
  // now defaults to keepalive:false (see cloudPushSaveImmediate's comment).
  if (typeof cloudPushSaveImmediate === 'function') cloudPushSaveImmediate(true);
});
