/**
 * Main Game Loop, Flush State Machine, Pointer Controls & French HUD Wiring
 */

import {
  FLUSH_HANDLE,
  FLOOR_Y,
  setToiletStyle,
  getRimY,
  getBowlBottomY,
  getRestWaterY,
  isInOuterPorcelain,
} from './geometry.js';
import { FlipFluid } from './flip.js';
import { WorldEntities } from './entities.js';
import { CartoonAudio } from './audio.js';
import { GameRenderer, WALL_TP_DISPENSER } from './renderer.js';

const canvas = document.getElementById('game-canvas');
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
const btnFill = document.getElementById('btn-fill');
const btnFlush = document.getElementById('btn-flush');
const btnToiletStyle = document.getElementById('btn-toilet-style');
const btnSound = document.getElementById('btn-sound');
const btnReset = document.getElementById('btn-reset');
const btnFart = document.getElementById('btn-fart');
const spawnerBar = document.getElementById('spawner-bar');

const fluid = new FlipFluid(4800);
const entities = new WorldEntities();
const audio = new CartoonAudio();
const renderer = new GameRenderer(canvas);

renderer.resize();
window.addEventListener('resize', () => renderer.resize());

// Pointer state in world coordinates
const pointer = {
  x: 2.15,
  y: 2.0,
  vx: 0,
  vy: 0,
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

const STYLE_ORDER = ['classic', 'royal', 'wide'];
let styleIndex = 0;

let handlePull = 0;
let interacted = false;
let lastHudUpdate = 0;

let isPouring = false;
let pourBurstTimer = 0;
let pourJetIntensity = 0;
let lastPourSoundTime = 0;
let overflowPopupShown = false;
let canvasPointerId = null;
let fillPointerId = null;

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (isTouchDevice && hintToast) {
  hintToast.textContent = '👆 Glisse pour attraper/lancer les cacas • Touche la poignée pour la chasse !';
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
  }
  btnHand.classList.toggle('active', !isPlunger);
  btnPlunger.classList.toggle('active', isPlunger);
  canvas.classList.toggle('plunger-mode', isPlunger);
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

  const rimY = getRimY();
  if (entities.clogged) {
    entities.addPopup(2.15, rimY + 0.19, 'ÇA MONTE ! VENTOUSE !', '#c92a2a', 1.25);
  } else {
    overflowPopupShown = false;
    fluid.rebuildSolidMask(true);
    entities.addPopup(2.05, rimY, 'CHASSE D\'EAU ! 🌊', '#1676b3', 1.2);
  }
}

function updateFlushState(dt) {
  // Smoothly return chrome flush handle
  handlePull *= Math.pow(0.08, dt);

  if (!flushState.active) return;
  flushState.timer += dt;

  if (flushState.cloggedFlush) {
    // Clogged flush: pour extra water in for 0.9s while drain stays shut!
    if (flushState.timer < 0.85 && fluid.numParticles < 3600) {
      fluid.injectRimJets(5, 2.8);
      flushState.jetIntensity = 1.0;
    } else {
      flushState.jetIntensity *= 0.88;
    }
    if (flushState.timer >= 1.35) {
      flushState.active = false;
      flushState.jetIntensity = 0;
      btnFlush.classList.remove('flushing');
    }
    return;
  }

  // Normal unclogged flush:
  // Phase 1 (0..1.75s): drain open + rim jets swirling everything out
  if (flushState.timer < 1.75) {
    if (!fluid.drainOpen) fluid.rebuildSolidMask(true);
    if (fluid.numParticles < 3300) {
      fluid.injectRimJets(6, 3.3);
    }
    flushState.jetIntensity = 1.0;
  } else if (flushState.timer < 2.65) {
    // Phase 2 (1.75..2.65s): close drain valve and refill cleanly with fresh sparkling blue water!
    if (fluid.drainOpen) fluid.rebuildSolidMask(false);
    const stats = fluid.getWaterStats();
    if (stats.maxBowlY < getRestWaterY() - 0.02 && fluid.numParticles < 3600) {
      fluid.injectRimJets(9, 2.4);
      flushState.jetIntensity = 0.7;
    } else {
      flushState.jetIntensity *= 0.85;
    }
  } else {
    if (fluid.drainOpen) fluid.rebuildSolidMask(false);
    flushState.active = false;
    flushState.jetIntensity = 0;
    btnFlush.classList.remove('flushing');
  }
}

