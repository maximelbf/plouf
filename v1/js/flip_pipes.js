import { WORLD_W, WORLD_H, GRID_W, GRID_H, CELL_SIZE } from './levels.js';

const SOLID_CELL = 0;
const FLUID_CELL = 1;
const AIR_CELL = 2;

/**
 * 2D PIC/FLIP pipe fluid solver on a 100x70 staggered MAC grid (h = 8),
 * coupled 1:2 to the 200x140 PipeTerrain grid.
 */
export class PipeFlipFluid {
  constructor() {
    this.fNumX = 100;
    this.fNumY = 70;
    this.fNumCells = this.fNumX * this.fNumY;
    this.h = 8;
    this.fInvSpacing = 1 / this.h;

    this.maxParticles = 2200;
    this.particleRadius = 0.33 * this.h; // 2.64 px
    this.gravity = 560;
    this.flipRatio = 0.94;
    this.numPressureIters = 14;
    this.numParticleIters = 1;
    this.overRelaxation = 1.85;

    // Staggered MAC grid arrays (row-major: j * fNumX + i)
    this.u = new Float32Array(this.fNumCells);
    this.v = new Float32Array(this.fNumCells);
    this.du = new Float32Array(this.fNumCells);
    this.dv = new Float32Array(this.fNumCells);
    this.prevU = new Float32Array(this.fNumCells);
    this.prevV = new Float32Array(this.fNumCells);
    this.p = new Float32Array(this.fNumCells);
    this.s = new Float32Array(this.fNumCells);
    this.cellType = new Int32Array(this.fNumCells);
    this.particleDensity = new Float32Array(this.fNumCells);
    this.particleRestDensity = 0;

    // Active fluid cell list for fast Gauss-Seidel pressure projection
    this.fluidCells = new Int32Array(this.fNumCells);
    this.numFluidCells = 0;

    // Particle buffers
    this.numParticles = 0;
    this.particlePos = new Float32Array(2 * this.maxParticles);
    this.particleVel = new Float32Array(2 * this.maxParticles);
    this.particleColor = new Float32Array(3 * this.maxParticles);

    // Spatial hash for fast O(N) particle separation
    this.pInvSpacing = 1 / (2.2 * this.particleRadius);
    this.pNumX = Math.floor(WORLD_W * this.pInvSpacing) + 1;
    this.pNumY = Math.floor(WORLD_H * this.pInvSpacing) + 1;
    this.pNumCells = this.pNumX * this.pNumY;
    this.numCellParticles = new Int32Array(this.pNumCells);
    this.firstCellParticle = new Int32Array(this.pNumCells + 1);
    this.cellParticleIds = new Int32Array(this.maxParticles);

    this.exitFlowCount = 0;
    this.exitGoal = 85;
  }

  /**
   * Left inner wall x-coordinate of the toilet bowl for y in [96, 166].
   */
  bowlLeft(y) {
    const t = Math.max(0, Math.min(1, (y - 96) / 70));
    return 126 + 24 * t;
  }

  /**
   * Right inner wall x-coordinate of the toilet bowl for y in [96, 166].
   */
  bowlRight(y) {
    const t = Math.max(0, Math.min(1, (y - 96) / 70));
    return 218 - 24 * t;
  }

