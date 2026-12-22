import { LANDSCAPE_LAYOUT, TOOLS } from './levels_v3.js';

const THROAT_ANCHOR_OFFSETS = [0, 14, 28, 42, 56];

const SLIDE_ANGLES_RAD = [18, -18, 36, -36, 54, -54, 72, -72, 88, -88, 102, -102].map(
  (deg) => (deg * Math.PI) / 180
);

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
 * Steerable flexible plumber's snake (furet) for PLOUF ! v3 with 2-button
 * garden-hose control: left-click steers/advances/digs mechanically, while
 * spray tools (`destop`, `jet`) only spray when `pointer.sprayActive === true`.
 */
export class PlumberSnakeV3 {
  constructor(layout = LANDSCAPE_LAYOUT) {
    this.nodes = [];
    this.segLen = 7;
    this.maxLength = 1600;
    this.maxNodes = Math.ceil(this.maxLength / this.segLen) + THROAT_ANCHOR_OFFSETS.length;

    this.headingX = 0;
    this.headingY = 1;
    this.dirX = 0;
    this.dirY = 1;
    this.headAngle = Math.PI * 0.5;
    this.aimX = 172;
    this.aimY = 198;

    this.isRetracting = false;
    this.isSpraying = false;
    this.isWorking = false;
    this.resisted = false;
    this.vibration = 0;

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

    this.anchorX = this.layout.snakeAnchor?.x ?? 172;
    this.anchorY = this.layout.snakeAnchor?.y ?? 118;
    this.reelX = this.layout.reelPos?.x ?? 228;
    this.reelY = this.layout.reelPos?.y ?? 148;

    this.anchor = { x: this.anchorX, y: this.anchorY };
    this.reelPos = { x: this.reelX, y: this.reelY };
    this.throatAnchors = THROAT_ANCHOR_OFFSETS.map((dy) => ({
      x: this.anchorX,
      y: this.anchorY + dy,
    }));

    this.reset();
  }

  get headX() {
    return this.nodes[this.nodes.length - 1].x;
  }

  get headY() {
    return this.nodes[this.nodes.length - 1].y;
  }

  get cableLength() {
    let total = 0;
    for (let i = 1; i < this.nodes.length; i++) {
      total += Math.hypot(
        this.nodes[i].x - this.nodes[i - 1].x,
        this.nodes[i].y - this.nodes[i - 1].y
      );
    }
    return total;
  }

  reset() {
    this.nodes = this.throatAnchors.map((p) => ({ x: p.x, y: p.y }));
    this.headingX = 0;
    this.headingY = 1;
    this.dirX = 0;
    this.dirY = 1;
    this.headAngle = Math.PI * 0.5;
    this.aimX = this.anchorX;
    this.aimY = this.anchorY + 80;

    this.isRetracting = false;
    this.isSpraying = false;
    this.isWorking = false;
    this.resisted = false;
    this.vibration = 0;
  }

  getHead() {
    return this.nodes[this.nodes.length - 1];
  }

  /**
   * Smoothly reel the snake head back along the cable while keeping the 5 throat nodes pinned.
   */
  retract(dt, speed = 250) {
    const stepDt = Math.min(Math.max(0, dt), 0.05);
    let rem = speed * stepDt;

    while (rem > 0 && this.nodes.length > this.throatAnchors.length) {
      const head = this.nodes[this.nodes.length - 1];
      const prev = this.nodes[this.nodes.length - 2];
      const dx = prev.x - head.x;
      const dy = prev.y - head.y;
      const d = Math.hypot(dx, dy);

      if (d <= rem || d < 1e-4) {
        rem -= d;
        this.nodes.pop();
      } else {
        head.x += (dx / d) * rem;
        head.y += (dy / d) * rem;
        rem = 0;
      }
    }

    this._pinThroatNodes();
    this._updateHeadingFromTail();
  }

