import { WORLD_W, WORLD_H, MAT, MAT_INFO, TOOLS, LEVELS } from './levels.js';
import { PipeTerrain } from './terrain.js';
import { PipeFlipFluid } from './flip_pipes.js';
import { AdventureAudio } from './audio.js';
import { AdventureRenderer } from './renderer_adventure.js';

const SAVE_KEY = 'plouf_adventure_v1';
const FIXED_DT = 1 / 60;
const HANDLE_X = 114;
const HANDLE_Y = 112;
const HANDLE_R = 18;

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

function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const terrain = new PipeTerrain();
const fluid = new PipeFlipFluid();
const audio = new AdventureAudio();
const renderer = new AdventureRenderer(dom.canvas);

const save = loadSave();

let currentLevelIndex = clamp(save.unlockedLevel - 1, 0, Math.max(0, LEVELS.length - 1));
let activeToolId = TOOL_LIST[0]?.id || 'brush_s';
let phase = 'eat'; // 'eat' | 'clog' | 'dig' | 'victory'
let mascotState = 'idle';
let destopLeft = 0;
let elapsedSec = 0;
let flushTimer = 0;
let flushPourAccum = 0;
let handlePull = 0;
let shake = 0;
let time = 0;
let popups = [];

// Phase 1 Eat animation state
let eatSequence = null; // { chompsDone, timer, burping }
// Phase 2 Clog animation state
let phase2Poop = null;
let phase2AutoTimer = 0;

// Tool feedback throttling
let scrubAudioCooldown = 0;
let drillAudioCooldown = 0;
let acidAudioCooldown = 0;
let jetAudioCooldown = 0;
let popAudioCooldown = 0;
let resistedAccum = 0;
let resistedPopupCooldown = 0;
let destopEmptyCooldown = 0;
let chemSyncAccum = 0;

// Rolling 400ms FPS counter
let fpsFrames = 0;
let fpsWindowStart = performance.now();

const pointer = {
  x: 400,
  y: 300,
  prevX: 400,
  prevY: 300,
  vx: 0,
  vy: 0,
  down: false,
  inside: false,
};

