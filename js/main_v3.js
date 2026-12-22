import {
  LANDSCAPE_LAYOUT,
  PORTRAIT_LAYOUT,
  getLevelsForLayout,
  MAT,
  MAT_INFO,
  TOOLS,
} from './levels_v3.js';
import { PipeTerrainV3 } from './terrain_v3.js';
import { PlumberSnakeV3 } from './snake_v3.js';
import { PipeFlipFluidV3 } from './flip_pipes_v3.js';
import { AdventureAudio } from './audio.js';
import { AdventureRendererV3 } from './renderer_v3.js';

const SAVE_KEY = 'plouf_adventure_v3';
const FIXED_DT = 1 / 60;

function isPortraitViewport() {
  return window.innerHeight > window.innerWidth && window.innerWidth <= 900;
}

let activeLayout = isPortraitViewport() ? PORTRAIT_LAYOUT : LANDSCAPE_LAYOUT;
let activeLevels = getLevelsForLayout(activeLayout);

const TOOL_LIST = Array.isArray(TOOLS) ? TOOLS : Object.values(TOOLS || {});

const $ = (sel) => document.querySelector(sel);

const dom = {
  canvas: $('#game-canvas'),
  btnLevels: $('#btn-levels'),
  levelPill: $('#level-pill'),
  flowPill: $('#flow-pill'),
  flowBarFill: $('#flow-bar-fill'),
  flowText: $('#flow-text'),
  destopPill: $('#destop-pill'),
  fpsCounter: $('#fps-counter'),
  btnSound: $('#btn-sound'),
  btnRestartLevel: $('#btn-restart-level'),
  eatCard: $('#eat-card'),
  eatLevelTitle: $('#eat-level-title'),
  eatMealName: $('#eat-meal-name'),
  eatPlate: $('#eat-plate'),
  eatBadges: $('#eat-badges'),
  btnEat: $('#btn-eat'),
  btnSkipIntro: $('#btn-skip-intro'),
  flushPrompt: $('#flush-prompt'),
  btnPhase2Flush: $('#btn-phase2-flush'),
  snakeTip: $('#snake-tip'),
  victoryModal: $('#victory-modal'),
  victoryStars: $('#victory-stars'),
  victoryStats: $('#victory-stats'),
  victoryUnlock: $('#victory-unlock'),
  btnReplay: $('#btn-replay'),
  btnNextLevel: $('#btn-next-level'),
  levelsModal: $('#levels-modal'),
  levelsGrid: $('#levels-grid'),
  btnUnlockAll: $('#btn-unlock-all'),
  btnCloseLevels: $('#btn-close-levels'),
  toolBar: $('#tool-bar'),
  btnSpray: $('#btn-spray'),
  btnSprayIcon: $('#btn-spray-icon'),
  btnSprayLabel: $('#btn-spray-label'),
  btnRetract: $('#btn-retract'),
  matLegend: $('#mat-legend'),
  btnFlush: $('#btn-flush'),
};

function setVisible(el, visible) {
  if (!el) return;
  el.classList.toggle('hidden', !visible);
  el.style.display = visible ? '' : 'none';
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function getFluidExitProgress(fl) {
  if (!fl) return 0;
  if (typeof fl.exitProgress === 'number') return fl.exitProgress;
  if (typeof fl.getExitProgress === 'function') return fl.getExitProgress();
  if (fl.exitGoal > 0) return (fl.exitFlowCount || 0) / fl.exitGoal;
  return 0;
}

function isSprayToolId(toolId) {
  return toolId === 'destop' || toolId === 'jet';
}

function loadSave() {
  const defaults = { unlockedLevel: 1, stars: {}, unlockAll: false };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      unlockedLevel: Math.max(1, Number(parsed.unlockedLevel) || 1),
      stars: parsed.stars && typeof parsed.stars === 'object' ? parsed.stars : {},
      unlockAll: Boolean(parsed.unlockAll),
    };
  } catch {
    return defaults;
  }
}

function persistSave(saveData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const terrain = new PipeTerrainV3(activeLayout);
const snake = new PlumberSnakeV3(activeLayout);
const fluid = new PipeFlipFluidV3(activeLayout);
const audio = new AdventureAudio();
const renderer = new AdventureRendererV3(dom.canvas, activeLayout);

const save = loadSave();

let currentLevelIndex = clamp(save.unlockedLevel - 1, 0, Math.max(0, activeLevels.length - 1));
let activeToolId = TOOL_LIST[0]?.id || 'brush_s';
let phase = 'eat'; // 'eat' | 'clog' | 'dig' | 'victory'
let mascotState = 'idle';
let destopLeft = 0;
let elapsedSec = 0;
let handlePull = 0;
let shake = 0;
let time = 0;
let popups = [];

// Phase 1 Eat animation state
let eatSequence = null; // { chompsDone, timer, burping }
// Phase 2 Clog animation state
let phase2Poop = null;
let phase2AutoTimer = 0;

// 2-button hose & multi-touch input states
let canvasPointerId = null;
let sprayPointerId = null;
let retractPointerId = null;
let isTouchDevice =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0);
let rightMouseHeld = false;
let retractBtnHeld = false;
let retractKeyHeld = false;
let sprayBtnHeld = false;
let sprayKeyHeld = false;
let snakeTipDismissed = false;
let sprayTipDismissed = false;

// Audio & popup throttling
let scrubAudioCooldown = 0;
let drillAudioCooldown = 0;
let acidAudioCooldown = 0;
let jetAudioCooldown = 0;
let reelAudioCooldown = 0;
let popAudioCooldown = 0;
let resistedAccum = 0;
let resistedPopupCooldown = 0;
let destopEmptyCooldown = 0;
let needsFluidSync = false;

// Rolling 400ms FPS counter
let fpsFrames = 0;
let fpsWindowStart = performance.now();