  _pinThroatNodes() {
    for (let i = 0; i < this.throatAnchors.length && i < this.nodes.length; i++) {
      this.nodes[i].x = this.throatAnchors[i].x;
      this.nodes[i].y = this.throatAnchors[i].y;
    }
  }

  _updateHeadingFromTail() {
    if (this.nodes.length <= this.throatAnchors.length) {
      this.headingX = 0;
      this.headingY = 1;
      this.dirX = 0;
      this.dirY = 1;
      this.headAngle = Math.PI * 0.5;
      return;
    }
    const head = this.nodes[this.nodes.length - 1];
    for (let i = this.nodes.length - 2; i >= 0; i--) {
      const hx = head.x - this.nodes[i].x;
      const hy = head.y - this.nodes[i].y;
      const hd = Math.hypot(hx, hy);
      if (hd > 0.5) {
        this.headingX = hx / hd;
        this.headingY = hy / hd;
        this.dirX = this.headingX;
        this.dirY = this.headingY;
        this.headAngle = Math.atan2(this.dirY, this.dirX);
        return;
      }
    }
    this.headingX = 0;
    this.headingY = 1;
    this.dirX = 0;
    this.dirY = 1;
    this.headAngle = Math.PI * 0.5;
  }

  _canGo(terrain, x, y) {
    const minPipeY = this.floorY + 5;
    if (y < minPipeY || x < 0 || x > this.worldW || y > this.worldH) return false;
    const cellSize = terrain?.cellSize ?? this.cellSize;
    const probe = 2.5;
    return (
      terrain.isCellOpen(Math.floor(x / cellSize), Math.floor(y / cellSize)) &&
      terrain.isCellOpen(Math.floor((x - probe) / cellSize), Math.floor(y / cellSize)) &&
      terrain.isCellOpen(Math.floor((x + probe) / cellSize), Math.floor(y / cellSize)) &&
      terrain.isCellOpen(Math.floor(x / cellSize), Math.floor((y - probe) / cellSize)) &&
      terrain.isCellOpen(Math.floor(x / cellSize), Math.floor((y + probe) / cellSize))
    );
  }

