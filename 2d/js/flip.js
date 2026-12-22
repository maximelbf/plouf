/**
 * 2D FLIP (Fluid-Implicit-Particle) Fluid Simulation
 * Based on the classic staggered MAC-grid PIC/FLIP solver,
 * extended with per-particle RGB pigment mixing, rim flush jets,
 * drain suction, clog backpressure, and two-way rigid-body splashing.
 */

import {
  WORLD_W,
  WORLD_H,
  FLOOR_Y,
  getBowlBottomY,
  getRimY,
  getRestWaterY,
  bowlInnerLeft,
  bowlInnerRight,
  bowlOuterRight,
  isSolidCell,
  isInDrainExit,
  isInBowlCavity,
  clamp,
} from './geometry.js';

const FLUID_CELL = 0;
const AIR_CELL = 1;
const SOLID_CELL = 2;

// Clean sparkling water RGB (0..255)
export const CLEAN_WATER_RGB = [46, 196, 255];

export class FlipFluid {
  constructor(maxParticles = 4800) {
    // Grid resolution tuned for silky 60 FPS (4:3 aspect ratio matching 4.0 x 3.0 world)
    this.fNumX = 104;
    this.fNumY = 78;
    this.h = WORLD_W / 104;
    this.fInvSpacing = 1.0 / this.h;
    this.fNumCells = this.fNumX * this.fNumY;

    // Staggered MAC velocity fields
    this.u = new Float32Array(this.fNumCells);
    this.v = new Float32Array(this.fNumCells);
    this.du = new Float32Array(this.fNumCells);
    this.dv = new Float32Array(this.fNumCells);
    this.prevU = new Float32Array(this.fNumCells);
    this.prevV = new Float32Array(this.fNumCells);
    this.p = new Float32Array(this.fNumCells);
    this.s = new Float32Array(this.fNumCells); // 0 = solid, 1 = fluid/air
    this.cellType = new Int32Array(this.fNumCells);
    this.fluidCells = new Int32Array(this.fNumCells);
    this.numFluidCells = 0;
    this.particleDensity = new Float32Array(this.fNumCells);
    this.particleRestDensity = 0.0;

    // Particle storage tuned for smooth liquid under GPU gooey filter
    this.maxParticles = maxParticles;
    this.numParticles = 0;
    this.particleRadius = 0.31 * this.h;
    this.particlePos = new Float32Array(2 * maxParticles);
    this.particleVel = new Float32Array(2 * maxParticles);
    // Per-particle RGB color (0..255) & dirt factor (0..1)
    this.particleColor = new Float32Array(3 * maxParticles);
    this.particleDirt = new Float32Array(maxParticles);
    // Neighbor count per particle (used by renderer to highlight splashes)
    this.particleNeighbors = new Uint8Array(maxParticles);

    // Spatial hash grid for fast O(N) particle separation & color diffusion
    this.pInvSpacing = 1.0 / (2.2 * this.particleRadius);
    this.pNumX = Math.floor(WORLD_W * this.pInvSpacing) + 1;
    this.pNumY = Math.floor(WORLD_H * this.pInvSpacing) + 1;
    this.pNumCells = this.pNumX * this.pNumY;

    this.numCellParticles = new Int32Array(this.pNumCells);
    this.firstCellParticle = new Int32Array(this.pNumCells + 1);
    this.cellParticleIds = new Int32Array(maxParticles);

    this.drainOpen = false;
    this.gravity = -9.8;
    this.flipRatio = 0.80;
    this.overRelaxation = 1.88;
    this.numPressureIters = 16;
    this.numParticleIters = 1;

    this.rebuildSolidMask(false);
    this.fillBowlClean();
  }

  /** Recomputes solid cell mask (called on init and whenever drain valve opens/closes) */
  rebuildSolidMask(drainOpen) {
    this.drainOpen = drainOpen;
    const n = this.fNumY;
    const h = this.h;
    for (let i = 0; i < this.fNumX; i++) {
      const cx = (i + 0.5) * h;
      for (let j = 0; j < this.fNumY; j++) {
        const cy = (j + 0.5) * h;
        const solid = isSolidCell(cx, cy, drainOpen);
        this.s[i * n + j] = solid ? 0.0 : 1.0;
      }
    }
  }