function currentLevel() {
  return LEVELS[currentLevelIndex] || LEVELS[0];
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
    x: clamp(x, 60, WORLD_W - 60),
    y: clamp(y, 30, WORLD_H - 30),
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
      if (info && (info.diggable !== false) && Number(key) !== MAT?.EMPTY && Number(key) !== MAT?.PIPE_WALL) {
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
    const lockTag = unlocked ? '' : ` 🔒`;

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
}

function updateHUD() {
  const level = currentLevel();
  if (dom.levelPill && level) {
    const title = level.title || level.name || '';
    dom.levelPill.textContent = `Niv. ${level.id}/${LEVELS.length}${title ? ' · ' + title : ''}`;
  }

  const prog = clamp(fluid.getExitProgress(), 0, 1);
  const pct = Math.round(prog * 100);
  if (dom.flowBarFill) dom.flowBarFill.style.width = `${pct}%`;
  if (dom.flowText) dom.flowText.textContent = `Débit : ${pct}%`;

  if (dom.destopPill) {
    const destopTool = getTool('destop');
    const unlocked = isToolUnlocked(destopTool);
    const cap = currentLevel()?.destopCharges || 0;
    if (!unlocked) {
      dom.destopPill.textContent = '🧪 Destop : 🔒';
    } else if (cap > 0) {
      const dPct = Math.round((destopLeft / cap) * 100);
      dom.destopPill.textContent = `🧪 Destop : ${dPct}%`;
    } else {
      dom.destopPill.textContent = '🧪 Destop : 0%';
    }
    dom.destopPill.classList.toggle('empty', unlocked && destopLeft <= 0);
  }

  if (dom.btnFlush) {
    dom.btnFlush.disabled = phase !== 'dig';
    dom.btnFlush.classList.toggle('flushing', flushTimer > 0);
  }
}

function loadLevel(index) {
  currentLevelIndex = clamp(index, 0, LEVELS.length - 1);
  const level = currentLevel();

  // Ensure active tool is unlocked on this level
  if (!isToolUnlocked(getTool(activeToolId))) {
    activeToolId = TOOL_LIST[0]?.id || 'brush_s';
  }

  terrain.loadLevel(level, false);
  fluid.resetForLevel(terrain);

  destopLeft = level.destopCharges ?? 0;
  elapsedSec = 0;
  flushTimer = 0;
  flushPourAccum = 0;
  handlePull = 0;
  shake = 0;
  popups = [];
  eatSequence = null;
  phase2Poop = null;
  phase2AutoTimer = 0;
  resistedAccum = 0;
  chemSyncAccum = 0;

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
      btn.style.cssText = 'background:none;border:none;font-size:inherit;cursor:pointer;line-height:1;transition:transform 0.12s,opacity 0.2s;';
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
  mascotState = 'eating';
  if (!eatSequence) {
    eatSequence = { chompsDone: 1, timer: 0.28, burping: false };
    audio.playChomp();
    addPopup(278, 86, 'MIAM !', '#f97316', 0.7);
  } else if (!eatSequence.burping) {
    eatSequence.chompsDone += 1;
    audio.playChomp();
    addPopup(278, 86, 'MIAM !', '#f97316', 0.7);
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
    x: 172,
    y: 58,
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
  audio.playClogSolidify();
  shake = 1.0;
  addPopup(172, 206, 'CRAC ! BOUCHÉ ! 🚨', '#ef4444', 1.5, 1.12);
  phase2Poop = null;
  setVisible(dom.flushPrompt, false);
  phase = 'dig';
  mascotState = 'idle';
  elapsedSec = 0;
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
  phase = 'dig';
  mascotState = 'idle';
  elapsedSec = 0;
  addPopup(172, 206, 'AU BOULOT ! 🔧', '#38bdf8', 1.1);
  updateHUD();
}

function triggerTestFlush() {
  if (phase !== 'dig') return;
  audio.ensureContext();
  flushTimer = 3.6;
  flushPourAccum = 0;
  handlePull = 1.0;
  mascotState = 'flushing';
  audio.playFlush();
  fluid.syncFromTerrain(terrain, true);
  fluid.injectFlushWater(18);
  addPopup(172, 82, 'PLOUF ! 🌊', '#38bdf8', 0.9);
}

function enterVictory() {
  if (phase === 'victory') return;
  phase = 'victory';
  mascotState = 'cheering';
  flushTimer = 0;
  pointer.down = false;

  const level = currentLevel();
  const par = level.parTimeSec || 60;
  const destopCap = level.destopCharges || 0;

  let stars = 1;
  if (elapsedSec <= par * 1.5) stars = 2;
  if (elapsedSec <= par && (destopCap === 0 || destopLeft >= destopCap * 0.2)) stars = 3;

  const prevStars = save.stars[level.id] || 0;
  save.stars[level.id] = Math.max(prevStars, stars);
  const nextLevelId = Math.min(LEVELS.length, level.id + 1);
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

  // Check if clearing this level newly unlocks a tool for next level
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
    const hasNext = currentLevelIndex < LEVELS.length - 1;
    setVisible(dom.btnNextLevel, hasNext);
  }

  setVisible(dom.victoryModal, true);
  updateHUD();
}

function renderLevelsModal() {
  if (!dom.levelsGrid) return;
  dom.levelsGrid.innerHTML = '';

  LEVELS.forEach((lvl, idx) => {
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
      <div class="level-tile-title">${lvl.title || lvl.name || `Canalisation ${lvl.id}`}</div>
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
    dom.btnUnlockAll.textContent = save.unlockAll ? '🔓 Mode Sandbox : ON' : '🔓 Tout débloquer';
  }
}

let needsFluidSync = false;

function onTerrainEvent(ev, argX, argY) {
  if (!ev) return;
  const type = typeof ev === 'string' ? ev : ev.type;
  const ex = typeof ev === 'object' && ev.x !== undefined ? ev.x : (argX ?? pointer.x);
  const ey = typeof ev === 'object' && ev.y !== undefined ? ev.y : (argY ?? pointer.y);

  if (type === 'explode' || type === 'boom' || type === 'gas_explode') {
    audio.playExplode();
    shake = Math.max(shake, 0.95);
    addPopup(ex, ey, 'BOOM ! 💥', '#f97316', 1.15, 1.15);
    needsFluidSync = true;
  } else if (type === 'fizz' || type === 'dissolve' || type === 'acid' || type === 'acid_dissolve') {
    if (popAudioCooldown <= 0) {
      audio.playPop(1.25);
      popAudioCooldown = 0.09;
    }
    needsFluidSync = true;
  } else if (type === 'dig' || type === 'crumb' || type === 'pop') {
    needsFluidSync = true;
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
  popAudioCooldown = Math.max(0, popAudioCooldown - dt);
  resistedPopupCooldown = Math.max(0, resistedPopupCooldown - dt);
  destopEmptyCooldown = Math.max(0, destopEmptyCooldown - dt);

  // Update floating comic popups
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
        addPopup(278, 86, 'MIAM !', '#f97316', 0.65);
        if (eatSequence.chompsDone >= 3) {
          eatSequence.burping = true;
          eatSequence.timer = 0.34;
        } else {
          eatSequence.timer = 0.26;
        }
      } else {
        audio.playBurp();
        addPopup(278, 78, 'BURP ! 😋', '#eab308', 0.95);
        enterPhase2Clog();
      }
    }
  }

  // Phase 2: Clog animation
  if (phase === 'clog' && phase2Poop) {
    if (!phase2Poop.racing) {
      if (!phase2Poop.landed) {
        phase2Poop.vy += 680 * dt;
        phase2Poop.y += phase2Poop.vy * dt;
        if (phase2Poop.y >= 126) {
          phase2Poop.y = 126;
          phase2Poop.vy = 0;
          phase2Poop.landed = true;
          phase2Poop.squish = 1.0;
          audio.playPlouf(0.85);
          addPopup(172, 92, 'PLOUF ! 💩', '#a16207', 0.9);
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
      if (phase2Poop.y >= 210) {
        finishPhase2Solidify();
      }
    }
  }

  // Phase 3: Dig & FLIP Physics
  if (phase === 'dig') {
    elapsedSec += dt;

    // Test Flush handling
    const drainOpen = flushTimer > 0;
    if (flushTimer > 0) {
      flushTimer = Math.max(0, flushTimer - dt);
      if (flushTimer > 1.4) {
        flushPourAccum += dt;
        if (flushPourAccum >= 0.1) {
          flushPourAccum = 0;
          if ((fluid.numParticles || 0) < 2000) {
            fluid.injectFlushWater(18);
          }
        }
      }
      if (flushTimer <= 0) {
        mascotState = 'idle';
        fluid.syncFromTerrain(terrain, false);
        // Gently top up resting bowl water so toilet always looks ready for another flush
        let bowlCount = 0;
        for (let i = 0; i < fluid.numParticles; i++) {
          if (fluid.particlePos[i * 2 + 1] <= 166) bowlCount++;
        }
        if (bowlCount < 180) {
          fluid.injectFlushWater(Math.min(60, 180 - bowlCount));
        }
      }
    }

    // Active tool underground interaction
    if (pointer.down && pointer.inside && pointer.y > 158) {
      const tool = getTool(activeToolId);
      if (tool && isToolUnlocked(tool)) {
        if (activeToolId === 'brush_s' || activeToolId === 'brush_l' || activeToolId === 'drill') {
          const res = terrain.applyTool(activeToolId, pointer.x, pointer.y, dt, onTerrainEvent);
          const dugCount = typeof res === 'number' ? res : res?.dugCount ?? res?.dug ?? 0;
          const resisted = typeof res === 'object' && res ? Boolean(res.resisted) : false;

          if (dugCount > 0) {
            needsFluidSync = true;
          }

          if (activeToolId === 'drill') {
            if (drillAudioCooldown <= 0) {
              audio.playDrill();
              drillAudioCooldown = 0.09;
            }
          } else if (scrubAudioCooldown <= 0 && (dugCount > 0 || resisted)) {
            audio.playScrub(resisted);
            scrubAudioCooldown = 0.11;
          }

          if (resisted && dugCount === 0) {
            resistedAccum += dt;
            if (resistedAccum >= 0.4 && resistedPopupCooldown <= 0) {
              addPopup(pointer.x, pointer.y - 24, 'TROP DUR ! 🪨 Utilise Foreuse ou Destop !', '#f59e0b', 1.35);
              resistedPopupCooldown = 1.6;
              resistedAccum = 0;
            }
          } else {
            resistedAccum = Math.max(0, resistedAccum - dt * 2);
          }
        } else if (activeToolId === 'destop') {
          if (destopLeft > 0) {
            destopLeft = Math.max(0, destopLeft - 18 * dt);
            terrain.spawnDestop(pointer.x, pointer.y, 2);
            if (acidAudioCooldown <= 0) {
              audio.playAcidFizz();
              acidAudioCooldown = 0.15;
            }
          } else if (destopEmptyCooldown <= 0) {
            addPopup(pointer.x, pointer.y - 20, 'PLUS DE DESTOP ! 🧪', '#d946ef', 1.1);
            destopEmptyCooldown = 1.4;
          }
        } else if (activeToolId === 'jet') {
          const res = terrain.applyTool('jet', pointer.x, pointer.y, dt, onTerrainEvent);
          const dugCount = typeof res === 'number' ? res : res?.dugCount ?? res?.dug ?? 0;
          if (dugCount > 0) {
            needsFluidSync = true;
          }
          const speed = Math.hypot(pointer.vx, pointer.vy);
          const jvx = speed > 25 ? clamp(pointer.vx * 0.65, -280, 280) : 0;
          const jvy = speed > 25 ? clamp(pointer.vy * 0.65, -280, 280) : 280;
          fluid.injectJetWater(pointer.x, pointer.y, jvx, jvy, 3);
          if (jetAudioCooldown <= 0) {
            audio.playJet();
            jetAudioCooldown = 0.09;
          }
        }
      }
    } else {
      resistedAccum = 0;
    }

    // Step chemicals & crumbs
    const chemRes = terrain.stepChemicalsAndCrumbs(dt, onTerrainEvent);
    if (chemRes && (chemRes.dissolved > 0 || chemRes.dugCount > 0 || chemRes === true)) {
      needsFluidSync = true;
    }

    // Periodic sync while destop drops are actively eating terrain
    if (terrain.destopDrops && terrain.destopDrops.length > 0) {
      chemSyncAccum += dt;
      if (chemSyncAccum >= 0.2) {
        chemSyncAccum = 0;
        needsFluidSync = true;
      }
    }

    if (needsFluidSync) {
      fluid.syncFromTerrain(terrain, drainOpen);
      needsFluidSync = false;
    }

    // 1 fixed physics step per frame
    fluid.step(dt, terrain, drainOpen);

    if (fluid.getExitProgress() >= 1.0) {
      enterVictory();
    }
  } else if (phase === 'victory') {
    terrain.stepChemicalsAndCrumbs(dt, onTerrainEvent);
    fluid.step(dt, terrain, true);
  }

  // Decay pointer velocity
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
    phase,
    activeTool: activeToolId,
    pointer,
    mascotState,
    phase2Poop,
    flushActive: flushTimer > 0,
    handlePull,
    shake,
    popups,
    time,
  });

  requestAnimationFrame(gameLoop);
}