  _hasClogNear(terrain, wx, wy, radius) {
    if (terrain.getWorldMaterialAt && terrain.getWorldMaterialAt(wx, wy) > 0) return true;
    const gridW = terrain?.gridW ?? this.gridW;
    const gridH = terrain?.gridH ?? this.gridH;
    const cellSize = terrain?.cellSize ?? this.cellSize;
    const r = radius * 0.75;
    const rSq = r * r;
    const minGx = Math.max(0, Math.floor((wx - r) / cellSize));
    const maxGx = Math.min(gridW - 1, Math.ceil((wx + r) / cellSize));
    const minGy = Math.max(0, Math.floor((wy - r) / cellSize));
    const maxGy = Math.min(gridH - 1, Math.ceil((wy + r) / cellSize));

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * cellSize;
      const dy = cy - wy;
      const row = gy * gridW;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * cellSize;
        const dx = cx - wx;
        if (dx * dx + dy * dy <= rSq && terrain.mat[row + gx] > 0) {
          return true;
        }
      }
    }
    return false;
  }

  _relaxCable(terrain) {
    this._pinThroatNodes();
    const len = this.nodes.length;
    if (len <= 6) return;

    const gridW = terrain?.gridW ?? this.gridW;
    const gridH = terrain?.gridH ?? this.gridH;
    const cellSize = terrain?.cellSize ?? this.cellSize;
    const minPipeY = this.floorY + 5;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 4; i <= len - 3; i++) {
        const a = this.nodes[i];
        const b = this.nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-4) {
          const diff = (d - this.segLen) / d;
          if (i === 4) {
            b.x -= dx * diff * 0.65;
            b.y -= dy * diff * 0.65;
          } else {
            a.x += dx * diff * 0.35;
            a.y += dy * diff * 0.35;
            b.x -= dx * diff * 0.35;
            b.y -= dy * diff * 0.35;
          }
        }
      }

      const preHead = this.nodes[len - 2];
      const head = this.nodes[len - 1];
      const hdx = head.x - preHead.x;
      const hdy = head.y - preHead.y;
      const hd = Math.hypot(hdx, hdy);
      if (hd > this.segLen) {
        const diff = (hd - this.segLen) / hd;
        preHead.x += hdx * diff * 0.65;
        preHead.y += hdy * diff * 0.65;
      }

      // Clamp interior nodes inside open pipe cells so the braided cable hugs 90° elbows cleanly
      for (let i = 5; i <= len - 2; i++) {
        const n = this.nodes[i];
        if (n.y < minPipeY) n.y = minPipeY;
        const gx = Math.floor(n.x / cellSize);
        const gy = Math.floor(n.y / cellSize);
        if (terrain.isCellOpen(gx, gy)) continue;

        let bestDistSq = Infinity;
        let bestX = n.x;
        let bestY = n.y;
        for (let oy = -5; oy <= 5; oy++) {
          const ngy = gy + oy;
          if (ngy < 0 || ngy >= gridH) continue;
          for (let ox = -5; ox <= 5; ox++) {
            const ngx = gx + ox;
            if (ngx < 0 || ngx >= gridW) continue;
            if (terrain.isCellOpen(ngx, ngy)) {
              const cx = (ngx + 0.5) * cellSize;
              const cy = (ngy + 0.5) * cellSize;
              const dSq = (cx - n.x) * (cx - n.x) + (cy - n.y) * (cy - n.y);
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestX = cx;
                bestY = cy;
              }
            }
          }
        }
        if (bestDistSq < Infinity) {
          n.x += (bestX - n.x) * 0.78;
          n.y += (bestY - n.y) * 0.78;
        }
      }
    }
  }

  _updateAimDirection(head, pointer, stepDt) {
    if (pointer && pointer.inside !== false && Number.isFinite(pointer.x) && Number.isFinite(pointer.y)) {
      this.aimX = pointer.x;
      this.aimY = pointer.y;
      const toX = pointer.x - head.x;
      const toY = pointer.y - head.y;
      const dist = Math.hypot(toX, toY);
      if (dist > 4) {
        const ax = toX / dist;
        const ay = toY / dist;
        const blend = Math.min(1, 18 * stepDt);
        const nx = this.dirX + (ax - this.dirX) * blend;
        const ny = this.dirY + (ay - this.dirY) * blend;
        const nLen = Math.hypot(nx, ny);
        if (nLen > 1e-4) {
          this.dirX = nx / nLen;
          this.dirY = ny / nLen;
        } else {
          this.dirX = ax;
          this.dirY = ay;
        }
        this.headAngle = Math.atan2(this.dirY, this.dirX);
        return { toX, toY, dist, ax, ay };
      }
    }
    this.dirX = this.headingX;
    this.dirY = this.headingY;
    this.headAngle = Math.atan2(this.dirY, this.dirX);
    return { toX: this.dirX, toY: this.dirY, dist: 0, ax: this.dirX, ay: this.dirY };
  }

  /**
   * Update snake steering, mechanical digging, and 2-button spray actuation.
   * Returns `{ didDig, didSpray, dirX, dirY, headX, headY, spraying }`.
   */
  update(dt, pointer, toolId, terrain, fluid, destopState, onEvent) {
    this.isWorking = false;
    this.resisted = false;
    this.isRetracting = false;
    this.isSpraying = false;
    this.vibration *= 0.82;

    const head = this.getHead();
    const stepDt = Math.min(Math.max(0, dt), 0.05);
    if (stepDt <= 0 || !terrain) {
      return {
        didDig: false,
        didSpray: false,
        dirX: this.dirX,
        dirY: this.dirY,
        headX: head.x,
        headY: head.y,
        spraying: false,
      };
    }

    const retracting = Boolean(pointer?.retract || pointer?.rightDown || pointer?.retractBtn);
    if (retracting) {
      this.isRetracting = true;
      this.retract(stepDt, 250);
      return {
        didDig: false,
        didSpray: false,
        dirX: this.dirX,
        dirY: this.dirY,
        headX: head.x,
        headY: head.y,
        spraying: false,
      };
    }

    const aim = this._updateAimDirection(head, pointer, stepDt);
    const steering = Boolean(pointer?.down && pointer?.inside !== false);
    const sprayRequested = Boolean(pointer?.sprayActive);

    let dugCount = 0;
    let resisted = false;
    let didSpray = false;
    let retracted = false;

    // 1. Steering / advancement / mechanical digging (Left-click)
    if (steering && aim.dist >= 4) {
      const dx = aim.ax;
      const dy = aim.ay;

      // Auto-backtrack only when pointing clearly back up the cable
      let shouldBacktrack = false;
      if (this.nodes.length > 6 && !sprayRequested) {
        let prev = this.nodes[this.nodes.length - 2];
        let px = prev.x - head.x;
        let py = prev.y - head.y;
        let pd = Math.hypot(px, py);
        if (pd < 1 && this.nodes.length > 7) {
          prev = this.nodes[this.nodes.length - 3];
          px = prev.x - head.x;
          py = prev.y - head.y;
          pd = Math.hypot(px, py);
        }
        pd = pd || 1;
        if ((dx * px + dy * py) / pd > 0.78 && aim.dist > 30) {
          this.isRetracting = true;
          this.retract(stepDt, 200);
          retracted = true;
          shouldBacktrack = true;
        }
      }

      if (!shouldBacktrack) {
        const turnRate = Math.min(1, 15 * stepDt);
        const nhx = this.headingX + (dx - this.headingX) * turnRate;
        const nhy = this.headingY + (dy - this.headingY) * turnRate;
        const nhLen = Math.hypot(nhx, nhy);
        if (nhLen > 1e-4) {
          this.headingX = nhx / nhLen;
          this.headingY = nhy / nhLen;
        } else {
          this.headingX = dx;
          this.headingY = dy;
        }

        const isMechanicalTool = toolId !== 'destop' && toolId !== 'jet';
        if (isMechanicalTool) {
          const tipX = head.x + this.headingX * 7;
          const tipY = head.y + this.headingY * 7;
          const toolDef = getToolDef(toolId);
          const toolRadius = toolDef?.radius ?? 18;
          const nearClog =
            this._hasClogNear(terrain, tipX, tipY, toolRadius) ||
            this._hasClogNear(terrain, head.x + dx * 7, head.y + dy * 7, toolRadius) ||
            (terrain.getWorldMaterialAt && terrain.getWorldMaterialAt(head.x, head.y) > 0);

          if (nearClog) {
            const res = terrain.applyTool(toolId, tipX, tipY, this.headingX, this.headingY, stepDt, onEvent);
            dugCount += res.dugCount;
            resisted = res.resisted;
            this.resisted = resisted;
            this.isWorking = dugCount > 0 || resisted || nearClog;
            this.vibration = resisted ? 1.0 : dugCount > 0 ? 0.55 : 0.16;
          }
        }

        const advSpeed = this.isWorking ? (resisted ? 8 : dugCount > 0 ? 54 : 125) : 195;
        const move = Math.min(aim.dist, advSpeed * stepDt);

        const candX = head.x + dx * move;
        const candY = head.y + dy * move;
        if (this._canGo(terrain, candX, candY)) {
          head.x = candX;
          head.y = candY;
        } else {
          const baseAng = Math.atan2(dy, dx);
          let moved = false;
          for (let i = 0; i < SLIDE_ANGLES_RAD.length; i++) {
            const ang = baseAng + SLIDE_ANGLES_RAD[i];
            const sdx = Math.cos(ang);
            const sdy = Math.sin(ang);
            const sx = head.x + sdx * move;
            const sy = head.y + sdy * move;
            if (
              this._canGo(terrain, sx, sy) &&
              this._canGo(terrain, head.x + sdx * move * 0.5, head.y + sdy * move * 0.5)
            ) {
              head.x = sx;
              head.y = sy;
              const blend = Math.min(1, 12 * stepDt);
              const bx = this.headingX + (sdx - this.headingX) * blend;
              const by = this.headingY + (sdy - this.headingY) * blend;
              const bLen = Math.hypot(bx, by) || 1;
              this.headingX = bx / bLen;
              this.headingY = by / bLen;
              moved = true;
              break;
            }
          }

          if (!moved) {
            const halfMove = move * 0.4;
            for (let i = 0; i < 6; i++) {
              const ang = baseAng + SLIDE_ANGLES_RAD[i];
              const sdx = Math.cos(ang);
              const sdy = Math.sin(ang);
              const sx = head.x + sdx * halfMove;
              const sy = head.y + sdy * halfMove;
              if (this._canGo(terrain, sx, sy)) {
                head.x = sx;
                head.y = sy;
                break;
              }
            }
          }
        }

        // Append braided cable node when advancing segLen past previous node
        const prev = this.nodes[this.nodes.length - 2];
        const segDx = head.x - prev.x;
        const segDy = head.y - prev.y;
        const segDist = Math.hypot(segDx, segDy);
        if (segDist >= this.segLen) {
          if (this.nodes.length < this.maxNodes) {
            const ratio = this.segLen / segDist;
            this.nodes.splice(this.nodes.length - 1, 0, {
              x: prev.x + segDx * ratio,
              y: prev.y + segDy * ratio,
            });
          } else {
            const ratio = this.segLen / segDist;
            head.x = prev.x + segDx * ratio;
            head.y = prev.y + segDy * ratio;
          }
        }

        this._relaxCable(terrain);
      }
    }

    // 2. 2-button spray actuation (ONLY when pointer.sprayActive === true, never on left-click alone)
    if (!retracted && sprayRequested) {
      const tipX = head.x + this.dirX * 8;
      const tipY = head.y + this.dirY * 8;

      if (toolId === 'destop') {
        if (destopState && destopState.left > 0) {
          const used = Math.min(destopState.left, 16 * stepDt);
          destopState.left = Math.max(0, destopState.left - used);
          if (fluid && typeof fluid.injectDestopFluid === 'function') {
            fluid.injectDestopFluid(tipX, tipY, this.dirX * 260, this.dirY * 260, 4);
          }
          didSpray = true;
          this.isSpraying = true;
          this.isWorking = true;
          this.vibration = Math.max(this.vibration, 0.25);
        }
      } else if (toolId === 'jet') {
        if (fluid && typeof fluid.injectJetWater === 'function') {
          fluid.injectJetWater(tipX, tipY, this.dirX * 360, this.dirY * 360, 5);
        }
        // Probe slightly ahead of the nozzle (14px..24px) for HP jet impact
        let hitDist = 19;
        if (terrain.getWorldMaterialAt) {
          for (let d = 14; d <= 24; d += 3) {
            if (terrain.getWorldMaterialAt(head.x + this.dirX * d, head.y + this.dirY * d) > 0) {
              hitDist = d;
              break;
            }
          }
        }
        const hitX = head.x + this.dirX * hitDist;
        const hitY = head.y + this.dirY * hitDist;
        const res = terrain.applyTool('jet', hitX, hitY, this.dirX, this.dirY, stepDt, onEvent);
        dugCount += res.dugCount;
        resisted = res.resisted;
        didSpray = true;
        this.isSpraying = true;
        this.isWorking = true;
        this.resisted = resisted;
        this.vibration = Math.max(this.vibration, resisted ? 0.95 : dugCount > 0 ? 0.55 : 0.38);
      }
    }

    return {
      didDig: dugCount > 0,
      didSpray,
      dirX: this.dirX,
      dirY: this.dirY,
      headX: head.x,
      headY: head.y,
      spraying: this.isSpraying,
    };
  }

  step(dt, pointer, toolId, terrain, fluid, destopState, onEvent) {
    return this.update(dt, pointer, toolId, terrain, fluid, destopState, onEvent);
  }
}