  /** Spawns a single water particle */
  addParticle(x, y, vx = 0, vy = 0, rgb = CLEAN_WATER_RGB, dirt = 0) {
    if (this.numParticles >= this.maxParticles) return -1;
    const idx = this.numParticles++;
    this.particlePos[2 * idx] = x;
    this.particlePos[2 * idx + 1] = y;
    this.particleVel[2 * idx] = vx;
    this.particleVel[2 * idx + 1] = vy;
    this.particleColor[3 * idx] = rgb[0];
    this.particleColor[3 * idx + 1] = rgb[1];
    this.particleColor[3 * idx + 2] = rgb[2];
    this.particleDirt[idx] = dirt;
    return idx;
  }

  /** Removes particle at index using O(1) swap-with-last */
  removeParticle(idx) {
    const last = --this.numParticles;
    if (idx !== last) {
      this.particlePos[2 * idx] = this.particlePos[2 * last];
      this.particlePos[2 * idx + 1] = this.particlePos[2 * last + 1];
      this.particleVel[2 * idx] = this.particleVel[2 * last];
      this.particleVel[2 * idx + 1] = this.particleVel[2 * last + 1];
      this.particleColor[3 * idx] = this.particleColor[3 * last];
      this.particleColor[3 * idx + 1] = this.particleColor[3 * last + 1];
      this.particleColor[3 * idx + 2] = this.particleColor[3 * last + 2];
      this.particleDirt[idx] = this.particleDirt[last];
      this.particleNeighbors[idx] = this.particleNeighbors[last];
    }
  }

  /** Resets water to a fresh, sparkling crystal-clear bowl fill */
  fillBowlClean() {
    this.numParticles = 0;
    this.particleRestDensity = 0.0;
    this.u.fill(0);
    this.v.fill(0);
    this.rebuildSolidMask(false);

    const dx = 2.0 * this.particleRadius;
    const dy = (Math.sqrt(3) / 2.0) * dx;
    const bowlBot = getBowlBottomY();
    const restWaterY = getRestWaterY();
    let row = 0;

    for (let y = bowlBot + this.particleRadius * 1.6; y <= restWaterY; y += dy) {
      const left = bowlInnerLeft(y) + this.particleRadius * 2.2;
      const right = bowlInnerRight(y) - this.particleRadius * 2.2;
      const offset = (row % 2) * (dx * 0.5);
      for (let x = left + offset; x <= right; x += dx) {
        this.addParticle(
          x + (Math.random() - 0.5) * 0.004,
          y + (Math.random() - 0.5) * 0.004,
          0,
          0,
          CLEAN_WATER_RGB,
          0
        );
      }
      row++;
    }
  }

  /** Spawns fresh blue water jets from under the left and right toilet rim */
  injectRimJets(countPerSide = 4, speed = 3.2) {
    const rimY = getRimY();
    const jetY = rimY - 0.09;
    const leftX = bowlInnerLeft(jetY) + 0.05;
    const rightX = bowlInnerRight(jetY) - 0.09;

    for (let k = 0; k < countPerSide; k++) {
      // Left rim jet angling right-down along bowl wall
      this.addParticle(
        leftX + Math.random() * 0.06,
        jetY - Math.random() * 0.05,
        speed * (0.65 + Math.random() * 0.3),
        -speed * (0.6 + Math.random() * 0.25),
        CLEAN_WATER_RGB,
        0
      );
      // Right rim jet angling left-down along bowl wall
      this.addParticle(
        rightX - Math.random() * 0.06,
        jetY - Math.random() * 0.05,
        -speed * (0.75 + Math.random() * 0.3),
        -speed * (0.55 + Math.random() * 0.25),
        CLEAN_WATER_RGB,
        0
      );
    }
  }

