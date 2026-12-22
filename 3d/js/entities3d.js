/**
 * 3D Dynamic Entities: 8 expressive cartoon poop types, floppy multi-node 3D toilet paper,
 * 3D plunger pumping physics, clog detection, and 3D collision resolution.
 */

import {
  bowlInnerRadius,
  getBowlBottomY,
  getRimY,
  getToiletStyle3D,
  clamp,
} from './flip3d.js';

export const POOP_TYPES = {
  classic: {
    id: 'classic',
    name: 'Classique',
    shape: 'swirl',
    radius: 0.145,
    density: 0.78,
    clogWeight: 0.75,
    baseColor: '#7a4924',
    darkColor: '#522e14',
    lightColor: '#a66b3c',
    dyeRgb: [130, 88, 38],
    dyeStrength: 0.045,
    crown: false,
    rainbow: false,
    glowColor: null,
    shimmer: false,
  },
  log: {
    id: 'log',
    name: 'La Bûche',
    shape: 'chain',
    segments: 7,
    radius: 0.084,
    segDist: 0.126,
    density: 1.18,
    clogWeight: 1.75,
    baseColor: '#6b3e1f',
    darkColor: '#47250e',
    lightColor: '#915830',
    dyeRgb: [115, 72, 32],
    dyeStrength: 0.042,
    crown: false,
    rainbow: false,
    glowColor: null,
    shimmer: false,
  },
  pebbles: {
    id: 'pebbles',
    name: 'Crottes de lapin',
    shape: 'pebble',
    spawnCount: 6,
    radius: 0.068,
    density: 0.72,
    clogWeight: 0.22,
    baseColor: '#8d5b34',
    darkColor: '#5c371b',
    lightColor: '#b58055',
    dyeRgb: [148, 106, 56],
    dyeStrength: 0.032,
    crown: false,
    rainbow: false,
    glowColor: null,
    shimmer: false,
  },
  mega: {
    id: 'mega',
    name: 'Méga Colosse',
    shape: 'swirl',
    radius: 0.22,
    density: 1.32,
    clogWeight: 2.15,
    baseColor: '#5e3418',
    darkColor: '#3a1d0a',
    lightColor: '#854e28',
    dyeRgb: [96, 58, 22],
    dyeStrength: 0.065,
    crown: true,
    rainbow: false,
    glowColor: null,
    shimmer: false,
  },
  toxic: {
    id: 'toxic',
    name: 'Le Toxique',
    shape: 'swirl',
    radius: 0.15,
    density: 0.84,
    clogWeight: 0.85,
    baseColor: '#5be332',
    darkColor: '#2a8f14',
    lightColor: '#b8ff7a',
    dyeRgb: [72, 232, 62],
    dyeStrength: 0.085,
    crown: false,
    rainbow: false,
    glowColor: '#69ff46',
    shimmer: false,
    fxType: 'toxic',
  },
  unicorn: {
    id: 'unicorn',
    name: 'Le Licorne',
    shape: 'swirl',
    radius: 0.155,
    density: 0.70,
    clogWeight: 0.70,
    baseColor: '#ff77c8',
    darkColor: '#b64398',
    lightColor: '#ffd4f0',
    dyeRgb: [238, 108, 215],
    dyeStrength: 0.08,
    crown: false,
    rainbow: true,
    glowColor: '#ffa6e6',
    shimmer: false,
    fxType: 'sparkle',
  },
  spicy: {
    id: 'spicy',
    name: 'Le Pimenté',
    shape: 'swirl',
    radius: 0.145,
    density: 1.15,
    clogWeight: 0.85,
    baseColor: '#e84118',
    darkColor: '#9c1b06',
    lightColor: '#ff9f43',
    dyeRgb: [235, 78, 32],
    dyeStrength: 0.085,
    crown: false,
    rainbow: false,
    glowColor: '#ff6348',
    shimmer: false,
    fxType: 'steam',
  },
  golden: {
    id: 'golden',
    name: 'Le Doré VIP',
    shape: 'swirl',
    radius: 0.16,
    density: 1.40,
    clogWeight: 1.15,
    baseColor: '#ffd32a',
    darkColor: '#c78b00',
    lightColor: '#fff6b3',
    dyeRgb: [250, 208, 45],
    dyeStrength: 0.075,
    crown: false,
    rainbow: false,
    glowColor: '#ffe066',
    shimmer: true,
    fxType: 'gold',
  },
};

let nextEntityId = 1;