function updatePourState(dt, now) {
  const pouringNow = (isPouring || pourBurstTimer > 0) && !(flushState.active && !flushState.cloggedFlush);
  if (pourBurstTimer > 0) {
    pourBurstTimer = Math.max(0, pourBurstTimer - dt);
  }
  btnFill.classList.toggle('pouring', pouringNow);

  if (pouringNow) {
    if (fluid.drainOpen) {
      fluid.rebuildSolidMask(false);
    }
    fluid.injectRimJets(6, 2.8);
    pourJetIntensity += (1.0 - pourJetIntensity) * Math.min(1, dt * 12);

    if (now - lastPourSoundTime >= 180) {
      lastPourSoundTime = now;
      audio.playPourPulse();
    }

    if (!overflowPopupShown && fluid.getOverflowCount() >= 15) {
      overflowPopupShown = true;
      entities.addPopup(2.35, getRimY() + 0.25, 'ÇA DÉBORDE !! 🌊😱', '#0c8599', 1.35);
      audio.playSplash(1.1);
    }
  } else {
    pourJetIntensity *= Math.pow(0.005, dt);
    if (pourJetIntensity < 0.01) pourJetIntensity = 0;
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
  const spawnX = 1.75 + Math.random() * 0.85;
  const spawnY = 2.42 + Math.random() * 0.22;
  if (kind === 'tp') {
    entities.spawnToiletPaper(spawnX, spawnY, handleSpawnAudio);
  } else {
    entities.spawnPoop(kind, spawnX, spawnY, handleSpawnAudio);
  }
}

// --- Pointer / Touch Input ---
function updatePointerPos(e) {
  const now = performance.now();
  const dt = Math.max((now - pointer.lastTime) * 0.001, 0.006);
  const w = renderer.screenToWorld(e.clientX, e.clientY);
  pointer.vx = Math.max(-10, Math.min(10, (w.x - pointer.x) / dt));
  pointer.vy = Math.max(-10, Math.min(10, (w.y - pointer.y) / dt));
  pointer.x = w.x;
  pointer.y = w.y;
  pointer.lastTime = now;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (canvasPointerId !== null) return;
  canvasPointerId = e.pointerId;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch { /* ignore */ }
  audio.ensureContext();
  dismissHint();
  updatePointerPos(e);
  pointer.down = true;

  // 1. Check click on the interactive Chrome Flush Handle on the tank!
  if (Math.hypot(pointer.x - FLUSH_HANDLE.x, pointer.y - FLUSH_HANDLE.y) < FLUSH_HANDLE.radius) {
    triggerFlush();
    return;
  }

  // 2. Check click on the Wall Toilet Paper Dispenser!
  if (Math.hypot(pointer.x - WALL_TP_DISPENSER.x, pointer.y - WALL_TP_DISPENSER.y) < WALL_TP_DISPENSER.radius) {
    entities.spawnToiletPaper(WALL_TP_DISPENSER.x - 0.12, WALL_TP_DISPENSER.y - 0.18, handleSpawnAudio);
    return;
  }

  // 3. In Hand mode, try grabbing a poop or toilet paper
  if (!entities.plunger.active) {
    const grabbed = entities.tryGrab(pointer.x, pointer.y);
    if (grabbed) {
      canvas.classList.add('grabbing');
      audio.playPop(1.25);
    }
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (canvasPointerId !== null && e.pointerId !== canvasPointerId) return;
  updatePointerPos(e);
});

const onPointerUp = (e) => {
  if (e && e.pointerId !== undefined && canvasPointerId !== null && e.pointerId !== canvasPointerId) {
    return;
  }
  canvasPointerId = null;
  pointer.down = false;
  entities.releaseGrab();
  canvas.classList.remove('grabbing');
  if (e && e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) {
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
  }
};

canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerUp);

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

const startPour = (e) => {
  if (e) {
    e.preventDefault();
    if (fillPointerId !== null && e.pointerId !== fillPointerId) return;
    if (e.pointerId !== undefined) {
      fillPointerId = e.pointerId;
      try {
        btnFill.setPointerCapture(e.pointerId);
      } catch { /* ignore */ }
    }
  }
  audio.ensureContext();
  dismissHint();
  isPouring = true;
  pourBurstTimer = 0.45;
};
const stopPour = (e) => {
  if (e && e.type && e.type.startsWith('pointer')) {
    if (fillPointerId !== null && e.pointerId !== fillPointerId) return;
    if (e.type === 'pointerleave' && fillPointerId !== null && btnFill.hasPointerCapture?.(fillPointerId)) {
      return;
    }
    if (e.pointerId !== undefined && btnFill.hasPointerCapture?.(e.pointerId)) {
      try {
        btnFill.releasePointerCapture(e.pointerId);
      } catch { /* ignore */ }
    }
  }
  fillPointerId = null;
  isPouring = false;
};
btnFill.addEventListener('pointerdown', startPour);
btnFill.addEventListener('pointerup', stopPour);
btnFill.addEventListener('pointerleave', stopPour);
btnFill.addEventListener('pointercancel', stopPour);