  /** Step 1: Integrate particle gravity, flush suction / clog churning, and positions */
  integrateParticles(dt, flushing, clogged) {
    const maxSpeed = 11.5;
    const maxSpeedSq = maxSpeed * maxSpeed;
    const rimY = getRimY();
    const bowlBot = getBowlBottomY();

    for (let i = 0; i < this.numParticles; i++) {
      const ix = 2 * i;
      const iy = ix + 1;
      let px = this.particlePos[ix];
      let py = this.particlePos[iy];
      let vx = this.particleVel[ix];
      let vy = this.particleVel[iy];

      // Gravity
      vy += dt * this.gravity;

      // Flush suction or clogged churn
      if (flushing) {
        if (!clogged) {
          // Strong vortex pull toward the drain throat and down-left through siphon
          if (py < rimY - 0.18 && px > 1.0 && px < 3.45) {
            const targetX = py > bowlBot ? 1.80 : 1.05;
            const targetY = py > bowlBot ? 0.45 : 0.28;
            const dx = targetX - px;
            const dy = targetY - py;
            const dist = Math.hypot(dx, dy) + 0.12;
            const strength = py < bowlBot + 0.16 ? 26.0 : 11.0;
            vx += (dx / dist) * strength * dt;
            vy += (dy / dist) * strength * dt;
          }
        } else {
          // Clogged! Water churns turbulently near bottom & rises!
          if (py < bowlBot + 0.40 && px > 1.32 && px < 2.80) {
            vx += (Math.random() - 0.5) * 14.0 * dt;
            vy += 4.5 * dt;
          }
        }
      }

      // Clamp extreme velocities
      const spSq = vx * vx + vy * vy;
      if (spSq > maxSpeedSq) {
        const s = maxSpeed / Math.sqrt(spSq);
        vx *= s;
        vy *= s;
      }

      // Gentle rest velocity damping for silky viscous settling
      vx *= 0.996;
      vy *= 0.996;

      px += vx * dt;
      py += vy * dt;

      this.particlePos[ix] = px;
      this.particlePos[iy] = py;
      this.particleVel[ix] = vx;
      this.particleVel[iy] = vy;
    }

    // Evacuate particles that entered the drain exit while flushing & unclogged
    if (this.drainOpen) {
      for (let i = this.numParticles - 1; i >= 0; i--) {
        const px = this.particlePos[2 * i];
        const py = this.particlePos[2 * i + 1];
        if (isInDrainExit(px, py) || py < 0.21) {
          this.removeParticle(i);
        }
      }
    }

    // Also remove any overflowed particles that fell way off floor corners if overloaded
    if (this.numParticles > this.maxParticles - 60) {
      for (let i = this.numParticles - 1; i >= 0 && this.numParticles > this.maxParticles - 120; i--) {
        const px = this.particlePos[2 * i];
        const py = this.particlePos[2 * i + 1];
        if (!isInBowlCavity(px, py) && py < 0.35) {
          this.removeParticle(i);
        }
      }
    }
  }

