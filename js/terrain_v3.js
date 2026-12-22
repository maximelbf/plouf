import {
  LANDSCAPE_LAYOUT,
  MAT,
  MAT_INFO,
  TOOLS,
} from './levels_v3.js';

const COLOR_CACHE = new Map();

/**
 * Parse a CSS hex color (`#rgb` or `#rrggbb`) or `[r, g, b]` array into `[r, g, b]`.
 */
function parseColor(col) {
  if (Array.isArray(col)) return col;
  if (typeof col !== 'string') return [122, 82, 48];
  const cached = COLOR_CACHE.get(col);
  if (cached) return cached;

  let rgb = [122, 82, 48];
  if (col.startsWith('#')) {
    const hex = col.slice(1);
    if (hex.length === 3) {
      rgb = [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    } else if (hex.length >= 6) {
      rgb = [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
  }
  COLOR_CACHE.set(col, rgb);
  return rgb;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function hash2D(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function periodicSmoothNoise(x, y, periodX, periodY, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const v00 = hash2D(ix0, iy0, seed);
  const v10 = hash2D(ix1, iy0, seed);
  const v01 = hash2D(ix0, iy1, seed);
  const v11 = hash2D(ix1, iy1, seed);

  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
}

// Precomputed 256x256 tileable multi-octave value noise tables for non-pixelated organic rendering
const NOISE_SIZE = 256;
const NOISE_MASK = NOISE_SIZE - 1;
const NOISE_MARBLE = new Float32Array(NOISE_SIZE * NOISE_SIZE);
const NOISE_LUMP = new Float32Array(NOISE_SIZE * NOISE_SIZE);
const NOISE_FINE = new Float32Array(NOISE_SIZE * NOISE_SIZE);
const NOISE_FIBER = new Float32Array(NOISE_SIZE * NOISE_SIZE);

(function initNoiseTables() {
  for (let y = 0; y < NOISE_SIZE; y++) {
    const row = y * NOISE_SIZE;
    for (let x = 0; x < NOISE_SIZE; x++) {
      const m1 = periodicSmoothNoise(x / 24, y / 24, 16, 16, 11);
      const m2 = periodicSmoothNoise(x / 12, y / 12, 32, 32, 29);
      const m3 = periodicSmoothNoise(x / 6, y / 6, 64, 64, 47);
      NOISE_MARBLE[row + x] = m1 * 0.56 + m2 * 0.31 + m3 * 0.13;

      const l1 = periodicSmoothNoise(x / 14, y / 14, 18, 18, 67);
      const l2 = periodicSmoothNoise(x / 7, y / 7, 36, 36, 83);
      NOISE_LUMP[row + x] = l1 * 0.65 + l2 * 0.35;

      const f1 = periodicSmoothNoise(x / 4, y / 4, 64, 64, 101);
      const f2 = periodicSmoothNoise(x / 2.2, y / 2.2, 128, 128, 131);
      NOISE_FINE[row + x] = f1 * 0.6 + f2 * 0.4;

      // Anisotropic stretched noise for fiber/tar streaks
      const u = (x * 0.72 + y * 0.69) / 14;
      const v = (x * -0.69 + y * 0.72) / 3.5;
      NOISE_FIBER[row + x] = periodicSmoothNoise(u, v, 32, 64, 173);
    }
  }
})();

function getToolDef(toolId) {
  if (!TOOLS) return null;
  if (Array.isArray(TOOLS)) {
    return TOOLS.find((t) => t.id === toolId) || null;
  }
  if (TOOLS[toolId]) return TOOLS[toolId];
  for (const key of Object.keys(TOOLS)) {
    if (TOOLS[key]?.id === toolId) return TOOLS[key];
  }
  return null;
}

function resolveMatId(mat) {
  if (typeof mat === 'number') return mat;
  if (typeof mat === 'string' && MAT && MAT[mat] !== undefined) return MAT[mat];
  return Number(mat) || 0;
}

function normalizePoint(pt) {
  if (Array.isArray(pt)) return { x: pt[0], y: pt[1] };
  return { x: pt.x, y: pt.y };
}

/**
 * Euclidean distance from point (px, py) to line segment (ax, ay)-(bx, by).
 */
export function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-8) {
    return Math.hypot(px - ax, py - ay);
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

/**
 * Expand orthogonal/sharp polyline corners into smooth circular/quadratic fillets
 * matching `elbows: [{x, y, r?}]` so pipes and flow tangents turn cleanly.
 */
function expandPolylineWithElbows(pts, elbows, pipeRadius) {
  if (pts.length < 3) return pts;

  const out = [pts[0]];
  const arcSteps = 6;

  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];

    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 8 || len2 < 8) {
      out.push(b);
      continue;
    }

    const u1x = v1x / len1;
    const u1y = v1y / len1;
    const u2x = v2x / len2;
    const u2y = v2y / len2;

    const dot = u1x * u2x + u1y * u2y;
    let matchedElbow = null;
    if (Array.isArray(elbows)) {
      for (const el of elbows) {
        if (Math.hypot(el.x - b.x, el.y - b.y) <= 6) {
          matchedElbow = el;
          break;
        }
      }
    }

    // Only fillet actual corners (sharp turns or explicit elbow markers)
    if (!matchedElbow && dot > 0.85) {
      out.push(b);
      continue;
    }

    const desiredR = matchedElbow?.r ?? Math.max(14, pipeRadius * 1.15);
    const filletDist = Math.min(desiredR, len1 * 0.4, len2 * 0.4);
    if (filletDist < 4) {
      out.push(b);
      continue;
    }

    const p0x = b.x - u1x * filletDist;
    const p0y = b.y - u1y * filletDist;
    const p2x = b.x + u2x * filletDist;
    const p2y = b.y + u2y * filletDist;

    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const omt = 1 - t;
      out.push({
        x: omt * omt * p0x + 2 * omt * t * b.x + t * t * p2x,
        y: omt * omt * p0y + 2 * omt * t * b.y + t * t * p2y,
      });
    }
  }

  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * High-resolution pipe-conforming terrain for PLOUF ! v3.
 * Maps 4x4 cell blocks cleanly to the FLIP grid, renders organic marbled
 * poops via precomputed multi-octave noise + dirty-rect partial putImageData,
 * and supports real-time FLIP Destop acid dissolution.
 */
export class PipeTerrainV3 {
  constructor(layout = LANDSCAPE_LAYOUT) {
    this.crumbs = [];
    this.fizzSparks = [];
    this.totalInitialClogCells = 0;
    this.remainingClogCells = 0;
    this.setLayout(layout);
  }

  setLayout(layout = LANDSCAPE_LAYOUT) {
    this.layout = layout || LANDSCAPE_LAYOUT;
    this.worldW = this.layout.worldW ?? 800;
    this.worldH = this.layout.worldH ?? 560;
    this.gridW = this.layout.gridW ?? 400;
    this.gridH = this.layout.gridH ?? 280;
    this.cellSize = this.layout.cellSize ?? 2;
    this.floorY = this.layout.floorY ?? 165;
    this.bowlDrain = {
      x: this.layout.bowlDrain?.x ?? 172,
      y: this.layout.bowlDrain?.y ?? (this.floorY + 1),
    };

    this.width = this.gridW;
    this.height = this.gridH;

    const total = this.gridW * this.gridH;
    this.pipeMask = new Uint8Array(total);
    this.exitMask = new Uint8Array(total);
    this.flowX = new Float32Array(total);
    this.flowY = new Float32Array(total);
    this._bestFlowDistSq = new Float32Array(total);
    this._distToExit = new Float32Array(total);

    this.cellPipeIdx = new Int16Array(total);
    this.cellPipeIdx.fill(-1);
    this.cellArcT = new Float32Array(total);
    this.cellPerp = new Float32Array(total);

    this.mat = new Uint8Array(total);
    this.hp = new Float32Array(total);
    this.maxHp = new Float32Array(total);

    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.gridW;
      this.canvas.height = this.gridH;
      this.ctx = this.canvas.getContext('2d');
      this.imgData = this.ctx ? this.ctx.createImageData(this.gridW, this.gridH) : null;
    } else {
      this.canvas = null;
      this.ctx = null;
      this.imgData = null;
    }

    this.dirtyMinX = 0;
    this.dirtyMinY = 0;
    this.dirtyMaxX = this.gridW - 1;
    this.dirtyMaxY = this.gridH - 1;
    this.hasDirty = true;

    this.crumbs.length = 0;
    this.fizzSparks.length = 0;
    this.totalInitialClogCells = 0;
    this.remainingClogCells = 0;
  }

  get dirty() {
    return this.hasDirty;
  }

  set dirty(val) {
    if (val) {
      this._markFullDirty();
    } else {
      this.resetDirty();
    }
  }

  resetDirty() {
    this.dirtyMinX = this.gridW;
    this.dirtyMinY = this.gridH;
    this.dirtyMaxX = -1;
    this.dirtyMaxY = -1;
    this.hasDirty = false;
  }

  _markFullDirty() {
    this.dirtyMinX = 0;
    this.dirtyMinY = 0;
    this.dirtyMaxX = this.gridW - 1;
    this.dirtyMaxY = this.gridH - 1;
    this.hasDirty = true;
  }

  _markDirtyCell(gx, gy) {
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return;
    if (gx < this.dirtyMinX) this.dirtyMinX = gx;
    if (gy < this.dirtyMinY) this.dirtyMinY = gy;
    if (gx > this.dirtyMaxX) this.dirtyMaxX = gx;
    if (gy > this.dirtyMaxY) this.dirtyMaxY = gy;
    this.hasDirty = true;
  }

  _markDirtyRect(minX, minY, maxX, maxY) {
    const x0 = Math.max(0, minX);
    const y0 = Math.max(0, minY);
    const x1 = Math.min(this.gridW - 1, maxX);
    const y1 = Math.min(this.gridH - 1, maxY);
    if (x0 > x1 || y0 > y1) return;
    if (x0 < this.dirtyMinX) this.dirtyMinX = x0;
    if (y0 < this.dirtyMinY) this.dirtyMinY = y0;
    if (x1 > this.dirtyMaxX) this.dirtyMaxX = x1;
    if (y1 > this.dirtyMaxY) this.dirtyMaxY = y1;
    this.hasDirty = true;
  }

  distToSegment(px, py, ax, ay, bx, by) {
    return distToSegment(px, py, ax, ay, bx, by);
  }

  /**
   * Load orthogonal pipe network, smooth elbow fillets, per-cell arc coordinates,
   * exit-oriented geodesic flow field, and optional initial clogs.
   */
  loadLevel(level, populateClogs = false) {
    this.pipeMask.fill(0);
    this.exitMask.fill(0);
    this.flowX.fill(0);
    this.flowY.fill(0);
    this._bestFlowDistSq.fill(Infinity);
    this.cellPipeIdx.fill(-1);
    this.cellArcT.fill(0);
    this.cellPerp.fill(0);

    this.mat.fill(0);
    this.hp.fill(0);
    this.maxHp.fill(0);
    this.crumbs.length = 0;
    this.fizzSparks.length = 0;
    this.totalInitialClogCells = 0;
    this.remainingClogCells = 0;

    if (level?.pipes) {
      for (let pipeIdx = 0; pipeIdx < level.pipes.length; pipeIdx++) {
        const pipe = level.pipes[pipeIdx];
        const radius = pipe.radius ?? 18;
        const rawPts = pipe.points || pipe.pts || pipe.path;

        let pts = null;
        if (Array.isArray(rawPts) && rawPts.length > 0) {
          pts = rawPts.map(normalizePoint);
        } else if (pipe.x1 !== undefined && pipe.x2 !== undefined) {
          pts = [
            { x: pipe.x1, y: pipe.y1 },
            { x: pipe.x2, y: pipe.y2 },
          ];
        }
        if (!pts || pts.length === 0) continue;

        pts = expandPolylineWithElbows(pts, pipe.elbows, radius);

        if (pts.length === 1) {
          this._rasterizePipeSegment(
            pts[0].x,
            pts[0].y,
            pts[0].x,
            pts[0].y,
            radius,
            pipeIdx,
            0,
            1,
            Boolean(pipe.deadEnd)
          );
          continue;
        }

        const segCount = pts.length - 1;
        const cumLen = new Float64Array(pts.length);
        cumLen[0] = 0;
        for (let i = 0; i < segCount; i++) {
          cumLen[i + 1] = cumLen[i] + Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
        }
        const totalLen = cumLen[segCount] > 1e-4 ? cumLen[segCount] : 1;

        for (let i = 0; i < segCount; i++) {
          this._rasterizePipeSegment(
            pts[i].x,
            pts[i].y,
            pts[i + 1].x,
            pts[i + 1].y,
            radius,
            pipeIdx,
            cumLen[i],
            totalLen,
            Boolean(pipe.deadEnd)
          );
        }
      }
    }

    // Connect toilet bowl drain throat relative to layout bowlDrain & floorY
    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const drainX = this.bowlDrain.x;
    const drainY = this.bowlDrain.y;
    const minThroatGy = Math.max(0, Math.floor((this.floorY - 5) / cellSize));
    this._rasterizeCircle(drainX, drainY, 19, 1, minThroatGy);

    const throatMinGx = Math.max(0, Math.floor((drainX - 24) / cellSize));
    const throatMaxGx = Math.min(gridW - 1, Math.ceil((drainX + 24) / cellSize));
    const throatMaxGy = Math.min(gridH - 1, Math.ceil((drainY + 34) / cellSize));
    for (let gy = minThroatGy; gy <= throatMaxGy; gy++) {
      const row = gy * gridW;
      for (let gx = throatMinGx; gx <= throatMaxGx; gx++) {
        const idx = row + gx;
        if (this.pipeMask[idx] === 1 && this.flowX[idx] === 0 && this.flowY[idx] === 0) {
          this.flowX[idx] = 0;
          this.flowY[idx] = 1;
        }
      }
    }

    // Mark exitMask & pipeMask = 2 inside exit.radius + 6
    if (level?.exit) {
      const ex = level.exit.x;
      const ey = level.exit.y;
      const er = (level.exit.radius ?? 28) + 6;
      const erSq = er * er;
      const minGx = Math.max(0, Math.floor((ex - er) / cellSize));
      const maxGx = Math.min(gridW - 1, Math.ceil((ex + er) / cellSize));
      const minGy = Math.max(0, Math.floor((ey - er) / cellSize));
      const maxGy = Math.min(gridH - 1, Math.ceil((ey + er) / cellSize));

      for (let gy = minGy; gy <= maxGy; gy++) {
        const dy = (gy + 0.5) * cellSize - ey;
        const row = gy * gridW;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const dx = (gx + 0.5) * cellSize - ex;
          if (dx * dx + dy * dy <= erSq) {
            const idx = row + gx;
            this.pipeMask[idx] = 2;
            this.exitMask[idx] = 1;
          }
        }
      }

      this._computeGeodesicFlowField(ex, ey);
    }

    if (populateClogs && level?.clogs) {
      this.solidifyClogs(level.clogs);
    }

    this._markFullDirty();
  }

  _rasterizePipeSegment(ax, ay, bx, by, radius, pipeIdx, cumLenBefore, totalLen, isDeadEnd) {
    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const minGx = Math.max(0, Math.floor((Math.min(ax, bx) - radius) / cellSize));
    const maxGx = Math.min(gridW - 1, Math.ceil((Math.max(ax, bx) + radius) / cellSize));
    const minGy = Math.max(0, Math.floor((Math.min(ay, by) - radius) / cellSize));
    const maxGy = Math.min(gridH - 1, Math.ceil((Math.max(ay, by) + radius) / cellSize));

    const sdx = bx - ax;
    const sdy = by - ay;
    const lenSq = sdx * sdx + sdy * sdy;
    const segLen = Math.sqrt(lenSq);
    const tx = segLen > 1e-4 ? sdx / segLen : 0;
    const ty = segLen > 1e-4 ? sdy / segLen : 1;
    const flowSign = isDeadEnd ? -1 : 1;
    const rSq = radius * radius;

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * cellSize;
      const row = gy * gridW;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * cellSize;
        let projT = 0;
        if (lenSq > 1e-8) {
          projT = ((cx - ax) * sdx + (cy - ay) * sdy) / lenSq;
          if (projT < 0) projT = 0;
          else if (projT > 1) projT = 1;
        }
        const px = ax + projT * sdx;
        const py = ay + projT * sdy;
        const dx = cx - px;
        const dy = cy - py;
        const dSq = dx * dx + dy * dy;

        if (dSq <= rSq) {
          const idx = row + gx;
          if (this.pipeMask[idx] < 1) {
            this.pipeMask[idx] = 1;
          }
          if (dSq < this._bestFlowDistSq[idx]) {
            this._bestFlowDistSq[idx] = dSq;
            this.flowX[idx] = tx * flowSign;
            this.flowY[idx] = ty * flowSign;
            this.cellPipeIdx[idx] = pipeIdx;
            this.cellArcT[idx] = (cumLenBefore + projT * segLen) / totalLen;
            this.cellPerp[idx] = (cx - ax) * -ty + (cy - ay) * tx;
          }
        }
      }
    }
  }

  _rasterizeCircle(ox, oy, radius, maskVal, minGyLimit = 0) {
    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const rSq = radius * radius;
    const minGx = Math.max(0, Math.floor((ox - radius) / cellSize));
    const maxGx = Math.min(gridW - 1, Math.ceil((ox + radius) / cellSize));
    const minGy = Math.max(minGyLimit, Math.floor((oy - radius) / cellSize));
    const maxGy = Math.min(gridH - 1, Math.ceil((oy + radius) / cellSize));

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5) * cellSize - oy;
      const row = gy * gridW;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = (gx + 0.5) * cellSize - ox;
        if (dx * dx + dy * dy <= rSq) {
          this.pipeMask[row + gx] = maskVal;
        }
      }
    }
  }

  /**
   * Compute geodesic distance from exit across all pipe cells so flowX/flowY
   * always steers downstream toward exit on main pipes and back toward junctions in branches.
   */
  _computeGeodesicFlowField(exitX, exitY) {
    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const total = gridW * gridH;
    const dist = this._distToExit;
    dist.fill(1e9);

    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < total; i++) {
      if (this.exitMask[i] === 1) {
        dist[i] = 0;
        queue[tail++] = i;
      }
    }

    if (tail === 0) return;

    const dirs = [
      [-1, 0, 1],
      [1, 0, 1],
      [0, -1, 1],
      [0, 1, 1],
      [-1, -1, 1.4142],
      [1, -1, 1.4142],
      [-1, 1, 1.4142],
      [1, 1, 1.4142],
    ];

    // Multi-pass BFS relaxation (SPFA-style ring buffer) for accurate Euclidean-weighted distances
    const inQueue = new Uint8Array(total);
    for (let q = 0; q < tail; q++) inQueue[queue[q]] = 1;

    while (head !== tail) {
      const idx = queue[head++];
      if (head === total) head = 0;
      inQueue[idx] = 0;

      const gx = idx % gridW;
      const gy = (idx / gridW) | 0;
      const d0 = dist[idx];

      for (let k = 0; k < 8; k++) {
        const nx = gx + dirs[k][0];
        const ny = gy + dirs[k][1];
        if (nx < 0 || nx >= gridW || ny < 0 || ny >= gridH) continue;
        const nIdx = ny * gridW + nx;
        if (this.pipeMask[nIdx] === 0) continue;

        const nd = d0 + dirs[k][2];
        if (nd + 1e-3 < dist[nIdx]) {
          dist[nIdx] = nd;
          if (!inQueue[nIdx]) {
            inQueue[nIdx] = 1;
            queue[tail++] = nIdx;
            if (tail === total) tail = 0;
          }
        }
      }
    }

    // Compute smooth local descent vectors inside pipeMask using a 5x5 open neighborhood
    const nextFlowX = new Float32Array(total);
    const nextFlowY = new Float32Array(total);

    for (let gy = 0; gy < gridH; gy++) {
      const row = gy * gridW;
      for (let gx = 0; gx < gridW; gx++) {
        const idx = row + gx;
        if (this.pipeMask[idx] === 0) continue;

        if (this.exitMask[idx] === 1) {
          const dx = exitX - (gx + 0.5) * cellSize;
          const dy = exitY - (gy + 0.5) * cellSize;
          const len = Math.hypot(dx, dy);
          if (len > 1e-4) {
            nextFlowX[idx] = dx / len;
            nextFlowY[idx] = dy / len;
          }
          continue;
        }

        const d0 = dist[idx];
        if (d0 >= 1e8) {
          nextFlowX[idx] = this.flowX[idx];
          nextFlowY[idx] = this.flowY[idx];
          continue;
        }

        let vx = 0;
        let vy = 0;
        for (let oy = -2; oy <= 2; oy++) {
          const ny = gy + oy;
          if (ny < 0 || ny >= gridH) continue;
          const nRow = ny * gridW;
          for (let ox = -2; ox <= 2; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nx = gx + ox;
            if (nx < 0 || nx >= gridW) continue;
            const nIdx = nRow + nx;
            if (this.pipeMask[nIdx] === 0) continue;

            const delta = d0 - dist[nIdx];
            if (delta > 0) {
              const stepDist = Math.hypot(ox, oy);
              const w = delta / (stepDist * stepDist);
              vx += ox * w;
              vy += oy * w;
            }
          }
        }

        const gLen = Math.hypot(vx, vy);
        if (gLen > 1e-5) {
          const gxDir = vx / gLen;
          const gyDir = vy / gLen;
          // Orient analytic segment tangent toward exit if needed, and blend smoothly for corners
          let tx = this.flowX[idx];
          let ty = this.flowY[idx];
          if (tx * gxDir + ty * gyDir < 0) {
            tx = -tx;
            ty = -ty;
          }
          const bx = gxDir * 0.72 + tx * 0.28;
          const by = gyDir * 0.72 + ty * 0.28;
          const bLen = Math.hypot(bx, by) || 1;
          nextFlowX[idx] = bx / bLen;
          nextFlowY[idx] = by / bLen;
        } else {
          nextFlowX[idx] = this.flowX[idx];
          nextFlowY[idx] = this.flowY[idx];
        }
      }
    }

    this.flowX.set(nextFlowX);
    this.flowY.set(nextFlowY);
  }

  /**
   * Populate wall-to-wall pipe-conforming clogs from an array of `{ pipeIndex, tStart, tEnd, mat }`
   * or a `level` object containing `.clogs`.
   */
  solidifyClogs(clogsOrLevel) {
    const clogs = Array.isArray(clogsOrLevel) ? clogsOrLevel : clogsOrLevel?.clogs;
    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const minClogY = this.floorY + 11;

    this.mat.fill(0);
    this.hp.fill(0);
    this.maxHp.fill(0);

    if (clogs) {
      for (const clog of clogs) {
        const matId = resolveMatId(clog.mat);
        if (!matId) continue;
        const maxHpVal = MAT_INFO?.[matId]?.maxHp ?? 40;

        if (clog.pipeIndex !== undefined && clog.tStart !== undefined && clog.tEnd !== undefined) {
          const pipeIndex = clog.pipeIndex;
          const tStart = clog.tStart;
          const tEnd = clog.tEnd;

          for (let gy = 0; gy < gridH; gy++) {
            const cy = (gy + 0.5) * cellSize;
            if (cy < minClogY) continue;
            const row = gy * gridW;
            for (let gx = 0; gx < gridW; gx++) {
              const idx = row + gx;
              if (this.pipeMask[idx] !== 1 || this.exitMask[idx] === 1) continue;
              if (this.cellPipeIdx[idx] !== pipeIndex) continue;

              // Organic wavy meniscus ends (never ovals)
              const p = this.cellPerp[idx];
              const wobbleStart =
                0.013 * Math.sin(p * 0.34 + pipeIndex * 2.1) +
                0.006 * Math.cos(p * 0.68 - pipeIndex * 1.3);
              const wobbleEnd =
                0.013 * Math.sin(p * 0.31 + pipeIndex * 3.7 + 1.4) +
                0.006 * Math.cos(p * 0.62 + pipeIndex * 0.9);

              const arcT = this.cellArcT[idx];
              if (arcT + wobbleStart >= tStart && arcT + wobbleEnd <= tEnd) {
                this.mat[idx] = matId;
                this.hp[idx] = maxHpVal;
                this.maxHp[idx] = maxHpVal;
              }
            }
          }
        }
      }
    }

    const count = this.countRemainingClogCells();
    this.totalInitialClogCells = count;
    this.remainingClogCells = count;
    this._markFullDirty();
  }

  /**
   * True when grid coordinates (gx, gy) are inside a pipe/exit and free of clogs.
   */
  isCellOpen(gx, gy) {
    return (
      gx >= 0 &&
      gx < this.gridW &&
      gy >= 0 &&
      gy < this.gridH &&
      this.pipeMask[gy * this.gridW + gx] >= 1 &&
      this.mat[gy * this.gridW + gx] === 0
    );
  }

  /**
   * True when grid coordinates (gx, gy) belong to a carved pipe or exit zone.
   */
  isPipeCell(gx, gy) {
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return false;
    return this.pipeMask[gy * this.gridW + gx] >= 1;
  }

  /**
   * True when grid coordinates (gx, gy) currently contain clog material.
   */
  hasClogAt(gx, gy) {
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return false;
    return this.mat[gy * this.gridW + gx] > 0;
  }

  /**
   * Return the unit flow tangent `{ x, y }` at grid coordinates (gx, gy).
   */
  getFlowVector(gx, gy) {
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return { x: 0, y: 0 };
    const idx = gy * this.gridW + gx;
    return { x: this.flowX[idx], y: this.flowY[idx] };
  }

  /**
   * Return material ID (`0 = EMPTY`, `1..6`) at world coordinates (wx, wy).
   */
  getWorldMaterialAt(wx, wy) {
    const gx = Math.floor(wx / this.cellSize);
    const gy = Math.floor(wy / this.cellSize);
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return 0;
    return this.mat[gy * this.gridW + gx];
  }

  /**
   * True if world point (wx, wy) lies inside the toilet bowl/throat or a pipe cell.
   */
  isInsidePipeOrThroat(wx, wy) {
    const gx = Math.floor(wx / this.cellSize);
    const gy = Math.floor(wy / this.cellSize);
    if (this.isPipeCell(gx, gy)) return true;
    const bowlTopY = this.floorY - 69;
    const bowlBotY = this.floorY + 1;
    const throatBotY = this.floorY + 11;
    const cx = this.bowlDrain.x;
    if (wy >= bowlTopY && wy <= throatBotY) {
      if (wy <= bowlBotY) {
        const t = Math.max(0, Math.min(1, (wy - bowlTopY) / 70));
        const left = (cx - 40) + 22 * t;
        const right = (cx + 40) - 22 * t;
        return wx >= left && wx <= right;
      }
      return wx >= cx - 20 && wx <= cx + 20;
    }
    return false;
  }

  countRemainingClogCells() {
    let count = 0;
    const mat = this.mat;
    for (let i = 0; i < mat.length; i++) {
      if (mat[i] > 0) count++;
    }
    this.remainingClogCells = count;
    return count;
  }

  getClearedPercent() {
    if (this.totalInitialClogCells <= 0) return 100;
    return Math.max(
      0,
      Math.min(100, Math.round((1 - this.remainingClogCells / this.totalInitialClogCells) * 100))
    );
  }

  _spawnCrumb(x, y, vx, vy, color, size = 2.6, life = 0.7) {
    if (this.crumbs.length >= 240) return;
    this.crumbs.push({
      x,
      y,
      vx,
      vy,
      color: color || '#6e4726',
      size,
      life,
      maxLife: life,
    });
  }

  _spawnFizzSpark(x, y, vx, vy, size = 2.0, life = 0.45) {
    if (this.fizzSparks.length >= 260) return;
    this.fizzSparks.push({
      x,
      y,
      vx,
      vy,
      color: Math.random() < 0.3 ? '#bef264' : '#73ee55',
      size,
      life,
      maxLife: life,
    });
  }

  /**
   * Clear clog cells in a crater radius and safely chain-trigger neighboring explosive spicy cells.
   */
  _triggerExplosion(cx, cy, onEvent, visited = new Set()) {
    const blastRadius = 28;
    const rSq = blastRadius * blastRadius;
    const bucketKey = (x, y) => `${Math.floor(x / 12)},${Math.floor(y / 12)}`;
    const startKey = bucketKey(cx, cy);
    if (visited.has(startKey)) return;
    visited.add(startKey);

    const queue = [{ x: cx, y: cy }];
    const maxExplosions = 24;
    let processed = 0;

    while (queue.length > 0 && processed < maxExplosions) {
      const origin = queue.shift();
      processed++;

      onEvent?.('explode', origin.x, origin.y);

      const emberColors = ['#d95d16', '#f28c28', '#9e3b14', '#c44512', '#f4a261'];
      for (let k = 0; k < 16; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 195;
        this._spawnCrumb(
          origin.x + (Math.random() - 0.5) * 10,
          origin.y + (Math.random() - 0.5) * 10,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd - 55,
          emberColors[k % emberColors.length],
          2.0 + Math.random() * 2.4,
          0.42 + Math.random() * 0.4
        );
      }

      const gridW = this.gridW;
      const gridH = this.gridH;
      const cellSize = this.cellSize;
      const minGx = Math.max(0, Math.floor((origin.x - blastRadius) / cellSize));
      const maxGx = Math.min(gridW - 1, Math.ceil((origin.x + blastRadius) / cellSize));
      const minGy = Math.max(0, Math.floor((origin.y - blastRadius) / cellSize));
      const maxGy = Math.min(gridH - 1, Math.ceil((origin.y + blastRadius) / cellSize));

      for (let gy = minGy; gy <= maxGy; gy++) {
        const cellY = (gy + 0.5) * cellSize;
        const dy = cellY - origin.y;
        const row = gy * gridW;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const cellX = (gx + 0.5) * cellSize;
          const dx = cellX - origin.x;
          if (dx * dx + dy * dy > rSq) continue;

          const idx = row + gx;
          const m = this.mat[idx];
          if (m === 0) continue;

          if (MAT_INFO?.[m]?.explosive) {
            const key = bucketKey(cellX, cellY);
            if (!visited.has(key)) {
              visited.add(key);
              queue.push({ x: cellX, y: cellY });
            }
          }

          this.mat[idx] = 0;
          this.hp[idx] = 0;
          if (this.remainingClogCells > 0) this.remainingClogCells--;
        }
      }

      this._markDirtyRect(minGx, minGy, maxGx, maxGy);
    }
  }

  /**
   * Apply mechanical or spray tool damage at world coordinates (wx, wy).
   * Supports both `(toolId, wx, wy, vx, vy, dt, onEvent)` and `(toolId, wx, wy, dt, onEvent)`.
   */
  applyTool(toolId, wx, wy, vx = 0, vy = 0, dt = 0.016, onEvent = null) {
    let dirX = vx;
    let dirY = vy;
    let stepDt = dt;
    let eventCb = onEvent;

    // Legacy 4/5-arg compatibility: applyTool(toolId, wx, wy, dt, onEvent)
    if (typeof vy === 'function' || (vy === undefined && dt === 0.016)) {
      stepDt = vx;
      eventCb = typeof vy === 'function' ? vy : null;
      dirX = 0;
      dirY = 0;
    }

    const tool = getToolDef(toolId);
    if (!tool || stepDt <= 0) return { dugCount: 0, resisted: false };

    const dirLen = Math.hypot(dirX, dirY);
    const ux = dirLen > 1e-4 ? dirX / dirLen : 0;
    const uy = dirLen > 1e-4 ? dirY / dirLen : 0;

    const radius = tool.radius ?? 18;
    const power = tool.power ?? 120;
    const rSq = radius * radius;

    const gridW = this.gridW;
    const gridH = this.gridH;
    const cellSize = this.cellSize;
    const minGx = Math.max(0, Math.floor((wx - radius) / cellSize));
    const maxGx = Math.min(gridW - 1, Math.ceil((wx + radius) / cellSize));
    const minGy = Math.max(0, Math.floor((wy - radius) / cellSize));
    const maxGy = Math.min(gridH - 1, Math.ceil((wy + radius) / cellSize));

    let dugCount = 0;
    let resisted = false;
    const pendingExplosions = [];

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * cellSize;
      const dy = cy - wy;
      const row = gy * gridW;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * cellSize;
        const dx = cx - wx;
        const distSq = dx * dx + dy * dy;
        if (distSq > rSq) continue;

        const idx = row + gx;
        const m = this.mat[idx];
        if (m === 0) continue;

        const info = MAT_INFO?.[m];
        const eff = info?.resistance?.[toolId] ?? 0.5;
        if (eff < 0.2) resisted = true;

        const dist = Math.sqrt(distSq);
        const falloff = 0.6 + 0.4 * Math.max(0, 1 - dist / radius);
        const dmg = power * eff * stepDt * falloff;
        if (dmg <= 0) continue;

        this.hp[idx] -= dmg;
        this._markDirtyCell(gx, gy);

        if (this.hp[idx] <= 0) {
          this.mat[idx] = 0;
          this.hp[idx] = 0;
          if (this.remainingClogCells > 0) this.remainingClogCells--;
          dugCount++;

          if (toolId === 'destop') {
            if (Math.random() < 0.25) {
              this._spawnFizzSpark(
                cx + (Math.random() - 0.5) * 4,
                cy - 1,
                (Math.random() - 0.5) * 35,
                -30 - Math.random() * 45,
                1.6 + Math.random() * 1.4,
                0.35 + Math.random() * 0.25
              );
            }
          } else if (Math.random() < 0.16) {
            const kickX = dirLen > 1e-4 ? -ux * 65 + (Math.random() - 0.5) * 65 : (Math.random() - 0.5) * 90;
            const kickY = dirLen > 1e-4 ? -uy * 65 - Math.random() * 70 : -30 - Math.random() * 80;
            this._spawnCrumb(
              cx + (Math.random() - 0.5) * 3,
              cy + (Math.random() - 0.5) * 3,
              kickX,
              kickY,
              Math.random() < 0.5 ? info?.color : info?.dark,
              1.6 + Math.random() * 1.6,
              0.42 + Math.random() * 0.35
            );
          }

          if (info?.explosive) {
            pendingExplosions.push({ x: cx, y: cy });
          }
        }
      }
    }

    if (pendingExplosions.length > 0) {
      const explosionVisited = new Set();
      for (const exp of pendingExplosions) {
        this._triggerExplosion(exp.x, exp.y, eventCb, explosionVisited);
      }
    }

    return { dugCount, resisted };
  }

  /**
   * Weaken or dissolve a single clog cell hit by a FLIP Destop acid particle.
   * Returns `true` if the cell was weakened/changed or cleared to EMPTY.
   */
  dissolveCellByAcid(gx, gy, power, onEvent = null) {
    if (gx < 0 || gx >= this.gridW || gy < 0 || gy >= this.gridH) return false;
    const idx = gy * this.gridW + gx;
    const m = this.mat[idx];
    if (m === 0) return false;

    const info = MAT_INFO?.[m];
    const eff = Math.max(0.45, info?.resistance?.destop ?? 1.2);
    const dmg = Math.max(0.1, power * 120 * eff);

    this.hp[idx] -= dmg;
    this._markDirtyCell(gx, gy);

    const wx = (gx + 0.5) * this.cellSize;
    const wy = (gy + 0.5) * this.cellSize;

    if (this.hp[idx] <= 0) {
      this.mat[idx] = 0;
      this.hp[idx] = 0;
      if (this.remainingClogCells > 0) this.remainingClogCells--;

      if (Math.random() < 0.32) {
        onEvent?.('fizz', wx, wy);
        this._spawnFizzSpark(
          wx + (Math.random() - 0.5) * 4,
          wy - 1,
          (Math.random() - 0.5) * 40,
          -25 - Math.random() * 50,
          1.5 + Math.random() * 1.5,
          0.32 + Math.random() * 0.28
        );
      }

      if (info?.explosive) {
        this._triggerExplosion(wx, wy, onEvent);
      }
      return true;
    }

    if (Math.random() < 0.12) {
      onEvent?.('fizz', wx, wy);
      this._spawnFizzSpark(
        wx + (Math.random() - 0.5) * 3,
        wy - 1,
        (Math.random() - 0.5) * 28,
        -20 - Math.random() * 35,
        1.2 + Math.random() * 1.2,
        0.26 + Math.random() * 0.22
      );
    }

    return true;
  }

  /**
   * Advance physical crumb debris and buoyant emerald-lime acid fizz sparks.
   */
  stepCrumbsAndFizz(dt) {
    const stepDt = Math.min(Math.max(0, dt), 0.05);
    if (stepDt <= 0) return;

    const drag = Math.max(0, 1 - 1.8 * stepDt);
    for (let i = this.crumbs.length - 1; i >= 0; i--) {
      const c = this.crumbs[i];
      c.vy += 420 * stepDt;
      c.vx *= drag;
      c.vy *= drag;
      c.x += c.vx * stepDt;
      c.y += c.vy * stepDt;
      c.life -= stepDt;
      if (c.life <= 0) {
        this.crumbs.splice(i, 1);
      }
    }

    const fizzDrag = Math.max(0, 1 - 2.4 * stepDt);
    for (let i = this.fizzSparks.length - 1; i >= 0; i--) {
      const f = this.fizzSparks[i];
      f.vy -= 130 * stepDt;
      f.vx = f.vx * fizzDrag + (Math.random() - 0.5) * 45 * stepDt;
      f.vy *= fizzDrag;
      f.x += f.vx * stepDt;
      f.y += f.vy * stepDt;
      f.life -= stepDt;
      if (f.life <= 0) {
        this.fizzSparks.splice(i, 1);
      }
    }
  }

  stepChemicalsAndCrumbs(dt) {
    this.stepCrumbsAndFizz(dt);
  }

  /**
   * Render only the dirty bounding box (expanded by 2 cells for neighbor AO/bevel)
   * with smooth multi-octave organic marbling, directional bevels, and material micro-textures.
   */
  renderToCanvas() {
    if (!this.ctx || !this.imgData || !this.hasDirty) return this.canvas;

    const gridW = this.gridW;
    const gridH = this.gridH;
    const rMinX = Math.max(0, this.dirtyMinX - 2);
    const rMinY = Math.max(0, this.dirtyMinY - 2);
    const rMaxX = Math.min(gridW - 1, this.dirtyMaxX + 2);
    const rMaxY = Math.min(gridH - 1, this.dirtyMaxY + 2);

    if (rMinX > rMaxX || rMinY > rMaxY) {
      this.resetDirty();
      return this.canvas;
    }

    const data = this.imgData.data;
    const mat = this.mat;
    const pipeMask = this.pipeMask;
    const hp = this.hp;
    const maxHp = this.maxHp;

    for (let gy = rMinY; gy <= rMaxY; gy++) {
      const row = gy * gridW;
      const nyIdx = (gy & NOISE_MASK) * NOISE_SIZE;
      const rowUp1 = gy > 0 ? (gy - 1) * gridW : -1;
      const rowDn1 = gy + 1 < gridH ? (gy + 1) * gridW : -1;
      const rowUp2 = gy > 1 ? (gy - 2) * gridW : -1;
      const rowDn2 = gy + 2 < gridH ? (gy + 2) * gridW : -1;

      for (let gx = rMinX; gx <= rMaxX; gx++) {
        const idx = row + gx;
        const p = idx * 4;
        const m = mat[idx];

        if (m === 0) {
          data[p] = 0;
          data[p + 1] = 0;
          data[p + 2] = 0;
          data[p + 3] = 0;
          continue;
        }

        const info = MAT_INFO?.[m];
        const baseRgb = parseColor(info?.color || '#7c5333');
        const darkRgb = parseColor(info?.dark || '#4e311a');
        const speckRgb = parseColor(info?.speck || '#a6764c');

        const nIdx = nyIdx + (gx & NOISE_MASK);
        const marble = NOISE_MARBLE[nIdx];
        const lump = NOISE_LUMP[nIdx];
        const fine = NOISE_FINE[nIdx];
        const fiber = NOISE_FIBER[nIdx];

        // Smooth organic base blend between dark and base color
        let mixT = 0.2 + marble * 0.75;
        let r = lerp(darkRgb[0], baseRgb[0], mixT);
        let g = lerp(darkRgb[1], baseRgb[1], mixT);
        let b = lerp(darkRgb[2], baseRgb[2], mixT);

        // Material-specific organic micro-textures
        if (m === MAT.SOFT) {
          // Moist earthy loam marbling with subtle warm highlights
          const loam = lump * 0.7 + fine * 0.3;
          if (loam > 0.66) {
            const k = (loam - 0.66) * 1.6;
            r = lerp(r, speckRgb[0], k * 0.55);
            g = lerp(g, speckRgb[1], k * 0.55);
            b = lerp(b, speckRgb[2], k * 0.55);
          }
          r += (lump - 0.5) * 14;
          g += (lump - 0.5) * 10;
          b += (lump - 0.5) * 6;
        } else if (m === MAT.STICKY) {
          // Dark tar-like glossy streaks & sheen spots
          const streak = fiber * 0.65 + marble * 0.35;
          r = lerp(darkRgb[0], baseRgb[0], streak * 0.85);
          g = lerp(darkRgb[1], baseRgb[1], streak * 0.85);
          b = lerp(darkRgb[2], baseRgb[2], streak * 0.85);
          if (lump > 0.73 && fine > 0.58) {
            const sheen = Math.min(1, (lump - 0.73) * 4.5);
            r = lerp(r, speckRgb[0], sheen * 0.48);
            g = lerp(g, speckRgb[1], sheen * 0.48);
            b = lerp(b, speckRgb[2], sheen * 0.48);
          }
        } else if (m === MAT.HARD) {
          // Compacted matte mineral grit & micro-fissures
          const grit = (fine - 0.5) * 26;
          r += grit;
          g += grit * 0.96;
          b += grit * 0.92;
          if (Math.abs(lump - 0.5) < 0.038) {
            r *= 0.66;
            g *= 0.66;
            b *= 0.68;
          } else if (fine > 0.76) {
            const sf = (fine - 0.76) * 2.2;
            r = lerp(r, speckRgb[0], sf * 0.45);
            g = lerp(g, speckRgb[1], sf * 0.45);
            b = lerp(b, speckRgb[2], sf * 0.45);
          }
        } else if (m === MAT.GREASY) {
          // Muted olive-ochre waxy marbling & specular flecks
          const swirl = 0.5 + 0.5 * Math.sin((gx * 0.14 + gy * 0.09) + marble * 6.0);
          r = lerp(darkRgb[0], baseRgb[0], 0.35 + swirl * 0.6);
          g = lerp(darkRgb[1], baseRgb[1], 0.35 + swirl * 0.6);
          b = lerp(darkRgb[2], baseRgb[2], 0.35 + swirl * 0.6);
          if (swirl > 0.8 && fine > 0.62) {
            r = lerp(r, speckRgb[0], 0.52);
            g = lerp(g, speckRgb[1], 0.52);
            b = lerp(b, speckRgb[2], 0.52);
          }
        } else if (m === MAT.SPICY) {
          // Dark rust-mahogany with subtle crimson chili flecks
          const chili = fine * 0.6 + lump * 0.4;
          if (chili > 0.74) {
            const cf = (chili - 0.74) * 3.2;
            r = lerp(r, speckRgb[0], Math.min(0.65, cf));
            g = lerp(g, speckRgb[1], Math.min(0.65, cf));
            b = lerp(b, speckRgb[2], Math.min(0.65, cf));
          }
        } else if (m === MAT.FIBROUS) {
          // Dark olive-brown with tiny directional straw/corn fibers
          const fBlend = fiber * 0.75 + marble * 0.25;
          r = lerp(darkRgb[0], baseRgb[0], 0.25 + fBlend * 0.72);
          g = lerp(darkRgb[1], baseRgb[1], 0.25 + fBlend * 0.72);
          b = lerp(darkRgb[2], baseRgb[2], 0.25 + fBlend * 0.72);
          if (fiber > 0.76 && fine > 0.55) {
            r = lerp(r, speckRgb[0], 0.62);
            g = lerp(g, speckRgb[1], 0.62);
            b = lerp(b, speckRgb[2], 0.62);
          }
        }

        // 2-cell neighbor check for directional bevel shading & ambient rim occlusion
        const mL1 = gx > 0 ? mat[idx - 1] : 0;
        const mR1 = gx + 1 < gridW ? mat[idx + 1] : 0;
        const mU1 = rowUp1 >= 0 ? mat[rowUp1 + gx] : 0;
        const mD1 = rowDn1 >= 0 ? mat[rowDn1 + gx] : 0;

        const pL1 = gx > 0 ? pipeMask[idx - 1] : 0;
        const pR1 = gx + 1 < gridW ? pipeMask[idx + 1] : 0;
        const pU1 = rowUp1 >= 0 ? pipeMask[rowUp1 + gx] : 0;
        const pD1 = rowDn1 >= 0 ? pipeMask[rowDn1 + gx] : 0;

        const airL1 = pL1 >= 1 && mL1 === 0 ? 1 : 0;
        const airR1 = pR1 >= 1 && mR1 === 0 ? 1 : 0;
        const airU1 = pU1 >= 1 && mU1 === 0 ? 1 : 0;
        const airD1 = pD1 >= 1 && mD1 === 0 ? 1 : 0;

        const wall1 = pL1 === 0 || pR1 === 0 || pU1 === 0 || pD1 === 0;
        const air1Count = airL1 + airR1 + airU1 + airD1;

        let shade = 1.0;

        // Top-left bevel highlight vs bottom-right bevel shadow at air interfaces
        if (air1Count > 0) {
          const tlAir = airL1 + airU1;
          const brAir = airR1 + airD1;
          if (tlAir > brAir) {
            shade *= 1.13;
            r += 8;
            g += 6;
            b += 3;
          } else if (brAir > tlAir) {
            shade *= 0.64;
          } else {
            shade *= 0.78;
          }
        } else {
          // 2-cell ring check for smooth rounded inner bevel & ambient rim occlusion
          const mL2 = gx > 1 ? mat[idx - 2] : 0;
          const mR2 = gx + 2 < gridW ? mat[idx + 2] : 0;
          const mU2 = rowUp2 >= 0 ? mat[rowUp2 + gx] : 0;
          const mD2 = rowDn2 >= 0 ? mat[rowDn2 + gx] : 0;

          const pL2 = gx > 1 ? pipeMask[idx - 2] : 0;
          const pR2 = gx + 2 < gridW ? pipeMask[idx + 2] : 0;
          const pU2 = rowUp2 >= 0 ? pipeMask[rowUp2 + gx] : 0;
          const pD2 = rowDn2 >= 0 ? pipeMask[rowDn2 + gx] : 0;

          const airTL2 = (pL2 >= 1 && mL2 === 0 ? 1 : 0) + (pU2 >= 1 && mU2 === 0 ? 1 : 0);
          const airBR2 = (pR2 >= 1 && mR2 === 0 ? 1 : 0) + (pD2 >= 1 && mD2 === 0 ? 1 : 0);
          if (airTL2 > 0) shade *= 1.07;
          if (airBR2 > 0) shade *= 0.82;

          const wall2 = pL2 === 0 || pR2 === 0 || pU2 === 0 || pD2 === 0;
          if (wall2) shade *= 0.86;
        }

        if (wall1) {
          shade *= 0.7;
        }

        // Cross-pipe volume lighting (warm top-left, shadowed bottom-right)
        const perpLight = Math.max(-0.12, Math.min(0.12, -this.cellPerp[idx] * 0.006));
        shade += perpLight;

        // Fracture / damage darkening
        const mHp = maxHp[idx];
        if (mHp > 0) {
          const dmgRatio = Math.max(0, Math.min(1, 1 - hp[idx] / mHp));
          if (dmgRatio > 0.05) {
            const crack = fine < dmgRatio * 0.42 ? 0.34 : 0;
            shade *= Math.max(0.24, 1 - dmgRatio * 0.42 - crack * dmgRatio);
          }
        }

        data[p] = clampByte(r * shade);
        data[p + 1] = clampByte(g * shade);
        data[p + 2] = clampByte(b * shade);
        data[p + 3] = 255;
      }
    }

    this.ctx.putImageData(
      this.imgData,
      0,
      0,
      rMinX,
      rMinY,
      rMaxX - rMinX + 1,
      rMaxY - rMinY + 1
    );
    this.resetDirty();
    return this.canvas;
  }
}
