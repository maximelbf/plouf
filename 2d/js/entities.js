/**
 * Dynamic entities: 8 expressive cartoon poop types, floppy multi-node toilet paper,
 * plunger physics, clog detection, floating comic text & decorative FX particles.
 */

import {
  getBowlBottomY,
  getRimY,
  resolveCircleCollision,
  isInDrainExit,
  clamp,
} from './geometry.js';

export const POOP_TYPES = {
  classic: {
    id: 'classic',
    name: 'Classique',
    shape: 'swirl',
    radius: 0.145,
    density: 0.92, // gently floats / bobs
    clogWeight: 0.75,
    baseColor: '#7a4924',
    darkColor: '#522e14',
    lightColor: '#a66b3c',
    dyeRgb: [130, 88, 38],
    dyeStrength: 0.045,
    stinkColor: 'rgba(138, 175, 72, 0.55)',
  },
  log: {
    id: 'log',
    name: 'La Bûche',
    shape: 'chain',
    segments: 7,
    radius: 0.084,
    segDist: 0.128,
    density: 1.06, // slightly sinks
    clogWeight: 1.75,
    baseColor: '#6b3e1f',
    darkColor: '#47250e',
    lightColor: '#915830',
    dyeRgb: [115, 72, 32],
    dyeStrength: 0.042,
    stinkColor: 'rgba(140, 170, 70, 0.5)',
  },
  pebbles: {
    id: 'pebbles',
    name: 'Crottes de lapin',
    shape: 'pebble',
    spawnCount: 6,
    radius: 0.068,
    density: 0.85, // super bouncy floaters
    clogWeight: 0.22,
    baseColor: '#8d5b34',
    darkColor: '#5c371b',
    lightColor: '#b58055',
    dyeRgb: [148, 106, 56],
    dyeStrength: 0.032,
    stinkColor: null,
  },
  mega: {
    id: 'mega',
    name: 'Méga Colosse',
    shape: 'swirl',
    radius: 0.23,
    density: 1.24, // heavy sinker -> big splash & fast clog!
    clogWeight: 2.15,
    baseColor: '#5e3418',
    darkColor: '#3a1d0a',
    lightColor: '#854e28',
    dyeRgb: [96, 58, 22],
    dyeStrength: 0.065,
    crown: true,
    stinkColor: 'rgba(128, 170, 52, 0.65)',
  },
  toxic: {
    id: 'toxic',
    name: 'Le Toxique',
    shape: 'swirl',
    radius: 0.15,
    density: 0.96,
    clogWeight: 0.85,
    baseColor: '#5be332',
    darkColor: '#2a8f14',
    lightColor: '#b8ff7a',
    dyeRgb: [72, 232, 62],
    dyeStrength: 0.085,
    glowColor: 'rgba(105, 255, 70, 0.45)',
    fxType: 'toxic',
  },
  unicorn: {
    id: 'unicorn',
    name: 'Le Licorne',
    shape: 'swirl',
    radius: 0.155,
    density: 0.82, // floats magically!
    clogWeight: 0.7,
    baseColor: '#ff77c8',
    darkColor: '#b64398',
    lightColor: '#ffd4f0',
    rainbow: true,
    dyeRgb: [238, 108, 215],
    dyeStrength: 0.08,
    fxType: 'sparkle',
  },
  spicy: {
    id: 'spicy',
    name: 'Le Pimenté',
    shape: 'swirl',
    radius: 0.145,
    density: 1.02,
    clogWeight: 0.85,
    baseColor: '#e84118',
    darkColor: '#9c1b06',
    lightColor: '#ff9f43',
    dyeRgb: [235, 78, 32],
    dyeStrength: 0.085,
    fxType: 'steam',
  },
  golden: {
    id: 'golden',
    name: 'Le Doré VIP',
    shape: 'swirl',
    radius: 0.16,
    density: 1.32, // heavy solid gold!
    clogWeight: 1.15,
    baseColor: '#ffd32a',
    darkColor: '#c78b00',
    lightColor: '#fff6b3',
    dyeRgb: [250, 208, 45],
    dyeStrength: 0.075,
    shimmer: true,
    fxType: 'gold',
  },
};