  /**
   * Step 2: Push overlapping particles apart using spatial hashing
   * AND gently diffuse RGB color & dirt between neighboring water particles!
   */
  pushParticlesApart(numIters) {
    const colorDiffRate = 0.07;
    this.numCellParticles.fill(0);

    for (let i = 0; i < this.numParticles; i++) {
      const x = this.particlePos[2 * i];
      const y = this.particlePos[2 * i + 1];
      const xi = clamp(Math.floor(x * this.pInvSpacing), 0, this.pNumX - 1);
      const yi = clamp(Math.floor(y * this.pInvSpacing), 0, this.pNumY - 1);
      this.numCellParticles[xi * this.pNumY + yi]++;
    }

    let first = 0;
    for (let i = 0; i < this.pNumCells; i++) {
      first += this.numCellParticles[i];
      this.firstCellParticle[i] = first;
    }
    this.firstCellParticle[this.pNumCells] = first;

    for (let i = 0; i < this.numParticles; i++) {
      const x = this.particlePos[2 * i];
      const y = this.particlePos[2 * i + 1];
      const xi = clamp(Math.floor(x * this.pInvSpacing), 0, this.pNumX - 1);
      const yi = clamp(Math.floor(y * this.pInvSpacing), 0, this.pNumY - 1);
      const cellNr = xi * this.pNumY + yi;
      this.firstCellParticle[cellNr]--;
      this.cellParticleIds[this.firstCellParticle[cellNr]] = i;
    }

    const minDist = 2.0 * this.particleRadius;
    const minDist2 = minDist * minDist;
    const colorDist2 = (minDist * 1.45) * (minDist * 1.45);

    this.particleNeighbors.fill(0);

    for (let iter = 0; iter < numIters; iter++) {
      const doColor = iter === 0;
      for (let i = 0; i < this.numParticles; i++) {
        const px = this.particlePos[2 * i];
        const py = this.particlePos[2 * i + 1];

        const pxi = Math.floor(px * this.pInvSpacing);
        const pyi = Math.floor(py * this.pInvSpacing);
        const x0 = Math.max(pxi - 1, 0);
        const y0 = Math.max(pyi - 1, 0);
        const x1 = Math.min(pxi + 1, this.pNumX - 1);
        const y1 = Math.min(pyi + 1, this.pNumY - 1);

        let nCount = 0;

        for (let xi = x0; xi <= x1; xi++) {
          for (let yi = y0; yi <= y1; yi++) {
            const cellNr = xi * this.pNumY + yi;
            const firstIdx = this.firstCellParticle[cellNr];
            const lastIdx = this.firstCellParticle[cellNr + 1];
            for (let j = firstIdx; j < lastIdx; j++) {
              const id = this.cellParticleIds[j];
              if (id === i) continue;

              const qx = this.particlePos[2 * id];
              const qy = this.particlePos[2 * id + 1];
              let dx = qx - px;
              let dy = qy - py;
              const d2 = dx * dx + dy * dy;

              if (d2 < colorDist2 && doColor) {
                nCount++;
                // Diffuse pigment color organically between adjacent particles
                const c1 = 3 * i;
                const c2 = 3 * id;
                const dr = (this.particleColor[c2] - this.particleColor[c1]) * colorDiffRate;
                const dg = (this.particleColor[c2 + 1] - this.particleColor[c1 + 1]) * colorDiffRate;
                const db = (this.particleColor[c2 + 2] - this.particleColor[c1 + 2]) * colorDiffRate;
                this.particleColor[c1] += dr;
                this.particleColor[c1 + 1] += dg;
                this.particleColor[c1 + 2] += db;
                this.particleColor[c2] -= dr;
                this.particleColor[c2 + 1] -= dg;
                this.particleColor[c2 + 2] -= db;

                const dd = (this.particleDirt[id] - this.particleDirt[i]) * colorDiffRate;
                this.particleDirt[i] += dd;
                this.particleDirt[id] -= dd;

                // Blend velocities slightly between close neighbors for smooth viscous cohesion
                const visc = 0.045;
                const dvx = (this.particleVel[2 * id] - this.particleVel[2 * i]) * visc;
                const dvy = (this.particleVel[2 * id + 1] - this.particleVel[2 * i + 1]) * visc;
                this.particleVel[2 * i] += dvx;
                this.particleVel[2 * i + 1] += dvy;
                this.particleVel[2 * id] -= dvx;
                this.particleVel[2 * id + 1] -= dvy;
              }

              // Gentle short-range surface-tension cohesion
              if (d2 > minDist2 && d2 < colorDist2) {
                const d = Math.sqrt(d2);
                const pull = (0.025 * (d - minDist)) / d;
                dx *= pull;
                dy *= pull;
                this.particlePos[2 * i] += dx;
                this.particlePos[2 * i + 1] += dy;
                this.particlePos[2 * id] -= dx;
                this.particlePos[2 * id + 1] -= dy;
                continue;
              }

              if (d2 > minDist2 || d2 < 1e-9) continue;

              const d = Math.sqrt(d2);
              const s = (0.5 * (minDist - d)) / d;
              dx *= s;
              dy *= s;
              this.particlePos[2 * i] -= dx;
              this.particlePos[2 * i + 1] -= dy;
              this.particlePos[2 * id] += dx;
              this.particlePos[2 * id + 1] += dy;
            }
          }
        }
        if (doColor) {
          this.particleNeighbors[i] = nCount > 255 ? 255 : nCount;
        }
      }
    }
  }