function resolveNodeEnvironment3D(n, r, drainOpen, restitution = 0.28, friction = 0.86) {
  let hit = false;
  const rimY = getRimY();
  const bowlBottomY = getBowlBottomY();
  const style = getToiletStyle3D();
  const rimR = bowlInnerRadius(rimY) + 0.06;
  const rHoriz = Math.hypot(n.x, n.z);

  // 1. Rim torus collar around y = rimY, centerline R = bowlInnerRadius(rimY) + 0.06, tubeR = 0.065
  if (
    n.y > rimY - 0.15 &&
    n.y < rimY + 0.17 &&
    rHoriz > rimR - 0.22 &&
    rHoriz < rimR + 0.22 &&
    rHoriz > 1e-5
  ) {
    const tubeR = 0.065;
    const cx = (n.x / rHoriz) * rimR;
    const cz = (n.z / rHoriz) * rimR;
    const dx = n.x - cx;
    const dy = n.y - rimY;
    const dz = n.z - cz;
    const d = Math.hypot(dx, dy, dz);
    const minD = tubeR + r;
    if (d < minD && d > 1e-5) {
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      n.x = cx + nx * minD;
      n.y = rimY + ny * minD;
      n.z = cz + nz * minD;
      const vn = n.vx * nx + n.vy * ny + n.vz * nz;
      if (vn < 0) {
        n.vx -= (1 + restitution) * vn * nx;
        n.vy -= (1 + restitution) * vn * ny;
        n.vz -= (1 + restitution) * vn * nz;
        n.vx *= friction;
        n.vz *= friction;
      }
      hit = true;
    }
  }

  // 2. Bowl interior / exterior porcelain walls
  const rH2 = Math.hypot(n.x, n.z);
  if (n.y >= bowlBottomY - 0.03 && n.y <= rimY + 0.03) {
    const innerR = bowlInnerRadius(n.y);
    const outerR = innerR + 0.14;
    if (rH2 < innerR + 0.06) {
      const maxR = Math.max(0.04, innerR - r);
      if (rH2 > maxR && rH2 > 1e-5) {
        const nx = n.x / rH2;
        const nz = n.z / rH2;
        n.x = nx * maxR;
        n.z = nz * maxR;
        const vr = n.vx * nx + n.vz * nz;
        if (vr > 0) {
          n.vx -= (1 + restitution) * vr * nx;
          n.vz -= (1 + restitution) * vr * nz;
          n.vx *= friction;
          n.vz *= friction;
        }
        hit = true;
      }
    } else if (rH2 < outerR + r && rH2 > 1e-5) {
      const nx = n.x / rH2;
      const nz = n.z / rH2;
      n.x = nx * (outerR + r);
      n.z = nz * (outerR + r);
      const vr = n.vx * nx + n.vz * nz;
      if (vr < 0) {
        n.vx -= (1 + restitution) * vr * nx;
        n.vz -= (1 + restitution) * vr * nz;
      }
      hit = true;
    }
  }

  // 3. Bowl floor & drain throat
  const rH3 = Math.hypot(n.x, n.z);
  const rBot = style.rBot;
  if (n.y < bowlBottomY + r) {
    if (rH3 < rBot + 0.10) {
      if (!drainOpen) {
        n.y = bowlBottomY + r;
        if (n.vy < 0) {
          n.vy = -n.vy * restitution;
          n.vx *= friction;
          n.vz *= friction;
        }
        hit = true;
      } else {
        // Funnel smoothly down open drain throat
        const maxDrainR = Math.max(0.02, rBot - r * 0.45);
        if (rH3 > maxDrainR && rH3 > 1e-5) {
          const nx = n.x / rH3;
          const nz = n.z / rH3;
          n.x = nx * maxDrainR;
          n.z = nz * maxDrainR;
          const vr = n.vx * nx + n.vz * nz;
          if (vr > 0) {
            n.vx -= 1.15 * vr * nx;
            n.vz -= 1.15 * vr * nz;
          }
        }
      }
    } else if (n.y >= 0 && rH3 < rBot + 0.16 + r && rH3 > 1e-5) {
      // Pedestal outer cylinder
      const nx = n.x / rH3;
      const nz = n.z / rH3;
      n.x = nx * (rBot + 0.16 + r);
      n.z = nz * (rBot + 0.16 + r);
      const vr = n.vx * nx + n.vz * nz;
      if (vr < 0) {
        n.vx -= (1 + restitution) * vr * nx;
        n.vz -= (1 + restitution) * vr * nz;
      }
      hit = true;
    }
  }

  // 4. Tank AABB collision scaled to active toilet style
  const halfTankW = style.tankW * 0.5 + 0.01;
  const tankTopY = rimY - 0.30 + style.tankH + 0.05;
  const minX = -halfTankW - r;
  const maxX = halfTankW + r;
  const minY = 0;
  const maxY = tankTopY + r;
  const minZ = style.tankZ - 0.27 - r;
  const maxZ = style.tankZ + 0.27 + r;

  if (n.x > minX && n.x < maxX && n.y > minY && n.y < maxY && n.z > minZ && n.z < maxZ) {
    const dLeft = n.x - minX;
    const dRight = maxX - n.x;
    const dTop = maxY - n.y;
    const dBack = n.z - minZ;
    const dFront = maxZ - n.z;

    let minPen = dFront;
    let axis = 4;
    if (dBack < minPen) { minPen = dBack; axis = 3; }
    if (dLeft < minPen) { minPen = dLeft; axis = 0; }
    if (dRight < minPen) { minPen = dRight; axis = 1; }
    if (dTop < minPen) { minPen = dTop; axis = 2; }

    if (axis === 0) {
      n.x = minX;
      if (n.vx > 0) n.vx = -n.vx * restitution;
    } else if (axis === 1) {
      n.x = maxX;
      if (n.vx < 0) n.vx = -n.vx * restitution;
    } else if (axis === 2) {
      n.y = maxY;
      if (n.vy < 0) {
        n.vy = -n.vy * restitution;
        n.vx *= friction;
        n.vz *= friction;
      }
    } else if (axis === 3) {
      n.z = minZ;
      if (n.vz > 0) n.vz = -n.vz * restitution;
    } else {
      n.z = maxZ;
      if (n.vz < 0) n.vz = -n.vz * restitution;
    }
    hit = true;
  }

  // 5. Bathroom floor (y >= r) unless descending open drain throat
  const inOpenDrain = drainOpen && Math.hypot(n.x, n.z) < rBot + 0.01 && n.y < bowlBottomY;
  if (!inOpenDrain && n.y < r) {
    n.y = r;
    if (n.vy < -0.25) {
      n.vy = -n.vy * restitution;
    } else if (n.vy < 0) {
      n.vy = 0;
    }
    n.vx *= friction;
    n.vz *= friction;
    hit = true;
  }

  // 6. Soft room bounds so nothing escapes off-world
  if (n.x < -3.2) { n.x = -3.2; if (n.vx < 0) n.vx *= -0.4; }
  if (n.x > 3.2) { n.x = 3.2; if (n.vx > 0) n.vx *= -0.4; }
  if (n.z < -2.6) { n.z = -2.6; if (n.vz < 0) n.vz *= -0.4; }
  if (n.z > 3.2) { n.z = 3.2; if (n.vz > 0) n.vz *= -0.4; }

  return hit;
}

