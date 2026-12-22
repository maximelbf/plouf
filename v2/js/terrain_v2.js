import { WORLD_W, WORLD_H, GRID_W, GRID_H, CELL_SIZE, MAT, MAT_INFO, TOOLS } from './levels_v2.js';

const COLOR_CACHE = new Map();

/**
 * Parse a CSS hex color (`#rgb` or `#rrggbb`) or `[r, g, b]` array into `[r, g, b]`.
 */
function parseColor(col) {
  if (Array.isArray(col)) return col;
  if (typeof col !== 'string') return [120, 85, 55];
  const cached = COLOR_CACHE.get(col);
  if (cached) return cached;

  let rgb = [120, 85, 55];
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

/**
 * Look up a tool definition in TOOLS regardless of whether TOOLS is an array or map.
 */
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

/**
 * Resolve material identifier (numeric id or string key in MAT).
 */
function resolveMatId(mat) {
  if (typeof mat === 'number') return mat;
  if (typeof mat === 'string' && MAT && MAT[mat] !== undefined) return MAT[mat];
  return Number(mat) || 0;
}

/**
 * Normalize a polyline point (`[x, y]` or `{ x, y }`).
 */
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
 * Pipe-conforming diggable underground terrain with per-cell pipe ownership,
 * normalized arc-length coordinates, Destop acid drops, and crumbs.
 */
export class PipeTerrainV2 {
  constructor() {
    this.width = GRID_W;
    this.height = GRID_H;
    this.cellSize = CELL_SIZE;

    const total = GRID_W * GRID_H;
    this.pipeMask = new Uint8Array(total);
    this.flowX = new Float32Array(total);
    this.flowY = new Float32Array(total);
    this._bestFlowDistSq = new Float32Array(total);

    this.cellPipeIdx = new Int16Array(total);
    this.cellPipeIdx.fill(-1);
    this.cellArcT = new Float32Array(total);
    this.cellPerp = new Float32Array(total);

    this.mat = new Uint8Array(total);
    this.hp = new Float32Array(total);
    this.maxHp = new Float32Array(total);

    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = GRID_W;
      this.canvas.height = GRID_H;
      this.ctx = this.canvas.getContext('2d');
      this.imgData = this.ctx ? this.ctx.createImageData(GRID_W, GRID_H) : null;
    } else {
      this.canvas = null;
      this.ctx = null;
      this.imgData = null;
    }
    this.dirty = true;

    this.destopDrops = [];
    this.crumbs = [];
    this.totalInitialClogCells = 0;
    this.remainingClogCells = 0;
  }

  distToSegment(px, py, ax, ay, bx, by) {
    return distToSegment(px, py, ax, ay, bx, by);
  }

  /**
   * Load pipe geometry, per-cell arc coordinates, and optional clogs for a level.
   */
  loadLevel(level, populateClogs = false) {
    this.pipeMask.fill(0);
    this.flowX.fill(0);
    this.flowY.fill(0);
    this._bestFlowDistSq.fill(Infinity);
    this.cellPipeIdx.fill(-1);
    this.cellArcT.fill(0);
    this.cellPerp.fill(0);

    this.mat.fill(0);
    this.hp.fill(0);
    this.maxHp.fill(0);
    this.destopDrops.length = 0;
    this.crumbs.length = 0;
    this.totalInitialClogCells = 0;
    this.remainingClogCells = 0;

    if (level?.pipes) {
      for (let pipeIdx = 0; pipeIdx < level.pipes.length; pipeIdx++) {
        const pipe = level.pipes[pipeIdx];
        const radius = pipe.radius ?? 22;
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

        if (pts.length === 1) {
          this._rasterizePipeSegment(pts[0].x, pts[0].y, pts[0].x, pts[0].y, radius, pipeIdx, 0, 1);
          continue;
        }

        const segCount = pts.length - 1;
        const cumLen = new Float64Array(pts.length);
        cumLen[0] = 0;
        for (let i = 0; i < segCount; i++) {
          const segLen = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
          cumLen[i + 1] = cumLen[i] + segLen;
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
            totalLen
          );
        }
      }
    }

    // Connect toilet throat (172, 166) radius 20 for gy >= 40
    this._rasterizeCircle(172, 166, 20, 1, 40);
    // Default downward tangent (0, 1) where unset around throat
    for (let gy = 40; gy < Math.min(GRID_H, 50); gy++) {
      const row = gy * GRID_W;
      for (let gx = 36; gx <= 50; gx++) {
        const idx = row + gx;
        if (this.pipeMask[idx] === 1 && this.flowX[idx] === 0 && this.flowY[idx] === 0) {
          this.flowX[idx] = 0;
          this.flowY[idx] = 1;
        }
      }
    }

    // Mark sewer exit sensor zone & point exit cells inward toward exit center
    if (level?.exit) {
      const ex = level.exit.x;
      const ey = level.exit.y;
      const er = level.exit.radius ?? 26;
      this._rasterizeCircle(ex, ey, er, 2, 0);
      const minGx = Math.max(0, Math.floor((ex - er) / CELL_SIZE));
      const maxGx = Math.min(GRID_W - 1, Math.ceil((ex + er) / CELL_SIZE));
      const minGy = Math.max(0, Math.floor((ey - er) / CELL_SIZE));
      const maxGy = Math.min(GRID_H - 1, Math.ceil((ey + er) / CELL_SIZE));
      for (let gy = minGy; gy <= maxGy; gy++) {
        const dy = ey - (gy + 0.5) * CELL_SIZE;
        const row = gy * GRID_W;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const idx = row + gx;
          if (this.pipeMask[idx] !== 2) continue;
          const dx = ex - (gx + 0.5) * CELL_SIZE;
          const d = Math.hypot(dx, dy);
          if (d > 1e-4) {
            this.flowX[idx] = dx / d;
            this.flowY[idx] = dy / d;
          }
        }
      }
    }

    if (populateClogs) {
      this.solidifyClogs(level);
    }

    this.dirty = true;
  }

  _rasterizePipeSegment(ax, ay, bx, by, radius, pipeIdx, cumLenBefore, totalLen) {
    const minGx = Math.max(0, Math.floor((Math.min(ax, bx) - radius) / CELL_SIZE));
    const maxGx = Math.min(GRID_W - 1, Math.ceil((Math.max(ax, bx) + radius) / CELL_SIZE));
    const minGy = Math.max(0, Math.floor((Math.min(ay, by) - radius) / CELL_SIZE));
    const maxGy = Math.min(GRID_H - 1, Math.ceil((Math.max(ay, by) + radius) / CELL_SIZE));

    const sdx = bx - ax;
    const sdy = by - ay;
    const lenSq = sdx * sdx + sdy * sdy;
    const segLen = Math.sqrt(lenSq);
    const tx = segLen > 1e-4 ? sdx / segLen : 0;
    const ty = segLen > 1e-4 ? sdy / segLen : 1;
    const rSq = radius * radius;

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * CELL_SIZE;
      const row = gy * GRID_W;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * CELL_SIZE;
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
          this.pipeMask[idx] = 1;
          if (dSq < this._bestFlowDistSq[idx]) {
            this._bestFlowDistSq[idx] = dSq;
            this.flowX[idx] = tx;
            this.flowY[idx] = ty;
            this.cellPipeIdx[idx] = pipeIdx;
            this.cellArcT[idx] = (cumLenBefore + projT * segLen) / totalLen;
            this.cellPerp[idx] = (cx - ax) * -ty + (cy - ay) * tx;
          }
        }
      }
    }
  }

  _rasterizeCircle(ox, oy, radius, maskVal, minGyLimit = 0) {
    const rSq = radius * radius;
    const minGx = Math.max(0, Math.floor((ox - radius) / CELL_SIZE));
    const maxGx = Math.min(GRID_W - 1, Math.ceil((ox + radius) / CELL_SIZE));
    const minGy = Math.max(minGyLimit, Math.floor((oy - radius) / CELL_SIZE));
    const maxGy = Math.min(GRID_H - 1, Math.ceil((oy + radius) / CELL_SIZE));

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = (gy + 0.5) * CELL_SIZE - oy;
      const row = gy * GRID_W;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = (gx + 0.5) * CELL_SIZE - ox;
        if (dx * dx + dy * dy <= rSq) {
          this.pipeMask[row + gx] = maskVal;
        }
      }
    }
  }

  /**
   * Populate wall-to-wall pipe-conforming clogs (or legacy ellipse fallback) from level.clogs.
   */
  solidifyClogs(level) {
    if (level?.clogs) {
      for (const clog of level.clogs) {
        const matId = resolveMatId(clog.mat);
        if (!matId) continue;
        const maxHpVal = MAT_INFO?.[matId]?.maxHp ?? 40;

        if (clog.pipeIndex !== undefined && clog.tStart !== undefined && clog.tEnd !== undefined) {
          const pipeIndex = clog.pipeIndex;
          const tStart = clog.tStart;
          const tEnd = clog.tEnd;

          for (let gy = 0; gy < GRID_H; gy++) {
            const cy = (gy + 0.5) * CELL_SIZE;
            if (cy < 180) continue;
            const row = gy * GRID_W;
            for (let gx = 0; gx < GRID_W; gx++) {
              const idx = row + gx;
              if (this.pipeMask[idx] !== 1 || this.cellPipeIdx[idx] !== pipeIndex) continue;
              const wobble = 0.014 * Math.sin(this.cellPerp[idx] * 0.35 + pipeIndex * 2.1);
              const t = this.cellArcT[idx] + wobble;
              if (t >= tStart && t <= tEnd) {
                this.mat[idx] = matId;
                this.hp[idx] = maxHpVal;
                this.maxHp[idx] = maxHpVal;
              }
            }
          }
        } else if (clog.x !== undefined && clog.y !== undefined) {
          const rx = Math.max(1, clog.rx ?? 16);
          const ry = Math.max(1, clog.ry ?? 16);
          const minGx = Math.max(0, Math.floor((clog.x - rx) / CELL_SIZE));
          const maxGx = Math.min(GRID_W - 1, Math.ceil((clog.x + rx) / CELL_SIZE));
          const minGy = Math.max(0, Math.floor((clog.y - ry) / CELL_SIZE));
          const maxGy = Math.min(GRID_H - 1, Math.ceil((clog.y + ry) / CELL_SIZE));

          for (let gy = minGy; gy <= maxGy; gy++) {
            const ny = ((gy + 0.5) * CELL_SIZE - clog.y) / ry;
            const nySq = ny * ny;
            const row = gy * GRID_W;
            for (let gx = minGx; gx <= maxGx; gx++) {
              const idx = row + gx;
              if (this.pipeMask[idx] !== 1) continue;
              const nx = ((gx + 0.5) * CELL_SIZE - clog.x) / rx;
              if (nx * nx + nySq <= 1) {
                this.mat[idx] = matId;
                this.hp[idx] = maxHpVal;
                this.maxHp[idx] = maxHpVal;
              }
            }
          }
        }
      }
    }

    let count = 0;
    for (let i = 0; i < this.mat.length; i++) {
      if (this.mat[i] > 0) count++;
    }
    this.totalInitialClogCells = count;
    this.remainingClogCells = count;
    this.dirty = true;
  }

  /**
   * True when (gx, gy) is inside the pipe interior and cleared of clogs.
   */
  isCellOpen(gx, gy) {
    return (
      gx >= 0 &&
      gx < GRID_W &&
      gy >= 0 &&
      gy < GRID_H &&
      this.pipeMask[gy * GRID_W + gx] >= 1 &&
      this.mat[gy * GRID_W + gx] === 0
    );
  }

  /**
   * True when world coordinate (wx, wy) lies in a pipe or exit cell.
   */
  isPipeCell(wx, wy) {
    const gx = Math.floor(wx / CELL_SIZE);
    const gy = Math.floor(wy / CELL_SIZE);
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
    return this.pipeMask[gy * GRID_W + gx] >= 1;
  }

  /**
   * True when world coordinate (wx, wy) currently contains clog material.
   */
  hasClogAt(wx, wy) {
    const gx = Math.floor(wx / CELL_SIZE);
    const gy = Math.floor(wy / CELL_SIZE);
    if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
    return this.mat[gy * GRID_W + gx] > 0;
  }

  /**
   * True if (wx, wy) is inside the toilet bowl/throat (wy <= 176) or inside a pipe cell.
   */
  isInsidePipeOrThroat(wx, wy) {
    if (this.isPipeCell(wx, wy)) return true;
    if (wy >= 96 && wy <= 176) {
      if (wy <= 166) {
        const t = Math.max(0, Math.min(1, (wy - 96) / 70));
        const left = 132 + 22 * t;
        const right = 212 - 22 * t;
        return wx >= left && wx <= right;
      }
      return wx >= 152 && wx <= 192;
    }
    return false;
  }

  _spawnCrumb(x, y, vx, vy, color, size = 2.6, life = 0.7) {
    if (this.crumbs.length >= 220) return;
    this.crumbs.push({
      x,
      y,
      vx,
      vy,
      color: color || '#8b5a2b',
      size,
      life,
      maxLife: life,
    });
  }

  /**
   * Clear clog cells within 26px and chain-trigger any neighboring explosive cells safely.
   */
  _triggerExplosion(cx, cy, onEvent, visited = new Set()) {
    const blastRadius = 26;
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

      const burstColors = ['#ff5500', '#ff8800', '#d9480f', '#7f2f10', '#ffb703'];
      for (let k = 0; k < 14; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 190;
        this._spawnCrumb(
          origin.x + (Math.random() - 0.5) * 10,
          origin.y + (Math.random() - 0.5) * 10,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd - 50,
          burstColors[k % burstColors.length],
          2.2 + Math.random() * 2.5,
          0.45 + Math.random() * 0.4
        );
      }

      const minGx = Math.max(0, Math.floor((origin.x - blastRadius) / CELL_SIZE));
      const maxGx = Math.min(GRID_W - 1, Math.ceil((origin.x + blastRadius) / CELL_SIZE));
      const minGy = Math.max(0, Math.floor((origin.y - blastRadius) / CELL_SIZE));
      const maxGy = Math.min(GRID_H - 1, Math.ceil((origin.y + blastRadius) / CELL_SIZE));

      for (let gy = minGy; gy <= maxGy; gy++) {
        const cellY = (gy + 0.5) * CELL_SIZE;
        const dy = cellY - origin.y;
        const row = gy * GRID_W;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const cellX = (gx + 0.5) * CELL_SIZE;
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
          this.dirty = true;
        }
      }
    }
  }

  /**
   * Apply a plumbing tool at world coordinates (wx, wy) over duration dt.
   */
  applyTool(toolId, wx, wy, dt, onEvent) {
    const tool = getToolDef(toolId);
    if (!tool || dt <= 0) return { dugCount: 0, resisted: false };

    const radius = tool.radius ?? 20;
    const power = tool.power ?? 100;
    const rSq = radius * radius;

    const minGx = Math.max(0, Math.floor((wx - radius) / CELL_SIZE));
    const maxGx = Math.min(GRID_W - 1, Math.ceil((wx + radius) / CELL_SIZE));
    const minGy = Math.max(0, Math.floor((wy - radius) / CELL_SIZE));
    const maxGy = Math.min(GRID_H - 1, Math.ceil((wy + radius) / CELL_SIZE));

    let dugCount = 0;
    let resisted = false;
    const pendingExplosions = [];

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * CELL_SIZE;
      const dy = cy - wy;
      const row = gy * GRID_W;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * CELL_SIZE;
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
        const dmg = power * eff * dt * falloff;
        if (dmg <= 0) continue;

        this.hp[idx] -= dmg;
        this.dirty = true;

        if (this.hp[idx] <= 0) {
          this.mat[idx] = 0;
          this.hp[idx] = 0;
          if (this.remainingClogCells > 0) this.remainingClogCells--;
          dugCount++;

          if (Math.random() < 0.28) {
            this._spawnCrumb(
              cx + (Math.random() - 0.5) * 3,
              cy + (Math.random() - 0.5) * 3,
              (Math.random() - 0.5) * 90,
              -30 - Math.random() * 80,
              Math.random() < 0.5 ? info?.color : info?.dark,
              1.8 + Math.random() * 1.8,
              0.45 + Math.random() * 0.35
            );
          }

          if (info?.explosive) {
            pendingExplosions.push({ x: cx, y: cy });
          }
        }
      }
    }

    const explosionVisited = new Set();
    for (const exp of pendingExplosions) {
      this._triggerExplosion(exp.x, exp.y, onEvent, explosionVisited);
    }

    return { dugCount, resisted };
  }

  /**
   * Spawn neon purple/green Destop acid droplets at (wx, wy).
   */
  spawnDestop(wx, wy, count = 4) {
    const colors = ['#a8ff2e', '#d946ef', '#76ff03', '#c026d3'];
    for (let i = 0; i < count; i++) {
      if (this.destopDrops.length >= 140) break;
      this.destopDrops.push({
        x: wx + (Math.random() - 0.5) * 10,
        y: wy + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 44,
        vy: 30 + Math.random() * 55,
        life: 4.5,
        maxLife: 4.5,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  /**
   * Advance Destop acid droplets (gravity, wall sliding, clog dissolving) and crumbs.
   */
  stepChemicalsAndCrumbs(dt, onEvent) {
    const stepDt = Math.min(dt, 0.05);
    if (stepDt <= 0) return;

    const pendingExplosions = [];

    for (let i = this.destopDrops.length - 1; i >= 0; i--) {
      const d = this.destopDrops[i];
      d.vy += 380 * stepDt;
      d.vx *= Math.max(0, 1 - 1.2 * stepDt);
      if (d.vy > 360) d.vy = 360;

      let nx = d.x + d.vx * stepDt;
      let ny = d.y + d.vy * stepDt;

      // Guide drops inside the toilet bowl toward the throat
      if (ny >= 96 && ny < 166) {
        const t = Math.max(0, Math.min(1, (ny - 96) / 70));
        const left = 132 + 22 * t + 3;
        const right = 212 - 22 * t - 3;
        if (nx < left) {
          nx = left;
          d.vx = Math.abs(d.vx) * 0.3 + 28;
        } else if (nx > right) {
          nx = right;
          d.vx = -Math.abs(d.vx) * 0.3 - 28;
        }
      }

      const gx = Math.floor(nx / CELL_SIZE);
      const gy = Math.floor(ny / CELL_SIZE);

      if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) {
        this.destopDrops.splice(i, 1);
        continue;
      }

      const idx = gy * GRID_W + gx;
      const hitWall = ny >= 164 && this.pipeMask[idx] === 0;
      if (hitWall) {
        let bestDistSq = Infinity;
        let bestX = nx;
        let bestY = ny;
        for (let oy = -2; oy <= 2; oy++) {
          const ngy = gy + oy;
          if (ngy < 0 || ngy >= GRID_H) continue;
          for (let ox = -2; ox <= 2; ox++) {
            const ngx = gx + ox;
            if (ngx < 0 || ngx >= GRID_W) continue;
            if (this.pipeMask[ngy * GRID_W + ngx] >= 1) {
              const tx = (ngx + 0.5) * CELL_SIZE;
              const ty = (ngy + 0.5) * CELL_SIZE;
              const dSq = (tx - nx) * (tx - nx) + (ty - ny) * (ty - ny);
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestX = tx;
                bestY = ty;
              }
            }
          }
        }
        if (bestDistSq < Infinity) {
          const dx = bestX - nx;
          const dy = bestY - ny;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;
          nx += ux * Math.min(dist, 4.5);
          ny += uy * Math.min(dist, 4.5);
          const vn = d.vx * ux + d.vy * uy;
          if (vn < 0) {
            d.vx -= 1.2 * vn * ux;
            d.vy -= 1.2 * vn * uy;
          }
          d.vx += ux * 35 * stepDt;
          d.vy += uy * 35 * stepDt;
        }
      }

      d.x = nx;
      d.y = ny;

      const curGx = Math.max(0, Math.min(GRID_W - 1, Math.floor(d.x / CELL_SIZE)));
      const curGy = Math.max(0, Math.min(GRID_H - 1, Math.floor(d.y / CELL_SIZE)));
      const curIdx = curGy * GRID_W + curGx;

      if (this.mat[curIdx] > 0) {
        d.vx *= 0.2;
        d.vy *= 0.2;
        d.life -= stepDt * 1.4;

        const acidRadius = 10;
        const rSq = acidRadius * acidRadius;
        const minGx = Math.max(0, Math.floor((d.x - acidRadius) / CELL_SIZE));
        const maxGx = Math.min(GRID_W - 1, Math.ceil((d.x + acidRadius) / CELL_SIZE));
        const minGy = Math.max(0, Math.floor((d.y - acidRadius) / CELL_SIZE));
        const maxGy = Math.min(GRID_H - 1, Math.ceil((d.y + acidRadius) / CELL_SIZE));

        for (let cy = minGy; cy <= maxGy; cy++) {
          const wy = (cy + 0.5) * CELL_SIZE;
          const dy = wy - d.y;
          const row = cy * GRID_W;
          for (let cx = minGx; cx <= maxGx; cx++) {
            const wx = (cx + 0.5) * CELL_SIZE;
            const dx = wx - d.x;
            const dSq = dx * dx + dy * dy;
            if (dSq > rSq) continue;

            const cIdx = row + cx;
            const m = this.mat[cIdx];
            if (m === 0) continue;

            const info = MAT_INFO?.[m];
            const eff = info?.resistance?.destop ?? 0.5;
            const dist = Math.sqrt(dSq);
            const falloff = 0.6 + 0.4 * Math.max(0, 1 - dist / acidRadius);
            this.hp[cIdx] -= 190 * eff * stepDt * falloff;
            this.dirty = true;

            if (this.hp[cIdx] <= 0) {
              this.mat[cIdx] = 0;
              this.hp[cIdx] = 0;
              if (this.remainingClogCells > 0) this.remainingClogCells--;
              if (info?.explosive) {
                pendingExplosions.push({ x: wx, y: wy });
              }
            }
          }
        }

        if (Math.random() < stepDt * 11) {
          onEvent?.('fizz', d.x, d.y);
          this._spawnCrumb(
            d.x + (Math.random() - 0.5) * 6,
            d.y - 2,
            (Math.random() - 0.5) * 42,
            -25 - Math.random() * 45,
            Math.random() < 0.35 ? '#d946ef' : '#9eff00',
            1.6 + Math.random() * 1.6,
            0.35 + Math.random() * 0.3
          );
        }
      } else {
        d.life -= stepDt;
      }

      if (d.life <= 0) {
        this.destopDrops.splice(i, 1);
      }
    }

    const explosionVisited = new Set();
    for (const exp of pendingExplosions) {
      this._triggerExplosion(exp.x, exp.y, onEvent, explosionVisited);
    }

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
  }

  /**
   * Render clog cells with coordinate-hashed speckling, carved edge outlines, and fracture darkening.
   */
  renderToCanvas() {
    if (!this.ctx || !this.imgData || !this.dirty) return;

    const data = this.imgData.data;
    const mat = this.mat;
    const hp = this.hp;
    const maxHp = this.maxHp;

    for (let gy = 0; gy < GRID_H; gy++) {
      const row = gy * GRID_W;
      for (let gx = 0; gx < GRID_W; gx++) {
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
        const h = ((gx * 73856093) ^ (gy * 19349663) ^ (m * 83492791)) >>> 0;
        const roll = h & 31;

        let baseColor = info?.color || '#8b5a2b';
        if (roll < 6 && info?.dark) baseColor = info.dark;
        else if (roll >= 27 && info?.speck) baseColor = info.speck;

        const rgb = parseColor(baseColor);
        let r = rgb[0];
        let g = rgb[1];
        let b = rgb[2];

        const edgeOpen =
          this.isCellOpen(gx - 1, gy) ||
          this.isCellOpen(gx + 1, gy) ||
          this.isCellOpen(gx, gy - 1) ||
          this.isCellOpen(gx, gy + 1);

        if (edgeOpen) {
          r *= 0.56;
          g *= 0.56;
          b *= 0.56;
        }

        const mHp = maxHp[idx];
        if (mHp > 0) {
          const dmgRatio = Math.max(0, Math.min(1, 1 - hp[idx] / mHp));
          if (dmgRatio > 0.04) {
            const crackBoost = ((h >> 5) & 7) < dmgRatio * 6 ? 0.35 : 0;
            const shade = Math.max(0.2, 1 - dmgRatio * 0.45 - crackBoost * dmgRatio);
            r *= shade;
            g *= shade;
            b *= shade;
          }
        }

        data[p] = r | 0;
        data[p + 1] = g | 0;
        data[p + 2] = b | 0;
        data[p + 3] = 255;
      }
    }

    this.ctx.putImageData(this.imgData, 0, 0);
    this.dirty = false;
  }

  /**
   * Percentage of initial clog cells cleared (0..100).
   */
  getClearedPercent() {
    if (this.totalInitialClogCells <= 0) return 100;
    return Math.max(
      0,
      Math.min(100, Math.round((1 - this.remainingClogCells / this.totalInitialClogCells) * 100))
    );
  }
}