  /**
   * Synchronize the 100x70 fluid solid mask `s` from the 200x140 PipeTerrain grid.
   */
  syncFromTerrain(terrain, drainOpen = true) {
    const fNumX = this.fNumX;
    const fNumY = this.fNumY;
    const h = this.h;
    const pipeMask = terrain.pipeMask;
    const mat = terrain.mat;

    for (let j = 0; j < fNumY; j++) {
      const cy = (j + 0.5) * h;
      const row = j * fNumX;
      for (let i = 0; i < fNumX; i++) {
        const cx = (i + 0.5) * h;
        const cellIdx = row + i;

        if (cy >= 96 && cy <= 166 && cx >= this.bowlLeft(cy) && cx <= this.bowlRight(cy)) {
          this.s[cellIdx] = 1;
        } else if (cy > 164 && cy <= 174) {
          // Thin trap-seal throat valve: opens only when flushing!
          if (!drainOpen) {
            this.s[cellIdx] = 0;
          } else {
            const gx0 = i * 2;
            const gy0 = j * 2;
            let openCount = 0;
            for (let oy = 0; oy < 2; oy++) {
              const gy = gy0 + oy;
              if (gy >= GRID_H) continue;
              const tRow = gy * GRID_W;
              for (let ox = 0; ox < 2; ox++) {
                const gx = gx0 + ox;
                if (gx >= GRID_W) continue;
                const tIdx = tRow + gx;
                if (pipeMask[tIdx] >= 1 && mat[tIdx] === 0) openCount++;
              }
            }
            this.s[cellIdx] = openCount >= 2 ? 1 : 0;
          }
        } else if (cy > 174) {
          // Underground pipes stay ALWAYS open once carved (independent of bowl valve!)
          const gx0 = i * 2;
          const gy0 = j * 2;
          let openCount = 0;
          let hasClog = false;
          let hasExit = false;

          for (let oy = 0; oy < 2; oy++) {
            const gy = gy0 + oy;
            if (gy >= GRID_H) continue;
            const tRow = gy * GRID_W;
            for (let ox = 0; ox < 2; ox++) {
              const gx = gx0 + ox;
              if (gx >= GRID_W) continue;
              const tIdx = tRow + gx;
              const pm = pipeMask[tIdx];
              if (pm === 2) hasExit = true;
              if (mat[tIdx] > 0) hasClog = true;
              if (pm >= 1 && mat[tIdx] === 0) openCount++;
            }
          }

          // Strict threshold near clogs so intact clogs never leak; relaxed along bare walls so diagonal pipes never pinch!
          this.s[cellIdx] = hasExit || (hasClog ? openCount >= 2 : openCount >= 1) ? 1 : 0;
        } else {
          this.s[cellIdx] = 0;
        }
      }
    }
  }

