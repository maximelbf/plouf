/**
 * Main 3D Game Loop, Flush State Machine, Pointer/Orbit Controls & HUD Wiring
 */

import {
  FlipFluid3D,
  setToiletStyle3D,
  getRimY,
} from './flip3d.js';
import { WorldEntities3D } from './entities3d.js';
import { CartoonAudio } from './audio.js';
import { ToiletScene3D } from './scene3d.js';

const stageEl = document.getElementById('stage-3d');
const hintToast = document.getElementById('hint-toast');
const waterColorDot = document.getElementById('water-color-dot');
const waterStatusText = document.getElementById('water-status-text');
const flushedCountEl = document.getElementById('flushed-count');
const fpsCounterEl = document.getElementById('fps-counter');
const clogPill = document.getElementById('clog-pill');
const clogBanner = document.getElementById('clog-banner');
const btnQuickPlunger = document.getElementById('btn-quick-plunger');
const btnHand = document.getElementById('tool-hand');
const btnPlunger = document.getElementById('tool-plunger');
const btnFlush = document.getElementById('btn-flush');
const btnFill = document.getElementById('btn-fill');
const btnToiletStyle = document.getElementById('btn-toilet-style');
const btnSound = document.getElementById('btn-sound');
const btnReset = document.getElementById('btn-reset');
const btnFart = document.getElementById('btn-fart');
const btnCamReset = document.getElementById('btn-cam-reset');
const spawnerBar = document.getElementById('spawner-bar');

const fluid = new FlipFluid3D();
const entities = new WorldEntities3D();
const audio = new CartoonAudio();
const scene3d = new ToiletScene3D(stageEl);
const canvas = scene3d.renderer.domElement;

scene3d.resize();
window.addEventListener('resize', () => scene3d.resize());

// Pointer state in 3D play-plane coordinates
const pointer = {
  x: 0,
  y: 1.7,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  down: false,
  lastTime: performance.now(),
};

// Flush state machine
const flushState = {
  active: false,
  timer: 0,
  cloggedFlush: false,
  jetIntensity: 0,
};

const TOILET_STYLE_ORDER = ['classic', 'royal', 'wide'];
let currentStyleIndex = 0;

let handlePull = 0;
let interacted = false;
let lastHudUpdate = 0;
let pouringHold = false;
let pourBurstTimer = 0;
let pourJetIntensity = 0;
let pourAudioCooldown = 0;
let overflowPopupShown = false;

const activeCanvasPointers = new Set();
let canvasPointerId = null;
let fillPointerId = null;

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (isTouchDevice && hintToast) {
  hintToast.textContent = '👆 1 doigt : attraper/lancer • 2 doigts : tourner/zoomer la caméra 3D !';
}

function clearPourAndOverflowState() {
  pouringHold = false;
  pourBurstTimer = 0;
  pourJetIntensity = 0;
  pourAudioCooldown = 0;
  overflowPopupShown = false;
  if (btnFill) btnFill.classList.remove('pouring');
}

function dismissHint() {
  if (!interacted) {
    interacted = true;
    hintToast.classList.add('fade-out');
  }
}

function setToolMode(mode) {
  const isPlunger = mode === 'plunger';
  entities.plunger.active = isPlunger;
  if (isPlunger) {
    entities.releaseGrab();
    entities.plunger.x = pointer.x;
    entities.plunger.y = pointer.y;
    entities.plunger.z = pointer.z;
    stageEl.classList.remove('grabbing');
  }
  btnHand.classList.toggle('active', !isPlunger);
  btnPlunger.classList.toggle('active', isPlunger);
  stageEl.classList.toggle('plunger-mode', isPlunger);
}