const pointer = {
  x: activeLayout.worldW * 0.5,
  y: activeLayout.worldH * 0.5,
  prevX: activeLayout.worldW * 0.5,
  prevY: activeLayout.worldH * 0.5,
  vx: 0,
  vy: 0,
  down: false,
  retract: false,
  rightDown: false,
  retractBtn: false,
  sprayActive: false,
  inside: false,
};

function syncCompositeInputs() {
  pointer.rightDown = rightMouseHeld;
  pointer.retractBtn = retractBtnHeld || retractKeyHeld;
  pointer.retract = rightMouseHeld || retractBtnHeld || retractKeyHeld;
  pointer.sprayActive = sprayBtnHeld || sprayKeyHeld;
}

function currentLevel() {
  return activeLevels[currentLevelIndex] || activeLevels[0];
}

function isToolUnlocked(tool) {
  if (!tool) return false;
  const req = tool.unlockLevel ?? 1;
  return save.unlockAll || currentLevelIndex + 1 >= req || save.unlockedLevel >= req;
}

function getTool(id) {
  return TOOL_LIST.find((t) => t.id === id) || TOOL_LIST[0];
}

function addPopup(x, y, text, color = '#1e293b', maxLife = 1.15, scale = 1) {
  popups.push({
    x: clamp(x, 60, activeLayout.worldW - 60),
    y: clamp(y, 30, activeLayout.worldH - 30),
    text,
    color,
    life: maxLife,
    maxLife,
    scale,
  });
}

function getLevelMaterials(level) {
  if (Array.isArray(level.materials) && level.materials.length > 0) {
    return level.materials;
  }
  const seen = new Set();
  if (Array.isArray(level.clogs)) {
    for (const c of level.clogs) {
      const m = c.mat ?? c.material ?? c.type;
      if (m !== undefined && MAT_INFO?.[m]) seen.add(m);
    }
  }
  if (seen.size > 0) return Array.from(seen);

  const fallback = [];
  if (MAT_INFO) {
    for (const [key, info] of Object.entries(MAT_INFO)) {
      if (info && info.diggable !== false && Number(key) !== MAT?.EMPTY && Number(key) !== MAT?.PIPE_WALL) {
        fallback.push(isNaN(Number(key)) ? key : Number(key));
      }
    }
  }
  return fallback;
}

function renderMaterialBadges(container, matKeys) {
  if (!container) return;
  container.innerHTML = '';
  for (const m of matKeys) {
    const info = MAT_INFO?.[m];
    if (!info) continue;
    const chip = document.createElement('span');
    chip.className = 'mat-badge';
    if (info.color) {
      chip.style.borderLeftWidth = '6px';
      chip.style.borderLeftColor = info.color;
    }
    chip.textContent = info.badge || info.name || info.label || String(m);
    container.appendChild(chip);
  }
}

function updateSnakeTip() {
  if (!dom.snakeTip) return;
  if (phase !== 'dig') {
    setVisible(dom.snakeTip, false);
    return;
  }

  const touchUI = isTouchDevice || activeLayout.mode === 'portrait';
  if (isSprayToolId(activeToolId)) {
    const fluidLabel = activeToolId === 'destop' ? 'Destop FLIP' : 'Jet HP';
    dom.snakeTip.textContent = touchUI
      ? `Glisse ton doigt pour guider • Maintiens Asperger pour le liquide (${fluidLabel}) !`
      : `Clic gauche déplace le tuyau • Maintiens Asperger (E) pour projeter du ${fluidLabel} • Clic droit / S rembobine !`;
    setVisible(dom.snakeTip, !sprayTipDismissed);
  } else {
    dom.snakeTip.textContent = touchUI
      ? 'Glisse ton doigt pour guider le furet • Maintiens Rembobiner pour reculer !'
      : 'Clic gauche guide le furet dans le labyrinthe • Clic droit ou S rembobine • Espace pour la chasse !';
    setVisible(dom.snakeTip, !snakeTipDismissed);
  }
}

function renderToolBar() {
  if (!dom.toolBar) return;
  dom.toolBar.innerHTML = '';
  TOOL_LIST.forEach((tool, idx) => {
    const unlocked = isToolUnlocked(tool);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tool-btn';
    btn.dataset.tool = tool.id;
    if (tool.id === activeToolId) btn.classList.add('active');
    if (!unlocked) {
      btn.classList.add('locked');
      btn.disabled = true;
    }

    const icon = tool.icon || tool.emoji || '🔧';
    const name = tool.name || tool.label || tool.id;
    const keyHint = tool.shortcut || String(idx + 1);
    const lockTag = unlocked ? '' : ' 🔒';

    btn.innerHTML = `
      <span class="btn-emoji">${icon}</span>
      <span class="btn-label">${name}${lockTag}</span>
    `;
    btn.title = unlocked
      ? `${name} (${keyHint})${tool.desc ? ' — ' + tool.desc : ''}`
      : `Débloqué au niveau ${tool.unlockLevel}`;

    btn.addEventListener('click', () => {
      audio.ensureContext();
      selectTool(tool.id);
    });
    dom.toolBar.appendChild(btn);
  });
}

function selectTool(toolId) {
  const tool = getTool(toolId);
  if (!tool || !isToolUnlocked(tool)) return;
  activeToolId = tool.id;
  audio.playPop(1.1);
  renderToolBar();
  updateSnakeTip();
  updateHUD();
}

function clearInputs() {
  canvasPointerId = null;
  sprayPointerId = null;
  retractPointerId = null;
  pointer.down = false;
  rightMouseHeld = false;
  retractBtnHeld = false;
  retractKeyHeld = false;
  sprayBtnHeld = false;
  sprayKeyHeld = false;
  syncCompositeInputs();
}