// --- Input & Event Wiring ---

function updatePointerCoords(e) {
  const w = renderer.screenToWorld(e.clientX, e.clientY);
  pointer.prevX = pointer.x;
  pointer.prevY = pointer.y;
  pointer.x = w.x;
  pointer.y = w.y;
  pointer.vx = (pointer.x - pointer.prevX) / FIXED_DT;
  pointer.vy = (pointer.y - pointer.prevY) / FIXED_DT;
}

if (dom.canvas) {
  dom.canvas.addEventListener('pointerdown', (e) => {
    audio.ensureContext();
    pointer.inside = true;
    updatePointerCoords(e);

    // Interactive toilet flush handle click target at (114, 112, r=18)
    const distToHandle = Math.hypot(pointer.x - HANDLE_X, pointer.y - HANDLE_Y);
    if (distToHandle <= HANDLE_R) {
      if (phase === 'clog') {
        triggerPhase2Flush();
      } else if (phase === 'dig') {
        triggerTestFlush();
      }
      return;
    }

    pointer.down = true;
    if (dom.canvas.setPointerCapture) {
      try {
        dom.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic event
      }
    }
  });

  dom.canvas.addEventListener('pointermove', (e) => {
    pointer.inside = true;
    updatePointerCoords(e);
  });

  dom.canvas.addEventListener('pointerleave', () => {
    pointer.inside = false;
  });
}

window.addEventListener('pointerup', () => {
  pointer.down = false;
});

window.addEventListener('pointercancel', () => {
  pointer.down = false;
});

window.addEventListener('resize', () => {
  renderer.resize();
});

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
  if (currentLevelIndex < LEVELS.length - 1) {
    loadLevel(currentLevelIndex + 1);
  }
});

dom.btnLevels?.addEventListener('click', () => {
  audio.ensureContext();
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

// Boot
loadLevel(currentLevelIndex);
requestAnimationFrame(gameLoop);