function triggerFlush() {
  dismissHint();
  if (flushState.active) return;

  handlePull = 1.0;
  flushState.active = true;
  flushState.timer = 0;
  flushState.cloggedFlush = entities.clogged;
  flushState.jetIntensity = 1.0;
  btnFlush.classList.add('flushing');

  audio.playFlush(entities.clogged);

  if (entities.clogged) {
    entities.addPopup(0, 1.75, 0, 'ÇA MONTE ! VENTOUSE !', '#c92a2a', 1.25);
  } else {
    overflowPopupShown = false;
    pouringHold = false;
    pourBurstTimer = 0;
    if (btnFill) btnFill.classList.remove('pouring');
    fluid.setDrainOpen(true);
    entities.addPopup(0, 1.65, 0, 'CHASSE D\'EAU ! 🌊', '#1676b3', 1.2);
  }
}

function updateFlushState(dt) {
  // Smoothly return chrome flush handle
  handlePull *= Math.pow(0.08, dt);

  if (!flushState.active) return;
  flushState.timer += dt;

  if (flushState.cloggedFlush) {
    // Clogged flush: keep drain shut and pour extra water in
    if (fluid.drainOpen) fluid.setDrainOpen(false);
    if (flushState.timer < 0.95) {
      fluid.injectRimJets(8, 2.2);
      flushState.jetIntensity = 1.0;
    } else {
      flushState.jetIntensity *= 0.88;
    }
    if (flushState.timer >= 1.4) {
      flushState.active = false;
      flushState.jetIntensity = 0;
      btnFlush.classList.remove('flushing');
    }
    return;
  }

  // Normal unclogged flush:
  // Phase 1 (0..1.75s): drain open + rim jets swirling everything down the siphon
  if (flushState.timer < 1.75) {
    if (!fluid.drainOpen) fluid.setDrainOpen(true);
    fluid.injectRimJets(6, 2.5);
    flushState.jetIntensity = 1.0;
  } else if (flushState.timer < 2.85) {
    // Phase 2 (1.75..2.85s): close drain valve and refill with sparkling clean blue water
    if (fluid.drainOpen) fluid.setDrainOpen(false);
    fluid.injectRimJets(10, 2.2);
    flushState.jetIntensity = 0.7;
  } else {
    if (fluid.drainOpen) fluid.setDrainOpen(false);
    flushState.active = false;
    flushState.jetIntensity = 0;
    btnFlush.classList.remove('flushing');
  }
}

function handleSpawnAudio(kind, pitch) {
  if (kind === 'fart') audio.playFart(pitch || 1.0);
  else if (kind === 'pebbles') audio.playPebbles();
  else if (kind === 'golden') audio.playGoldenChime();
  else if (kind === 'pop') audio.playPop();
}

function spawnFromButton(kind) {
  dismissHint();
  setToolMode('hand');
  const angle = Math.random() * Math.PI * 2;
  const r = Math.random() * 0.28;
  const spawnX = Math.cos(angle) * r;
  const spawnZ = Math.sin(angle) * r;
  const spawnY = 2.15 + Math.random() * 0.18;

  if (kind === 'tp') {
    entities.spawnToiletPaper(spawnX, spawnY, spawnZ, handleSpawnAudio);
  } else {
    entities.spawnPoop(kind, spawnX, spawnY, spawnZ, handleSpawnAudio);
  }
}