  /**
   * Step 3: Keep particles outside solid cells & apply two-way coupling
   * with moving rigid bodies (poops, toilet paper, plunger, cursor splasher).
   */
  handleParticleCollisions(colliders) {
    const h = this.h;
    const invH = this.fInvSpacing;
    const r = this.particleRadius;
    const n = this.fNumY;

    const minX = 0.08 + r;
    const maxX = WORLD_W - 0.08 - r;
    const minY = FLOOR_Y + r;
    const maxY = WORLD_H - 0.06 - r;
    const bowlBot = getBowlBottomY();
    const rimY = getRimY();

    for (let i = 0; i < this.numParticles; i++) {
      let x = this.particlePos[2 * i];
      let y = this.particlePos[2 * i + 1];
      let vx = this.particleVel[2 * i];
      let vy = this.particleVel[2 * i + 1];

      // Interact with dynamic circle colliders (poops, plunger, cursor hand)
      for (let c = 0; c < colliders.length; c++) {
        const col = colliders[c];
        const dx = x - col.x;
        const dy = y - col.y;
        const distSq = dx * dx + dy * dy;

        // Pigment dye halo (slightly larger than physical radius so color bleeds nicely)
        if (col.dyeRgb && col.dyeStrength > 0) {
          const dyeR = col.radius + 0.10;
          if (distSq < dyeR * dyeR) {
            const factor = col.dyeStrength * (1.0 - Math.sqrt(distSq) / dyeR);
            const ci = 3 * i;
            this.particleColor[ci] += (col.dyeRgb[0] - this.particleColor[ci]) * factor;
            this.particleColor[ci + 1] += (col.dyeRgb[1] - this.particleColor[ci + 1]) * factor;
            this.particleColor[ci + 2] += (col.dyeRgb[2] - this.particleColor[ci + 2]) * factor;
            this.particleDirt[i] = Math.min(1.0, this.particleDirt[i] + factor * 1.4);
          }
        }

        // Physical displacement & splash impulse
        const minD = col.radius + r;
        if (distSq < minD * minD) {
          const dist = Math.sqrt(distSq) + 1e-6;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minD - dist;
          const pushStr = col.pushStrength !== undefined ? col.pushStrength : (col.softPush ? 0.0 : 1.0);
          if (pushStr > 0) {
            x += nx * overlap * pushStr;
            y += ny * overlap * pushStr;
          }
          const boost = col.splashBoost ?? 1.05;
          if (pushStr > 0) {
            const radial = overlap * 16.0 * pushStr;
            vx = vx * 0.25 + (col.vx * boost + nx * radial) * 0.75;
            vy = vy * 0.25 + (col.vy * boost + ny * radial) * 0.75;
          } else {
            // Momentum-only transfer without carving dry air voids
            vx = vx * 0.65 + (col.vx * boost) * 0.35;
            vy = vy * 0.65 + (col.vy * boost) * 0.35;
          }
        }
      }

      // Clamp to room walls
      if (x < minX) { x = minX; if (vx < 0) vx = -vx * 0.2; }
      if (x > maxX) { x = maxX; if (vx > 0) vx = -vx * 0.2; }
      if (y < minY) { y = minY; if (vy < 0) vy = 0; }
      if (y > maxY) { y = maxY; if (vy > 0) vy = 0; }

      // Exact analytic clamping inside the bowl cavity so water hugs the smooth curved walls
      // with zero staircase bleed-over — ONLY when inside the cavity (not when overflowing outside!)
      if (
        y >= bowlBot - 0.02 &&
        y <= rimY - 0.01 &&
        x > bowlInnerLeft(y) - 0.06 &&
        x < bowlInnerRight(y) + 0.06
      ) {
        const xL = bowlInnerLeft(y) + r * 0.9;
        const xR = bowlInnerRight(y) - r * 0.9;
        if (x < xL) {
          x = xL;
          if (vx < 0) vx = 0;
        } else if (x > xR) {
          x = xR;
          if (vx > 0) vx = 0;
        }
        if (!this.drainOpen && y < bowlBot + r * 0.9) {
          y = bowlBot + r * 0.9;
          if (vy < 0) vy = 0;
        }
      }

      // Push out of solid porcelain cells smoothly (2 passes to prevent deep plunger tunneling)
      for (let pass = 0; pass < 2; pass++) {
        const gx = clamp(Math.floor(x * invH), 1, this.fNumX - 2);
        const gy = clamp(Math.floor(y * invH), 1, this.fNumY - 2);
        if (this.s[gx * n + gy] !== 0.0) break;

        let pushX = 0;
        let pushY = 0;
        if (this.s[(gx + 1) * n + gy] > 0) pushX += 1;
        if (this.s[(gx - 1) * n + gy] > 0) pushX -= 1;
        if (this.s[gx * n + (gy + 1)] > 0) pushY += 1;
        if (this.s[gx * n + (gy - 1)] > 0) pushY -= 1;

        if (pushX === 0 && pushY === 0) {
          // Deep inside porcelain: push straight back into the bowl center
          const dx = 1.95 - x;
          const dy = (bowlBot + rimY) * 0.5 - y;
          const d = Math.hypot(dx, dy) + 1e-6;
          pushX = dx / d;
          pushY = dy / d;
        } else {
          const d = Math.hypot(pushX, pushY);
          pushX /= d;
          pushY /= d;
        }

        x += pushX * h * 0.85;
        y += pushY * h * 0.85;

        const vn = vx * pushX + vy * pushY;
        if (vn < 0) {
          vx -= vn * pushX * 1.15;
          vy -= vn * pushY * 1.15;
        }
      }

      this.particlePos[2 * i] = x;
      this.particlePos[2 * i + 1] = y;
      this.particleVel[2 * i] = vx;
      this.particleVel[2 * i + 1] = vy;
    }
  }