function updateSprayButton() {
  const btn = dom.btnSpray;
  if (!btn) return;

  const isDestop = activeToolId === 'destop';
  const isJet = activeToolId === 'jet';
  const isSprayTool = isDestop || isJet;
  const canSpray = phase === 'dig' && isSprayTool;
  const hasAmmo = isJet || destopLeft > 0;
  const activeSpraying = canSpray && pointer.sprayActive && hasAmmo;

  btn.classList.toggle('mode-destop', isDestop);
  btn.classList.toggle('mode-jet', isJet);
  btn.classList.toggle('disabled', !canSpray);
  btn.classList.toggle('spraying', activeSpraying);
  btn.classList.toggle('empty', isDestop && destopLeft <= 0);
  btn.disabled = !canSpray;

  if (dom.btnSprayIcon) {
    dom.btnSprayIcon.textContent = isDestop ? '🧪' : isJet ? '🔫' : '💦';
  }
  if (dom.btnSprayLabel) {
    dom.btnSprayLabel.textContent = isDestop ? 'Asperger Destop' : isJet ? 'Jet HP' : 'Asperger';
  }
}

function updateHUD() {
  const level = currentLevel();
  if (dom.levelPill && level) {
    const title = level.title || level.name || '';
    dom.levelPill.textContent = `Niv. ${level.id}/${activeLevels.length}${title ? ' · ' + title : ''}`;
  }

  const prog = clamp(getFluidExitProgress(fluid), 0, 1);
  const pct = Math.round(prog * 100);
  if (dom.flowBarFill) dom.flowBarFill.style.width = `${pct}%`;
  if (dom.flowText) dom.flowText.textContent = `Débit : ${pct}%`;

  if (dom.destopPill) {
    const destopTool = getTool('destop');
    const unlocked = isToolUnlocked(destopTool);
    const cap = level?.destopCharges || 0;
    if (!unlocked) {
      dom.destopPill.textContent = '🧪 Destop : 🔒';
    } else if (cap > 0) {
      const dPct = clamp(Math.round((destopLeft / cap) * 100), 0, 100);
      dom.destopPill.textContent = `🧪 Destop : ${dPct}%`;
    } else {
      dom.destopPill.textContent = '🧪 Destop : 0%';
    }
    dom.destopPill.classList.toggle('empty', unlocked && destopLeft <= 0);
  }

  updateSprayButton();

  const isFlushing = Boolean(fluid.drainOpen || (fluid.flushTimer && fluid.flushTimer > 0));
  if (dom.btnFlush) {
    dom.btnFlush.disabled = phase !== 'dig';
    dom.btnFlush.classList.toggle('flushing', isFlushing);
  }

  if (dom.btnRetract) {
    dom.btnRetract.disabled = phase !== 'dig';
    dom.btnRetract.classList.toggle('active', phase === 'dig' && pointer.retract);
  }
}

function loadLevel(index) {
  currentLevelIndex = clamp(index, 0, activeLevels.length - 1);
  const level = currentLevel();

  if (!isToolUnlocked(getTool(activeToolId))) {
    activeToolId = TOOL_LIST[0]?.id || 'brush_s';
  }

  terrain.loadLevel(level, false);
  if (typeof fluid.resetForLevel === 'function') {
    fluid.resetForLevel(terrain);
  } else if (typeof fluid.reset === 'function') {
    fluid.reset(terrain);
  } else {
    fluid.syncFromTerrain(terrain, false);
  }
  snake.reset();

  clearInputs();
  destopLeft = level.destopCharges ?? 0;
  elapsedSec = 0;
  handlePull = 0;
  shake = 0;
  popups = [];
  eatSequence = null;
  phase2Poop = null;
  phase2AutoTimer = 0;
  resistedAccum = 0;
  needsFluidSync = false;
  snakeTipDismissed = false;
  sprayTipDismissed = false;

  phase = 'eat';
  mascotState = 'idle';

  // Populate Phase 1 Eat Card
  if (dom.eatLevelTitle) {
    dom.eatLevelTitle.textContent = `Niveau ${level.id} — ${level.title || level.name || ''}`;
  }
  if (dom.eatMealName) {
    dom.eatMealName.textContent = level.mealName || level.meal || 'Menu Mystère';
  }
  if (dom.eatPlate) {
    dom.eatPlate.innerHTML = '';
    const rawFoods = level.mealIcons || level.mealEmojis || level.foods || level.plate || ['🍔', '🍟', '🧀'];
    const foods = Array.isArray(rawFoods) ? rawFoods : Array.from(String(rawFoods));
    foods.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eat-food-item';
      btn.style.cssText =
        'background:none;border:none;font-size:inherit;cursor:pointer;line-height:1;transition:transform 0.12s,opacity 0.2s;';
      btn.textContent = typeof item === 'object' ? item.emoji || '🍽️' : String(item);
      btn.addEventListener('click', () => {
        audio.ensureContext();
        btn.style.transform = 'scale(0.65)';
        btn.style.opacity = '0.35';
        triggerEatChompStep();
      });
      dom.eatPlate.appendChild(btn);
    });
  }
  const mats = getLevelMaterials(level);
  renderMaterialBadges(dom.eatBadges, mats);
  renderMaterialBadges(dom.matLegend, mats);

  setVisible(dom.eatCard, true);
  setVisible(dom.flushPrompt, false);
  setVisible(dom.snakeTip, false);
  setVisible(dom.victoryModal, false);
  setVisible(dom.levelsModal, false);

  renderToolBar();
  updateHUD();
}

function startEatSequence() {
  if (phase !== 'eat') return;
  audio.ensureContext();
  if (eatSequence) return;
  mascotState = 'eating';
  eatSequence = { chompsDone: 0, timer: 0.01, burping: false };
}