// --- Pointer / Touch Input (Left-click for game; Right/Middle reserved for OrbitControls) ---
function updatePointerPos(e) {
  const now = performance.now();
  const dt = Math.max((now - pointer.lastTime) * 0.001, 0.006);
  const w = scene3d.screenToPlayPlane(e.clientX, e.clientY);
  pointer.vx = Math.max(-10, Math.min(10, (w.x - pointer.x) / dt));
  pointer.vy = Math.max(-10, Math.min(10, (w.y - pointer.y) / dt));
  pointer.vz = Math.max(-10, Math.min(10, (w.z - pointer.z) / dt));
  pointer.x = w.x;
  pointer.y = w.y;
  pointer.z = w.z;
  pointer.lastTime = now;
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  // Let OrbitControls handle right-click / middle-click camera orbiting & zooming
  if (e.pointerType === 'mouse' && e.button !== 0) return;

  activeCanvasPointers.add(e.pointerId);
  if (activeCanvasPointers.size >= 2) {
    // 2+ fingers: yield to OrbitControls for pinch/orbit
    entities.releaseGrab();
    stageEl.classList.remove('grabbing');
    pointer.down = false;
    canvasPointerId = null;
    return;
  }

  canvasPointerId = e.pointerId;
  audio.ensureContext();
  dismissHint();
  updatePointerPos(e);
  pointer.down = true;

  // 1. Check click on interactive Chrome Flush Handle
  if (scene3d.isPointerOnHandle(e.clientX, e.clientY)) {
    triggerFlush();
    return;
  }

  // 2. Check click on Wall Toilet Paper Roll Holder
  if (scene3d.isPointerOnWallTP(e.clientX, e.clientY)) {
    entities.spawnToiletPaper(1.32, 1.66, -1.05, handleSpawnAudio);
    return;
  }

  // 3. In Hand mode, try grabbing a poop or toilet paper strip
  if (!entities.plunger.active) {
    const grabbed = entities.tryGrab(pointer.x, pointer.y, pointer.z);
    if (grabbed) {
      stageEl.classList.add('grabbing');
      audio.playPop(1.25);
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (activeCanvasPointers.size >= 2) return;
  if (e.pointerType === 'touch' && e.pointerId !== canvasPointerId) return;
  // Keep tracking pointer when moving over canvas (unless right-button orbiting)
  if ((e.buttons & 2) === 0 && (e.buttons & 4) === 0) {
    updatePointerPos(e);
  }
});

const onPointerUp = (e) => {
  if (e && e.pointerType === 'mouse' && e.button !== 0) return;
  if (e && e.pointerId !== undefined) {
    activeCanvasPointers.delete(e.pointerId);
    if (e.pointerId === fillPointerId) {
      if (btnFill && btnFill.hasPointerCapture?.(e.pointerId)) {
        try {
          btnFill.releasePointerCapture(e.pointerId);
        } catch { /* ignore */ }
      }
      fillPointerId = null;
      pouringHold = false;
    }
    if (e.pointerId === canvasPointerId || activeCanvasPointers.size === 0) {
      if (e.pointerId === canvasPointerId) canvasPointerId = null;
      pointer.down = false;
      entities.releaseGrab();
      stageEl.classList.remove('grabbing');
    }
    return;
  }
  canvasPointerId = null;
  fillPointerId = null;
  pointer.down = false;
  pouringHold = false;
  entities.releaseGrab();
  stageEl.classList.remove('grabbing');
};

window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);
window.addEventListener('blur', () => {
  activeCanvasPointers.clear();
  canvasPointerId = null;
  fillPointerId = null;
  pointer.down = false;
  pouringHold = false;
  entities.releaseGrab();
  stageEl.classList.remove('grabbing');
});

// --- UI Button Wiring ---
btnHand.addEventListener('click', () => {
  audio.ensureContext();
  setToolMode('hand');
});

btnPlunger.addEventListener('click', () => {
  audio.ensureContext();
  setToolMode('plunger');
});

btnQuickPlunger.addEventListener('click', () => {
  audio.ensureContext();
  setToolMode('plunger');
});

btnFlush.addEventListener('click', () => {
  audio.ensureContext();
  triggerFlush();
});

function startPouring() {
  audio.ensureContext();
  dismissHint();
  pouringHold = true;
  pourBurstTimer = 0.45;
  if (btnFill) btnFill.classList.add('pouring');
}

if (btnFill) {
  btnFill.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (fillPointerId !== null && e.pointerId !== fillPointerId) return;
    fillPointerId = e.pointerId;
    try {
      btnFill.setPointerCapture(e.pointerId);
    } catch { /* ignore */ }
    startPouring();
  });
}