let nextEntityId = 1;

export class WorldEntities {
  constructor() {
    this.poops = [];
    this.papers = [];
    this.fx = [];
    this.popups = [];

    // Clog state
    this.clogged = false;
    this.clogStrength = 0;
    this.unclogProgress = 0; // 0..3 pumps to pop clog!
    this.flushedCount = 0;

    // Plunger dynamic state
    this.plunger = {
      active: false,
      x: 2.2,
      y: 2.1,
      vx: 0,
      vy: 0,
      squish: 0, // 0..1 visual rubber compression
      wasDownInBowl: false,
      lastPumpTime: 0,
    };

    // Grabbed entity reference
    this.grabbed = null; // { kind: 'poop'|'paper', entity, nodeIndex, offsetX, offsetY }
  }

  /** Spawn a poop of the given type ID at (x, y) */
  spawnPoop(typeId, x = 2.15, y = 2.55, onAudio) {
    const spec = POOP_TYPES[typeId] || POOP_TYPES.classic;

    // Cap total poops gently so performance stays buttery 60 FPS
    if (this.poops.length > 26) {
      this.poops.shift();
    }

    if (spec.shape === 'pebble') {
      const count = spec.spawnCount || 6;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const px = x + Math.cos(angle) * 0.14 + (Math.random() - 0.5) * 0.05;
        const py = y + Math.sin(angle) * 0.10;
        this.poops.push({
          id: nextEntityId++,
          typeId,
          spec,
          nodes: [
            {
              x: px,
              y: py,
              vx: (Math.random() - 0.5) * 2.2,
              vy: (Math.random() - 0.3) * 1.4,
              r: spec.radius * (0.85 + Math.random() * 0.3),
            },
          ],
          angle: Math.random() * Math.PI * 2,
          angVel: (Math.random() - 0.5) * 6,
          inWater: false,
          expression: 'happy',
          blinkTimer: 1.5 + Math.random() * 3,
          age: 0,
        });
      }
      if (onAudio) onAudio('pebbles');
      this.addPopup(x, y + 0.18, 'PLOP PLOP !', '#8d5b34');
      return;
    }

    if (spec.shape === 'chain') {
      const segs = spec.segments || 4;
      const nodes = [];
      for (let i = 0; i < segs; i++) {
        nodes.push({
          x: x + (i - (segs - 1) / 2) * spec.segDist,
          y: y + Math.sin(i * 0.8) * 0.03,
          vx: (Math.random() - 0.5) * 0.8,
          vy: -0.4,
          r: spec.radius * (i === 0 || i === segs - 1 ? 0.92 : 1.02),
        });
      }
      this.poops.push({
        id: nextEntityId++,
        typeId,
        spec,
        nodes,
        angle: 0,
        angVel: 0,
        inWater: false,
        expression: 'happy',
        blinkTimer: 2 + Math.random() * 2,
        age: 0,
      });
      if (onAudio) onAudio('fart', 0.85);
      this.addPopup(x, y + 0.22, 'LA BÛCHE !', '#6b3e1f');
      return;
    }

    // Standard single-body swirl poop
    this.poops.push({
      id: nextEntityId++,
      typeId,
      spec,
      nodes: [
        {
          x,
          y,
          vx: (Math.random() - 0.5) * 0.9,
          vy: -0.2,
          r: spec.radius,
        },
      ],
      angle: (Math.random() - 0.5) * 0.3,
      angVel: (Math.random() - 0.5) * 2.5,
      inWater: false,
      expression: 'happy',
      blinkTimer: 1.5 + Math.random() * 3,
      age: 0,
    });

    if (onAudio) {
      if (typeId === 'golden') onAudio('golden');
      else if (typeId === 'mega') onAudio('fart', 0.58);
      else onAudio('fart', 0.95 + Math.random() * 0.25);
    }