function triggerEatChompStep() {
  if (phase !== 'eat') return;
  const mascot = activeLayout.mascotPos;
  const popupY = activeLayout.floorY - 79;
  mascotState = 'eating';
  if (!eatSequence) {
    eatSequence = { chompsDone: 1, timer: 0.28, burping: false };
    audio.playChomp();
    addPopup(mascot.x, popupY, 'MIAM !', '#f97316', 0.7);
  } else if (!eatSequence.burping) {
    eatSequence.chompsDone += 1;
    audio.playChomp();
    addPopup(mascot.x, popupY, 'MIAM !', '#f97316', 0.7);
    if (eatSequence.chompsDone >= 3) {
      eatSequence.burping = true;
      eatSequence.timer = 0.3;
    } else {
      eatSequence.timer = 0.28;
    }
  }
}

function enterPhase2Clog() {
  phase = 'clog';
  eatSequence = null;
  mascotState = 'rushing';
  setVisible(dom.eatCard, false);
  setVisible(dom.flushPrompt, true);

  phase2Poop = {
    x: activeLayout.bowlDrain.x,
    y: activeLayout.floorY - 107,
    vy: 0,
    scale: 1,
    rot: 0,
    squish: 0,
    landed: false,
    racing: false,
  };
  phase2AutoTimer = 1.8;
  audio.playFart(1.0);
}

function triggerPhase2Flush() {
  if (phase !== 'clog' || !phase2Poop || phase2Poop.racing) return;
  audio.ensureContext();
  phase2Poop.racing = true;
  phase2Poop.vy = 260;
  handlePull = 1.0;
  mascotState = 'flushing';
  audio.playFlush();
}

function finishPhase2Solidify() {
  const level = currentLevel();
  terrain.solidifyClogs(level);
  fluid.syncFromTerrain(terrain, false);
  snake.reset();
  audio.playClogSolidify();
  shake = 1.0;
  addPopup(activeLayout.bowlDrain.x, activeLayout.floorY + 41, 'CRAC ! BOUCHÉ ! 🚨', '#ef4444', 1.5, 1.12);
  phase2Poop = null;
  setVisible(dom.flushPrompt, false);
  phase = 'dig';
  mascotState = 'idle';
  elapsedSec = 0;
  updateSnakeTip();
  updateHUD();
}

function skipIntroToDig() {
  audio.ensureContext();
  const level = currentLevel();
  eatSequence = null;
  phase2Poop = null;
  setVisible(dom.eatCard, false);
  setVisible(dom.flushPrompt, false);
  terrain.solidifyClogs(level);
  fluid.syncFromTerrain(terrain, false);
  snake.reset();
  phase = 'dig';
  mascotState = 'idle';
  elapsedSec = 0;
  updateSnakeTip();
  addPopup(activeLayout.bowlDrain.x, activeLayout.floorY + 41, 'AU BOULOT ! 🔧', '#38bdf8', 1.1);
  updateHUD();
}

function triggerTestFlush() {
  if (phase !== 'dig') return;
  audio.ensureContext();
  handlePull = 1.0;
  mascotState = 'flushing';
  audio.playFlush();
  if (typeof fluid.triggerFlush === 'function') {
    fluid.triggerFlush();
  }
  const drainOpen = fluid.drainOpen !== undefined ? Boolean(fluid.drainOpen) : true;
  fluid.syncFromTerrain(terrain, drainOpen);
  addPopup(activeLayout.bowlDrain.x, activeLayout.floorY - 83, 'PLOUF ! 🌊', '#38bdf8', 0.9);
}

function enterVictory() {
  if (phase === 'victory') return;
  phase = 'victory';
  mascotState = 'cheering';
  clearInputs();
  setVisible(dom.snakeTip, false);

  const level = currentLevel();
  const par = level.parTimeSec || 60;
  const destopCap = level.destopCharges || 0;

  let stars = 1;
  if (elapsedSec <= par * 1.5) stars = 2;
  if (elapsedSec <= par && (destopCap === 0 || destopLeft >= destopCap * 0.2)) stars = 3;

  const prevStars = save.stars[level.id] || 0;
  save.stars[level.id] = Math.max(prevStars, stars);
  const nextLevelId = Math.min(activeLevels.length, level.id + 1);
  const prevUnlocked = save.unlockedLevel;
  save.unlockedLevel = Math.max(save.unlockedLevel, nextLevelId);
  persistSave(save);

  audio.playVictoryFanfare();

  if (dom.victoryStars) {
    dom.victoryStars.textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  }
  if (dom.victoryStats) {
    const clearedPct = Math.round(terrain.getClearedPercent ? terrain.getClearedPercent() : 100);
    dom.victoryStats.innerHTML = `
      <div>⏱️ Temps : <strong>${elapsedSec.toFixed(1)}s</strong> (Par : ${par}s)</div>
      <div>🧹 Bouchon nettoyé : <strong>${clearedPct}%</strong></div>
      ${destopCap > 0 ? `<div>🧪 Destop restant : <strong>${Math.ceil(destopLeft)}/${destopCap}</strong></div>` : ''}
    `;
  }

  const unlockedTool = TOOL_LIST.find(
    (t) => t.unlockLevel === level.id + 1 && prevUnlocked < t.unlockLevel && !save.unlockAll
  );
  if (dom.victoryUnlock) {
    if (unlockedTool) {
      dom.victoryUnlock.textContent = `🎉 Nouvel outil débloqué : ${unlockedTool.icon || '🔧'} ${unlockedTool.name || unlockedTool.id} !`;
      setVisible(dom.victoryUnlock, true);
      audio.playUnlock();
    } else {
      setVisible(dom.victoryUnlock, false);
    }
  }

  if (dom.btnNextLevel) {
    const hasNext = currentLevelIndex < activeLevels.length - 1;
    setVisible(dom.btnNextLevel, hasNext);
  }

  setVisible(dom.victoryModal, true);
  updateHUD();
}