btnToiletStyle.addEventListener('click', () => {
  audio.ensureContext();
  dismissHint();
  styleIndex = (styleIndex + 1) % STYLE_ORDER.length;
  const style = setToiletStyle(STYLE_ORDER[styleIndex]);
  btnToiletStyle.textContent = style.label;

  flushState.active = false;
  flushState.jetIntensity = 0;
  btnFlush.classList.remove('flushing');
  isPouring = false;
  pourBurstTimer = 0;
  pourJetIntensity = 0;
  overflowPopupShown = false;
  btnFill.classList.remove('pouring');

  fluid.fillBowlClean();

  const safeY = getRimY() + 0.15;
  for (const p of entities.poops) {
    for (const n of p.nodes) {
      if (isInOuterPorcelain(n.x, n.y) || n.y < FLOOR_Y + n.r) {
        n.y = Math.max(n.y, safeY);
        n.vx *= 0.3;
        n.vy = Math.max(0, n.vy);
      }
    }
  }
  for (const tp of entities.papers) {
    for (const n of tp.nodes) {
      if (isInOuterPorcelain(n.x, n.y) || n.y < FLOOR_Y + n.r) {
        n.y = Math.max(n.y, safeY);
        n.vx *= 0.3;
        n.vy = Math.max(0, n.vy);
      }
    }
  }

  audio.playPop(1.2);
  entities.addPopup(2.15, getRimY() + 0.22, style.label, '#1676b3', 1.25);
});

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
  entities.addPopup(2.05, getRimY() + 0.25, 'PRRRROUT !! 💨', '#7a4924', 1.3);
  entities.spawnSplashBubbles(1.9, getBowlBottomY() + 0.29, 10);
});

btnReset.addEventListener('click', () => {
  audio.ensureContext();
  flushState.active = false;
  flushState.jetIntensity = 0;
  btnFlush.classList.remove('flushing');
  isPouring = false;
  pourBurstTimer = 0;
  pourJetIntensity = 0;
  overflowPopupShown = false;
  btnFill.classList.remove('pouring');
  entities.clearAll();
  fluid.fillBowlClean();
  setToolMode('hand');
  audio.playGoldenChime();
  entities.addPopup(2.1, getRimY() + 0.19, 'TOUT PROPRE ! ✨', '#1676b3', 1.25);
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
  } else if (e.key.toLowerCase() === 'f') {
    startPour();
  } else if (e.key.toLowerCase() === 'p') {
    setToolMode(entities.plunger.active ? 'hand' : 'plunger');
  } else if (e.key.toLowerCase() === 't') {
    spawnFromButton('tp');
  } else if (e.key.toLowerCase() === 'r') {
    btnReset.click();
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
    stopPour();
  }
});

window.addEventListener('blur', stopPour);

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

  // Clog alerts & attention pulse on plunger button
  clogPill.classList.toggle('hidden', !entities.clogged);
  clogBanner.classList.toggle('hidden', !entities.clogged || entities.plunger.active);
  btnPlunger.classList.toggle('attention', entities.clogged && !entities.plunger.active);
}

// --- Spawn a welcome classic poop right away so the sandbox feels alive immediately! ---
setTimeout(() => {
  if (entities.poops.length === 0) {
    entities.spawnPoop('classic', 2.18, 2.35, null);
  }
}, 350);

// --- Main Fixed-Timestep Game Loop ---
let prevFrame = performance.now();
const FIXED_DT = 1 / 60;
let accumulator = 0;
let fpsFrames = 0;
let fpsLastTime = performance.now();

const entityCallbacks = {
  onSplash: (intensity) => audio.playSplash(intensity),
  onBounce: (speed) => audio.playBounce(speed),
  onPlunger: (isPull) => audio.playPlunger(isPull),
  onClog: () => audio.playClogAlert(),
  onUnclog: () => {
    audio.playUnclog();
    // Auto-trigger a celebratory satisfying flush right after popping the clog!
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

  // Decay pointer velocity gently when stationary
  if (now - pointer.lastTime > 45) {
    pointer.vx *= 0.82;
    pointer.vy *= 0.82;
  }

  if (accumulator >= FIXED_DT) {
    updateFlushState(FIXED_DT);
    updatePourState(FIXED_DT, now);
    const colliders = entities.buildFluidColliders(pointer);
    fluid.step(FIXED_DT, colliders, flushState.active, entities.clogged);
    entities.step(FIXED_DT, fluid, pointer, flushState.active, entityCallbacks);
    accumulator = Math.min(accumulator - FIXED_DT, FIXED_DT);
  }

  renderer.render({
    fluid,
    entities,
    pointer,
    flushState,
    pourJetIntensity,
    handlePull,
    time: now * 0.001,
  });

  updateHud(now);

  fpsFrames++;
  if (now - fpsLastTime >= 400) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastTime));
    fpsCounterEl.textContent = `${fps} FPS`;
    fpsCounterEl.style.color = fps >= 50 ? '#1676b3' : fps >= 30 ? '#e67700' : '#c92a2a';
    fpsFrames = 0;
    fpsLastTime = now;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
