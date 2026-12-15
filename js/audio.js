// Fish INK Factory - procedural audio (Web Audio API, no asset files)

const AUDIO = {
  ctx: null, master: null, ambientStarted: false,
  musicMuted: false, sfxMuted: false, sellMuted: false,
  buffers: {},
};

const SFX_FILES = {
  cast:      'audio/sfx-cast.wav',
  catch:     'audio/sfx-catch.wav',
  catchRare: 'audio/sfx-catch-rare.wav',
  fail:      'audio/sfx-fail.wav',
  coin:      'audio/sfx-coin.mp3',
  place:     'audio/sfx-place.wav',
  drop:      'audio/sfx-drop.wav',
  achievement: 'audio/sfx-achievement.wav',
  teleport:  'audio/sfx-teleport.wav',
};

// Plain <audio> elements, not fetch()+decodeAudioData - fetch() of local
// files is blocked by Chromium's file:// CORS policy, so this needs to load
// the same way the birds-song music does to work without a local server.
function loadSfxBuffers() {
  for (const [key, url] of Object.entries(SFX_FILES)) {
    const el = new Audio(url);
    el.preload = 'auto';
    AUDIO.buffers[key] = el;
  }
}

// fadeIn/fadeOut (seconds) ease the volume in/out instead of snapping
// straight to it - used for sfxCast so the cast doesn't pop in/out abruptly.
// pitchVariance randomizes playbackRate by up to ±that fraction each call,
// so repeated plays of the same clip (e.g. casting) don't sound identical.
function playBuffer(key, vol = 1, fadeIn = 0, fadeOut = 0, pitchVariance = 0) {
  if (AUDIO.sfxMuted) return;
  if (!_sfxGate(key)) return;
  const base = AUDIO.buffers[key];
  if (!base) return;
  const target = vol * 0.5;
  // <audio>.volume tops out at 1.0 - once a request wants louder than that
  // (e.g. the doubled-up placeholder SFX), stack extra overlapping copies of
  // the clip instead of silently clamping. A Web Audio gain boost would be
  // cleaner, but routing a file:// <audio> element through
  // createMediaElementSource mutes it outright (cross-origin tainting, same
  // reason startAmbient avoids the Web Audio graph entirely).
  const layers = Math.max(1, Math.ceil(target));
  for (let i = 0; i < layers; i++) {
    playBufferLayer(base, Math.min(1, target - i), fadeIn, fadeOut, pitchVariance);
  }
}