function renderLevelsModal() {
  if (!dom.levelsGrid) return;
  dom.levelsGrid.innerHTML = '';

  activeLevels.forEach((lvl, idx) => {
    const unlocked = save.unlockAll || lvl.id <= save.unlockedLevel;
    const stars = save.stars[lvl.id] || 0;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'level-tile';
    if (!unlocked) {
      card.classList.add('locked');
      card.disabled = true;
    } else if (stars > 0) {
      card.classList.add('completed');
    }
    if (idx === currentLevelIndex) {
      card.classList.add('current');
    }

    const emojis = lvl.mealIcons || lvl.mealEmojis || lvl.foods || ['🚽'];
    const icon = Array.isArray(emojis) ? (emojis[0]?.emoji || emojis[0] || '🚽') : '🚽';

    card.innerHTML = `
      <div class="level-tile-num">${unlocked ? `${icon} Niv. ${lvl.id}` : `🔒 Niv. ${lvl.id}`}</div>
      <div class="level-tile-title">${lvl.title || lvl.name || `Labyrinthe ${lvl.id}`}</div>
      <div class="level-tile-stars">${'⭐'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    `;

    card.addEventListener('click', () => {
      if (!unlocked) return;
      audio.ensureContext();
      audio.playPop(1.0);
      loadLevel(idx);
    });
    dom.levelsGrid.appendChild(card);
  });

  if (dom.btnUnlockAll) {
    dom.btnUnlockAll.textContent = save.unlockAll ? '🔓 Mode Libre : ON' : '🔓 Mode Libre (Tout débloquer)';
  }
}

function getSnakeHeadPos() {
  if (typeof snake.headX === 'number' && typeof snake.headY === 'number') {
    return { x: snake.headX, y: snake.headY };
  }
  if (typeof snake.getHead === 'function') {
    const h = snake.getHead();
    if (h) return h;
  }
  const last = snake.nodes?.[snake.nodes.length - 1];
  return last || { x: pointer.x, y: pointer.y };
}

function onTerrainEvent(ev, argX, argY) {
  if (!ev) return;
  const type = typeof ev === 'string' ? ev : ev.type;
  const head = getSnakeHeadPos();
  const ex = typeof ev === 'object' && ev.x !== undefined ? ev.x : (argX ?? head.x);
  const ey = typeof ev === 'object' && ev.y !== undefined ? ev.y : (argY ?? head.y);

  if (type === 'explode' || type === 'boom' || type === 'gas_explode') {
    audio.playExplode();
    shake = Math.max(shake, 0.95);
    addPopup(ex, ey, 'BOOM ! 💥', '#f97316', 1.15, 1.15);
    needsFluidSync = true;
  } else if (type === 'fizz' || type === 'dissolve' || type === 'acid' || type === 'acid_dissolve') {
    if (acidAudioCooldown <= 0) {
      audio.playAcidFizz();
      acidAudioCooldown = 0.14;
    }
    if (popAudioCooldown <= 0) {
      audio.playPop(1.25);
      popAudioCooldown = 0.09;
    }
    needsFluidSync = true;
  } else if (type === 'dig' || type === 'crumb' || type === 'pop') {
    needsFluidSync = true;
  } else if (type === 'scrub') {
    if (scrubAudioCooldown <= 0) {
      audio.playScrub(false);
      scrubAudioCooldown = 0.11;
    }
  } else if (type === 'resisted') {
    if (scrubAudioCooldown <= 0) {
      audio.playScrub(true);
      scrubAudioCooldown = 0.11;
    }
  } else if (type === 'drill') {
    if (drillAudioCooldown <= 0) {
      audio.playDrill();
      drillAudioCooldown = 0.09;
    }
  } else if (type === 'jet') {
    if (jetAudioCooldown <= 0) {
      audio.playJet();
      jetAudioCooldown = 0.09;
    }
  } else if (type === 'reel') {
    if (reelAudioCooldown <= 0) {
      audio.playReel?.();
      reelAudioCooldown = 0.11;
    }
  } else if (type === 'destop_empty') {
    if (destopEmptyCooldown <= 0) {
      addPopup(ex, ey - 20, 'PLUS DE DESTOP ! 🧪', '#10b981', 1.1);
      destopEmptyCooldown = 1.4;
    }
  }
}

function stepTerrainEffects(dt) {
  if (typeof terrain.stepParticles === 'function') {
    terrain.stepParticles(dt, onTerrainEvent);
  } else if (typeof terrain.stepEffects === 'function') {
    terrain.stepEffects(dt, onTerrainEvent);
  } else if (typeof terrain.stepChemicalsAndCrumbs === 'function') {
    const chemRes = terrain.stepChemicalsAndCrumbs(dt, onTerrainEvent);
    if (chemRes && (chemRes.dissolved > 0 || chemRes.dugCount > 0 || chemRes === true)) {
      needsFluidSync = true;
    }
  } else if (typeof terrain.step === 'function') {
    terrain.step(dt, onTerrainEvent);
  }
}