    const labelMap = {
      classic: 'PROUT !',
      mega: 'MÉGA COLOSSE !',
      toxic: 'RADIOACTIF !',
      unicorn: 'MAGIQUE ✨',
      spicy: 'CHAUD DEVANT 🔥',
      golden: 'VIP EN OR 👑',
    };
    this.addPopup(x, y + 0.24, labelMap[typeId] || 'PROUT !', spec.baseColor);
  }

  /** Spawn a floppy multi-node strip of cartoon toilet paper */
  spawnToiletPaper(x = 2.2, y = 2.55, onAudio) {
    if (this.papers.length > 10) {
      this.papers.shift();
    }
    const segs = 5;
    const segDist = 0.088;
    const nodes = [];
    for (let i = 0; i < segs; i++) {
      nodes.push({
        x: x + (i - 2) * segDist,
        y: y + Math.sin(i * 0.6) * 0.02,
        vx: (Math.random() - 0.5) * 0.6,
        vy: -0.2,
        r: 0.042,
      });
    }
    this.papers.push({
      id: nextEntityId++,
      nodes,
      segDist,
      soggy: 0, // 0..1 wetness
      tint: [255, 255, 255],
      age: 0,
    });
    if (onAudio) onAudio('pop');
    this.addPopup(x, y + 0.16, 'PAPIER !', '#5b7285');
  }

  addPopup(x, y, text, color = '#22303c', scale = 1.0) {
    this.popups.push({
      x,
      y,
      vy: 0.55,
      text,
      color,
      scale,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  spawnFx(x, y, vx, vy, color, radius, life, kind = 'bubble') {
    if (this.fx.length > 160) return;
    this.fx.push({ x, y, vx, vy, color, radius, life, maxLife: life, kind });
  }

  /** Try grabbing nearest poop or toilet paper at world coordinates (wx, wy) */
  tryGrab(wx, wy) {
    let best = null;
    let bestDist = 0.32;

    for (let i = this.poops.length - 1; i >= 0; i--) {
      const p = this.poops[i];
      for (let k = 0; k < p.nodes.length; k++) {
        const n = p.nodes[k];
        const d = Math.hypot(wx - n.x, wy - n.y) - n.r * 0.65;
        if (d < bestDist) {
          bestDist = d;
          best = { kind: 'poop', entity: p, nodeIndex: k, offsetX: n.x - wx, offsetY: n.y - wy };
        }
      }
    }

    for (let i = this.papers.length - 1; i >= 0; i--) {
      const tp = this.papers[i];
      for (let k = 0; k < tp.nodes.length; k++) {
        const n = tp.nodes[k];
        const d = Math.hypot(wx - n.x, wy - n.y) - 0.06;
        if (d < bestDist) {
          bestDist = d;
          best = { kind: 'paper', entity: tp, nodeIndex: k, offsetX: n.x - wx, offsetY: n.y - wy };
        }
      }
    }

    this.grabbed = best;
    return best;
  }

  releaseGrab() {
    this.grabbed = null;
  }

  /** Build the dynamic circle collider list passed to the FLIP fluid solver */
  buildFluidColliders(pointer) {
    const colliders = [];

    for (const p of this.poops) {
      for (const n of p.nodes) {
        if (p.spec.shape === 'swirl') {
          // Shape-fitted inner base core (gentle displacement, no void around tip)
          colliders.push({
            x: n.x,
            y: n.y - n.r * 0.28,
            radius: n.r * 0.54,
            softPush: true,
            pushStrength: 0.16,
            vx: n.vx,
            vy: n.vy,
            dyeRgb: p.spec.dyeRgb,
            dyeStrength: p.spec.dyeStrength,
            splashBoost: p.typeId === 'mega' ? 1.45 : 1.15,
          });
          // Upper momentum/dye halo (velocity + dye transfer only — zero dry void carved around pointy tip)
          colliders.push({
            x: n.x,
            y: n.y + n.r * 0.04,
            radius: n.r * 0.72,
            softPush: true,
            pushStrength: 0.0,
            vx: n.vx,
            vy: n.vy,
            dyeRgb: p.spec.dyeRgb,
            dyeStrength: p.spec.dyeStrength * 0.85,
            splashBoost: p.typeId === 'mega' ? 1.4 : 1.1,
          });
        } else {
          colliders.push({
            x: n.x,
            y: n.y,
            radius: n.r * 0.65,
            softPush: true,
            pushStrength: 0.14,
            vx: n.vx,
            vy: n.vy,
            dyeRgb: p.spec.dyeRgb,
            dyeStrength: p.spec.dyeStrength,
            splashBoost: p.typeId === 'mega' ? 1.35 : 1.08,
          });
        }
      }
    }

    // Floppy toilet paper gently stirs water
    for (const tp of this.papers) {
      for (const n of tp.nodes) {
        colliders.push({
          x: n.x,
          y: n.y,
          radius: 0.04,
          vx: n.vx * 0.5,
          vy: n.vy * 0.5,
          softPush: true,
          splashBoost: 0.5,
        });
      }
    }

    // Active Plunger creates satisfying water displacement & splash without teleporting water out
    if (this.plunger.active) {
      colliders.push({
        x: this.plunger.x,
        y: this.plunger.y,
        radius: 0.15,
        softPush: false,
        pushStrength: 0.55,
        vx: clamp(this.plunger.vx * 0.85, -4.5, 4.5),
        vy: clamp(this.plunger.vy * 0.95, -5.0, 5.0),
        splashBoost: 1.05,
      });
    } else if (pointer.down && !this.grabbed) {
      // Bare hand swishing directly through the water!
      colliders.push({
        x: pointer.x,
        y: pointer.y,
        radius: 0.10,
        vx: pointer.vx,
        vy: pointer.vy,
        softPush: true,
        splashBoost: 1.15,
      });
    }

    return colliders;
  }

  /** Step all poops, toilet paper, plunger pumping, clog status, and FX */
  step(dt, fluid, pointer, flushing, callbacks) {
    const drainOpen = fluid.drainOpen;
    const gravity = -9.6;
    const now = performance.now() * 0.001;
    const bowlBot = getBowlBottomY();
    const rimY = getRimY();

    // 1. Update Plunger position & pump detection
    if (this.plunger.active) {
      const targetX = clamp(pointer.x, 0.25, 3.75);
      const targetY = clamp(pointer.y, bowlBot + 0.06, 2.75);
      const dx = targetX - this.plunger.x;
      const dy = targetY - this.plunger.y;
      this.plunger.vx = clamp(dx / Math.max(dt, 0.008), -9, 9);
      this.plunger.vy = clamp(dy / Math.max(dt, 0.008), -9, 9);
      this.plunger.x += dx * 0.45;
      this.plunger.y += dy * 0.45;

      // Rubber cup squish when pressed near the bottom throat of the bowl
      const inBowl = this.plunger.x > 1.32 && this.plunger.x < 3.15 && this.plunger.y < rimY - 0.15;
      const nearThroat = this.plunger.x > 1.38 && this.plunger.x < 2.55 && this.plunger.y < bowlBot + 0.34;
      const targetSquish = nearThroat ? clamp(((bowlBot + 0.34) - this.plunger.y) / 0.25, 0, 1) : 0;
      this.plunger.squish += (targetSquish - this.plunger.squish) * 0.35;

      // Detect downward push into throat followed by upward yank -> PUMP!
      if (nearThroat && this.plunger.vy < -1.1 && !this.plunger.wasDownInBowl) {
        this.plunger.wasDownInBowl = true;
        if (callbacks.onPlunger) callbacks.onPlunger(false);
        this.spawnSplashBubbles(this.plunger.x, this.plunger.y, 7);
      } else if (inBowl && this.plunger.wasDownInBowl && this.plunger.vy > 1.1 && now - this.plunger.lastPumpTime > 0.24) {
        this.plunger.wasDownInBowl = false;
        this.plunger.lastPumpTime = now;
        if (callbacks.onPlunger) callbacks.onPlunger(true);
        this.addPopup(2.15, rimY + 0.16, 'SCHLOP !', '#e63946', 1.1);
        this.spawnSplashBubbles(this.plunger.x, this.plunger.y, 12);

        // Shake poops near the drain gently inside the bowl!
        for (const p of this.poops) {
          for (const n of p.nodes) {
            const dist = Math.hypot(n.x - this.plunger.x, n.y - this.plunger.y);
            if (dist < 0.65) {
              n.vy += 1.55;
              n.vx += (Math.random() - 0.5) * 1.2;
            }
          }
        }

        if (this.clogged) {
          this.unclogProgress++;
          if (this.unclogProgress >= 3) {
            this.clogged = false;
            this.unclogProgress = 0;
            this.addPopup(2.15, rimY + 0.32, 'DÉBOUCHÉ ! 🎉', '#2b9348', 1.4);
            this.spawnSplashBubbles(1.85, bowlBot + 0.16, 24);
            if (callbacks.onUnclog) callbacks.onUnclog();
          } else {
            const rem = 3 - this.unclogProgress;
            this.addPopup(2.15, rimY + 0.36, `ENCORE ${rem} !`, '#f77f00', 1.2);
          }
        }
      }
      if (!inBowl) {
        this.plunger.wasDownInBowl = false;
      }
    }

    // 2. Step Poops
    for (let i = this.poops.length - 1; i >= 0; i--) {
      const p = this.poops[i];
      p.age += dt;
      p.blinkTimer -= dt;
      if (p.blinkTimer < -0.14) {
        p.blinkTimer = 1.8 + Math.random() * 3.2;
      }

      const isGrabbed = this.grabbed && this.grabbed.kind === 'poop' && this.grabbed.entity === p;
      let anySubmerged = false;
      let maxSpeed = 0;

      for (let k = 0; k < p.nodes.length; k++) {
        const n = p.nodes[k];
        const sample = fluid.sampleFluidAt(n.x, n.y);
        const submerged = sample.submerged;
        if (submerged > 0.25) anySubmerged = true;

        // Gravity
        n.vy += gravity * dt;

        // Buoyancy & Fluid Drag
        if (submerged > 0.05) {
          // Upward buoyancy counters gravity inversely to density
          const buoyancyAcc = (-gravity / p.spec.density) * submerged;
          n.vy += buoyancyAcc * dt;

          // Hydrodynamic drag pulls poop with the FLIP waves & flush current!
          const drag = 4.6 * submerged;
          n.vx += (sample.vx - n.vx) * drag * dt;
          n.vy += (sample.vy - n.vy) * drag * dt;

          // Gentle stabilizing upright torque
          p.angVel *= 0.94;
        }

        // Flush suction on poops when unclogged
        if (flushing && !this.clogged && n.y < rimY - 0.12 && n.x > 1.15 && n.x < 3.35) {
          const tx = n.y > bowlBot ? 1.80 : 0.95;
          const ty = n.y > bowlBot ? 0.44 : 0.26;
          const dx = tx - n.x;
          const dy = ty - n.y;
          const d = Math.hypot(dx, dy) + 0.1;
          const pull = n.y < bowlBot + 0.16 ? 18.0 : 8.5;
          n.vx += (dx / d) * pull * dt;
          n.vy += (dy / d) * pull * dt;
          p.angVel += 12.0 * dt;
        }

        // Mouse grab spring tether!
        if (isGrabbed && this.grabbed.nodeIndex === k) {
          const tx = pointer.x + this.grabbed.offsetX;
          const ty = pointer.y + this.grabbed.offsetY;
          const stiffness = 135.0;
          const damping = 14.0;
          n.vx += ((tx - n.x) * stiffness - n.vx * damping) * dt;
          n.vy += ((ty - n.y) * stiffness - n.vy * damping) * dt;
        }

        // Plunger physical push on poops
        if (this.plunger.active) {
          const dx = n.x - this.plunger.x;
          const dy = n.y - this.plunger.y;
          const minD = n.r + 0.15;
          const d2 = dx * dx + dy * dy;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            n.x += nx * (minD - d) * 0.6;
            n.y += ny * (minD - d) * 0.6;
            n.vx += this.plunger.vx * 0.35 + nx * 1.5;
            n.vy += this.plunger.vy * 0.35 + ny * 1.5;
          }
        }

        // Air drag & speed clamp
        n.vx *= 0.994;
        n.vy *= 0.994;
        const sp = Math.hypot(n.vx, n.vy);
        if (sp > 10.5) {
          n.vx = (n.vx / sp) * 10.5;
          n.vy = (n.vy / sp) * 10.5;
        }
        if (sp > maxSpeed) maxSpeed = sp;

        // Integrate position
        n.x += n.vx * dt;
        n.y += n.vy * dt;

        // Collide with toilet cutaway & room walls
        const hit = resolveCircleCollision(n, n.r, drainOpen && !this.clogged, 0.28, 0.86);
        if (hit && sp > 2.4 && !anySubmerged && callbacks.onBounce) {
          callbacks.onBounce(sp);
        }
      }

      // Distance constraints for articulated chain poops (La Bûche)
      if (p.nodes.length > 1) {
        const targetD = p.spec.segDist;
        for (let iter = 0; iter < 6; iter++) {
          for (let k = 0; k < p.nodes.length - 1; k++) {
            const a = p.nodes[k];
            const b = p.nodes[k + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy) + 1e-6;
            const diff = (dist - targetD) / dist;
            const cx = dx * 0.5 * diff;
            const cy = dy * 0.5 * diff;
            a.x += cx; a.y += cy;
            b.x -= cx; b.y -= cy;
            a.vx += (cx / dt) * 0.15; a.vy += (cy / dt) * 0.15;
            b.vx -= (cx / dt) * 0.15; b.vy -= (cy / dt) * 0.15;
          }
        }
      }

      // Splash entry event (air -> water)!
      if (anySubmerged && !p.inWater) {
        const impact = Math.abs(p.nodes[0].vy) + Math.abs(p.nodes[0].vx) * 0.35;
        if (impact > 0.75) {
          const massScale = p.typeId === 'mega' ? 1.6 : p.typeId === 'pebbles' ? 0.55 : 1.0;
          if (callbacks.onSplash) callbacks.onSplash(clamp(impact * 0.28 * massScale, 0.2, 1.5));
          if (impact * massScale > 1.8) {
            this.addPopup(
              p.nodes[0].x,
              p.nodes[0].y + 0.22,
              p.typeId === 'mega' ? 'KABLOOSH !!' : 'PLOUF !',
              '#1676b3',
              p.typeId === 'mega' ? 1.35 : 1.0
            );
          }
          this.spawnSplashBubbles(p.nodes[0].x, p.nodes[0].y, p.typeId === 'mega' ? 16 : 7);
        }
      }
      p.inWater = anySubmerged;

      // Update cartoon angle & facial expression
      if (p.nodes.length === 1) {
        p.angle += p.angVel * dt;
        // Gently right itself in water unless flushing
        if (anySubmerged && !flushing && !isGrabbed) {
          p.angle *= 0.94;
        }
        p.angVel *= 0.96;
      }

      if (flushing && !this.clogged && anySubmerged) {
        p.expression = 'dizzy';
      } else if (isGrabbed || maxSpeed > 3.6) {
        p.expression = 'shocked';
      } else if (anySubmerged) {
        p.expression = 'chill';
      } else {
        p.expression = 'happy';
      }

      // Special ambient particles for fun poop types!
      if (p.spec.fxType && Math.random() < 0.22) {
        const n0 = p.nodes[0];
        if (p.spec.fxType === 'toxic') {
          this.spawnFx(n0.x + (Math.random() - 0.5) * 0.2, n0.y + 0.08, (Math.random() - 0.5) * 0.2, 0.55 + Math.random() * 0.4, '#80ff44', 0.03 + Math.random() * 0.02, 0.9, 'bubble');
        } else if (p.spec.fxType === 'sparkle') {
          const cols = ['#ff77c8', '#ffe66d', '#70d6ff', '#c77dff'];
          this.spawnFx(n0.x + (Math.random() - 0.5) * 0.28, n0.y + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.4, 0.4 + Math.random() * 0.4, cols[Math.floor(Math.random() * cols.length)], 0.045, 0.8, 'star');
        } else if (p.spec.fxType === 'steam' && anySubmerged) {
          this.spawnFx(n0.x + (Math.random() - 0.5) * 0.16, n0.y + 0.1, (Math.random() - 0.5) * 0.25, 0.8 + Math.random() * 0.5, 'rgba(255,255,255,0.75)', 0.05 + Math.random() * 0.03, 0.75, 'steam');
        } else if (p.spec.fxType === 'gold') {
          this.spawnFx(n0.x + (Math.random() - 0.5) * 0.22, n0.y + (Math.random() - 0.5) * 0.2, 0, 0.3, '#fff3b0', 0.042, 0.6, 'star');
        }
      }

      // Check drain evacuation when flushing & unclogged
      if (drainOpen && !this.clogged) {
        const head = p.nodes[0];
        if (isInDrainExit(head.x, head.y) || head.y < 0.28) {
          if (isGrabbed) this.grabbed = null;
          this.poops.splice(i, 1);
          this.flushedCount++;
          continue;
        }
      }
    }

    // 3. Poop-to-Poop soft collisions so they stack & pile up in the bowl!
    for (let i = 0; i < this.poops.length; i++) {
      for (let j = i + 1; j < this.poops.length; j++) {
        const pa = this.poops[i];
        const pb = this.poops[j];
        for (const a of pa.nodes) {
          for (const b of pb.nodes) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minD = (a.r + b.r) * 0.88;
            const d2 = dx * dx + dy * dy;
            if (d2 < minD * minD && d2 > 1e-7) {
              const d = Math.sqrt(d2);
              const nx = dx / d;
              const ny = dy / d;
              const overlap = (minD - d) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const imp = -0.6 * vn;
                a.vx -= imp * nx;
                a.vy -= imp * ny;
                b.vx += imp * nx;
                b.vy += imp * ny;
              }
            }
          }
        }
      }
    }

    // 4. Step Floppy Toilet Paper strips
    const waterStats = fluid.getWaterStats();
    for (let i = this.papers.length - 1; i >= 0; i--) {
      const tp = this.papers[i];
      tp.age += dt;
      const isGrabbed = this.grabbed && this.grabbed.kind === 'paper' && this.grabbed.entity === tp;

      for (let k = 0; k < tp.nodes.length; k++) {
        const n = tp.nodes[k];
        const sample = fluid.sampleFluidAt(n.x, n.y);

        // Light feathery gravity in air, floaty then soggy in water
        n.vy += (gravity * (0.38 + tp.soggy * 0.45)) * dt;

        if (sample.submerged > 0.1) {
          tp.soggy = Math.min(1, tp.soggy + dt * 0.16);
          // Absorb bowl water color as it gets soggy!
          const absorb = dt * 0.35;
          tp.tint[0] += (waterStats.rgb[0] * 0.35 + 255 * 0.65 - tp.tint[0]) * absorb;
          tp.tint[1] += (waterStats.rgb[1] * 0.35 + 255 * 0.65 - tp.tint[1]) * absorb;
          tp.tint[2] += (waterStats.rgb[2] * 0.35 + 255 * 0.65 - tp.tint[2]) * absorb;

          const buoy = (-gravity * (0.98 - tp.soggy * 0.14)) * sample.submerged;
          n.vy += buoy * dt;
          n.vx += (sample.vx - n.vx) * 5.2 * sample.submerged * dt;
          n.vy += (sample.vy - n.vy) * 5.2 * sample.submerged * dt;
        } else {
          // Gentle flutter air drag
          n.vx *= 0.96;
          n.vy *= 0.96;
        }

        if (flushing && !this.clogged && n.y < rimY - 0.12 && n.x > 1.15 && n.x < 3.35) {
          const tx = n.y > bowlBot ? 1.80 : 0.95;
          const ty = n.y > bowlBot ? 0.44 : 0.26;
          const dx = tx - n.x;
          const dy = ty - n.y;
          const d = Math.hypot(dx, dy) + 0.1;
          n.vx += (dx / d) * 14.0 * dt;
          n.vy += (dy / d) * 14.0 * dt;
        }

        if (isGrabbed && this.grabbed.nodeIndex === k) {
          const tx = pointer.x + this.grabbed.offsetX;
          const ty = pointer.y + this.grabbed.offsetY;
          n.vx += ((tx - n.x) * 110 - n.vx * 12) * dt;
          n.vy += ((ty - n.y) * 110 - n.vy * 12) * dt;
        }

        n.x += n.vx * dt;
        n.y += n.vy * dt;
        resolveCircleCollision(n, n.r, drainOpen && !this.clogged, 0.1, 0.8);
      }

      // Cloth chain distance constraints
      for (let iter = 0; iter < 4; iter++) {
        for (let k = 0; k < tp.nodes.length - 1; k++) {
          const a = tp.nodes[k];
          const b = tp.nodes[k + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) + 1e-6;
          const diff = (dist - tp.segDist) / dist;
          a.x += dx * 0.5 * diff;
          a.y += dy * 0.5 * diff;
          b.x -= dx * 0.5 * diff;
          b.y -= dy * 0.5 * diff;
        }
      }

      if (drainOpen && !this.clogged && (isInDrainExit(tp.nodes[0].x, tp.nodes[0].y) || tp.nodes[0].y < 0.28)) {
        if (isGrabbed) this.grabbed = null;
        this.papers.splice(i, 1);
      }
    }

    // 5. Evaluate Clog Status (check blockage accumulated in the lower bowl!)
    let blockage = 0;
    for (const p of this.poops) {
      const n0 = p.nodes[0];
      if (n0.x > 1.35 && n0.x < 2.85 && n0.y >= bowlBot - 0.08 && n0.y < rimY - 0.35) {
        blockage += p.spec.clogWeight;
      }
    }
    for (const tp of this.papers) {
      const n0 = tp.nodes[2];
      if (n0.x > 1.35 && n0.x < 2.85 && n0.y >= bowlBot - 0.08 && n0.y < rimY - 0.30) {
        blockage += 1.05;
      }
    }
    this.clogStrength = blockage;

    // Trigger clog when heavy pile-up hits threshold (and not currently mid-unclog)
    if (!this.clogged && blockage >= 2.75 && !drainOpen) {
      this.clogged = true;
      this.unclogProgress = 0;
      this.addPopup(2.18, rimY + 0.19, 'OH NON ! BOUCHÉ ! 🚨', '#c92a2a', 1.25);
      if (callbacks.onClog) callbacks.onClog();
    } else if (this.clogged && blockage < 1.0) {
      // If player manually pulled all poops back out of the bowl, unclog automatically!
      this.clogged = false;
      this.unclogProgress = 0;
    }

    // 6. Step FX particles & floating comic popups
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.fx.splice(i, 1);
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.kind === 'bubble') f.vy += 0.6 * dt;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }
  }

  spawnSplashBubbles(x, y, count = 8) {
    for (let i = 0; i < count; i++) {
      this.spawnFx(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.12,
        (Math.random() - 0.5) * 1.4,
        0.5 + Math.random() * 1.4,
        'rgba(255,255,255,0.85)',
        0.025 + Math.random() * 0.028,
        0.55 + Math.random() * 0.4,
        'bubble'
      );
    }
  }

  clearAll() {
    this.poops = [];
    this.papers = [];
    this.fx = [];
    this.popups = [];
    this.clogged = false;
    this.unclogProgress = 0;
    this.grabbed = null;
  }
}