function playBufferLayer(base, layerTarget, fadeIn, fadeOut, pitchVariance) {
  const inst = base.cloneNode();
  if (pitchVariance > 0) {
    // Browsers hold the pitch steady when the speed changes unless told not to
    inst.preservesPitch = false;
    inst.playbackRate = _vary(pitchVariance);
  }
  inst.volume = fadeIn > 0 ? 0 : layerTarget;
  inst.play().catch(() => {});
  if (fadeIn <= 0 && fadeOut <= 0) return;

  const start = performance.now();
  const tick = () => {
    if (inst.paused || inst.ended) return;
    const elapsed = (performance.now() - start) / 1000;
    let v = layerTarget;
    if (fadeIn > 0 && elapsed < fadeIn) v = layerTarget * (elapsed / fadeIn);
    const dur = inst.duration;
    if (fadeOut > 0 && !isNaN(dur) && dur > 0) {
      const remaining = dur - inst.currentTime;
      if (remaining < fadeOut) v = Math.min(v, layerTarget * Math.max(0, remaining / fadeOut));
    }
    inst.volume = Math.max(0, Math.min(1, v));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function audioInit() {
  if (AUDIO.ctx) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  AUDIO.ctx = new Ctx();
  AUDIO.master = AUDIO.ctx.createGain();
  AUDIO.master.gain.value = 0.5;
  AUDIO.master.connect(AUDIO.ctx.destination);
  // Some browsers (Firefox/Safari) still hand back a 'suspended' context
  // even when created inside a user-gesture handler - resume it explicitly.
  if (AUDIO.ctx.state !== 'running') AUDIO.ctx.resume();
  loadSfxBuffers();
  startAmbient();
}

// ─── Background songs ───────────────────────────────────────────────────────
// A few extra songs on top of the birdsong bed: one at a time in random order
// (never the same song twice in a row), with a short pause between songs, at a
// very low fixed volume so they sit under everything else. Follows the Music
// mute setting like the ambient bed does.
const MUSIC_TRACKS = [
  'audio/music-sheep.ogg',
  'audio/music-gentle-breeze.ogg',
  'audio/music-wanderers-tale.ogg',
];
const MUSIC_TRACK_VOLUME = 0.05;
let _lastTrack = -1;

function _startPlaylist() {
  if (AUDIO.playlistStarted) return;
  AUDIO.playlistStarted = true;
  _playNextTrack();
}

function _playNextTrack() {
  let i;
  do { i = Math.floor(Math.random() * MUSIC_TRACKS.length); } while (MUSIC_TRACKS.length > 1 && i === _lastTrack);
  _lastTrack = i;
  const a = new Audio(MUSIC_TRACKS[i]);
  a.preload = 'auto';
  a.volume = MUSIC_TRACK_VOLUME;
  a.muted = AUDIO.musicMuted;
  a.addEventListener('ended', () => { AUDIO.playlist = null; setTimeout(_playNextTrack, 4000); });
  // A missing/undecodable file must not spin: wait, then move on to the next.
  a.addEventListener('error', () => { AUDIO.playlist = null; setTimeout(_playNextTrack, 15000); });
  AUDIO.playlist = a;
  a.play().catch(() => {}); // resumed by audioUnlock if this is blocked
}

// Browsers block audio until a user gesture - unlock/resume on first input.
function audioUnlock() {
  if (!AUDIO.ctx) { audioInit(); return; }
  if (AUDIO.ctx.state !== 'running') AUDIO.ctx.resume();
  if (AUDIO.music && AUDIO.music.paused) AUDIO.music.play().catch(() => {});
  if (AUDIO.playlist && AUDIO.playlist.paused) AUDIO.playlist.play().catch(() => {});
  // If startAmbient ran before the AudioContext existed, the synth was never started - retry now.
  if (!AUDIO.nightSynthGain) _startNightSynth();
}
window.addEventListener('pointerdown', audioUnlock);
window.addEventListener('keydown', audioUnlock);

// ─── Ambient bed: looping background track ──────────────────────────────────
// Plays directly through the <audio> element's own volume rather than via
// createMediaElementSource into the Web Audio graph - routing a file:// media
// element through Web Audio can end up silently muted (opaque-origin
// tainting), so this keeps playback independent of AUDIO.ctx entirely.
function startAmbient() {
  if (AUDIO.ambientStarted) return;
  AUDIO.ambientStarted = true;

  const music = new Audio('audio/birds-song.wav');
  music.loop = true;
  music.preload = 'auto';
  music.volume = 0.4;
  music.muted = AUDIO.musicMuted;
  AUDIO.music = music;
  music.play().catch(() => {}); // resumed by audioUnlock if this is blocked
  _startPlaylist();

  // Night ambient - synthesized drone using Web Audio so no file is needed.
  // A pair of detuned oscillators (fundamental + fifth) at very low volume
  // create a soft, atmospheric hum. A slow LFO drifts the gain for gentle
  // movement. The "nightMusic" volume property is repurposed as a gain target
  // so updateMusicForTimeOfDay() crossfades it exactly like a real track.
  AUDIO.nightSynthGain = null;
  AUDIO.nightSynthVol = 0; // mirrors what nightMusic.volume would be
  _startNightSynth();
}

// ─── Synthesized night ambient ───────────────────────────────────────────────
// Two detuned oscillators (root + perfect fifth) through a slow tremolo LFO,
// creating a soft atmospheric hum without needing a file on disk.
function _startNightSynth() {
  if (!AUDIO.ctx) return;
  const ctx = AUDIO.ctx;
  const masterGain = ctx.createGain();
  masterGain.gain.value = 0; // starts silent; crossfaded by updateMusicForTimeOfDay
  masterGain.connect(AUDIO.master);
  AUDIO.nightSynthGain = masterGain;

  // Slow LFO for gentle volume tremolo (0.08 Hz, ±15%)
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 0.08;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.035;
  lfo.connect(lfoGain);
  lfoGain.connect(masterGain.gain);
  lfo.start();

  // Two detuned oscillators - fundamental (55 Hz, A1) + fifth (82.5 Hz)
  const freqs = [55, 82.5, 110];
  const vols  = [0.08, 0.05, 0.03];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freqs[i] + (Math.random() - 0.5) * 0.6; // slight detune
    const g = ctx.createGain();
    g.gain.value = vols[i];
    osc.connect(g);
    g.connect(masterGain);
    osc.start();
  }
}

// Called each sim frame - crossfades between day/night tracks based on dayTime
// fraction p (0–1). Night range: p < 0.18 (pre-dawn) or p > 0.65 (dusk onward).
function updateMusicForTimeOfDay(p, dt) {
  if (AUDIO.musicMuted) return;
  const isNight     = p < 0.18 || p > 0.65;
  const targetDay   = isNight ? 0   : 0.4;
  const targetNight = isNight ? 0.22 : 0;
  const rate = dt * 0.12; // full crossfade ≈ 3 s
  const lerp = (cur, tgt) => Math.abs(cur - tgt) < rate ? tgt : cur + Math.sign(tgt - cur) * rate;

  if (AUDIO.music) {
    AUDIO.music.volume = lerp(AUDIO.music.volume, targetDay);
  }

  // Night synth: drive the gain node directly
  if (AUDIO.nightSynthGain) {
    AUDIO.nightSynthVol = lerp(AUDIO.nightSynthVol, targetNight);
    AUDIO.nightSynthGain.gain.value = AUDIO.musicMuted ? 0 : AUDIO.nightSynthVol;
  }
}

// ─── Sound settings (toggled from the speaker menu, see ui.js) ─────────────────
function setMusicMuted(v) {
  AUDIO.musicMuted = v;
  if (AUDIO.music) AUDIO.music.muted = v;
  if (AUDIO.playlist) AUDIO.playlist.muted = v;
  if (AUDIO.nightSynthGain) AUDIO.nightSynthGain.gain.value = v ? 0 : AUDIO.nightSynthVol;
}
function setSfxMuted(v)  { AUDIO.sfxMuted  = v; }
function setSellMuted(v) { AUDIO.sellMuted = v; }

// ─── SFX pacing ──────────────────────────────────────────────────────────────
// A busy, well-automated factory can trigger the exact same sound many times
// within the same second (four Washers finishing together, a dozen catches
// during a fast auto-fisher tick, bulk-selling a stack of fish). Firing every
// one of those at full volume just piles up into an unpleasant wall of noise
// instead of readable feedback. Each sound key gets a short cooldown - a
// repeat within SFX_MIN_INTERVAL_MS is dropped outright (dedupes things that
// finish on the same frame), and only SFX_BURST_MAX triggers of the same key
// are allowed within the rolling SFX_BURST_WINDOW_MS after that - older
// triggers age out ("expire") of that window, so the sound naturally catches
// up again once the burst passes instead of building up indefinitely.
const SFX_MIN_INTERVAL_MS = 40;
const SFX_BURST_WINDOW_MS = 600;
const SFX_BURST_MAX = 4;
const _sfxRecent = {}; // key -> trigger timestamps (ms) within the current window

function _sfxGate(key) {
  const now = performance.now();
  const hist = _sfxRecent[key] || (_sfxRecent[key] = []);
  if (hist.length && now - hist[hist.length - 1] < SFX_MIN_INTERVAL_MS) return false;
  while (hist.length && now - hist[0] > SFX_BURST_WINDOW_MS) hist.shift();
  if (hist.length >= SFX_BURST_MAX) return false;
  hist.push(now);
  return true;
}

// ─── Variation ─────────────────────────────────────────────────────────────────
// Sounds heard over and over get a little randomness so they don't grate.
function _vary(spread) {
  return 1 + (Math.random() * 2 - 1) * spread;
}

// A random entry from a list, never the one picked last time for this key.
const _lastPick = {};
function _pick(key, list) {
  let i = Math.floor(Math.random() * list.length);
  if (i === _lastPick[key]) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  _lastPick[key] = i;
  return list[i];
}

// ─── SFX helpers ───────────────────────────────────────────────────────────────
function playTone({ freq = 440, dur = 0.15, type = 'sine', vol = 0.2, slideTo = null, delay = 0 }) {
  if (!AUDIO.ctx || AUDIO.sfxMuted) return;
  const ctx = AUDIO.ctx;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g);
  g.connect(AUDIO.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function sfxCast() {
  playBuffer('cast', 0.25, 0.22, 0.12, 0.08);
}

function sfxCatch(rare) {
  playBuffer(rare ? 'catchRare' : 'catch', 1, 0, 0, rare ? 0.04 : 0.12);
}

function sfxFail() {
  playBuffer('fail', 1, 0, 0, 0.07);
}

// force=true bypasses both the Selling Sound mute and the auto-fisher
// quieting - used for manually caught fish placed on a belt, which should
// always confirm with the sell sound regardless of that setting.
function sfxCoin(volMult = 1, force = false) {
  if (!force) {
    if (AUDIO.sellMuted) return;
    // Past 3 auto-fishers, sales happen too fast for a per-sale coin sound to
    // be pleasant - automation has taken over, so let it sell quietly.
    if (countAutoFishers() >= 3) return;
  }
  playBuffer('coin', volMult, 0, 0, 0.1);
}

function sfxPlace() {
  playBuffer('place', 1, 0, 0, 0.14);
}

function sfxDrop() {
  playBuffer('drop', 1, 0, 0, 0.14);
}

// ─── Per-machine "processing done" SFX ──────────────────────────────────────
// All four share one shape - root note + perfect fourth, triangle wave - so
// they read as one family rather than four unrelated chimes. The root pitch
// climbs in the same order fish actually flow through a full line (Washer ->
// Smoker -> Icer -> Stamper), so a multi-stage setup processing top-to-bottom
// sounds like an ascending scale.
function machineDing(rootFreq, volMult = 1) {
  // Gated once per ding (not per tone) under one shared key - a Washer,
  // Smoker, Icer and Stamper all finishing together reads as one family of
  // sound already, so their bursts should be paced together too, not
  // separately (which would still let four dings overlap every tick).
  if (!_sfxGate('machineDing')) return;
  rootFreq *= _vary(0.015);   // only a hair, so the four machines keep their notes
  playTone({ freq: rootFreq, dur: 0.12, type: 'triangle', vol: 0.18 * volMult });
  playTone({ freq: rootFreq * 4 / 3, dur: 0.14, type: 'triangle', vol: 0.16 * volMult, delay: 0.05 });
}

function sfxWasher(volMult = 1) {
  machineDing(261.63, volMult); // C4
}

function sfxSmoker(volMult = 1) {
  machineDing(293.66, volMult); // D4
}

function sfxIcer(volMult = 1) {
  machineDing(329.63, volMult); // E4
}

function sfxStamper(volMult = 1) {
  machineDing(349.23, volMult); // F4
}

// ─── Event SFX ──────────────────────────────────────────────────────────────
function sfxAchievement() {
  playBuffer('achievement');
}

function sfxTeleport(volMult = 1) {
  playBuffer('teleport', volMult, 0, 0, 0.08);
}

// Soft two-note rising chime for finishing a tutorial step - gentler than the
// upgrade fanfare so a whole tutorial's worth of them doesn't grate.
function sfxTutorialStep() {
  if (!_sfxGate('tutorialStep')) return;
  const k = _pick('step', [1, 1.12246, 0.89090]);   // same chime, a tone up or down
  playTone({ freq: 659.25 * k, dur: 0.09, type: 'triangle', vol: 0.15 });
  playTone({ freq: 987.77 * k, dur: 0.18, type: 'triangle', vol: 0.15, delay: 0.08 });
}

// Permanent level-up confirmation - global upgrades, per-instance machine
// upgrades, and Research nodes all play this instead of sfxCoin, so a
// level-up reads as distinct from a fish sale. Square wave to read distinct
// from the triangle-wave machineDing family.
function sfxUpgrade() {
  if (!_sfxGate('upgrade')) return; // e.g. "Upgrade All" buying many levels at once
  const k = _pick('upgrade', [1, 1.12246, 0.89090, 1.18921]);
  playTone({ freq: 523.25 * k, dur: 0.08, type: 'square', vol: 0.2 });
  playTone({ freq: 659.25 * k, dur: 0.08, type: 'square', vol: 0.2, delay: 0.07 });
  playTone({ freq: 784.00 * k, dur: 0.14, type: 'square', vol: 0.22, delay: 0.14 });
}

// ─── Beach menu ─────────────────────────────────────────────────────────────
// Synthesized, so there are no new files: filtered noise reads as water and a
// short falling thump as a knock on wood.
let _noiseBuffer = null;
function playNoise({ dur, vol, from, to }) {
  if (!AUDIO.ctx || AUDIO.sfxMuted) return;
  const ctx = AUDIO.ctx;
  if (!_noiseBuffer) {
    _noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = _noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = _noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(from, t0);
  filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + dur * 0.2);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(AUDIO.master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

function sfxMenuOpen() {
  playNoise({ dur: 0.5, vol: 0.35, from: 500, to: 2600 });   // wave rolling in
  playTone({ freq: 392, slideTo: 587, dur: 0.18, type: 'triangle', vol: 0.14, delay: 0.08 });
}

function sfxMenuClose() {
  playNoise({ dur: 0.35, vol: 0.3, from: 2200, to: 350 });   // and back out
  playTone({ freq: 494, slideTo: 330, dur: 0.16, type: 'triangle', vol: 0.12 });
}

function sfxMenuClick() {
  if (!_sfxGate('menuClick')) return;
  // Five different knocks, as if tapping different bits of wood
  const k = _pick('click', [
    { freq: 190, to: 90,  dur: 0.09, bright: 3000 },
    { freq: 245, to: 120, dur: 0.07, bright: 4200 },
    { freq: 150, to: 75,  dur: 0.11, bright: 2200 },
    { freq: 300, to: 160, dur: 0.06, bright: 3600 },
    { freq: 215, to: 80,  dur: 0.10, bright: 2600 },
  ]);
  const v = _vary(0.05);
  playTone({ freq: k.freq * v, slideTo: k.to * v, dur: k.dur, type: 'triangle', vol: 0.4 });
  playNoise({ dur: 0.05, vol: 0.2, from: k.bright, to: 900 });
}

function sfxMenuHover() {
  if (!_sfxGate('menuHover')) return;
  const k = _pick('hover', [440, 494, 523, 587, 659]) * _vary(0.02);
  playTone({ freq: k, slideTo: k * 0.75, dur: 0.045, type: 'triangle', vol: 0.08 });
}

// Beach critters on the title screen
function sfxCritterGrab(kind) {
  const [from, to] = kind === 'frog' ? [620, 940] : kind === 'fisher' ? [260, 400] : [880, 1180];
  const v = _vary(0.1);
  playTone({ freq: from * v, slideTo: to * v, dur: 0.07, type: 'square', vol: 0.07 });
}
function sfxCritterFling() {
  playNoise({ dur: 0.25, vol: 0.22, from: 500, to: 2400 });
}
function sfxCritterLand() {
  if (!_sfxGate('critterLand')) return;
  const v = _vary(0.18);
  playTone({ freq: 160 * v, slideTo: 80 * v, dur: 0.06, type: 'triangle', vol: 0.2 });
}
function sfxSplash() {
  playNoise({ dur: 0.38, vol: 0.4, from: 3200, to: 380 });
  playTone({ freq: 320, slideTo: 110, dur: 0.14, type: 'sine', vol: 0.16 });
}

// Sandcastle on the title screen
function sfxCastleCrumble() {
  playNoise({ dur: 0.5, vol: 0.3, from: 1400, to: 250 });
  playTone({ freq: 140, slideTo: 60, dur: 0.2, type: 'triangle', vol: 0.18 });
}
function sfxCastleRebuild() {
  [0, 1, 2, 3].forEach(i => playTone({ freq: 330 + i * 70, dur: 0.08, type: 'square', vol: 0.05, delay: i * 0.28 }));
}

// Title screen to game: the beach breaks up into pixels
function sfxPixelReveal() {
  playNoise({ dur: 0.9, vol: 0.12, from: 900, to: 5200 });
  [0, 1, 2, 3, 4, 5].forEach(i => playTone({ freq: 392 * Math.pow(1.26, i), dur: 0.07, type: 'square', vol: 0.045, delay: i * 0.12 }));
}