  /** Step 4: Compute per-cell particle density for drift compensation */
  updateParticleDensity() {
    const n = this.fNumY;
    const h = this.h;
    const h1 = this.fInvSpacing;
    const h2 = 0.5 * h;
    const d = this.particleDensity;
    d.fill(0.0);

    for (let i = 0; i < this.numParticles; i++) {
      let x = clamp(this.particlePos[2 * i], h, (this.fNumX - 1) * h);
      let y = clamp(this.particlePos[2 * i + 1], h, (this.fNumY - 1) * h);

      const x0 = Math.floor((x - h2) * h1);
      const tx = ((x - h2) - x0 * h) * h1;
      const x1 = Math.min(x0 + 1, this.fNumX - 2);

      const y0 = Math.floor((y - h2) * h1);
      const ty = ((y - h2) - y0 * h) * h1;
      const y1 = Math.min(y0 + 1, this.fNumY - 2);

      const sx = 1.0 - tx;
      const sy = 1.0 - ty;

      if (x0 < this.fNumX && y0 < this.fNumY) d[x0 * n + y0] += sx * sy;
      if (x1 < this.fNumX && y0 < this.fNumY) d[x1 * n + y0] += tx * sy;
      if (x1 < this.fNumX && y1 < this.fNumY) d[x1 * n + y1] += tx * ty;
      if (x0 < this.fNumX && y1 < this.fNumY) d[x0 * n + y1] += sx * ty;
    }

    if (this.particleRestDensity === 0.0) {
      let sum = 0.0;
      let numFluidCells = 0;
      for (let i = 0; i < this.fNumCells; i++) {
        if (this.cellType[i] === FLUID_CELL) {
          sum += d[i];
          numFluidCells++;
        }
      }
      if (numFluidCells > 0) {
        this.particleRestDensity = sum / numFluidCells;
      }
    }
  }