function stepFixed(dt) {
  time += dt;
  handlePull = Math.max(0, handlePull - dt * 2.8);
  shake = Math.max(0, shake - dt * 2.6);

  scrubAudioCooldown = Math.max(0, scrubAudioCooldown - dt);
  drillAudioCooldown = Math.max(0, drillAudioCooldown - dt);
  acidAudioCooldown = Math.max(0, acidAudioCooldown - dt);
  jetAudioCooldown = Math.max(0, jetAudioCooldown - dt);
  reelAudioCooldown = Math.max(0, reelAudioCooldown - dt);
  popAudioCooldown = Math.max(0, popAudioCooldown - dt);
  resistedPopupCooldown = Math.max(0, resistedPopupCooldown - dt);
  destopEmptyCooldown = Math.max(0, destopEmptyCooldown - dt);

  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.y -= 28 * dt;
    p.life -= dt;
    if (p.life <= 0) popups.splice(i, 1);
  }

  // Phase 1: Eat animation
  if (phase === 'eat' && eatSequence) {
    eatSequence.timer -= dt;
    if (eatSequence.timer <= 0) {
      if (!eatSequence.burping) {
        eatSequence.chompsDone += 1;
        audio.playChomp();
        addPopup(activeLayout.mascotPos.x, activeLayout.floorY - 79, 'MIAM !', '#f97316', 0.65);
        if (eatSequence.chompsDone >= 3) {
          eatSequence.burping = true;
          eatSequence.timer = 0.34;
        } else {
          eatSequence.timer = 0.26;
        }
      } else {
        audio.playBurp();
        addPopup(activeLayout.mascotPos.x, activeLayout.floorY - 87, 'BURP ! 😋', '#eab308', 0.95);
        enterPhase2Clog();
      }
    }
  }

  // Phase 2: Clog animation
  if (phase === 'clog' && phase2Poop) {
    const landY = activeLayout.floorY - 39;
    const vanishY = activeLayout.floorY + 45;
    if (!phase2Poop.racing) {
      if (!phase2Poop.landed) {
        phase2Poop.vy += 680 * dt;
        phase2Poop.y += phase2Poop.vy * dt;
        if (phase2Poop.y >= landY) {
          phase2Poop.y = landY;
          phase2Poop.vy = 0;
          phase2Poop.landed = true;
          phase2Poop.squish = 1.0;
          audio.playPlouf(0.85);
          addPopup(activeLayout.bowlDrain.x, activeLayout.floorY - 73, 'PLOUF ! 💩', '#a16207', 0.9);
        }
      } else {
        phase2Poop.squish = Math.max(0, phase2Poop.squish - dt * 4);
      }

      phase2AutoTimer -= dt;
      if (phase2AutoTimer <= 0) {
        triggerPhase2Flush();
      }
    } else {
      phase2Poop.vy += 850 * dt;
      phase2Poop.y += phase2Poop.vy * dt;
      phase2Poop.scale = Math.max(0.55, phase2Poop.scale - dt * 1.1);
      phase2Poop.rot += dt * 7;
      if (phase2Poop.y >= vanishY) {
        finishPhase2Solidify();
      }
    }
  }

  // Phase 3: Labyrinth Hose / Snake Control & Unified FLIP Physics
  if (phase === 'dig') {
    elapsedSec += dt;
    syncCompositeInputs();

    const prevNodesLen = snake.nodes ? snake.nodes.length : 0;
    const prevRemaining = terrain.remainingClogCells;
    const destopState = { left: destopLeft };

    const snakeRes =
      snake.update(dt, pointer, activeToolId, terrain, fluid, destopState, onTerrainEvent) || {};

    if (typeof destopState.left === 'number') {
      destopLeft = Math.max(0, destopState.left);
    }

    if (snakeRes.didDig || terrain.remainingClogCells !== prevRemaining) {
      needsFluidSync = true;
    }

    const newNodesLen = snake.nodes ? snake.nodes.length : 0;
    if (newNodesLen !== prevNodesLen && reelAudioCooldown <= 0) {
      audio.playReel?.();
      reelAudioCooldown = 0.11;
    }

    const head = {
      x: snakeRes.headX ?? getSnakeHeadPos().x,
      y: snakeRes.headY ?? getSnakeHeadPos().y,
    };

    const activelySpraying = Boolean(snakeRes.didSpray || snakeRes.spraying || snake.isSpraying);

    if (snakeRes.didDig) {
      if (!snakeTipDismissed) {
        snakeTipDismissed = true;
        updateSnakeTip();
      }
      if (activeToolId === 'drill') {
        if (drillAudioCooldown <= 0) {
          audio.playDrill();
          drillAudioCooldown = 0.09;
        }
      } else if (activeToolId === 'brush_s' || activeToolId === 'brush_l') {
        if (scrubAudioCooldown <= 0) {
          audio.playScrub(Boolean(snake.resisted));
          scrubAudioCooldown = 0.11;
        }
      }
    }

    if (activelySpraying) {
      if (!sprayTipDismissed) {
        sprayTipDismissed = true;
        updateSnakeTip();
      }
      if (activeToolId === 'destop' && destopLeft > 0) {
        if (acidAudioCooldown <= 0) {
          audio.playAcidFizz();
          acidAudioCooldown = 0.14;
        }
      } else if (activeToolId === 'jet') {
        if (jetAudioCooldown <= 0) {
          audio.playJet();
          jetAudioCooldown = 0.09;
        }
      }
    }

    if (snake.resisted) {
      if (scrubAudioCooldown <= 0) {
        audio.playScrub(true);
        scrubAudioCooldown = 0.11;
      }
      resistedAccum += dt;
      if (resistedAccum >= 0.4 && resistedPopupCooldown <= 0) {
        addPopup(head.x, head.y - 24, 'TROP DUR ! 🪨 Utilise Foreuse ou Destop !', '#f59e0b', 1.35);
        resistedPopupCooldown = 1.6;
        resistedAccum = 0;
      }
    } else {
      resistedAccum = Math.max(0, resistedAccum - dt * 2);
    }

    if (activeToolId === 'destop' && pointer.sprayActive && destopLeft <= 0 && destopEmptyCooldown <= 0) {
      addPopup(head.x, head.y - 20, 'PLUS DE DESTOP ! 🧪', '#10b981', 1.1);
      destopEmptyCooldown = 1.4;
    }

    if (!snakeTipDismissed && needsFluidSync && !isSprayToolId(activeToolId)) {
      snakeTipDismissed = true;
      updateSnakeTip();
    }

    // Step fizz sparks & crumbs
    stepTerrainEffects(dt);

    if (needsFluidSync) {
      fluid.syncFromTerrain(terrain, Boolean(fluid.drainOpen));
      needsFluidSync = false;
    }

    // Step unified FLIP fluid physics & re-sync if Destop dissolved terrain or drainOpen changed
    const prevDrainOpen = Boolean(fluid.drainOpen);
    const stepRes = fluid.step(dt, terrain, prevDrainOpen, onTerrainEvent);
    const nextDrainOpen = Boolean(fluid.drainOpen);

    if (stepRes === true || stepRes?.terrainChanged === true || nextDrainOpen !== prevDrainOpen) {
      fluid.syncFromTerrain(terrain, nextDrainOpen);
    }
    if (!nextDrainOpen && mascotState === 'flushing') {
      mascotState = 'idle';
    }

    if (getFluidExitProgress(fluid) >= 1.0) {
      enterVictory();
    }
  } else if (phase === 'victory') {
    stepTerrainEffects(dt);
    const stepRes = fluid.step(dt, terrain, true, onTerrainEvent);
    if (stepRes === true || stepRes?.terrainChanged === true) {
      fluid.syncFromTerrain(terrain, true);
    }
  }

  pointer.vx *= 0.6;
  pointer.vy *= 0.6;
}