if (btnToiletStyle) {
  btnToiletStyle.addEventListener('click', () => {
    audio.ensureContext();
    dismissHint();
    currentStyleIndex = (currentStyleIndex + 1) % TOILET_STYLE_ORDER.length;
    const nextId = TOILET_STYLE_ORDER[currentStyleIndex];
    const style = setToiletStyle3D(nextId);
    scene3d.rebuildToilet();
    fluid.fillBowlClean();

    flushState.active = false;
    flushState.timer = 0;
    flushState.cloggedFlush = false;
    flushState.jetIntensity = 0;
    btnFlush.classList.remove('flushing');
    clearPourAndOverflowState();

    btnToiletStyle.textContent = style.label;
    audio.playPop(1.2);
    entities.addPopup(0, getRimY() + 0.32, 0, style.label, '#1676b3', 1.2);
  });
}

btnSound.addEventListener('click', () => {
  const muted = audio.toggleMute();
  btnSound.textContent = muted ? '🔇' : '🔊';
  btnSound.classList.toggle('muted', muted);
});

btnFart.addEventListener('click', () => {
  audio.ensureContext();
  dismissHint();
  const pitch = 0.65 + Math.random() * 0.7;
  audio.playFart(pitch);
  entities.addPopup(0, 1.85, 0, 'PRRRROUT !! 💨', '#7a4924', 1.3);
  entities.spawnSplashBubbles(0, 1.08, 0, 12);
});

btnCamReset.addEventListener('click', () => {
  audio.ensureContext();
  scene3d.resetCamera();
  audio.playPop(1.1);
});

btnReset.addEventListener('click', () => {
  audio.ensureContext();
  flushState.active = false;
  flushState.timer = 0;
  flushState.cloggedFlush = false;
  flushState.jetIntensity = 0;
  btnFlush.classList.remove('flushing');
  clearPourAndOverflowState();
  entities.clearAll();
  fluid.fillBowlClean();
  setToolMode('hand');
  audio.playGoldenChime();
  entities.addPopup(0, 1.75, 0, 'TOUT PROPRE ! ✨', '#1676b3', 1.25);
});

spawnerBar.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-spawn]');
  if (!btn) return;
  audio.ensureContext();
  spawnFromButton(btn.dataset.spawn);
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    triggerFlush();
  } else if (e.key.toLowerCase() === 'p') {
    setToolMode(entities.plunger.active ? 'hand' : 'plunger');
  } else if (e.key.toLowerCase() === 't') {
    spawnFromButton('tp');
  } else if (e.key.toLowerCase() === 'r') {
    btnReset.click();
  } else if (e.key.toLowerCase() === 'f') {
    startPouring();
  } else if (e.key.toLowerCase() === 'c') {
    btnCamReset.click();
  } else {
    const keyMap = {
      '1': 'classic',
      '2': 'log',
      '3': 'pebbles',
      '4': 'mega',
      '5': 'toxic',
      '6': 'unicorn',
      '7': 'spicy',
      '8': 'golden',
    };
    if (keyMap[e.key]) spawnFromButton(keyMap[e.key]);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key.toLowerCase() === 'f') {
    pouringHold = false;
  }
});

// --- HUD Status Updater ---
function updateHud(now) {
  if (now - lastHudUpdate < 160) return;
  lastHudUpdate = now;

  const stats = fluid.getWaterStats();
  const [r, g, b] = stats.rgb;
  waterColorDot.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;

  let label = 'Eau : Cristalline ✨';
  if (stats.dirt > 0.08) {
    if (g > r + 28 && g > b + 20) {
      label = 'Eau : Soupe Radioactive ☢️';
    } else if (r > g + 35 && b > g + 15) {
      label = 'Eau : Potion Licorne 🦄';
    } else if (r > g + 45 && r > b + 45) {
      label = 'Eau : Sauce Pimentée 🌶️';
    } else if (r > 175 && g > 155 && b < 130) {
      label = 'Eau : Bain d\'Or VIP 👑';
    } else if (stats.dirt < 0.28) {
      label = 'Eau : Un peu trouble...';
    } else if (stats.dirt < 0.56) {
      label = 'Eau : Chocolat chaud 🍫';
    } else {
      label = 'Eau : Soupe mystère ! 🤢';
    }
  }
  waterStatusText.textContent = label;
  flushedCountEl.textContent = `${entities.flushedCount} évacué${entities.flushedCount > 1 ? 's' : ''}`;

  clogPill.classList.toggle('hidden', !entities.clogged);
  clogBanner.classList.toggle('hidden', !entities.clogged || entities.plunger.active);
  btnPlunger.classList.toggle('attention', entities.clogged && !entities.plunger.active);
}