  /** Step 5 & 7: Transfer velocities between particles and staggered MAC grid */
  transferVelocities(toGrid, flipRatio) {
    const n = this.fNumY;
    const h = this.h;
    const h1 = this.fInvSpacing;
    const h2 = 0.5 * h;

    if (toGrid) {
      this.prevU.set(this.u);
      this.prevV.set(this.v);
      this.du.fill(0.0);
      this.dv.fill(0.0);
      this.u.fill(0.0);
      this.v.fill(0.0);

      for (let i = 0; i < this.fNumCells; i++) {
        this.cellType[i] = this.s[i] === 0.0 ? SOLID_CELL : AIR_CELL;
      }

      for (let i = 0; i < this.numParticles; i++) {
        const x = this.particlePos[2 * i];
        const y = this.particlePos[2 * i + 1];
        const xi = clamp(Math.floor(x * h1), 0, this.fNumX - 1);
        const yi = clamp(Math.floor(y * h1), 0, this.fNumY - 1);
        const cellNr = xi * n + yi;
        if (this.cellType[cellNr] === AIR_CELL) {
          this.cellType[cellNr] = FLUID_CELL;
        }
      }
    }

    for (let component = 0; component < 2; component++) {
      const dx = component === 0 ? 0.0 : h2;
      const dy = component === 0 ? h2 : 0.0;

      const f = component === 0 ? this.u : this.v;
      const prevF = component === 0 ? this.prevU : this.prevV;
      const d = component === 0 ? this.du : this.dv;

      for (let i = 0; i < this.numParticles; i++) {
        let x = clamp(this.particlePos[2 * i], h, (this.fNumX - 1) * h);
        let y = clamp(this.particlePos[2 * i + 1], h, (this.fNumY - 1) * h);

        const x0 = Math.min(Math.floor((x - dx) * h1), this.fNumX - 2);
        const tx = ((x - dx) - x0 * h) * h1;
        const x1 = Math.min(x0 + 1, this.fNumX - 2);

        const y0 = Math.min(Math.floor((y - dy) * h1), this.fNumY - 2);
        const ty = ((y - dy) - y0 * h) * h1;
        const y1 = Math.min(y0 + 1, this.fNumY - 2);

        const sx = 1.0 - tx;
        const sy = 1.0 - ty;

        const d0 = sx * sy;
        const d1 = tx * sy;
        const d2 = tx * ty;
        const d3 = sx * ty;

        const nr0 = x0 * n + y0;
        const nr1 = x1 * n + y0;
        const nr2 = x1 * n + y1;
        const nr3 = x0 * n + y1;

        if (toGrid) {
          const pv = this.particleVel[2 * i + component];
          f[nr0] += pv * d0; d[nr0] += d0;
          f[nr1] += pv * d1; d[nr1] += d1;
          f[nr2] += pv * d2; d[nr2] += d2;
          f[nr3] += pv * d3; d[nr3] += d3;
        } else {
          const offset = component === 0 ? n : 1;
          const valid0 = this.cellType[nr0] !== AIR_CELL || this.cellType[nr0 - offset] !== AIR_CELL ? 1.0 : 0.0;
          const valid1 = this.cellType[nr1] !== AIR_CELL || this.cellType[nr1 - offset] !== AIR_CELL ? 1.0 : 0.0;
          const valid2 = this.cellType[nr2] !== AIR_CELL || this.cellType[nr2 - offset] !== AIR_CELL ? 1.0 : 0.0;
          const valid3 = this.cellType[nr3] !== AIR_CELL || this.cellType[nr3 - offset] !== AIR_CELL ? 1.0 : 0.0;

          const v = this.particleVel[2 * i + component];
          const denom = valid0 * d0 + valid1 * d1 + valid2 * d2 + valid3 * d3;

          if (denom > 0.0) {
            const picV = (valid0 * d0 * f[nr0] + valid1 * d1 * f[nr1] + valid2 * d2 * f[nr2] + valid3 * d3 * f[nr3]) / denom;
            const corr = (valid0 * d0 * (f[nr0] - prevF[nr0]) +
                          valid1 * d1 * (f[nr1] - prevF[nr1]) +
                          valid2 * d2 * (f[nr2] - prevF[nr2]) +
                          valid3 * d3 * (f[nr3] - prevF[nr3])) / denom;
            const flipV = v + corr;
            this.particleVel[2 * i + component] = (1.0 - flipRatio) * picV + flipRatio * flipV;
          }
        }
      }

      if (toGrid) {
        for (let i = 0; i < f.length; i++) {
          if (d[i] > 0.0) f[i] /= d[i];
        }
        // Restore solid cell face velocities to 0
        for (let i = 0; i < this.fNumX; i++) {
          for (let j = 0; j < this.fNumY; j++) {
            const solid = this.cellType[i * n + j] === SOLID_CELL;
            if (solid || (i > 0 && this.cellType[(i - 1) * n + j] === SOLID_CELL)) {
              this.u[i * n + j] = 0.0;
            }
            if (solid || (j > 0 && this.cellType[i * n + j - 1] === SOLID_CELL)) {
              this.v[i * n + j] = 0.0;
            }
          }
        }
      }
    }
  }