function gameLoop(now) {
  fpsFrames += 1;
  if (now - fpsWindowStart >= 400) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
    if (dom.fpsCounter) {
      dom.fpsCounter.textContent = `${fps} FPS`;
    }
    fpsFrames = 0;
    fpsWindowStart = now;
  }

  stepFixed(FIXED_DT);
  updateHUD();

  renderer.render({
    level: currentLevel(),
    terrain,
    fluid,
    snake,
    phase,
    activeTool: activeToolId,
    pointer,
    mascotState,
    phase2Poop,
    flushActive: Boolean(fluid.drainOpen || (fluid.flushTimer && fluid.flushTimer > 0)),
    sprayActive: pointer.sprayActive,
    destopLeft,
    handlePull,
    shake,
    popups,
    time,
  });

  requestAnimationFrame(gameLoop);
}

// --- Input & Multi-Touch Event Wiring ---

function updatePointerCoords(e) {
  const w = renderer.screenToWorld(e.clientX, e.clientY);
  pointer.prevX = pointer.x;
  pointer.prevY = pointer.y;
  pointer.x = clamp(w.x, 0, activeLayout.worldW);
  pointer.y = clamp(w.y, 0, activeLayout.worldH);
  pointer.vx = (pointer.x - pointer.prevX) / FIXED_DT;
  pointer.vy = (pointer.y - pointer.prevY) / FIXED_DT;
}

if (dom.canvas) {
  dom.canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  dom.canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && canvasPointerId !== null && canvasPointerId !== e.pointerId) {
      return;
    }

    audio.ensureContext();
    if (e.pointerType === 'touch') {
      isTouchDevice = true;
    }

    pointer.inside = true;
    updatePointerCoords(e);

    if (e.button === 2) {
      rightMouseHeld = true;
      syncCompositeInputs();
    } else {
      const hp = activeLayout.handlePos || { x: 114, y: 112, r: 18 };
      const hitR = e.pointerType === 'touch' ? Math.max(hp.r || 18, 28) : (hp.r || 18);
      const distToHandle = Math.hypot(pointer.x - hp.x, pointer.y - hp.y);
      if (distToHandle <= hitR) {
        if (phase === 'clog') {
          triggerPhase2Flush();
        } else if (phase === 'dig') {
          triggerTestFlush();
        }
        return;
      }
      canvasPointerId = e.pointerId;
      pointer.down = true;
    }

    if (dom.canvas.setPointerCapture) {
      try {
        dom.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event errors
      }
    }
  });

  dom.canvas.addEventListener('pointermove', (e) => {
    if (canvasPointerId !== null && e.pointerId !== canvasPointerId) return;
    if (e.pointerType === 'touch' && canvasPointerId === null) return;
    pointer.inside = true;
    updatePointerCoords(e);
  });

  dom.canvas.addEventListener('pointerleave', (e) => {
    if (canvasPointerId === null || e.pointerId === canvasPointerId) {
      if (!pointer.down) {
        pointer.inside = false;
      }
    }
  });
}

window.addEventListener('pointerup', (e) => {
  if (e.button === 2) {
    rightMouseHeld = false;
  }
  if (e.pointerId === canvasPointerId) {
    canvasPointerId = null;
    pointer.down = false;
    if (e.pointerType === 'touch') {
      pointer.inside = false;
    }
  } else if (e.pointerType === 'mouse' && e.button === 0) {
    pointer.down = false;
  }
  if (e.pointerId === sprayPointerId) {
    sprayPointerId = null;
    sprayBtnHeld = false;
  }
  if (e.pointerId === retractPointerId) {
    retractPointerId = null;
    retractBtnHeld = false;
  }
  if (e.pointerType === 'mouse' && !e.buttons) {
    pointer.down = false;
    rightMouseHeld = false;
  }
  syncCompositeInputs();
});

window.addEventListener('pointercancel', (e) => {
  if (e.pointerId === canvasPointerId || canvasPointerId === null) {
    canvasPointerId = null;
    pointer.down = false;
    if (e.pointerType === 'touch') {
      pointer.inside = false;
    }
  }
  if (e.pointerId === sprayPointerId) {
    sprayPointerId = null;
    sprayBtnHeld = false;
  }
  if (e.pointerId === retractPointerId) {
    retractPointerId = null;
    retractBtnHeld = false;
  }
  rightMouseHeld = false;
  syncCompositeInputs();
});

window.addEventListener('blur', () => {
  clearInputs();
});