export class WorldEntities3D {
  constructor() {
    this.poops = [];
    this.papers = [];
    this.fx = [];
    this.splashDrops = [];
    this.popups = [];
    this._lastHandSplashTime = 0;

    this.clogged = false;
    this.clogStrength = 0;
    this.unclogProgress = 0;
    this.unclogCooldown = 0;
    this.flushedCount = 0;

    this.plunger = {
      active: false,
      x: 0,
      y: 2.0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      squish: 0,
      wasDownInBowl: false,
      lastPumpTime: 0,
    };

    this.grabbed = null;
  }

  spawnPoop(typeId, x = 0, y = 2.15, z = 0, onAudio = null) {
    const spec = POOP_TYPES[typeId] || POOP_TYPES.classic;

    if (this.poops.length > 26) {
      this.poops.shift();
    }

    if (spec.shape === 'pebble') {
      const count = spec.spawnCount || 6;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const spread = 0.14 + Math.random() * 0.06;
        const px = x + Math.cos(angle) * spread;
        const pz = z + Math.sin(angle) * spread;
        const py = y + (Math.random() - 0.5) * 0.10;
        this.poops.push({
          id: nextEntityId++,
          typeId,
          spec,
          nodes: [
            {
              x: px,
              y: py,
              z: pz,
              vx: (Math.random() - 0.5) * 1.6,
              vy: (Math.random() - 0.3) * 1.0,
              vz: (Math.random() - 0.5) * 1.6,
              r: spec.radius * (0.85 + Math.random() * 0.3),
            },
          ],
          yaw: Math.random() * Math.PI * 2,
          tiltX: (Math.random() - 0.5) * 0.3,
          tiltZ: (Math.random() - 0.5) * 0.3,
          angVel: (Math.random() - 0.5) * 5,
          inWater: false,
          expression: 'happy',
          blinkTimer: 1.5 + Math.random() * 3,
          age: 0,
        });
      }
      if (onAudio) onAudio('pebbles');
      this.addPopup(x, y + 0.2, z, 'PLOP PLOP !', '#8d5b34');
      return;
    }