  /** Step 6: Gauss-Seidel incompressibility projection with over-relaxation */
  solveIncompressibility(numIters, dt) {
    this.p.fill(0.0);
    this.prevU.set(this.u);
    this.prevV.set(this.v);

    const n = this.fNumY;
    const cp = (1000.0 * this.h) / dt;

    // Collect active interior fluid cell indices once before iterating
    let numFluid = 0;
    const fluidCells = this.fluidCells;
    for (let i = 1; i < this.fNumX - 1; i++) {
      const col = i * n;
      for (let j = 1; j < n - 1; j++) {
        const idx = col + j;
        if (this.cellType[idx] === FLUID_CELL) {
          fluidCells[numFluid++] = idx;
        }
      }
    }
    this.numFluidCells = numFluid;

    for (let iter = 0; iter < numIters; iter++) {
      for (let k = 0; k < numFluid; k++) {
        const center = fluidCells[k];
        const left = center - n;
        const right = center + n;
        const bottom = center - 1;
        const top = center + 1;

        const sx0 = this.s[left];
        const sx1 = this.s[right];
        const sy0 = this.s[bottom];
        const sy1 = this.s[top];
        const sSum = sx0 + sx1 + sy0 + sy1;
        if (sSum === 0.0) continue;

        let div = this.u[right] - this.u[center] + this.v[top] - this.v[center];

        if (this.particleRestDensity > 0.0) {
          const compression = this.particleDensity[center] - this.particleRestDensity;
          if (compression > 0.0) {
            div -= 1.0 * compression;
          }
        }

        let pVal = -div / sSum;
        pVal *= this.overRelaxation;
        this.p[center] += cp * pVal;

        this.u[center] -= sx0 * pVal;
        this.u[right] += sx1 * pVal;
        this.v[center] -= sy0 * pVal;
        this.v[top] += sy1 * pVal;
      }
    }
  }

  /** Advance one full FLIP physics frame */
  step(dt, colliders, flushing = false, clogged = false) {
    this.integrateParticles(dt, flushing, clogged);
    this.pushParticlesApart(this.numParticleIters);
    this.handleParticleCollisions(colliders);
    this.transferVelocities(true, this.flipRatio);
    this.updateParticleDensity();
    this.solveIncompressibility(this.numPressureIters, dt);
    this.transferVelocities(false, this.flipRatio);
  }

  /**
   * Samples fluid velocity and submergence fraction at world position (x, y)
   * so poops & toilet paper float, bob, and drift with the waves!
   */
  sampleFluidAt(x, y) {
    const n = this.fNumY;
    const h1 = this.fInvSpacing;
    const xi = clamp(Math.floor(x * h1), 1, this.fNumX - 2);
    const yi = clamp(Math.floor(y * h1), 1, this.fNumY - 2);
    const idx = xi * n + yi;

    const density = this.particleDensity[idx];
    const rest = this.particleRestDensity > 0 ? this.particleRestDensity : 3.5;
    const submerged = clamp(density / (rest * 0.75), 0, 1);

    const vx = 0.5 * (this.u[idx] + this.u[(xi + 1) * n + yi]);
    const vy = 0.5 * (this.v[idx] + this.v[idx + 1]);

    return { vx, vy, submerged };
  }

  /** Counts water particles spilled onto the floor outside the toilet */
  getOverflowCount() {
    const rightOuter = bowlOuterRight(0.56);
    let count = 0;
    for (let i = 0; i < this.numParticles; i++) {
      const px = this.particlePos[2 * i];
      const py = this.particlePos[2 * i + 1];
      if (py < 0.55 && (px > rightOuter || px < 0.76)) {
        count++;
      }
    }
    return count;
  }

  /** Computes average water color, dirtiness, and peak level inside the bowl */
  getWaterStats() {
    const bowlBot = getBowlBottomY();
    const rimY = getRimY();
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let dirtSum = 0;
    let bowlCount = 0;
    let maxBowlY = bowlBot;

    for (let i = 0; i < this.numParticles; i++) {
      const px = this.particlePos[2 * i];
      const py = this.particlePos[2 * i + 1];
      if (
        py >= bowlBot - 0.05 &&
        py <= rimY + 0.15 &&
        px > bowlInnerLeft(py) - 0.08 &&
        px < bowlInnerRight(py) + 0.08
      ) {
        const ci = 3 * i;
        rSum += this.particleColor[ci];
        gSum += this.particleColor[ci + 1];
        bSum += this.particleColor[ci + 2];
        dirtSum += this.particleDirt[i];
        bowlCount++;
        if (py > maxBowlY) maxBowlY = py;
      }
    }

    if (bowlCount === 0) {
      return {
        rgb: [...CLEAN_WATER_RGB],
        dirt: 0,
        bowlCount: 0,
        maxBowlY: bowlBot,
      };
    }

    return {
      rgb: [
        Math.round(rSum / bowlCount),
        Math.round(gSum / bowlCount),
        Math.round(bSum / bowlCount),
      ],
      dirt: dirtSum / bowlCount,
      bowlCount,
      maxBowlY,
    };
  }
}