if (dom.btnRetract) {
  const startRetractBtn = (e) => {
    e.preventDefault();
    audio.ensureContext();
    if (e.pointerType === 'touch') isTouchDevice = true;
    if (retractPointerId !== null && retractPointerId !== e.pointerId) return;
    retractPointerId = e.pointerId;
    if (dom.btnRetract.setPointerCapture) {
      try {
        dom.btnRetract.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event errors
      }
    }
    retractBtnHeld = true;
    syncCompositeInputs();
  };
  const stopRetractBtn = (e) => {
    if (e && e.cancelable) e.preventDefault();
    if (e && retractPointerId !== null && e.pointerId !== retractPointerId) return;
    retractPointerId = null;
    retractBtnHeld = false;
    syncCompositeInputs();
  };
  dom.btnRetract.addEventListener('pointerdown', startRetractBtn);
  dom.btnRetract.addEventListener('pointerup', stopRetractBtn);
  dom.btnRetract.addEventListener('pointercancel', stopRetractBtn);
  dom.btnRetract.addEventListener('lostpointercapture', stopRetractBtn);
}

if (dom.btnSpray) {
  const startSprayBtn = (e) => {
    e.preventDefault();
    audio.ensureContext();
    if (e.pointerType === 'touch') isTouchDevice = true;
    if (sprayPointerId !== null && sprayPointerId !== e.pointerId) return;
    sprayPointerId = e.pointerId;
    if (dom.btnSpray.setPointerCapture) {
      try {
        dom.btnSpray.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event errors
      }
    }
    sprayBtnHeld = true;
    syncCompositeInputs();
  };
  const stopSprayBtn = (e) => {
    if (e && e.cancelable) e.preventDefault();
    if (e && sprayPointerId !== null && e.pointerId !== sprayPointerId) return;
    sprayPointerId = null;
    sprayBtnHeld = false;
    syncCompositeInputs();
  };
  dom.btnSpray.addEventListener('pointerdown', startSprayBtn);
  dom.btnSpray.addEventListener('pointerup', stopSprayBtn);
  dom.btnSpray.addEventListener('pointercancel', stopSprayBtn);
  dom.btnSpray.addEventListener('lostpointercapture', stopSprayBtn);
}

function handleViewportChange() {
  const nextLayout = isPortraitViewport() ? PORTRAIT_LAYOUT : LANDSCAPE_LAYOUT;
  if (nextLayout.mode !== activeLayout.mode) {
    activeLayout = nextLayout;
    activeLevels = getLevelsForLayout(activeLayout);
    terrain.setLayout(activeLayout);
    fluid.setLayout(activeLayout);
    snake.setLayout(activeLayout);
    renderer.setLayout(activeLayout);
    loadLevel(currentLevelIndex);
  } else {
    renderer.resize();
  }
}

window.addEventListener('resize', handleViewportChange);
window.addEventListener('orientationchange', handleViewportChange);

dom.btnEat?.addEventListener('click', startEatSequence);
dom.btnSkipIntro?.addEventListener('click', skipIntroToDig);
dom.btnPhase2Flush?.addEventListener('click', triggerPhase2Flush);
dom.btnFlush?.addEventListener('click', triggerTestFlush);

dom.btnRestartLevel?.addEventListener('click', () => {
  audio.ensureContext();
  loadLevel(currentLevelIndex);
});

dom.btnReplay?.addEventListener('click', () => {
  audio.ensureContext();
  loadLevel(currentLevelIndex);
});

dom.btnNextLevel?.addEventListener('click', () => {
  audio.ensureContext();
  if (currentLevelIndex < activeLevels.length - 1) {
    loadLevel(currentLevelIndex + 1);
  }
});

dom.btnLevels?.addEventListener('click', () => {
  audio.ensureContext();
  clearInputs();
  renderLevelsModal();
  setVisible(dom.levelsModal, true);
});

dom.btnCloseLevels?.addEventListener('click', () => {
  setVisible(dom.levelsModal, false);
});

dom.btnUnlockAll?.addEventListener('click', () => {
  audio.ensureContext();
  save.unlockAll = !save.unlockAll;
  persistSave(save);
  audio.playUnlock();
  renderLevelsModal();
  renderToolBar();
  updateHUD();
});

dom.btnSound?.addEventListener('click', () => {
  audio.ensureContext();
  const muted = audio.toggleMute();
  dom.btnSound.textContent = muted ? '🔇' : '🔊';
  dom.btnSound.classList.toggle('muted', muted);
});

window.addEventListener('keydown', (e) => {
  if (e.code >= 'Digit1' && e.code <= 'Digit5') {
    const idx = Number(e.code.slice(5)) - 1;
    const tool = TOOL_LIST[idx];
    if (tool && isToolUnlocked(tool)) {
      audio.ensureContext();
      selectTool(tool.id);
    }
  } else if (e.code === 'KeyE' || e.key === 'Shift') {
    audio.ensureContext();
    sprayKeyHeld = true;
    syncCompositeInputs();
  } else if (e.code === 'KeyS' || e.code === 'Backspace') {
    if (e.code === 'Backspace') e.preventDefault();
    audio.ensureContext();
    retractKeyHeld = true;
    syncCompositeInputs();
  } else if (e.code === 'Space') {
    e.preventDefault();
    audio.ensureContext();
    if (phase === 'clog') {
      triggerPhase2Flush();
    } else if (phase === 'dig') {
      triggerTestFlush();
    }
  } else if (e.code === 'KeyR') {
    audio.ensureContext();
    loadLevel(currentLevelIndex);
  } else if (e.code === 'Escape') {
    setVisible(dom.levelsModal, false);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyE' || e.key === 'Shift') {
    sprayKeyHeld = false;
    syncCompositeInputs();
  } else if (e.code === 'KeyS' || e.code === 'Backspace') {
    retractKeyHeld = false;
    syncCompositeInputs();
  }
});

// Boot
loadLevel(currentLevelIndex);
requestAnimationFrame(gameLoop);
