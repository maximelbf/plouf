/**
 * Continuous 3D Viscous Liquid Volume + 64x64 Wave/Vortex Heightfield
 * + Real-Time Advected Pigment Dye Solver.
 * Simulated inside a 3D axisymmetric toilet bowl centered at (x = 0, z = 0).
 */

export const CLEAN_WATER_RGB = [46, 196, 255];

export const TOILET_STYLES_3D = {
  classic: {
    id: 'classic',
    label: '🚽 Classique',
    rimY: 1.45,
    bowlBottomY: 0.55,
    restWaterY: 1.06,
    rBot: 0.24,
    rSpan: 0.54,
    rPow: 0.58,
    porcelainHex: 0xffffff,
    innerHex: 0xe6f1f5,
    rimHex: 0xffffff,
    handleHex: 0xedf2f7,
    tankW: 1.22,
    tankH: 1.18,
    tankZ: -0.95,
    crown: false,
  },
  royal: {
    id: 'royal',
    label: '👑 Trône XXL',
    rimY: 1.58,
    bowlBottomY: 0.50,
    restWaterY: 1.18,
    rBot: 0.28,
    rSpan: 0.62,
    rPow: 0.55,
    porcelainHex: 0xfffaf0,
    innerHex: 0xf4ebd6,
    rimHex: 0xffd43b,
    handleHex: 0xffd43b,
    tankW: 1.38,
    tankH: 1.32,
    tankZ: -1.08,
    crown: true,
  },
  wide: {
    id: 'wide',
    label: '🛁 Méga Vasque',
    rimY: 1.34,
    bowlBottomY: 0.54,
    restWaterY: 1.02,
    rBot: 0.34,
    rSpan: 0.62,
    rPow: 0.40,
    porcelainHex: 0xffeef6,
    innerHex: 0xf8d8e8,
    rimHex: 0xffb8d9,
    handleHex: 0xedf2f7,
    tankW: 1.32,
    tankH: 0.92,
    tankZ: -1.10,
    crown: false,
  },
};

let activeToiletStyle = TOILET_STYLES_3D.classic;

export let BOWL_BOTTOM_Y = activeToiletStyle.bowlBottomY;
export let RIM_Y = activeToiletStyle.rimY;
export let REST_WATER_Y = activeToiletStyle.restWaterY;

export function setToiletStyle3D(id) {
  activeToiletStyle = TOILET_STYLES_3D[id] || TOILET_STYLES_3D.classic;
  BOWL_BOTTOM_Y = activeToiletStyle.bowlBottomY;
  RIM_Y = activeToiletStyle.rimY;
  REST_WATER_Y = activeToiletStyle.restWaterY;
  return activeToiletStyle;
}

export function getToiletStyle3D() {
  return activeToiletStyle;
}

export function getRimY() {
  return activeToiletStyle.rimY;
}

export function getBowlBottomY() {
  return activeToiletStyle.bowlBottomY;
}

