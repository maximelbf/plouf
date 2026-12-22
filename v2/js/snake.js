import { GRID_W, GRID_H, CELL_SIZE, TOOLS } from './levels_v2.js';

const THROAT_ANCHORS = [
  { x: 172, y: 118 },
  { x: 172, y: 132 },
  { x: 172, y: 146 },
  { x: 172, y: 160 },
  { x: 172, y: 174 },
];

const SLIDE_ANGLES_RAD = [25, -25, 50, -50, 75, -75].map((deg) => (deg * Math.PI) / 180);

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
 * Steerable flexible plumber's snake (furet) anchored at the toilet throat,
 * with smooth wall-sliding, cable relaxation, and tool-head actuation.
 */
export class PlumberSnake {
  constructor() {
    this.nodes = [];
    this.segLen = 7;
    this.maxNodes = 220;
    this.headingX = 0;
    this.headingY = 1;
    this.isWorking = false;
    this.resisted = false;
    this.vibration = 0;
    this.reset();
  }

  /**
   * Reset the snake to its initial 5-node position inside the toilet throat.
   */
  reset() {
    this.nodes = THROAT_ANCHORS.map((p) => ({ x: p.x, y: p.y }));
    this.headingX = 0;
    this.headingY = 1;
    this.isWorking = false;
    this.resisted = false;
    this.vibration = 0;
  }

  /**
   * Return the active head node at the tip of the snake cable.
   */
  getHead() {
    return this.nodes[this.nodes.length - 1];
  }

  /**
   * Smoothly reel the snake head back along the cable while keeping the 5 throat nodes pinned.
   */
  retract(dt, speed = 240) {
    const stepDt = Math.min(Math.max(0, dt), 0.05);
    let rem = speed * stepDt;

    while (rem > 0 && this.nodes.length > 5) {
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
    for (let i = 0; i < THROAT_ANCHORS.length && i < this.nodes.length; i++) {
      this.nodes[i].x = THROAT_ANCHORS[i].x;
      this.nodes[i].y = THROAT_ANCHORS[i].y;
    }
  }

  _updateHeadingFromTail() {
    if (this.nodes.length <= 5) {
      this.headingX = 0;
      this.headingY = 1;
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
        return;
      }
    }
    this.headingX = 0;
    this.headingY = 1;
  }