  /**
   * Reset fluid state for a level and fill the toilet bowl with ~220 clean blue particles.
   */
  resetForLevel(terrain) {
    this.numParticles = 0;
    this.u.fill(0);
    this.v.fill(0);
    this.du.fill(0);
    this.dv.fill(0);
    this.prevU.fill(0);
    this.prevV.fill(0);
    this.p.fill(0);
    this.particleDensity.fill(0);
    this.particleRestDensity = 0;
    this.exitFlowCount = 0;

    this.syncFromTerrain(terrain, false);

    // Spawn 20 x 11 = 220 clean blue particles inside x in [142, 202], y in [122, 158]
    const cols = 20;
    const rows = 11;
    const xStart = 142;
    const xSpan = 60;
    const yStart = 122;
    const ySpan = 36;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (this.numParticles >= this.maxParticles) break;
        const px = xStart + ((c + 0.5) / cols) * xSpan + (Math.random() - 0.5) * 1.6;
        const py = yStart + ((r + 0.5) / rows) * ySpan + (Math.random() - 0.5) * 1.6;
        this._addParticle(px, py, 0, 0, 46, 196, 255);
      }
    }
  }

  _addParticle(x, y, vx, vy, r, g, b) {
    if (this.numParticles >= this.maxParticles) return false;
    const idx = this.numParticles++;
    const p2 = idx * 2;
    const p3 = idx * 3;
    this.particlePos[p2] = x;
    this.particlePos[p2 + 1] = y;
    this.particleVel[p2] = vx;
    this.particleVel[p2 + 1] = vy;
    this.particleColor[p3] = r;
    this.particleColor[p3 + 1] = g;
    this.particleColor[p3 + 2] = b;
    return true;
  }

  _removeParticle(idx) {
    const last = --this.numParticles;
    if (idx !== last) {
      const i2 = idx * 2;
      const l2 = last * 2;
      this.particlePos[i2] = this.particlePos[l2];
      this.particlePos[i2 + 1] = this.particlePos[l2 + 1];
      this.particleVel[i2] = this.particleVel[l2];
      this.particleVel[i2 + 1] = this.particleVel[l2 + 1];

      const i3 = idx * 3;
      const l3 = last * 3;
      this.particleColor[i3] = this.particleColor[l3];
      this.particleColor[i3 + 1] = this.particleColor[l3 + 1];
      this.particleColor[i3 + 2] = this.particleColor[l3 + 2];
    }
  }

  /**
   * Spawn fresh clean blue flush particles at the toilet rim.
   */
  injectFlushWater(count = 16) {
    for (let k = 0; k < count; k++) {
      if (this.numParticles >= this.maxParticles) break;
      const x = 140 + Math.random() * 64;
      const y = 104 + (Math.random() - 0.5) * 4;
      const vx = (Math.random() - 0.5) * 28;
      const vy = 120 + Math.random() * 70;
      const sparkle = Math.random() * 24;
      this._addParticle(x, y, vx, vy, 46 + sparkle * 0.5, 196 + sparkle, 255);
    }
  }

  /**
   * Spawn fast pressurized cyan jet particles at (wx, wy).
   */
  injectJetWater(wx, wy, vx, vy, count = 5) {
    for (let k = 0; k < count; k++) {
      if (this.numParticles >= this.maxParticles) break;
      this._addParticle(
        wx + (Math.random() - 0.5) * 6,
        wy + (Math.random() - 0.5) * 6,
        vx + (Math.random() - 0.5) * 40,
        vy + (Math.random() - 0.5) * 40,
        95,
        228,
        255
      );
    }
  }

  /**
   * Advance the FLIP fluid simulation by dt seconds.
   */
  step(dt, terrain, drainOpen) {
    const stepDt = Math.min(dt, 0.025);
    if (stepDt <= 0) return;

    this.syncFromTerrain(terrain, drainOpen);
    this._integrateParticles(stepDt, terrain, drainOpen);
    this._pushParticlesApart(this.numParticleIters);
    this._pushParticlesOutOfSolids(terrain, drainOpen);
    this._pushParticlesOutOfSolids(terrain, drainOpen);
    this._transferVelocities(true);
    this._updateParticleDensity();
    this._solveIncompressibility(this.numPressureIters, stepDt);
    this._transferVelocities(false);
  }

  _integrateParticles(dt, terrain, _drainOpen) {
    const maxSpeed = 620;
    const maxSpeedSq = maxSpeed * maxSpeed;
    const pipeMask = terrain.pipeMask;
    const flowX = terrain.flowX;
    const flowY = terrain.flowY;

    let i = 0;
    while (i < this.numParticles) {
      const p2 = i * 2;
      let vx = this.particleVel[p2];
      let vy = this.particleVel[p2 + 1];

      vy += this.gravity * dt;

      let x = this.particlePos[p2];
      let y = this.particlePos[p2 + 1];

      if (y > 166) {
        const fgx = Math.max(0, Math.min(GRID_W - 1, Math.floor(x / CELL_SIZE)));
        const fgy = Math.max(0, Math.min(GRID_H - 1, Math.floor(y / CELL_SIZE)));
        const ftIdx = fgy * GRID_W + fgx;
        const fx = flowX ? flowX[ftIdx] : 0;
        const fy = flowY ? flowY[ftIdx] : 0;
        if (fx !== 0 || fy !== 0) {
          vx += fx * 260 * dt;
          vy += fy * 260 * dt;
        } else {
          vy += 80 * dt;
        }
      }

      const spSq = vx * vx + vy * vy;
      if (spSq > maxSpeedSq) {
        const scale = maxSpeed / Math.sqrt(spSq);
        vx *= scale;
        vy *= scale;
      }

      x += vx * dt;
      y += vy * dt;

      if (y > WORLD_H + 10 || x > WORLD_W + 10 || x < -10) {
        this._removeParticle(i);
        continue;
      }

      // Always count underground water reaching the SORTIE sensor even after bowl valve closes!
      if (y > 166) {
        const gx = Math.floor(x / CELL_SIZE);
        const gy = Math.floor(y / CELL_SIZE);
        if (gx >= 0 && gx < GRID_W && gy >= 0 && gy < GRID_H && pipeMask[gy * GRID_W + gx] === 2) {
          this.exitFlowCount++;
          this._removeParticle(i);
          continue;
        }
      }

      this.particlePos[p2] = x;
      this.particlePos[p2 + 1] = y;
      this.particleVel[p2] = vx;
      this.particleVel[p2 + 1] = vy;
      i++;
    }
  }

  _pushParticlesApart(numIters) {
    const n = this.numParticles;
    if (n <= 1 || numIters <= 0) return;

    const minDist = 2.0 * this.particleRadius;
    const minDistSq = minDist * minDist;
    const pInv = this.pInvSpacing;
    const pNumX = this.pNumX;
    const pNumY = this.pNumY;

    this.numCellParticles.fill(0);
    for (let i = 0; i < n; i++) {
      const x = this.particlePos[i * 2];
      const y = this.particlePos[i * 2 + 1];
      const xi = Math.max(0, Math.min(pNumX - 1, Math.floor(x * pInv)));
      const yi = Math.max(0, Math.min(pNumY - 1, Math.floor(y * pInv)));
      this.numCellParticles[yi * pNumX + xi]++;
    }

    let first = 0;
    for (let c = 0; c < this.pNumCells; c++) {
      first += this.numCellParticles[c];
      this.firstCellParticle[c] = first;
    }
    this.firstCellParticle[this.pNumCells] = first;

    for (let i = 0; i < n; i++) {
      const x = this.particlePos[i * 2];
      const y = this.particlePos[i * 2 + 1];
      const xi = Math.max(0, Math.min(pNumX - 1, Math.floor(x * pInv)));
      const yi = Math.max(0, Math.min(pNumY - 1, Math.floor(y * pInv)));
      const cellNr = yi * pNumX + xi;
      this.firstCellParticle[cellNr]--;
      this.cellParticleIds[this.firstCellParticle[cellNr]] = i;
    }

    const pos = this.particlePos;
    const col = this.particleColor;
    const colorDiffusionCoeff = 0.035;

    for (let iter = 0; iter < numIters; iter++) {
      for (let i = 0; i < n; i++) {
        const i2 = i * 2;
        const px = pos[i2];
        const py = pos[i2 + 1];
        const pxi = Math.max(0, Math.min(pNumX - 1, Math.floor(px * pInv)));
        const pyi = Math.max(0, Math.min(pNumY - 1, Math.floor(py * pInv)));

        const x0 = Math.max(pxi - 1, 0);
        const y0 = Math.max(pyi - 1, 0);
        const x1 = Math.min(pxi + 1, pNumX - 1);
        const y1 = Math.min(pyi + 1, pNumY - 1);

        for (let yi = y0; yi <= y1; yi++) {
          const row = yi * pNumX;
          for (let xi = x0; xi <= x1; xi++) {
            const cellNr = row + xi;
            const start = this.firstCellParticle[cellNr];
            const end = this.firstCellParticle[cellNr + 1];
            for (let k = start; k < end; k++) {
              const id = this.cellParticleIds[k];
              if (id <= i) continue;

              const id2 = id * 2;
              const dx = pos[id2] - pos[i2];
              const dy = pos[id2 + 1] - pos[i2 + 1];
              const dSq = dx * dx + dy * dy;

              if (dSq > minDistSq) continue;

              if (dSq < 1e-8) {
                pos[i2] -= 0.15;
                pos[id2] += 0.15;
                continue;
              }

              const d = Math.sqrt(dSq);
              const s = (0.5 * (minDist - d)) / d;
              const sx = dx * s;
              const sy = dy * s;

              pos[i2] -= sx;
              pos[i2 + 1] -= sy;
              pos[id2] += sx;
              pos[id2 + 1] += sy;

              // Gentle color diffusion
              const i3 = i * 3;
              const id3 = id * 3;
              for (let c = 0; c < 3; c++) {
                const c0 = col[i3 + c];
                const c1 = col[id3 + c];
                const avg = 0.5 * (c0 + c1);
                col[i3 + c] = c0 + (avg - c0) * colorDiffusionCoeff;
                col[id3 + c] = c1 + (avg - c1) * colorDiffusionCoeff;
              }
            }
          }
        }
      }
    }
  }

  _pushParticlesOutOfSolids(terrain, drainOpen) {
    const r = this.particleRadius;
    const h = this.h;
    const fNumX = this.fNumX;
    const fNumY = this.fNumY;
    const s = this.s;
    const pipeMask = terrain.pipeMask;
    const mat = terrain.mat;

    for (let i = 0; i < this.numParticles; i++) {
      const p2 = i * 2;
      let x = this.particlePos[p2];
      let y = this.particlePos[p2 + 1];
      let vx = this.particleVel[p2];
      let vy = this.particleVel[p2 + 1];

      if (y < r) {
        y = r;
        if (vy < 0) vy = 0;
      }

      if (y <= 166) {
        // Toilet bowl interior constraints
        const left = this.bowlLeft(Math.max(96, y)) + r;
        const right = this.bowlRight(Math.max(96, y)) - r;
        if (x < left) {
          x = left;
          if (vx < 0) vx = 0;
        } else if (x > right) {
          x = right;
          if (vx > 0) vx = 0;
        }

        if (!drainOpen && y > 166 - r) {
          y = 166 - r;
          if (vy > 0) vy = 0;
        }
      } else {
        // Underground particles stay in the pipes permanently (never pulled back up to the bowl!)
        // Fine 4x4 terrain solid check to prevent escaping thin clog walls
        const gx = Math.max(0, Math.min(GRID_W - 1, Math.floor(x / CELL_SIZE)));
        const gy = Math.max(0, Math.min(GRID_H - 1, Math.floor(y / CELL_SIZE)));
        const tIdx = gy * GRID_W + gx;

        if (pipeMask[tIdx] === 0 || mat[tIdx] > 0) {
          let bestDistSq = Infinity;
          let bestX = x;
          let bestY = y;

          for (let oy = -2; oy <= 2; oy++) {
            const ngy = gy + oy;
            if (ngy < 0 || ngy >= GRID_H) continue;
            const tRow = ngy * GRID_W;
            for (let ox = -2; ox <= 2; ox++) {
              const ngx = gx + ox;
              if (ngx < 0 || ngx >= GRID_W) continue;
              const nIdx = tRow + ngx;
              if (pipeMask[nIdx] >= 1 && mat[nIdx] === 0) {
                const cx = (ngx + 0.5) * CELL_SIZE;
                const cy = (ngy + 0.5) * CELL_SIZE;
                const dSq = (cx - x) * (cx - x) + (cy - y) * (cy - y);
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  bestX = cx;
                  bestY = cy;
                }
              }
            }
          }

          if (bestDistSq < Infinity) {
            const dx = bestX - x;
            const dy = bestY - y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;
            x = bestX - nx * Math.max(0, CELL_SIZE * 0.35);
            y = bestY - ny * Math.max(0, CELL_SIZE * 0.35);
            const vn = vx * nx + vy * ny;
            if (vn < 0) {
              vx -= vn * nx;
              vy -= vn * ny;
            }
          } else if (y < 176 && drainOpen) {
            // Throat blocked right at top: push back into bowl bottom
            y = 165 - r;
            if (vy > 0) vy = 0;
          }
        }

        // Coarse FLIP solid cell check
        const ci = Math.max(0, Math.min(fNumX - 1, Math.floor(x / h)));
        const cj = Math.max(0, Math.min(fNumY - 1, Math.floor(y / h)));
        if (s[cj * fNumX + ci] === 0) {
          let bestDistSq = Infinity;
          let bestX = x;
          let bestY = y;

          for (let oy = -1; oy <= 1; oy++) {
            const nj = cj + oy;
            if (nj < 0 || nj >= fNumY) continue;
            const fRow = nj * fNumX;
            for (let ox = -1; ox <= 1; ox++) {
              const ni = ci + ox;
              if (ni < 0 || ni >= fNumX) continue;
              if (s[fRow + ni] > 0) {
                const cx = (ni + 0.5) * h;
                const cy = (nj + 0.5) * h;
                const dSq = (cx - x) * (cx - x) + (cy - y) * (cy - y);
                if (dSq < bestDistSq) {
                  bestDistSq = dSq;
                  bestX = cx;
                  bestY = cy;
                }
              }
            }
          }

          if (bestDistSq < Infinity) {
            const dx = bestX - x;
            const dy = bestY - y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const nx = dx / dist;
            const ny = dy / dist;
            x += nx * Math.min(dist, h * 0.45);
            y += ny * Math.min(dist, h * 0.45);
            const vn = vx * nx + vy * ny;
            if (vn < 0) {
              vx -= vn * nx;
              vy -= vn * ny;
            }
          }
        }
      }

      if (x < r) {
        x = r;
        if (vx < 0) vx = 0;
      } else if (x > WORLD_W - r) {
        x = WORLD_W - r;
        if (vx > 0) vx = 0;
      }
      if (y > WORLD_H - r) {
        y = WORLD_H - r;
        if (vy > 0) vy = 0;
      }

      this.particlePos[p2] = x;
      this.particlePos[p2 + 1] = y;
      this.particleVel[p2] = vx;
      this.particleVel[p2 + 1] = vy;
    }
  }

  _transferVelocities(toGrid) {
    const fNumX = this.fNumX;
    const fNumY = this.fNumY;
    const h = this.h;
    const h1 = this.fInvSpacing;
    const h2 = 0.5 * h;

    if (toGrid) {
      this.prevU.set(this.u);
      this.prevV.set(this.v);
      this.u.fill(0);
      this.v.fill(0);
      this.du.fill(0);
      this.dv.fill(0);
      this.numFluidCells = 0;

      for (let i = 0; i < this.fNumCells; i++) {
        this.cellType[i] = this.s[i] === 0 ? SOLID_CELL : AIR_CELL;
      }

      for (let i = 0; i < this.numParticles; i++) {
        const x = this.particlePos[i * 2];
        const y = this.particlePos[i * 2 + 1];
        const xi = Math.max(0, Math.min(fNumX - 1, Math.floor(x * h1)));
        const yi = Math.max(0, Math.min(fNumY - 1, Math.floor(y * h1)));
        const cellNr = yi * fNumX + xi;
        if (this.cellType[cellNr] === AIR_CELL) {
          this.cellType[cellNr] = FLUID_CELL;
          this.fluidCells[this.numFluidCells++] = cellNr;
        }
      }
    }

    for (let component = 0; component < 2; component++) {
      const dx = component === 0 ? 0 : h2;
      const dy = component === 0 ? h2 : 0;
      const f = component === 0 ? this.u : this.v;
      const prevF = component === 0 ? this.prevU : this.prevV;
      const d = component === 0 ? this.du : this.dv;
      const offset = component === 0 ? 1 : fNumX;

      for (let i = 0; i < this.numParticles; i++) {
        const p2 = i * 2;
        const x = Math.max(h, Math.min((fNumX - 1) * h, this.particlePos[p2]));
        const y = Math.max(h, Math.min((fNumY - 1) * h, this.particlePos[p2 + 1]));

        const x0 = Math.max(0, Math.min(fNumX - 2, Math.floor((x - dx) * h1)));
        const tx = Math.max(0, Math.min(1, ((x - dx) - x0 * h) * h1));
        const x1 = x0 + 1;

        const y0 = Math.max(0, Math.min(fNumY - 2, Math.floor((y - dy) * h1)));
        const ty = Math.max(0, Math.min(1, ((y - dy) - y0 * h) * h1));
        const y1 = y0 + 1;

        const sx = 1 - tx;
        const sy = 1 - ty;

        const w0 = sx * sy;
        const w1 = tx * sy;
        const w2 = tx * ty;
        const w3 = sx * ty;

        const nr0 = y0 * fNumX + x0;
        const nr1 = y0 * fNumX + x1;
        const nr2 = y1 * fNumX + x1;
        const nr3 = y1 * fNumX + x0;

        if (toGrid) {
          const pv = this.particleVel[p2 + component];
          f[nr0] += pv * w0;
          d[nr0] += w0;
          f[nr1] += pv * w1;
          d[nr1] += w1;
          f[nr2] += pv * w2;
          d[nr2] += w2;
          f[nr3] += pv * w3;
          d[nr3] += w3;
        } else {
          const v0 =
            this.cellType[nr0] === FLUID_CELL || (nr0 >= offset && this.cellType[nr0 - offset] === FLUID_CELL)
              ? 1
              : 0;
          const v1 =
            this.cellType[nr1] === FLUID_CELL || (nr1 >= offset && this.cellType[nr1 - offset] === FLUID_CELL)
              ? 1
              : 0;
          const v2 =
            this.cellType[nr2] === FLUID_CELL || (nr2 >= offset && this.cellType[nr2 - offset] === FLUID_CELL)
              ? 1
              : 0;
          const v3 =
            this.cellType[nr3] === FLUID_CELL || (nr3 >= offset && this.cellType[nr3 - offset] === FLUID_CELL)
              ? 1
              : 0;

          const denom = v0 * w0 + v1 * w1 + v2 * w2 + v3 * w3;
          if (denom > 0) {
            const picV =
              (v0 * w0 * f[nr0] + v1 * w1 * f[nr1] + v2 * w2 * f[nr2] + v3 * w3 * f[nr3]) / denom;
            const corr =
              (v0 * w0 * (f[nr0] - prevF[nr0]) +
                v1 * w1 * (f[nr1] - prevF[nr1]) +
                v2 * w2 * (f[nr2] - prevF[nr2]) +
                v3 * w3 * (f[nr3] - prevF[nr3])) /
              denom;
            const flipV = this.particleVel[p2 + component] + corr;
            this.particleVel[p2 + component] = (1 - this.flipRatio) * picV + this.flipRatio * flipV;
          }
        }
      }

      if (toGrid) {
        for (let i = 0; i < f.length; i++) {
          if (d[i] > 0) f[i] /= d[i];
        }
      }
    }

    if (toGrid) {
      for (let j = 0; j < fNumY; j++) {
        const row = j * fNumX;
        for (let i = 0; i < fNumX; i++) {
          const c = row + i;
          const solid = this.cellType[c] === SOLID_CELL;
          if (solid || (i > 0 && this.cellType[c - 1] === SOLID_CELL)) {
            this.u[c] = 0;
          }
          if (solid || (j > 0 && this.cellType[c - fNumX] === SOLID_CELL)) {
            this.v[c] = 0;
          }
        }
      }
      this.prevU.set(this.u);
      this.prevV.set(this.v);
    }
  }

  _updateParticleDensity() {
    const fNumX = this.fNumX;
    const fNumY = this.fNumY;
    const h = this.h;
    const h1 = this.fInvSpacing;
    const h2 = 0.5 * h;
    const d = this.particleDensity;

    d.fill(0);

    for (let i = 0; i < this.numParticles; i++) {
      const x = Math.max(h, Math.min((fNumX - 1) * h, this.particlePos[i * 2]));
      const y = Math.max(h, Math.min((fNumY - 1) * h, this.particlePos[i * 2 + 1]));

      const x0 = Math.max(0, Math.min(fNumX - 2, Math.floor((x - h2) * h1)));
      const tx = Math.max(0, Math.min(1, ((x - h2) - x0 * h) * h1));
      const x1 = x0 + 1;

      const y0 = Math.max(0, Math.min(fNumY - 2, Math.floor((y - h2) * h1)));
      const ty = Math.max(0, Math.min(1, ((y - h2) - y0 * h) * h1));
      const y1 = y0 + 1;

      const sx = 1 - tx;
      const sy = 1 - ty;

      d[y0 * fNumX + x0] += sx * sy;
      d[y0 * fNumX + x1] += tx * sy;
      d[y1 * fNumX + x1] += tx * ty;
      d[y1 * fNumX + x0] += sx * ty;
    }

    if (this.particleRestDensity === 0 && this.numFluidCells > 0) {
      let sum = 0;
      for (let k = 0; k < this.numFluidCells; k++) {
        sum += d[this.fluidCells[k]];
      }
      this.particleRestDensity = Math.max(1.5, sum / this.numFluidCells);
    }
  }

  _solveIncompressibility(numIters, _dt) {
    if (this.numFluidCells === 0) return;

    const fNumX = this.fNumX;
    const fNumY = this.fNumY;
    const u = this.u;
    const v = this.v;
    const s = this.s;
    const overRelax = this.overRelaxation;
    const restDensity = this.particleRestDensity;
    const density = this.particleDensity;
    const fluidCells = this.fluidCells;
    const count = this.numFluidCells;
    const stiffness = 0.65;

    for (let iter = 0; iter < numIters; iter++) {
      for (let k = 0; k < count; k++) {
        const cellNr = fluidCells[k];
        const i = cellNr % fNumX;
        const j = (cellNr / fNumX) | 0;
        if (i <= 0 || i >= fNumX - 1 || j <= 0 || j >= fNumY - 1) continue;

        const sx0 = s[cellNr - 1];
        const sx1 = s[cellNr + 1];
        const sy0 = s[cellNr - fNumX];
        const sy1 = s[cellNr + fNumX];
        const sSum = sx0 + sx1 + sy0 + sy1;
        if (sSum === 0) continue;

        let div = u[cellNr + 1] - u[cellNr] + v[cellNr + fNumX] - v[cellNr];

        if (restDensity > 0) {
          const compression = density[cellNr] - restDensity;
          if (compression > 0) {
            div -= stiffness * compression;
          }
        }

        const p = (-div / sSum) * overRelax;
        u[cellNr] -= sx0 * p;
        u[cellNr + 1] += sx1 * p;
        v[cellNr] -= sy0 * p;
        v[cellNr + fNumX] += sy1 * p;
      }
    }
  }

  /**
   * Normalized progress [0..1] of fluid reaching the sewer exit sensor.
   */
  getExitProgress() {
    return Math.min(1, this.exitFlowCount / this.exitGoal);
  }
}