// --- Spawn a welcome classic poop right away ---
setTimeout(() => {
  if (entities.poops.length === 0) {
    entities.spawnPoop('classic', 0.04, 2.15, 0.02, null);
  }
}, 350);

// --- Main Fixed-Timestep Game Loop ---
let prevFrame = performance.now();
const FIXED_DT = 1 / 60;
let accumulator = 0;
let fpsFrames = 0;
let fpsLastSample = performance.now();

const entityCallbacks = {
  onSplash: (intensity) => audio.playSplash(intensity),
  onBounce: (speed) => audio.playBounce(speed),
  onPlunger: (isPull) => audio.playPlunger(isPull),
  onClog: () => audio.playClogAlert(),
  onUnclog: () => {
    audio.playUnclog();
    setTimeout(() => {
      if (!entities.clogged && !flushState.active) {
        triggerFlush();
      }
    }, 320);
  },
};

function frame(now) {
  const frameDt = Math.min((now - prevFrame) * 0.001, 0.05);
  prevFrame = now;
  accumulator += frameDt;

  fpsFrames++;
  const fpsElapsed = now - fpsLastSample;
  if (fpsElapsed >= 400) {
    const fps = Math.round((fpsFrames * 1000) / fpsElapsed);
    if (fpsCounterEl) {
      fpsCounterEl.textContent = `${fps} FPS`;
      fpsCounterEl.style.color = fps >= 50 ? '#1676b3' : fps >= 30 ? '#e67700' : '#c92a2a';
    }
    fpsFrames = 0;
    fpsLastSample = now;
  }

  if (now - pointer.lastTime > 45) {
    pointer.vx *= 0.82;
    pointer.vy *= 0.82;
    pointer.vz *= 0.82;
  }

  let steps = 0;
  while (accumulator >= FIXED_DT && steps < 2) {
    updateFlushState(FIXED_DT);

    const wasOverflowing = fluid.isOverflowing;
    const isPouring = pouringHold || pourBurstTimer > 0;
    if (pourBurstTimer > 0) {
      pourBurstTimer = Math.max(0, pourBurstTimer - FIXED_DT);
    }
    if (isPouring) {
      fluid.pourWater(FIXED_DT);
      pourJetIntensity = Math.min(1, pourJetIntensity + FIXED_DT * 8.0);
      pourAudioCooldown -= FIXED_DT;
      if (pourAudioCooldown <= 0) {
        audio.playPourPulse();
        pourAudioCooldown = 0.18;
      }
    } else {
      pourJetIntensity *= Math.pow(0.05, FIXED_DT);
      if (pourJetIntensity < 0.01) pourJetIntensity = 0;
      pourAudioCooldown = 0;
    }
    if (btnFill) {
      btnFill.classList.toggle('pouring', isPouring);
    }

    const colliders = entities.buildFluidColliders(pointer);
    fluid.step(FIXED_DT, colliders, flushState.active, entities.clogged);
    entities.step(FIXED_DT, fluid, pointer, flushState.active, entityCallbacks);

    if (!wasOverflowing && fluid.isOverflowing && !overflowPopupShown) {
      overflowPopupShown = true;
      entities.addPopup(0, getRimY() + 0.35, 0, 'ÇA DÉBORDE !! 🌊😱', '#0077b6', 1.35);
    }

    accumulator -= FIXED_DT;
    steps++;
  }

  scene3d.sync(fluid, entities, flushState, handlePull, now * 0.001, pourJetIntensity);
  updateHud(now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