export function getRestWaterY() {
  return activeToiletStyle.restWaterY;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function bowlInnerRadius(y) {
  const { bowlBottomY, rimY, rBot, rSpan, rPow } = activeToiletStyle;
  const t = clamp((y - bowlBottomY) / (rimY - bowlBottomY), 0, 1);
  return rBot + rSpan * Math.pow(t, rPow);
}

export class FlipFluid3D {
  constructor() {
    this.gridN = 64;
    this.gridHalf = 1.02;
    this.cellSize = (2 * this.gridHalf) / this.gridN;

    const total = this.gridN * this.gridN;

    // 64x64 wave heightfield & velocity
    this.hField = new Float32Array(total);
    this.vField = new Float32Array(total);
    this.hNext = new Float32Array(total);

    // 64x64 pigment dye + dirt buffers and double-buffered advection scratch
    this.dyeR = new Float32Array(total);
    this.dyeG = new Float32Array(total);
    this.dyeB = new Float32Array(total);
    this.dyeDirt = new Float32Array(total);

    this.dyeR2 = new Float32Array(total);
    this.dyeG2 = new Float32Array(total);
    this.dyeB2 = new Float32Array(total);
    this.dyeDirt2 = new Float32Array(total);

    // Precompute cell coordinates and radial distance from bowl axis
    this._cellX = new Float32Array(total);
    this._cellZ = new Float32Array(total);
    this._cellR = new Float32Array(total);
    for (let j = 0; j < this.gridN; j++) {
      const cz = -this.gridHalf + (j + 0.5) * this.cellSize;
      for (let i = 0; i < this.gridN; i++) {
        const cx = -this.gridHalf + (i + 0.5) * this.cellSize;
        const idx = j * this.gridN + i;
        this._cellX[idx] = cx;
        this._cellZ[idx] = cz;
        this._cellR[idx] = Math.hypot(cx, cz);
      }
    }

    // Dynamic volume & vortex state
    this.baseLevel = getRestWaterY();
    this.drainOpen = false;
    this.swirlSpeed = 0;
    this.vortexDepth = 0;
    this.swirlPhase = 0;
    this._pourPhase = 0;
    this.overflowAmount = 0;
    this.isOverflowing = false;
    this._cloggedRef = false;
    this._flushingRef = false;

    this.fillBowlClean();
  }

  fillBowlClean() {
    this.baseLevel = getRestWaterY();
    this.drainOpen = false;
    this.swirlSpeed = 0;
    this.vortexDepth = 0;
    this.swirlPhase = 0;
    this._pourPhase = 0;
    this.overflowAmount = 0;
    this.isOverflowing = false;
    this._cloggedRef = false;
    this._flushingRef = false;

    this.hField.fill(0);
    this.vField.fill(0);
    this.hNext.fill(0);

    this.dyeR.fill(CLEAN_WATER_RGB[0]);
    this.dyeG.fill(CLEAN_WATER_RGB[1]);
    this.dyeB.fill(CLEAN_WATER_RGB[2]);
    this.dyeDirt.fill(0);

    this.dyeR2.fill(CLEAN_WATER_RGB[0]);
    this.dyeG2.fill(CLEAN_WATER_RGB[1]);
    this.dyeB2.fill(CLEAN_WATER_RGB[2]);
    this.dyeDirt2.fill(0);
  }

  setDrainOpen(open) {
    this.drainOpen = Boolean(open);
  }

  pourWater(dt, speed = 2.6) {
    const rimY = getRimY();
    const botY = getBowlBottomY();
    this.drainOpen = false;
    this.baseLevel = Math.min(rimY + 0.025, this.baseLevel + 0.24 * dt);
    this._pourPhase += dt * 11.0;

    const rMax = bowlInnerRadius(clamp(this.baseLevel, botY, rimY));
    const innerRim = Math.max(0.12, rMax - 0.16);
    const total = this.gridN * this.gridN;
    const blendBase = clamp(dt * 3.8, 0.02, 0.18);
    const rippleAmp = clamp(speed * 0.06, 0.06, 0.24);

    for (let idx = 0; idx < total; idx++) {
      const r = this._cellR[idx];
      if (r >= innerRim && r <= rMax + this.cellSize) {
        const ringFalloff = 1.0 - clamp(Math.abs(r - (rMax - 0.04)) / 0.14, 0, 1);
        const f = blendBase * (0.4 + 0.6 * ringFalloff);
        this.dyeR[idx] += (CLEAN_WATER_RGB[0] - this.dyeR[idx]) * f;
        this.dyeG[idx] += (CLEAN_WATER_RGB[1] - this.dyeG[idx]) * f;
        this.dyeB[idx] += (CLEAN_WATER_RGB[2] - this.dyeB[idx]) * f;
        this.dyeDirt[idx] *= 1.0 - f;

        const angle = Math.atan2(this._cellZ[idx], this._cellX[idx]);
        const concentric = Math.sin(r * 26.0 - this._pourPhase) * 0.65;
        const angular = Math.sin(angle * 6.0 - this.swirlPhase * 2.4) * 0.35;
        const pulse = (concentric + angular) * rippleAmp * ringFalloff;
        this.vField[idx] = clamp(this.vField[idx] + pulse, -3.0, 3.0);
      }
    }

    this.isOverflowing = this.baseLevel >= rimY - 0.025;
    if (this.baseLevel >= rimY - 0.02) {
      this.overflowAmount = Math.min(1, this.overflowAmount + dt * 0.42);
    }
  }

  injectRimJets(count = 10, speed = 2.6) {
    const rimY = getRimY();
    const botY = getBowlBottomY();
    const restY = getRestWaterY();

    if (!this.drainOpen) {
      const maxLevel = this._cloggedRef ? rimY + 0.015 : restY;
      if (this.baseLevel < maxLevel) {
        this.baseLevel = Math.min(maxLevel, this.baseLevel + 0.00075 * count);
      }
    }

    const rMax = bowlInnerRadius(clamp(this.baseLevel, botY, rimY));
    const innerRim = Math.max(0.12, rMax - 0.13);
    const total = this.gridN * this.gridN;
    const blend = clamp(count * 0.008, 0.02, 0.12);
    const rippleAmp = clamp(speed * 0.055, 0.05, 0.22);

    for (let idx = 0; idx < total; idx++) {
      const r = this._cellR[idx];
      if (r >= innerRim && r <= rMax + this.cellSize) {
        const ringFalloff = 1.0 - clamp(Math.abs(r - (rMax - 0.04)) / 0.12, 0, 1);
        const f = blend * (0.4 + 0.6 * ringFalloff);
        this.dyeR[idx] += (CLEAN_WATER_RGB[0] - this.dyeR[idx]) * f;
        this.dyeG[idx] += (CLEAN_WATER_RGB[1] - this.dyeG[idx]) * f;
        this.dyeB[idx] += (CLEAN_WATER_RGB[2] - this.dyeB[idx]) * f;
        this.dyeDirt[idx] *= 1.0 - f;

        const angle = Math.atan2(this._cellZ[idx], this._cellX[idx]);
        const jetPulse = Math.sin(angle * 4 - this.swirlPhase * 2.2) * rippleAmp * ringFalloff;
        this.vField[idx] = clamp(this.vField[idx] + jetPulse, -3.0, 3.0);
      }
    }
  }

  step(dt, colliders = [], flushing = false, clogged = false) {
    const stepDt = Math.min(dt, 0.025);
    this._cloggedRef = Boolean(clogged);
    this._flushingRef = Boolean(flushing);

    const rimY = getRimY();
    const botY = getBowlBottomY();
    const restY = getRestWaterY();
    const N = this.gridN;
    const total = N * N;

    // 1. Update swirlSpeed, vortexDepth, and baseLevel
    if (flushing && !clogged) {
      this.swirlSpeed += (1.0 - this.swirlSpeed) * Math.min(1, stepDt * 3.5);
      this.vortexDepth += (0.34 - this.vortexDepth) * Math.min(1, stepDt * 3.2);
      this.overflowAmount = Math.max(0, this.overflowAmount - stepDt * 0.45);
      if (this.drainOpen) {
        this.baseLevel = Math.max(botY + 0.06, this.baseLevel - 0.34 * stepDt);
      }
      const rMaxFlush = bowlInnerRadius(clamp(this.baseLevel, botY, rimY));
      const cleanBlend = clamp(stepDt * 1.8, 0, 0.12);
      for (let idx = 0; idx < total; idx++) {
        const r = this._cellR[idx];
        if (r > rMaxFlush * 0.72 && r <= rMaxFlush + this.cellSize) {
          this.dyeR[idx] += (CLEAN_WATER_RGB[0] - this.dyeR[idx]) * cleanBlend;
          this.dyeG[idx] += (CLEAN_WATER_RGB[1] - this.dyeG[idx]) * cleanBlend;
          this.dyeB[idx] += (CLEAN_WATER_RGB[2] - this.dyeB[idx]) * cleanBlend;
          this.dyeDirt[idx] *= 1.0 - cleanBlend;
        }
      }
    } else if (flushing && clogged) {
      this.swirlSpeed += (0.25 - this.swirlSpeed) * Math.min(1, stepDt * 3.5);
      this.vortexDepth += (0.0 - this.vortexDepth) * Math.min(1, stepDt * 4.0);
      this.baseLevel = Math.min(rimY + 0.015, this.baseLevel + 0.16 * stepDt);
      if (this.baseLevel >= rimY - 0.02) {
        this.overflowAmount = Math.min(1, this.overflowAmount + stepDt * 0.28);
      }

      // Gentle random bubbling impulses in vField near the center throat
      for (let b = 0; b < 4; b++) {
        const bx = (Math.random() - 0.5) * 0.36;
        const bz = (Math.random() - 0.5) * 0.36;
        const bi = clamp(Math.floor((bx + this.gridHalf) / this.cellSize), 1, N - 2);
        const bj = clamp(Math.floor((bz + this.gridHalf) / this.cellSize), 1, N - 2);
        const bAmp = (Math.random() - 0.35) * 0.85;
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            const idx = (bj + dj) * N + (bi + di);
            const w = di === 0 && dj === 0 ? 1.0 : 0.45;
            this.vField[idx] = clamp(this.vField[idx] + bAmp * w, -3.0, 3.0);
          }
        }
      }
    } else {
      this.swirlSpeed *= Math.pow(0.18, stepDt);
      this.vortexDepth *= Math.pow(0.08, stepDt);
      if (!this.drainOpen && this.baseLevel < restY) {
        this.baseLevel = Math.min(
          restY,
          this.baseLevel + (restY - this.baseLevel) * Math.min(1, stepDt * 1.4)
        );
      }
    }

    this.isOverflowing = this.baseLevel >= rimY - 0.025;
    this.swirlPhase += stepDt * (0.4 + this.swirlSpeed * 5.2);

    // 2. Dynamic collider coupling (poops, toilet paper, plunger, cursor)
    const rBowl = bowlInnerRadius(Math.max(this.baseLevel, botY));
    if (colliders && colliders.length > 0) {
      for (let c = 0; c < colliders.length; c++) {
        const col = colliders[c];
        const cx = col.x;
        const cy = col.y;
        const cz = col.z;
        const rad = col.radius || 0.1;
        const sy = this.getSurfaceHeightAt(cx, cz);
        const rCol = Math.hypot(cx, cz);

        if (rCol <= rBowl + rad && cy - rad <= sy + 0.12 && cy + rad >= botY) {
          const cvx = col.vx || 0;
          const cvy = col.vy || 0;
          const cvz = col.vz || 0;
          const boost = col.splashBoost || 1.0;

          const nearSurface = Math.abs(cy - sy) < rad * 1.45;
          const effectiveVy = Math.abs(cvy) > 0.35 ? cvy : 0;
          const horizSp = Math.hypot(cvx, cvz);
          const effectiveHoriz = horizSp > 0.25 ? horizSp : 0;
          const impulse = nearSurface
            ? clamp((-effectiveVy * 0.65 + effectiveHoriz * 0.22) * boost, -3.2, 3.2)
            : 0;

          const waveRad = Math.max(0.085, rad * 1.15);
          const dyeRad = rad + 0.16;
          const maxRad = col.dyeRgb && col.dyeStrength ? Math.max(waveRad * 1.6, dyeRad) : waveRad * 1.6;

          const iMin = clamp(Math.floor((cx - maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
          const iMax = clamp(Math.ceil((cx + maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
          const jMin = clamp(Math.floor((cz - maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
          const jMax = clamp(Math.ceil((cz + maxRad + this.gridHalf) / this.cellSize), 0, N - 1);

          const hasWave = Math.abs(impulse) > 0.015;
          const hasDye = Boolean(col.dyeRgb && col.dyeStrength);
          const dyeBase = hasDye ? clamp(col.dyeStrength * stepDt * 4.5, 0, 0.25) : 0;
          const sig2 = waveRad * waveRad * 0.42;

          for (let j = jMin; j <= jMax; j++) {
            for (let i = iMin; i <= iMax; i++) {
              const idx = j * N + i;
              const dx = this._cellX[idx] - cx;
              const dz = this._cellZ[idx] - cz;
              const d2 = dx * dx + dz * dz;

              if (hasWave && d2 < waveRad * waveRad * 2.4) {
                const gInner = Math.exp(-d2 / sig2);
                const gOuter = Math.exp(-d2 / (sig2 * 2.4));
                const waveForce = -impulse * (1.25 * gInner - 0.52 * gOuter) * stepDt * 16.0;
                this.vField[idx] = clamp(this.vField[idx] + waveForce, -4.2, 4.2);
              }

              if (hasDye && d2 < dyeRad * dyeRad) {
                const d = Math.sqrt(d2);
                const falloff = 1.0 - d / dyeRad;
                const factor = dyeBase * falloff;
                this.dyeR[idx] += (col.dyeRgb[0] - this.dyeR[idx]) * factor;
                this.dyeG[idx] += (col.dyeRgb[1] - this.dyeG[idx]) * factor;
                this.dyeB[idx] += (col.dyeRgb[2] - this.dyeB[idx]) * factor;
                this.dyeDirt[idx] = Math.min(1.0, this.dyeDirt[idx] + factor * 1.1);
              }
            }
          }
        }
      }
    }

    // 3. Run 3 substeps of the 2D Lively Wave Equation on (hField, vField)
    const rMax = bowlInnerRadius(clamp(this.baseLevel, botY, rimY));
    const substeps = 3;
    const subDt = stepDt / substeps;
    const maxK = 0.28 / Math.max(subDt * subDt, 1e-6);
    const waveSpeed2 = Math.min(3600.0, maxK);

    for (let sub = 0; sub < substeps; sub++) {
      const h = this.hField;
      const v = this.vField;
      const hOut = this.hNext;

      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const idx = j * N + i;
          if (this._cellR[idx] > rMax) {
            hOut[idx] = h[idx] * 0.85;
            v[idx] *= 0.80;
            continue;
          }

          const hC = h[idx];
          const idxL = i > 0 ? idx - 1 : idx;
          const idxR = i < N - 1 ? idx + 1 : idx;
          const idxU = j > 0 ? idx - N : idx;
          const idxD = j < N - 1 ? idx + N : idx;

          const hL = this._cellR[idxL] <= rMax ? h[idxL] : hC;
          const hR = this._cellR[idxR] <= rMax ? h[idxR] : hC;
          const hU = this._cellR[idxU] <= rMax ? h[idxU] : hC;
          const hD = this._cellR[idxD] <= rMax ? h[idxD] : hC;

          const avgH = 0.25 * (hL + hR + hU + hD);
          const lap = avgH - hC;

          const nv = clamp((v[idx] + (lap * waveSpeed2 - hC * 3.5) * subDt) * 0.990, -4.2, 4.2);
          v[idx] = nv;
          hOut[idx] = clamp(hC + nv * subDt + lap * 0.004, -0.26, 0.30);
        }
      }

      // Swap hField and hNext
      this.hField = hOut;
      this.hNext = h;
    }

    // 4. Semi-Lagrangian Dye Advection + Smooth Diffusion
    this._advectAndDiffuseDye(stepDt, rMax);
  }

  /**
   * Immediately inject a crisp crater + rising outer crown ring impulse into vField.
   */
  triggerSplash(x, z, intensity = 1.0, radius = 0.16) {
    const N = this.gridN;
    const rad = Math.max(0.04, radius);
    const strength = clamp(intensity * 2.8, 0.4, 4.0);
    const sig2 = rad * rad * 0.45;
    const maxRad = rad * 2.5;
    const maxRad2 = maxRad * maxRad;
    const rMax = bowlInnerRadius(clamp(this.baseLevel, getBowlBottomY(), getRimY()));

    const iMin = clamp(Math.floor((x - maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
    const iMax = clamp(Math.ceil((x + maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
    const jMin = clamp(Math.floor((z - maxRad + this.gridHalf) / this.cellSize), 0, N - 1);
    const jMax = clamp(Math.ceil((z + maxRad + this.gridHalf) / this.cellSize), 0, N - 1);

    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const idx = j * N + i;
        if (this._cellR[idx] > rMax) continue;
        const dx = this._cellX[idx] - x;
        const dz = this._cellZ[idx] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= maxRad2) continue;

        const gInner = Math.exp(-d2 / sig2);
        const gOuter = Math.exp(-d2 / (sig2 * 2.4));
        const waveForce = -strength * (1.4 * gInner - 0.65 * gOuter);
        this.vField[idx] = clamp(this.vField[idx] + waveForce, -4.2, 4.2);
      }
    }
  }

  /**
   * Fast 3x3 ripple kick in vField when an airborne splash droplet lands back on water.
   */
  addTinyRipple(x, z, strength = -0.35) {
    const rMax = bowlInnerRadius(clamp(this.baseLevel, getBowlBottomY(), getRimY()));
    if (Math.hypot(x, z) > rMax) return;

    const N = this.gridN;
    const ci = clamp(Math.floor((x + this.gridHalf) / this.cellSize), 1, N - 2);
    const cj = clamp(Math.floor((z + this.gridHalf) / this.cellSize), 1, N - 2);

    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const idx = (cj + dj) * N + (ci + di);
        if (this._cellR[idx] > rMax) continue;
        const w = di === 0 && dj === 0 ? 1.0 : 0.45;
        this.vField[idx] = clamp(this.vField[idx] + strength * w, -4.2, 4.2);
      }
    }
  }

  _advectAndDiffuseDye(stepDt, rMax) {
    const N = this.gridN;
    const inv2Dx = 0.5 / this.cellSize;
    const h = this.hField;

    // Pass A: Semi-Lagrangian backtrace advection into dyeR2/G2/B2/Dirt2
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const idx = j * N + i;
        const x = this._cellX[idx];
        const z = this._cellZ[idx];
        const r = this._cellR[idx];

        let srcX = x;
        let srcZ = z;

        if (r <= rMax) {
          const iL = i > 0 ? idx - 1 : idx;
          const iR = i < N - 1 ? idx + 1 : idx;
          const jU = j > 0 ? idx - N : idx;
          const jD = j < N - 1 ? idx + N : idx;

          const dhdx = (h[iR] - h[iL]) * inv2Dx;
          const dhdz = (h[jD] - h[jU]) * inv2Dx;

          const swirlMag = this.swirlSpeed * 0.85 * Math.min(1, r / 0.08);
          const tx = r > 1e-4 ? -z / r : 0;
          const tz = r > 1e-4 ? x / r : 0;

          const vx = tx * swirlMag - dhdx * 0.35;
          const vz = tz * swirlMag - dhdz * 0.35;

          srcX = x - vx * stepDt;
          srcZ = z - vz * stepDt;

          const sr = Math.hypot(srcX, srcZ);
          if (sr > rMax && sr > 1e-4) {
            const s = (rMax * 0.98) / sr;
            srcX *= s;
            srcZ *= s;
          }
        } else if (r > 1e-4) {
          const s = (rMax * 0.95) / r;
          srcX = x * s;
          srcZ = z * s;
        }

        const fx = clamp((srcX + this.gridHalf) / this.cellSize - 0.5, 0, N - 1.0001);
        const fz = clamp((srcZ + this.gridHalf) / this.cellSize - 0.5, 0, N - 1.0001);
        const i0 = Math.floor(fx);
        const j0 = Math.floor(fz);
        const i1 = Math.min(i0 + 1, N - 1);
        const j1 = Math.min(j0 + 1, N - 1);
        const tx = fx - i0;
        const tz = fz - j0;
        const sx = 1.0 - tx;
        const sz = 1.0 - tz;

        const w00 = sx * sz;
        const w10 = tx * sz;
        const w01 = sx * tz;
        const w11 = tx * tz;

        const a00 = j0 * N + i0;
        const a10 = j0 * N + i1;
        const a01 = j1 * N + i0;
        const a11 = j1 * N + i1;

        this.dyeR2[idx] = w00 * this.dyeR[a00] + w10 * this.dyeR[a10] + w01 * this.dyeR[a01] + w11 * this.dyeR[a11];
        this.dyeG2[idx] = w00 * this.dyeG[a00] + w10 * this.dyeG[a10] + w01 * this.dyeG[a01] + w11 * this.dyeG[a11];
        this.dyeB2[idx] = w00 * this.dyeB[a00] + w10 * this.dyeB[a10] + w01 * this.dyeB[a01] + w11 * this.dyeB[a11];
        this.dyeDirt2[idx] = w00 * this.dyeDirt[a00] + w10 * this.dyeDirt[a10] + w01 * this.dyeDirt[a01] + w11 * this.dyeDirt[a11];
      }
    }

    // Pass B: Smooth 4-neighbor diffusion (0.06) inside r <= rMax and copy back to primary buffers
    const diff = 0.06;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const idx = j * N + i;
        if (this._cellR[idx] > rMax) {
          this.dyeR[idx] = clamp(this.dyeR2[idx], 0, 255);
          this.dyeG[idx] = clamp(this.dyeG2[idx], 0, 255);
          this.dyeB[idx] = clamp(this.dyeB2[idx], 0, 255);
          this.dyeDirt[idx] = clamp(this.dyeDirt2[idx], 0, 1);
          continue;
        }

        const idxL = i > 0 ? idx - 1 : idx;
        const idxR = i < N - 1 ? idx + 1 : idx;
        const idxU = j > 0 ? idx - N : idx;
        const idxD = j < N - 1 ? idx + N : idx;

        const uL = this._cellR[idxL] <= rMax ? idxL : idx;
        const uR = this._cellR[idxR] <= rMax ? idxR : idx;
        const uU = this._cellR[idxU] <= rMax ? idxU : idx;
        const uD = this._cellR[idxD] <= rMax ? idxD : idx;

        const rC = this.dyeR2[idx];
        const gC = this.dyeG2[idx];
        const bC = this.dyeB2[idx];
        const dC = this.dyeDirt2[idx];

        const avgR = 0.25 * (this.dyeR2[uL] + this.dyeR2[uR] + this.dyeR2[uU] + this.dyeR2[uD]);
        const avgG = 0.25 * (this.dyeG2[uL] + this.dyeG2[uR] + this.dyeG2[uU] + this.dyeG2[uD]);
        const avgB = 0.25 * (this.dyeB2[uL] + this.dyeB2[uR] + this.dyeB2[uU] + this.dyeB2[uD]);
        const avgD = 0.25 * (this.dyeDirt2[uL] + this.dyeDirt2[uR] + this.dyeDirt2[uU] + this.dyeDirt2[uD]);

        this.dyeR[idx] = clamp(rC + (avgR - rC) * diff, 0, 255);
        this.dyeG[idx] = clamp(gC + (avgG - gC) * diff, 0, 255);
        this.dyeB[idx] = clamp(bC + (avgB - bC) * diff, 0, 255);
        this.dyeDirt[idx] = clamp(dC + (avgD - dC) * diff, 0, 1);
      }
    }
  }

  _sampleField(field, x, z) {
    const N = this.gridN;
    const fx = clamp((x + this.gridHalf) / this.cellSize - 0.5, 0, N - 1.0001);
    const fz = clamp((z + this.gridHalf) / this.cellSize - 0.5, 0, N - 1.0001);

    const i0 = Math.floor(fx);
    const j0 = Math.floor(fz);
    const i1 = Math.min(i0 + 1, N - 1);
    const j1 = Math.min(j0 + 1, N - 1);
    const tx = fx - i0;
    const tz = fz - j0;
    const sx = 1.0 - tx;
    const sz = 1.0 - tz;

    return (
      sx * sz * field[j0 * N + i0] +
      tx * sz * field[j0 * N + i1] +
      sx * tz * field[j1 * N + i0] +
      tx * tz * field[j1 * N + i1]
    );
  }

  getSurfaceHeightAt(x, z) {
    const r = Math.hypot(x, z);
    const funnel = this.vortexDepth * Math.exp(-(r * r) / 0.10);
    return clamp(
      this.baseLevel + this._sampleField(this.hField, x, z) - funnel,
      getBowlBottomY() + 0.02,
      getRimY() + 0.03
    );
  }

  fillDyeTextureBytes(rgbaUint8) {
    const total = this.gridN * this.gridN;
    const h = this.hField;
    const r = this.dyeR;
    const g = this.dyeG;
    const b = this.dyeB;

    for (let idx = 0; idx < total; idx++) {
      const sheen = 18 * clamp(h[idx] / 0.08, 0, 1);
      const o = idx * 4;
      rgbaUint8[o] = clamp(Math.round(r[idx] + sheen), 0, 255);
      rgbaUint8[o + 1] = clamp(Math.round(g[idx] + sheen), 0, 255);
      rgbaUint8[o + 2] = clamp(Math.round(b[idx] + sheen), 0, 255);
      rgbaUint8[o + 3] = 255;
    }
  }

  sampleFluidAt(x, y, z) {
    const botY = getBowlBottomY();
    const rimY = getRimY();
    const r = Math.hypot(x, z);
    if (r > bowlInnerRadius(clamp(y, botY, rimY)) + 0.06 || y < botY - 0.05) {
      return { vx: 0, vy: 0, vz: 0, submerged: 0, surfaceY: botY };
    }

    const surfaceY = this.getSurfaceHeightAt(x, z);
    const submerged = clamp((surfaceY - (y - 0.06)) / 0.16, 0, 1);

    const eps = this.cellSize;
    const dhdx =
      (this._sampleField(this.hField, x + eps, z) - this._sampleField(this.hField, x - eps, z)) /
      (2 * eps);
    const dhdz =
      (this._sampleField(this.hField, x, z + eps) - this._sampleField(this.hField, x, z - eps)) /
      (2 * eps);

    const swirlMag = this.swirlSpeed * 1.4 * Math.min(1, r / 0.08);
    const tx = r > 1e-4 ? -z / r : 0;
    const tz = r > 1e-4 ? x / r : 0;

    const vx = tx * swirlMag - dhdx * 0.85;
    const vz = tz * swirlMag - dhdz * 0.85;

    const localV = this._sampleField(this.vField, x, z) * 0.35;
    const drainPull =
      this._flushingRef && !this._cloggedRef ? -0.95 * Math.exp(-(r * r) / 0.14) : 0;
    const vy = localV + drainPull;

    return { vx, vy, vz, submerged, surfaceY };
  }

  getWaterStats() {
    const botY = getBowlBottomY();
    const rimY = getRimY();
    const total = this.gridN * this.gridN;
    const rMax = bowlInnerRadius(clamp(this.baseLevel, botY, rimY));

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let dSum = 0;
    let count = 0;

    for (let idx = 0; idx < total; idx++) {
      if (this._cellR[idx] <= rMax) {
        rSum += this.dyeR[idx];
        gSum += this.dyeG[idx];
        bSum += this.dyeB[idx];
        dSum += this.dyeDirt[idx];
        count++;
      }
    }

    const bowlCount = Math.round(Math.max(0, this.baseLevel - botY) * 2000);
    if (count === 0) {
      return {
        rgb: [CLEAN_WATER_RGB[0], CLEAN_WATER_RGB[1], CLEAN_WATER_RGB[2]],
        dirt: 0,
        bowlCount,
      };
    }

    return {
      rgb: [
        Math.round(rSum / count),
        Math.round(gSum / count),
        Math.round(bSum / count),
      ],
      dirt: dSum / count,
      bowlCount,
    };
  }
}