    if (spec.shape === 'chain') {
      const segs = spec.segments || 4;
      const yaw = Math.random() * Math.PI * 2;
      const dx = Math.cos(yaw);
      const dz = Math.sin(yaw);
      const nodes = [];
      for (let i = 0; i < segs; i++) {
        const offset = (i - (segs - 1) / 2) * spec.segDist;
        nodes.push({
          x: x + dx * offset,
          y: y + Math.sin(i * 0.8) * 0.03,
          z: z + dz * offset,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -0.3,
          vz: (Math.random() - 0.5) * 0.6,
          r: spec.radius * (i === 0 || i === segs - 1 ? 0.92 : 1.02),
        });
      }
      this.poops.push({
        id: nextEntityId++,
        typeId,
        spec,
        nodes,
        yaw,
        tiltX: 0,
        tiltZ: 0,
        angVel: 0,
        inWater: false,
        expression: 'happy',
        blinkTimer: 2 + Math.random() * 2,
        age: 0,
      });
      if (onAudio) onAudio('fart', 0.85);
      this.addPopup(x, y + 0.22, z, 'LA BÛCHE !', '#6b3e1f');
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
          z,
          vx: (Math.random() - 0.5) * 0.7,
          vy: -0.2,
          vz: (Math.random() - 0.5) * 0.7,
          r: spec.radius,
        },
      ],
      yaw: (Math.random() - 0.5) * 0.8,
      tiltX: (Math.random() - 0.5) * 0.2,
      tiltZ: (Math.random() - 0.5) * 0.2,
      angVel: (Math.random() - 0.5) * 2.2,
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
    this.addPopup(x, y + 0.24, z, labelMap[typeId] || 'PROUT !', spec.baseColor);
  }

  spawnToiletPaper(x = 0, y = 2.15, z = 0, onAudio = null) {
    if (this.papers.length > 10) {
      this.papers.shift();
    }
    const segs = 5;
    const segDist = 0.088;
    const yaw = Math.random() * Math.PI * 2;
    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const nodes = [];
    for (let i = 0; i < segs; i++) {
      const offset = (i - 2) * segDist;
      nodes.push({
        x: x + dx * offset,
        y: y + Math.sin(i * 0.6) * 0.02,
        z: z + dz * offset,
        vx: (Math.random() - 0.5) * 0.5,
        vy: -0.2,
        vz: (Math.random() - 0.5) * 0.5,
        r: 0.042,
      });
    }
    this.papers.push({
      id: nextEntityId++,
      nodes,
      segDist,
      soggy: 0,
      tint: [255, 255, 255],
      inWater: false,
      age: 0,
    });
    if (onAudio) onAudio('pop');
    this.addPopup(x, y + 0.16, z, 'PAPIER !', '#5b7285');
  }

  addPopup(x, y, z, text, color = '#22303c', scale = 1.0) {
    this.popups.push({
      x,
      y,
      z,
      vy: 0.55,
      text,
      color,
      scale,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  spawnFx(x, y, z, vx, vy, vz, color, radius, life, kind = 'bubble') {
    if (this.fx.length > 180) return;
    this.fx.push({ x, y, z, vx, vy, vz, color, radius, life, maxLife: life, kind });
  }

  spawnSplashBubbles(x, y, z = 0, count = 8) {
    for (let i = 0; i < count; i++) {
      this.spawnFx(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.12,
        z + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 1.4,
        0.5 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.4,
        'rgba(255,255,255,0.85)',
        0.025 + Math.random() * 0.028,
        0.55 + Math.random() * 0.4,
        'bubble'
      );
    }
  }

  /**
   * Spawn a burst of transient glossy airborne liquid droplets in a splash crown.
   */
  spawnLiquidSplash(x, y, z, intensity = 1.0, rgb = [46, 196, 255]) {
    const count = Math.round(clamp(16 + intensity * 24, 14, 48));
    const velScale = Math.sqrt(clamp(intensity, 0.3, 2.2));
    const rCol = rgb[0] ?? 46;
    const gCol = rgb[1] ?? 196;
    const bCol = rgb[2] ?? 255;

    for (let k = 0; k < count; k++) {
      if (this.splashDrops.length >= 180) {
        this.splashDrops.shift();
      }
      const angle = (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const ringR = 0.04 + Math.random() * 0.10;
      const vHoriz = (0.45 + Math.random() * 1.20) * velScale;
      const vy = (1.4 + Math.random() * 2.0) * velScale;
      const maxLife = 0.75 + Math.random() * 0.45;

      this.splashDrops.push({
        x: x + Math.cos(angle) * ringR,
        y: y + 0.01 + Math.random() * 0.04,
        z: z + Math.sin(angle) * ringR,
        vx: Math.cos(angle) * vHoriz,
        vy,
        vz: Math.sin(angle) * vHoriz,
        r: 0.015 + Math.random() * 0.017,
        rgb: [rCol, gCol, bCol],
        life: maxLife,
        maxLife,
      });
    }
  }

  tryGrab(wx, wy, wz = 0) {
    let best = null;
    let bestDist = 0.42;

    for (let i = this.poops.length - 1; i >= 0; i--) {
      const p = this.poops[i];
      for (let k = 0; k < p.nodes.length; k++) {
        const n = p.nodes[k];
        const d = Math.hypot(wx - n.x, wy - n.y, wz - n.z) - n.r * 0.7;
        if (d < bestDist) {
          bestDist = d;
          best = {
            kind: 'poop',
            entity: p,
            nodeIndex: k,
            offsetX: n.x - wx,
            offsetY: n.y - wy,
            offsetZ: n.z - wz,
          };
        }
      }
    }

    for (let i = this.papers.length - 1; i >= 0; i--) {
      const tp = this.papers[i];
      for (let k = 0; k < tp.nodes.length; k++) {
        const n = tp.nodes[k];
        const d = Math.hypot(wx - n.x, wy - n.y, wz - n.z) - 0.07;
        if (d < bestDist) {
          bestDist = d;
          best = {
            kind: 'paper',
            entity: tp,
            nodeIndex: k,
            offsetX: n.x - wx,
            offsetY: n.y - wy,
            offsetZ: n.z - wz,
          };
        }
      }
    }

    this.grabbed = best;
    return best;
  }

  releaseGrab() {
    this.grabbed = null;
  }

  buildFluidColliders(pointer = {}) {
    const colliders = [];

    for (const p of this.poops) {
      for (const n of p.nodes) {
        colliders.push({
          x: n.x,
          y: n.y,
          z: n.z,
          radius: n.r * 0.92,
          vx: n.vx,
          vy: n.vy,
          vz: n.vz,
          dyeRgb: p.spec.dyeRgb,
          dyeStrength: p.spec.dyeStrength,
          splashBoost: p.typeId === 'mega' ? 1.35 : 1.08,
        });
      }
    }

    for (const tp of this.papers) {
      for (const n of tp.nodes) {
        colliders.push({
          x: n.x,
          y: n.y,
          z: n.z,
          radius: 0.045,
          vx: n.vx * 0.5,
          vy: n.vy * 0.5,
          vz: n.vz * 0.5,
          softPush: true,
          splashBoost: 0.5,
        });
      }
    }

    if (this.plunger.active) {
      colliders.push({
        x: this.plunger.x,
        y: this.plunger.y,
        z: this.plunger.z,
        radius: 0.16,
        vx: clamp(this.plunger.vx * 0.85, -4.5, 4.5),
        vy: clamp(this.plunger.vy * 0.95, -5.0, 5.0),
        vz: clamp(this.plunger.vz * 0.85, -4.5, 4.5),
        splashBoost: 1.05,
      });
    } else if (pointer.down && !this.grabbed) {
      colliders.push({
        x: pointer.x ?? 0,
        y: pointer.y ?? 1.0,
        z: pointer.z ?? 0,
        radius: 0.11,
        vx: pointer.vx ?? 0,
        vy: pointer.vy ?? 0,
        vz: pointer.vz ?? 0,
        softPush: true,
        splashBoost: 1.15,
      });
    }

    return colliders;
  }

  step(dt, fluid, pointer = {}, flushing = false, callbacks = {}) {
    const drainOpen = fluid.drainOpen;
    const rimY = getRimY();
    const bowlBottomY = getBowlBottomY();
    const style = getToiletStyle3D();
    const bowlRimInnerR = bowlInnerRadius(rimY);
    const swirlMaxR = bowlRimInnerR + 0.10;
    const gravity = -9.6;
    const now = performance.now() * 0.001;
    const ptrX = pointer.x ?? 0;
    const ptrY = pointer.y ?? 1.5;
    const ptrZ = pointer.z ?? 0;
    const waterStats = fluid.getWaterStats();

    // 1. Update 3D Plunger position & pump detection
    if (this.plunger.active) {
      const targetX = clamp(ptrX, -1.4, 1.4);
      const targetY = clamp(ptrY, bowlBottomY + 0.03, rimY + 1.10);
      const targetZ = clamp(ptrZ, -1.2, 1.4);
      const dx = targetX - this.plunger.x;
      const dy = targetY - this.plunger.y;
      const dz = targetZ - this.plunger.z;
      const invDt = 1.0 / Math.max(dt, 0.008);

      this.plunger.vx = clamp(dx * invDt, -9, 9);
      this.plunger.vy = clamp(dy * invDt, -9, 9);
      this.plunger.vz = clamp(dz * invDt, -9, 9);
      this.plunger.x += dx * 0.45;
      this.plunger.y += dy * 0.45;
      this.plunger.z += dz * 0.45;

      const rHoriz = Math.hypot(this.plunger.x, this.plunger.z);
      const inBowl = rHoriz < bowlRimInnerR - 0.04 && this.plunger.y < rimY - 0.07;
      const throatY = bowlBottomY + 0.33;
      const nearThroat = rHoriz < style.rBot + 0.20 && this.plunger.y < throatY;
      const targetSquish = nearThroat ? clamp((throatY - this.plunger.y) / 0.25, 0, 1) : 0;
      this.plunger.squish += (targetSquish - this.plunger.squish) * 0.35;

      if (nearThroat && this.plunger.vy < -1.1 && !this.plunger.wasDownInBowl) {
        this.plunger.wasDownInBowl = true;
        if (callbacks.onPlunger) callbacks.onPlunger(false);
        this.spawnSplashBubbles(this.plunger.x, this.plunger.y, this.plunger.z, 7);
        fluid.triggerSplash(this.plunger.x, this.plunger.z, 1.35, 0.20);
        this.spawnLiquidSplash(
          this.plunger.x,
          fluid.getSurfaceHeightAt(this.plunger.x, this.plunger.z),
          this.plunger.z,
          1.2,
          waterStats.rgb
        );
      } else if (
        inBowl &&
        this.plunger.wasDownInBowl &&
        this.plunger.vy > 1.1 &&
        now - this.plunger.lastPumpTime > 0.24
      ) {
        this.plunger.wasDownInBowl = false;
        this.plunger.lastPumpTime = now;
        if (callbacks.onPlunger) callbacks.onPlunger(true);
        this.addPopup(0, 1.72, 0, 'SCHLOP !', '#e63946', 1.1);
        this.spawnSplashBubbles(this.plunger.x, this.plunger.y, this.plunger.z, 12);
        fluid.triggerSplash(this.plunger.x, this.plunger.z, 1.35, 0.20);
        this.spawnLiquidSplash(
          this.plunger.x,
          fluid.getSurfaceHeightAt(this.plunger.x, this.plunger.z),
          this.plunger.z,
          1.2,
          waterStats.rgb
        );

        for (const p of this.poops) {
          for (const n of p.nodes) {
            const dist = Math.hypot(n.x - this.plunger.x, n.y - this.plunger.y, n.z - this.plunger.z);
            if (dist < 0.7) {
              n.vy += 1.55;
              n.vx += (Math.random() - 0.5) * 1.2;
              n.vz += (Math.random() - 0.5) * 1.2;
            }
          }
        }

        if (this.clogged) {
          this.unclogProgress++;
          if (this.unclogProgress >= 3) {
            this.clogged = false;
            this.unclogProgress = 0;
            this.unclogCooldown = 3.0;
            this.addPopup(0, 1.88, 0, 'DÉBOUCHÉ ! 🎉', '#2b9348', 1.4);
            this.spawnSplashBubbles(0, 0.72, 0, 24);
            if (callbacks.onUnclog) callbacks.onUnclog();
          } else {
            const rem = 3 - this.unclogProgress;
            this.addPopup(0, 1.92, 0, `ENCORE ${rem} !`, '#f77f00', 1.2);
          }
        }
      }

      if (!inBowl) {
        this.plunger.wasDownInBowl = false;
      }
    } else if (pointer.down && !this.grabbed) {
      const ptrSpeed = Math.hypot(pointer.vx || 0, pointer.vy || 0, pointer.vz || 0);
      const handSurfY = fluid.getSurfaceHeightAt(ptrX, ptrZ);
      if (
        ptrSpeed > 1.5 &&
        now - this._lastHandSplashTime > 0.09 &&
        Math.hypot(ptrX, ptrZ) < bowlRimInnerR &&
        Math.abs(ptrY - handSurfY) < 0.22
      ) {
        this._lastHandSplashTime = now;
        fluid.triggerSplash(ptrX, ptrZ, 0.6, 0.12);
        this.spawnLiquidSplash(ptrX, handSurfY, ptrZ, 0.55, waterStats.rgb);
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
        const sample = fluid.sampleFluidAt(n.x, n.y, n.z);
        const submerged = sample.submerged > 0
          ? clamp((sample.surfaceY - (n.y - n.r)) / (2.0 * n.r), 0, 1)
          : 0;
        if (submerged > 0.25) anySubmerged = true;

        n.vy += gravity * dt;

        if (submerged > 0.02) {
          const buoyancyAcc = (-gravity / p.spec.density) * submerged;
          n.vy += buoyancyAcc * dt;

          const horizDrag = 4.2 * submerged;
          const vertDrag = 7.5 * submerged;
          n.vx += (sample.vx - n.vx) * horizDrag * dt;
          n.vy += (sample.vy - n.vy) * vertDrag * dt;
          n.vz += (sample.vz - n.vz) * horizDrag * dt;

          p.angVel *= 0.92;
        }

        // 3D swirling vortex & drain suction when flushing & unclogged
        const rHoriz = Math.hypot(n.x, n.z);
        if (flushing && !this.clogged && n.y < rimY && rHoriz < swirlMaxR) {
          const invR = 1.0 / (rHoriz + 0.04);
          const tx = -n.z * invR;
          const tz = n.x * invR;
          const swirl = n.y < bowlBottomY + 0.60 ? 11.0 : 6.5;
          n.vx += tx * swirl * dt;
          n.vz += tz * swirl * dt;

          const dx = -n.x;
          const dy = (bowlBottomY - 0.13) - n.y;
          const dz = -n.z;
          const d = Math.hypot(dx, dy, dz) + 0.08;
          const pull = n.y < bowlBottomY + 0.23 ? 16.0 : 8.5;
          n.vx += (dx / d) * pull * dt;
          n.vy += (dy / d) * pull * dt;
          n.vz += (dz / d) * pull * dt;
          p.angVel += 10.0 * dt;
        }

        // 3D pointer grab spring tether
        if (isGrabbed && this.grabbed.nodeIndex === k) {
          const tx = ptrX + (this.grabbed.offsetX || 0);
          const ty = ptrY + (this.grabbed.offsetY || 0);
          const tz = ptrZ + (this.grabbed.offsetZ || 0);
          const stiffness = 135.0;
          const damping = 14.0;
          n.vx += ((tx - n.x) * stiffness - n.vx * damping) * dt;
          n.vy += ((ty - n.y) * stiffness - n.vy * damping) * dt;
          n.vz += ((tz - n.z) * stiffness - n.vz * damping) * dt;
        }

        // Plunger physical push on poops
        if (this.plunger.active) {
          const dx = n.x - this.plunger.x;
          const dy = n.y - this.plunger.y;
          const dz = n.z - this.plunger.z;
          const minD = n.r + 0.15;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < minD * minD && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const nz = dz / d;
            const overlap = (minD - d) * 0.6;
            n.x += nx * overlap;
            n.y += ny * overlap;
            n.z += nz * overlap;
            n.vx += this.plunger.vx * 0.35 + nx * 1.4;
            n.vy += this.plunger.vy * 0.35 + ny * 1.4;
            n.vz += this.plunger.vz * 0.35 + nz * 1.4;
          }
        }

        n.vx *= 0.994;
        n.vy *= 0.994;
        n.vz *= 0.994;
        const sp = Math.hypot(n.vx, n.vy, n.vz);
        if (sp > 10.5) {
          const s = 10.5 / sp;
          n.vx *= s;
          n.vy *= s;
          n.vz *= s;
        }
        if (sp > maxSpeed) maxSpeed = sp;

        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.z += n.vz * dt;

        const hit = resolveNodeEnvironment3D(n, n.r, drainOpen && !this.clogged, 0.28, 0.86);
        if (hit && sp > 2.4 && !anySubmerged && callbacks.onBounce) {
          callbacks.onBounce(sp);
        }
      }

      // Articulated chain distance constraints (La Bûche)
      if (p.nodes.length > 1) {
        const targetD = p.spec.segDist;
        for (let iter = 0; iter < 6; iter++) {
          for (let k = 0; k < p.nodes.length - 1; k++) {
            const a = p.nodes[k];
            const b = p.nodes[k + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dz = b.z - a.z;
            const dist = Math.hypot(dx, dy, dz) + 1e-6;
            const diff = (dist - targetD) / dist;
            const cx = dx * 0.5 * diff;
            const cy = dy * 0.5 * diff;
            const cz = dz * 0.5 * diff;
            a.x += cx; a.y += cy; a.z += cz;
            b.x -= cx; b.y -= cy; b.z -= cz;
            a.vx += (cx / dt) * 0.15; a.vy += (cy / dt) * 0.15; a.vz += (cz / dt) * 0.15;
            b.vx -= (cx / dt) * 0.15; b.vy -= (cy / dt) * 0.15; b.vz -= (cz / dt) * 0.15;
          }
        }
      }

      // Splash entry event (air -> water)
      if (anySubmerged && !p.inWater) {
        const n0 = p.nodes[0];
        const impact = Math.abs(n0.vy) + Math.hypot(n0.vx, n0.vz) * 0.35;
        if (impact > 0.45) {
          const massScale =
            p.typeId === 'mega'
              ? 1.65
              : p.typeId === 'pebbles'
                ? 0.65
                : p.typeId === 'log'
                  ? 1.25
                  : 1.0;
          const intensity = clamp(impact * 0.35 * massScale, 0.45, 2.0);
          const surfY = fluid.getSurfaceHeightAt(n0.x, n0.z);
          fluid.triggerSplash(n0.x, n0.z, intensity, p.typeId === 'mega' ? 0.24 : 0.16);
          this.spawnLiquidSplash(n0.x, surfY || n0.y, n0.z, intensity, waterStats.rgb);

          if (impact > 0.75) {
            if (callbacks.onSplash) callbacks.onSplash(clamp(impact * 0.28 * massScale, 0.2, 1.5));
            if (impact * massScale > 1.8) {
              this.addPopup(
                n0.x,
                n0.y + 0.24,
                n0.z,
                p.typeId === 'mega' ? 'KABLOOSH !!' : 'PLOUF !',
                '#1676b3',
                p.typeId === 'mega' ? 1.35 : 1.0
              );
            }
            this.spawnSplashBubbles(n0.x, n0.y, n0.z, p.typeId === 'mega' ? 16 : 7);
          }
        }
      }
      p.inWater = anySubmerged;

      if (p.nodes.length === 1) {
        p.yaw += p.angVel * dt;
        if (anySubmerged && !flushing && !isGrabbed) {
          p.tiltX *= 0.94;
          p.tiltZ *= 0.94;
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

      // Special ambient particles
      if (p.spec.fxType && Math.random() < 0.22) {
        const n0 = p.nodes[0];
        if (p.spec.fxType === 'toxic') {
          this.spawnFx(
            n0.x + (Math.random() - 0.5) * 0.2,
            n0.y + 0.08,
            n0.z + (Math.random() - 0.5) * 0.2,
            (Math.random() - 0.5) * 0.2, 0.55 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2,
            '#80ff44', 0.03 + Math.random() * 0.02, 0.9, 'bubble'
          );
        } else if (p.spec.fxType === 'sparkle') {
          const cols = ['#ff77c8', '#ffe66d', '#70d6ff', '#c77dff'];
          this.spawnFx(
            n0.x + (Math.random() - 0.5) * 0.28,
            n0.y + (Math.random() - 0.5) * 0.2,
            n0.z + (Math.random() - 0.5) * 0.28,
            (Math.random() - 0.5) * 0.4, 0.4 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4,
            cols[Math.floor(Math.random() * cols.length)], 0.045, 0.8, 'star'
          );
        } else if (p.spec.fxType === 'steam' && anySubmerged) {
          this.spawnFx(
            n0.x + (Math.random() - 0.5) * 0.16,
            n0.y + 0.1,
            n0.z + (Math.random() - 0.5) * 0.16,
            (Math.random() - 0.5) * 0.25, 0.8 + Math.random() * 0.5, (Math.random() - 0.5) * 0.25,
            'rgba(255,255,255,0.75)', 0.05 + Math.random() * 0.03, 0.75, 'steam'
          );
        } else if (p.spec.fxType === 'gold') {
          this.spawnFx(
            n0.x + (Math.random() - 0.5) * 0.22,
            n0.y + (Math.random() - 0.5) * 0.2,
            n0.z + (Math.random() - 0.5) * 0.22,
            0, 0.3, 0,
            '#fff3b0', 0.042, 0.6, 'star'
          );
        }
      }

      // Evacuate flushed poops
      if (drainOpen && !this.clogged) {
        const head = p.nodes[0];
        if (
          head.y < bowlBottomY - 0.27 ||
          (head.y < bowlBottomY - 0.19 && Math.hypot(head.x, head.z) < style.rBot)
        ) {
          if (isGrabbed) this.grabbed = null;
          this.poops.splice(i, 1);
          this.flushedCount++;
          continue;
        }
      }
    }

    // 3. 3D Poop-to-Poop soft sphere collisions
    for (let i = 0; i < this.poops.length; i++) {
      for (let j = i + 1; j < this.poops.length; j++) {
        const pa = this.poops[i];
        const pb = this.poops[j];
        for (const a of pa.nodes) {
          for (const b of pb.nodes) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dz = b.z - a.z;
            const minD = (a.r + b.r) * 0.88;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < minD * minD && d2 > 1e-7) {
              const d = Math.sqrt(d2);
              const nx = dx / d;
              const ny = dy / d;
              const nz = dz / d;
              const overlap = (minD - d) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              a.z -= nz * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;
              b.z += nz * overlap;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const rvz = b.vz - a.vz;
              const vn = rvx * nx + rvy * ny + rvz * nz;
              if (vn < 0) {
                const imp = -0.6 * vn;
                a.vx -= imp * nx;
                a.vy -= imp * ny;
                a.vz -= imp * nz;
                b.vx += imp * nx;
                b.vy += imp * ny;
                b.vz += imp * nz;
              }
            }
          }
        }
      }
    }

    // 4. Step Floppy 3D Toilet Paper strips
    for (let i = this.papers.length - 1; i >= 0; i--) {
      const tp = this.papers[i];
      tp.age += dt;
      const isGrabbed = this.grabbed && this.grabbed.kind === 'paper' && this.grabbed.entity === tp;
      let tpSubmerged = false;

      for (let k = 0; k < tp.nodes.length; k++) {
        const n = tp.nodes[k];
        const sample = fluid.sampleFluidAt(n.x, n.y, n.z);

        n.vy += gravity * (0.38 + tp.soggy * 0.45) * dt;

        if (sample.submerged > 0.1) {
          tpSubmerged = true;
          tp.soggy = Math.min(1, tp.soggy + dt * 0.16);
          const absorb = dt * 0.35;
          tp.tint[0] += (waterStats.rgb[0] * 0.35 + 255 * 0.65 - tp.tint[0]) * absorb;
          tp.tint[1] += (waterStats.rgb[1] * 0.35 + 255 * 0.65 - tp.tint[1]) * absorb;
          tp.tint[2] += (waterStats.rgb[2] * 0.35 + 255 * 0.65 - tp.tint[2]) * absorb;

          const buoy = (-gravity * (0.98 - tp.soggy * 0.14)) * sample.submerged;
          n.vy += buoy * dt;
          n.vx += (sample.vx - n.vx) * 5.2 * sample.submerged * dt;
          n.vy += (sample.vy - n.vy) * 5.2 * sample.submerged * dt;
          n.vz += (sample.vz - n.vz) * 5.2 * sample.submerged * dt;
        } else {
          n.vx *= 0.96;
          n.vy *= 0.96;
          n.vz *= 0.96;
        }

        const rHoriz = Math.hypot(n.x, n.z);
        if (flushing && !this.clogged && n.y < rimY && rHoriz < swirlMaxR) {
          const invR = 1.0 / (rHoriz + 0.04);
          n.vx += (-n.z * invR) * 8.0 * dt;
          n.vz += (n.x * invR) * 8.0 * dt;

          const dx = -n.x;
          const dy = (bowlBottomY - 0.13) - n.y;
          const dz = -n.z;
          const d = Math.hypot(dx, dy, dz) + 0.08;
          n.vx += (dx / d) * 14.0 * dt;
          n.vy += (dy / d) * 14.0 * dt;
          n.vz += (dz / d) * 14.0 * dt;
        }

        if (isGrabbed && this.grabbed.nodeIndex === k) {
          const tx = ptrX + (this.grabbed.offsetX || 0);
          const ty = ptrY + (this.grabbed.offsetY || 0);
          const tz = ptrZ + (this.grabbed.offsetZ || 0);
          n.vx += ((tx - n.x) * 110 - n.vx * 12) * dt;
          n.vy += ((ty - n.y) * 110 - n.vy * 12) * dt;
          n.vz += ((tz - n.z) * 110 - n.vz * 12) * dt;
        }

        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.z += n.vz * dt;
        resolveNodeEnvironment3D(n, n.r, drainOpen && !this.clogged, 0.1, 0.8);
      }

      for (let iter = 0; iter < 4; iter++) {
        for (let k = 0; k < tp.nodes.length - 1; k++) {
          const a = tp.nodes[k];
          const b = tp.nodes[k + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dy, dz) + 1e-6;
          const diff = (dist - tp.segDist) / dist;
          a.x += dx * 0.5 * diff;
          a.y += dy * 0.5 * diff;
          a.z += dz * 0.5 * diff;
          b.x -= dx * 0.5 * diff;
          b.y -= dy * 0.5 * diff;
          b.z -= dz * 0.5 * diff;
        }
      }

      if (tpSubmerged && !tp.inWater) {
        const n0 = tp.nodes[0];
        const surfY = fluid.getSurfaceHeightAt(n0.x, n0.z);
        fluid.triggerSplash(n0.x, n0.z, 0.4, 0.12);
        this.spawnLiquidSplash(n0.x, surfY || n0.y, n0.z, 0.4, waterStats.rgb);
      }
      tp.inWater = tpSubmerged;

      if (drainOpen && !this.clogged) {
        const head = tp.nodes[0];
        if (
          head.y < bowlBottomY - 0.27 ||
          (head.y < bowlBottomY - 0.19 && Math.hypot(head.x, head.z) < style.rBot)
        ) {
          if (isGrabbed) this.grabbed = null;
          this.papers.splice(i, 1);
        }
      }
    }

    // 5. Evaluate Clog Status in lower bowl
    let blockage = 0;
    const clogR = bowlRimInnerR - 0.06;
    for (const p of this.poops) {
      const n0 = p.nodes[0];
      if (Math.hypot(n0.x, n0.z) < clogR && n0.y >= bowlBottomY - 0.08 && n0.y < rimY - 0.30) {
        blockage += p.spec.clogWeight;
      }
    }
    for (const tp of this.papers) {
      const mid = tp.nodes[2] || tp.nodes[0];
      if (Math.hypot(mid.x, mid.z) < clogR && mid.y >= bowlBottomY - 0.08 && mid.y < rimY - 0.23) {
        blockage += 1.05;
      }
    }
    this.clogStrength = blockage;
    if (this.unclogCooldown > 0) {
      this.unclogCooldown = Math.max(0, this.unclogCooldown - dt);
    }

    if (!this.clogged && this.unclogCooldown <= 0 && blockage >= 2.75 && !drainOpen) {
      this.clogged = true;
      this.unclogProgress = 0;
      this.addPopup(0, 1.75, 0, 'OH NON ! BOUCHÉ ! 🚨', '#c92a2a', 1.25);
      if (callbacks.onClog) callbacks.onClog();
    } else if (this.clogged && blockage < 1.0) {
      this.clogged = false;
      this.unclogProgress = 0;
    }

    // 6. Step FX particles, airborne liquid splash droplets & floating popups
    const dropBowlR = bowlInnerRadius(clamp(fluid.baseLevel, bowlBottomY, rimY));
    for (let i = this.splashDrops.length - 1; i >= 0; i--) {
      const d = this.splashDrops[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.splashDrops.splice(i, 1);
        continue;
      }
      d.vy += -11.5 * dt;
      d.vx *= 0.992;
      d.vy *= 0.992;
      d.vz *= 0.992;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;

      const r = Math.hypot(d.x, d.z);
      if (r > 1.25 && r > 1e-4) {
        const s = 1.25 / r;
        d.x *= s;
        d.z *= s;
        const nx = d.x / 1.25;
        const nz = d.z / 1.25;
        const vn = d.vx * nx + d.vz * nz;
        if (vn > 0) {
          d.vx -= 1.4 * vn * nx;
          d.vz -= 1.4 * vn * nz;
        }
      }

      const surfY = fluid.getSurfaceHeightAt(d.x, d.z);
      if (d.vy < 0 && d.y <= surfY) {
        if (r <= dropBowlR) {
          fluid.addTinyRipple(d.x, d.z, -0.35);
        }
        this.splashDrops.splice(i, 1);
      }
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.fx.splice(i, 1);
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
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

  clearAll() {
    this.poops = [];
    this.papers = [];
    this.fx = [];
    this.splashDrops = [];
    this.popups = [];
    this._lastHandSplashTime = 0;
    this.clogged = false;
    this.clogStrength = 0;
    this.unclogProgress = 0;
    this.unclogCooldown = 0;
    this.grabbed = null;
  }
}