  _canGo(terrain, x, y) {
    if (y < 170) return false;
    const probe = 2;
    return (
      terrain.isCellOpen(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE)) &&
      terrain.isCellOpen(Math.floor((x - probe) / CELL_SIZE), Math.floor(y / CELL_SIZE)) &&
      terrain.isCellOpen(Math.floor((x + probe) / CELL_SIZE), Math.floor(y / CELL_SIZE)) &&
      terrain.isCellOpen(Math.floor(x / CELL_SIZE), Math.floor((y - probe) / CELL_SIZE)) &&
      terrain.isCellOpen(Math.floor(x / CELL_SIZE), Math.floor((y + probe) / CELL_SIZE))
    );
  }

  _hasClogNear(terrain, wx, wy, radius) {
    if (terrain.hasClogAt(wx, wy)) return true;
    const r = radius * 0.75;
    const rSq = r * r;
    const minGx = Math.max(0, Math.floor((wx - r) / CELL_SIZE));
    const maxGx = Math.min(GRID_W - 1, Math.ceil((wx + r) / CELL_SIZE));
    const minGy = Math.max(0, Math.floor((wy - r) / CELL_SIZE));
    const maxGy = Math.min(GRID_H - 1, Math.ceil((wy + r) / CELL_SIZE));

    for (let gy = minGy; gy <= maxGy; gy++) {
      const cy = (gy + 0.5) * CELL_SIZE;
      const dy = cy - wy;
      const row = gy * GRID_W;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const cx = (gx + 0.5) * CELL_SIZE;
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

      // Keep second-to-last node within segLen of head without pushing it backward during growth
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

      // Clamp interior nodes 5..len-2 inside open pipe cells around elbows
      for (let i = 5; i <= len - 2; i++) {
        const n = this.nodes[i];
        if (n.y < 170) n.y = 170;
        const gx = Math.floor(n.x / CELL_SIZE);
        const gy = Math.floor(n.y / CELL_SIZE);
        if (terrain.isCellOpen(gx, gy)) continue;

        let bestDistSq = Infinity;
        let bestX = n.x;
        let bestY = n.y;
        for (let oy = -3; oy <= 3; oy++) {
          const ngy = gy + oy;
          if (ngy < 0 || ngy >= GRID_H) continue;
          for (let ox = -3; ox <= 3; ox++) {
            const ngx = gx + ox;
            if (ngx < 0 || ngx >= GRID_W) continue;
            if (terrain.isCellOpen(ngx, ngy)) {
              const cx = (ngx + 0.5) * CELL_SIZE;
              const cy = (ngy + 0.5) * CELL_SIZE;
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
          n.x += (bestX - n.x) * 0.75;
          n.y += (bestY - n.y) * 0.75;
        }
      }
    }
  }

  /**
   * Advance the snake toward the pointer, apply the active tool at the tip, and slide along pipe walls.
   */
  step(dt, pointer, activeToolId, terrain, fluid, destopState, onEvent) {
    this.isWorking = false;
    this.resisted = false;
    this.vibration *= 0.82;

    const stepDt = Math.min(Math.max(0, dt), 0.05);
    if (stepDt <= 0) {
      return { dugCount: 0, resisted: false, usedDestop: false, jetFired: false, retracted: false };
    }

    if (pointer?.rightDown || pointer?.retractBtn) {
      this.retract(stepDt, 240);
      return { dugCount: 0, resisted: false, usedDestop: false, jetFired: false, retracted: true };
    }

    if (!(pointer?.down && pointer?.inside)) {
      return { dugCount: 0, resisted: false, usedDestop: false, jetFired: false, retracted: false };
    }

    const head = this.getHead();
    const toX = pointer.x - head.x;
    const toY = pointer.y - head.y;
    const dist = Math.hypot(toX, toY);

    if (dist < 4) {
      return { dugCount: 0, resisted: false, usedDestop: false, jetFired: false, retracted: false };
    }

    const dx = toX / dist;
    const dy = toY / dist;

    // Auto-backtrack detection when pointing back up the cable
    if (this.nodes.length > 6) {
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
      if ((dx * px + dy * py) / pd > 0.65 && dist > 26) {
        this.retract(stepDt, 195);
        return { dugCount: 0, resisted: false, usedDestop: false, jetFired: false, retracted: true };
      }
    }

    // Steer heading smoothly toward cursor direction
    const turnRate = Math.min(1, 14 * stepDt);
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

    const tipX = head.x + this.headingX * 7;
    const tipY = head.y + this.headingY * 7;
    const toolDef = getToolDef(activeToolId);
    const toolRadius = toolDef?.radius ?? 18;
    const nearClog =
      this._hasClogNear(terrain, tipX, tipY, toolRadius) ||
      this._hasClogNear(terrain, head.x + dx * 7, head.y + dy * 7, toolRadius) ||
      terrain.hasClogAt(head.x, head.y);

    let dugCount = 0;
    let resisted = false;
    let usedDestop = false;
    let jetFired = false;

    if (activeToolId === 'destop') {
      if (destopState && destopState.left > 0) {
        terrain.spawnDestop(tipX, tipY, 2);
        destopState.left = Math.max(0, destopState.left - 18 * stepDt);
        usedDestop = true;
        this.isWorking = true;
        this.vibration = 0.25;
      }
    } else if (activeToolId === 'jet') {
      const res = terrain.applyTool('jet', tipX, tipY, stepDt, onEvent);
      dugCount += res.dugCount;
      resisted = res.resisted;
      if (fluid) {
        fluid.injectJetWater(tipX, tipY, this.headingX * 300, this.headingY * 300, 3);
      }
      jetFired = true;
      this.resisted = resisted;
      this.isWorking = true;
      this.vibration = resisted ? 1.0 : dugCount > 0 ? 0.55 : 0.35;
    } else if (nearClog) {
      const res = terrain.applyTool(activeToolId, tipX, tipY, stepDt, onEvent);
      dugCount += res.dugCount;
      resisted = res.resisted;
      this.resisted = resisted;
      this.isWorking = dugCount > 0 || resisted || nearClog;
      this.vibration = resisted ? 1.0 : dugCount > 0 ? 0.55 : 0.15;
    }

    const advSpeed =
      this.isWorking && !usedDestop ? (resisted ? 8 : dugCount > 0 ? 52 : 120) : 190;
    const move = Math.min(dist, advSpeed * stepDt);

    const candX = head.x + dx * move;
    const candY = head.y + dy * move;
    if (this._canGo(terrain, candX, candY)) {
      head.x = candX;
      head.y = candY;
    } else {
      const baseAng = Math.atan2(dy, dx);
      for (let i = 0; i < SLIDE_ANGLES_RAD.length; i++) {
        const ang = baseAng + SLIDE_ANGLES_RAD[i];
        const sdx = Math.cos(ang);
        const sdy = Math.sin(ang);
        const sx = head.x + sdx * move;
        const sy = head.y + sdy * move;
        if (this._canGo(terrain, sx, sy)) {
          head.x = sx;
          head.y = sy;
          const blend = Math.min(1, 10 * stepDt);
          const bx = this.headingX + (sdx - this.headingX) * blend;
          const by = this.headingY + (sdy - this.headingY) * blend;
          const bLen = Math.hypot(bx, by) || 1;
          this.headingX = bx / bLen;
          this.headingY = by / bLen;
          break;
        }
      }
    }

    // Append new cable node whenever head advances segLen past the previous node
    const prev = this.nodes[this.nodes.length - 2];
    const segDx = head.x - prev.x;
    const segDy = head.y - prev.y;
    const segDist = Math.hypot(segDx, segDy);
    if (segDist >= this.segLen) {
      if (this.nodes.length < this.maxNodes) {
        const ratio = this.segLen / segDist;
        const midNode = {
          x: prev.x + segDx * ratio,
          y: prev.y + segDy * ratio,
        };
        this.nodes.splice(this.nodes.length - 1, 0, midNode);
      } else {
        const ratio = this.segLen / segDist;
        head.x = prev.x + segDx * ratio;
        head.y = prev.y + segDy * ratio;
      }
    }

    this._relaxCable(terrain);

    return {
      dugCount,
      resisted,
      usedDestop,
      jetFired,
      retracted: false,
    };
  }
}
