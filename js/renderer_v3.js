import * as LevelsMod from './levels_v3.js';

const TOOLS = LevelsMod.TOOLS ?? [];
const DEFAULT_LAYOUT = LevelsMod.LANDSCAPE_LAYOUT ?? {
  mode: 'landscape',
  worldW: LevelsMod.WORLD_W ?? 800,
  worldH: LevelsMod.WORLD_H ?? 560,
  floorY: 165,
  bowlDrain: { x: 172, y: 166 },
  snakeAnchor: { x: 172, y: 118 },
  reelPos: { x: 228, y: 148 },
  handlePos: { x: 114, y: 112, r: 18 },
  mascotPos: { x: 278, y: 165 },
};

function normalizePos(pos, fallbackX, fallbackY) {
  if (!pos) return { x: fallbackX, y: fallbackY };
  if (Array.isArray(pos)) return { x: pos[0] ?? fallbackX, y: pos[1] ?? fallbackY };
  return { x: pos.x ?? fallbackX, y: pos.y ?? fallbackY };
}

function generateSoilPebbles(worldW, worldH, floorY) {
  const count = worldH > 600 ? 56 : 44;
  return Array.from({ length: count }, (_, i) => {
    const s1 = Math.sin(i * 12.9898 + worldW * 0.013 + 1.23) * 43758.5453;
    const s2 = Math.sin(i * 78.233 + worldH * 0.017 + 4.56) * 23421.631;
    const s3 = Math.sin(i * 39.425 + floorY * 0.019 + 7.89) * 19283.412;
    const rx = s1 - Math.floor(s1);
    const ry = s2 - Math.floor(s2);
    const rs = s3 - Math.floor(s3);
    return {
      x: 18 + rx * (worldW - 36),
      y: floorY + 18 + ry * (worldH - floorY - 34),
      rw: 4 + rs * 9,
      rh: 2.5 + rs * 4.5,
      rot: rs * Math.PI,
      shade: i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,12,20,0.22)',
    };
  });
}

function generateSoilRoots(worldW) {
  const count = Math.max(8, Math.round(worldW / 56));
  const step = (worldW - 50) / count;
  return Array.from({ length: count }, (_, i) => {
    const x = 25 + i * step + ((i * 19) % 18);
    return {
      x,
      len: 16 + ((i * 13) % 22),
      bend: (i % 2 === 0 ? 1 : -1) * (5 + (i % 4) * 2),
    };
  });
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function getToolById(toolOrId) {
  if (!toolOrId) return null;
  if (typeof toolOrId === 'object') return toolOrId;
  const list = Array.isArray(TOOLS) ? TOOLS : Object.values(TOOLS || {});
  return list.find((t) => t.id === toolOrId) || null;
}

function normalizePoint(pt) {
  if (Array.isArray(pt)) return { x: pt[0], y: pt[1] };
  return { x: pt.x, y: pt.y };
}

function normalizePolyline(poly, defaultRadius = 22) {
  if (Array.isArray(poly)) {
    return {
      points: poly.map(normalizePoint),
      radius: defaultRadius,
      deadEnd: false,
      elbows: [],
      isBranch: false,
    };
  }
  const rawPts = poly.points || poly.pts || poly.path || [];
  const rawElbows = Array.isArray(poly.elbows) ? poly.elbows : [];
  return {
    points: rawPts.map(normalizePoint),
    radius: poly.radius ?? poly.r ?? defaultRadius,
    deadEnd: poly.deadEnd || false,
    elbows: rawElbows.map((e) => ({
      x: e.x ?? e[0] ?? 0,
      y: e.y ?? e[1] ?? 0,
      r: e.r ?? e.radius ?? (poly.radius ?? poly.r ?? defaultRadius),
    })),
    isBranch: Boolean(poly.isBranch || poly.branch || poly.secondary || poly.deadEnd),
  };
}

function normalizeExit(exit, worldW = 800, worldH = 560) {
  if (!exit) return { x: worldW - 44, y: worldH - 64, radius: 26 };
  if (Array.isArray(exit)) return { x: exit[0], y: exit[1], radius: 26 };
  return {
    x: exit.x ?? worldW - 44,
    y: exit.y ?? worldH - 64,
    radius: exit.radius ?? exit.r ?? 26,
  };
}

function distPointToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Cutaway architectural renderer for PLOUF ! v3 — Labyrinthe & Destop FLIP.
 * Renders bathroom, underground soil strata, cast-iron labyrinthine pipes with
 * 90-degree elbow collars, smooth smoothed clogs, unified #liquid-goo FLIP liquids,
 * fizz sparks, reel, tool-colored hoses, and angled spray nozzles.
 */
export class AdventureRendererV3 {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Object} layout
   */
  constructor(canvas, layout = DEFAULT_LAYOUT) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.dpr = 1;

    // World-resolution offscreen canvas for unified #liquid-goo GPU FLIP compositing
    this.rawCanvas = document.createElement('canvas');
    this.rawCtx = this.rawCanvas.getContext('2d');

    this._reelAngle = 0;
    this._reelTargetAngle = 0;
    this._prevSnakeLen = null;

    this.setLayout(layout);
  }

  setLayout(layout = DEFAULT_LAYOUT) {
    this.layout = layout || DEFAULT_LAYOUT;
    this.worldW = this.layout.worldW ?? 800;
    this.worldH = this.layout.worldH ?? 560;
    this.floorY = this.layout.floorY ?? 165;
    this.bowlDrain = normalizePos(this.layout.bowlDrain, 172, this.floorY + 1);
    this.toiletCX = this.bowlDrain.x;
    this.snakeAnchor = normalizePos(this.layout.snakeAnchor, 172, 118);
    this.reelPos = normalizePos(this.layout.reelPos, 228, 148);
    const hp = this.layout.handlePos || { x: 114, y: 112, r: 18 };
    this.handlePos = {
      x: hp.x ?? 114,
      y: hp.y ?? 112,
      r: hp.r ?? 18,
    };
    this.mascotPos = normalizePos(this.layout.mascotPos, 278, this.floorY);

    this.rawCanvas.width = this.worldW;
    this.rawCanvas.height = this.worldH;

    this.pebbles = generateSoilPebbles(this.worldW, this.worldH, this.floorY);
    this.roots = generateSoilRoots(this.worldW);

    this.resize();
  }

  /**
   * Recomputes responsive fit for active world inside parent container (HiDPI capped at 2).
   */
  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: this.worldW, height: this.worldH };
    const cssW = Math.max(180, Math.floor(rect.width || this.worldW));
    const cssH = Math.max(180, Math.floor(rect.height || this.worldH));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    this.scale = Math.min(cssW / this.worldW, cssH / this.worldH);
    this.offsetX = (cssW - this.worldW * this.scale) * 0.5;
    this.offsetY = (cssH - this.worldH * this.scale) * 0.5;
  }

  wx(x) {
    return this.offsetX + x * this.scale;
  }

  wy(y) {
    return this.offsetY + y * this.scale;
  }

  ws(len) {
    return len * this.scale;
  }

  /**
   * Converts client pointer coordinates to 800x560 world coordinates.
   */
  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.offsetX) / this.scale,
      y: (sy - this.offsetY) / this.scale,
    };
  }

  /**
   * Renders the complete cutaway scene.
   * @param {Object} state
   */
  render(state) {
    const {
      level,
      terrain,
      fluid,
      snake = null,
      phase,
      activeTool,
      pointer,
      mascotState = 'idle',
      phase2Poop = null,
      flushActive = false,
      sprayActive = false,
      destopLeft,
      handlePull = 0,
      shake = 0,
      popups = [],
      time = 0,
    } = state;

    // Spin cable drum crank whenever snake.nodes.length changes
    if (snake && Array.isArray(snake.nodes)) {
      const len = snake.nodes.length;
      if (this._prevSnakeLen !== null && len !== this._prevSnakeLen) {
        this._reelTargetAngle += (len - this._prevSnakeLen) * 0.65;
      }
      this._prevSnakeLen = len;
    } else {
      this._prevSnakeLen = null;
    }
    this._reelAngle += (this._reelTargetAngle - this._reelAngle) * 0.38;

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#171321';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 1. Screen-shake transform when shake > 0
    const shakeX = shake > 0 ? Math.sin(time * 73) * shake * 5.5 : 0;
    const shakeY = shake > 0 ? Math.cos(time * 89) * shake * 4.5 : 0;

    ctx.save();
    ctx.setTransform(
      this.dpr * this.scale,
      0,
      0,
      this.dpr * this.scale,
      this.dpr * (this.offsetX + shakeX * this.scale),
      this.dpr * (this.offsetY + shakeY * this.scale)
    );
    ctx.beginPath();
    ctx.rect(0, 0, this.worldW, this.worldH);
    ctx.clip();

    // 2. Pastel Bathroom (y = 0..floorY)
    this._drawBathroom(ctx, time);

    // 3. Underground Soil Strata (y = floorY..worldH)
    this._drawUnderground(ctx, time);

    // 4. Architectural Labyrinthine Plumbing Pipes & Sortie Grate
    if (level) {
      this._drawPipes(ctx, level, fluid, time);
    }

    // 5. Smooth, Non-Pixelated Diggable Clogs
    if (terrain && typeof terrain.renderToCanvas === 'function') {
      terrain.renderToCanvas();
      if (terrain.canvas) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(terrain.canvas, 0, 0, this.worldW, this.worldH);
        ctx.restore();
      }
    }

    // 6. Drum Reel & Mascot
    this._drawCableReel(ctx, this.reelPos.x, this.reelPos.y, this._reelAngle, phase, snake, activeTool);
    this._drawMascot(ctx, this.mascotPos.x, this.mascotPos.y, mascotState, level, time);

    // 7. Cutaway Toilet Back & Interactive Chrome Flush Handle
    this._drawToiletBack(ctx, phase, pointer, flushActive, handlePull, time);

    // 8. Phase 2 Falling Poop
    if (phase2Poop) {
      this._drawPhase2Poop(ctx, phase2Poop, time);
    }

    // 9. Unified GPU #liquid-goo FLIP Liquid Layer (Water + Jet HP + Destop FLIP)
    if (fluid) {
      this._drawFlipLiquid(ctx, fluid);
    }

    // 10. Effervescent Fizz Sparks & Dug-out Crumbs
    if (terrain) {
      this._drawEffectsAndCrumbs(ctx, terrain, time);
    }

    // 11. Front Toilet Rim Cutaway Outline
    this._drawToiletFrontRim(ctx);

    // 12. Flexible Hose / Snake Cable & Oriented Nozzle / Tool Head
    if ((phase === 'dig' || phase === 'victory') && snake) {
      this._drawSnakeAndHead(ctx, snake, activeTool, pointer, phase, sprayActive, destopLeft, time);
    }

    // 13. Floating Comic Popups
    if (popups && popups.length > 0) {
      this._drawPopups(ctx, popups);
    }

    ctx.restore();
  }

  _drawBathroom(ctx, time) {
    const worldW = this.worldW;
    const floorY = this.floorY;
    const isNarrow = worldW < 600;

    const wallGrad = ctx.createLinearGradient(0, 0, 0, floorY);
    wallGrad.addColorStop(0, '#dffaf1');
    wallGrad.addColorStop(1, '#c8f0e4');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, worldW, floorY);

    // Subtle tile grid
    ctx.strokeStyle = 'rgba(130, 196, 178, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= worldW; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, floorY - 12);
    }
    for (let y = 0; y < floorY - 12; y += 32) {
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
    }
    ctx.stroke();

    // Bathroom window on right side
    const winW = isNarrow ? 74 : 108;
    const winH = isNarrow ? 58 : 76;
    const winX = isNarrow ? worldW - winW - 14 : 648;
    const winY = isNarrow ? 18 : 22;
    ctx.save();
    drawRoundedRect(ctx, winX, winY, winW, winH, 10);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(winX + winW * 0.5, winY + 2);
    ctx.lineTo(winX + winW * 0.5, winY + winH - 2);
    ctx.moveTo(winX + 2, winY + winH * 0.5);
    ctx.lineTo(winX + winW - 2, winY + winH * 0.5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Framed rubber-ducky picture (between mascot & window)
    const fx = isNarrow ? 314 : 430;
    const fy = isNarrow ? 18 : 22;
    const fw = isNarrow ? 62 : 84;
    const fh = isNarrow ? 48 : 64;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(fw / 84, fh / 64);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    drawRoundedRect(ctx, 3, 4, 84, 64, 6);
    ctx.fill();
    drawRoundedRect(ctx, 0, 0, 84, 64, 6);
    ctx.fillStyle = '#b4743e';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#6f421d';
    ctx.stroke();
    drawRoundedRect(ctx, 7, 7, 70, 50, 3);
    ctx.fillStyle = '#bae6fd';
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, 40, 70, 17);
    const duckY = 36 + Math.sin(time * 2.5) * 1.2;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(42, duckY + 2, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(49, duckY - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(54, duckY - 6);
    ctx.lineTo(61, duckY - 4);
    ctx.lineTo(54, duckY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(51, duckY - 6.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Toilet paper dispenser on left wall (dynamically positioned left of tank)
    const tpX = Math.max(12, this.toiletCX - 136);
    const tpY = floorY - 71;
    ctx.save();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(tpX, tpY, 24, 5);
    drawRoundedRect(ctx, tpX + 2, tpY + 2, 20, 22, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(tpX + 4, tpY + 18, 16, 12);
    ctx.restore();

    // Baseboard
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, floorY - 14, worldW, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, floorY - 14, worldW, 2);

    // Warm wooden floor line at floorY
    const woodGrad = ctx.createLinearGradient(0, floorY - 6, 0, floorY + 4);
    woodGrad.addColorStop(0, '#e3ae74');
    woodGrad.addColorStop(0.5, '#c98849');
    woodGrad.addColorStop(1, '#8c5828');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(0, floorY - 6, worldW, 10);

    ctx.strokeStyle = 'rgba(92, 52, 20, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 48; x < worldW; x += 92) {
      ctx.moveTo(x, floorY - 6);
      ctx.lineTo(x - 6, floorY + 3);
    }
    ctx.stroke();

    ctx.fillStyle = '#2d1c12';
    ctx.fillRect(0, floorY + 3, worldW, 2);
  }

  _drawUnderground(ctx, time) {
    const worldW = this.worldW;
    const worldH = this.worldH;
    const floorY = this.floorY;
    const soilDepth = worldH - floorY;

    const soilGrad = ctx.createLinearGradient(0, floorY + 4, 0, worldH);
    soilGrad.addColorStop(0, '#734a2e');
    soilGrad.addColorStop(0.18, '#613c26');
    soilGrad.addColorStop(0.52, '#4a2f2a');
    soilGrad.addColorStop(0.82, '#35262e');
    soilGrad.addColorStop(1, '#231c29');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, floorY + 4, worldW, worldH - floorY - 4);

    // Stratum bands
    const band1Y = floorY + soilDepth * 0.367;
    ctx.fillStyle = 'rgba(30, 20, 32, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, band1Y);
    for (let x = 0; x <= worldW; x += 80) {
      ctx.lineTo(x, band1Y + Math.sin(x * 0.015) * 14);
    }
    ctx.lineTo(worldW, worldH);
    ctx.lineTo(0, worldH);
    ctx.closePath();
    ctx.fill();

    const band2Y = floorY + soilDepth * 0.696;
    ctx.fillStyle = 'rgba(18, 14, 26, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, band2Y);
    for (let x = 0; x <= worldW; x += 80) {
      ctx.lineTo(x, band2Y + Math.cos(x * 0.018) * 12);
    }
    ctx.lineTo(worldW, worldH);
    ctx.lineTo(0, worldH);
    ctx.closePath();
    ctx.fill();

    // Roots below floor
    ctx.strokeStyle = '#8b5e3c';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const r of this.roots) {
      ctx.beginPath();
      ctx.moveTo(r.x, floorY + 5);
      ctx.quadraticCurveTo(r.x + r.bend, floorY + 5 + r.len * 0.55, r.x + r.bend * 0.4, floorY + 5 + r.len);
      ctx.stroke();
    }

    // Pebbles
    for (const p of this.pebbles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.shade;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rw, p.rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cute smiling pink earthworm
    const wx = 78;
    const wy = worldH - 82;
    ctx.save();
    for (let i = 4; i >= 0; i--) {
      const segX = wx - i * 6.5;
      const segY = wy + Math.sin(time * 3.8 + i * 0.9) * 2.2;
      ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#f9a8d4';
      ctx.beginPath();
      ctx.arc(segX, segY, i === 0 ? 5.2 : 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const headY = wy + Math.sin(time * 3.8) * 2.2;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(wx + 1.5, headY - 1.3, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9d174d';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(wx + 1.2, headY + 0.8, 2, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.restore();
  }

  _drawPipes(ctx, level, fluid, time) {
    const rawPipes = level.pipes || [];
    const polylines = rawPipes.map((p) => normalizePolyline(p, level.pipeRadius || 22));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Pass 1: Outer cast-iron shadow & dark slate PVC cutaway casing
    for (const poly of polylines) {
      if (poly.points.length < 2) continue;
      this._tracePolyline(ctx, poly.points);

      // Deep outer outline
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = (poly.radius + 10.5) * 2;
      ctx.stroke();

      // Cast-iron / dark slate outer casing
      ctx.strokeStyle = '#2d3748';
      ctx.lineWidth = (poly.radius + 8) * 2;
      ctx.stroke();

      // Outer metallic rim highlight
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = (poly.radius + 5.5) * 2;
      ctx.stroke();
    }

    // Pass 2: Inner ribbed bevel, hollow slate interior & subtle condensation sheen
    for (const poly of polylines) {
      if (poly.points.length < 2) continue;
      this._tracePolyline(ctx, poly.points);

      // Inner bevel step
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = (poly.radius + 2.5) * 2;
      ctx.stroke();

      // Hollow recessed pipe interior
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = poly.radius * 2;
      ctx.stroke();

      // Depth core
      ctx.strokeStyle = '#192436';
      ctx.lineWidth = poly.radius * 1.46;
      ctx.stroke();

      // Inner ribbed rings along pipe length
      this._drawInnerPipeRibs(ctx, poly.points, poly.radius);

      // Subtle condensation sheen along top/inner curve
      ctx.save();
      ctx.translate(0, -poly.radius * 0.42);
      this._tracePolyline(ctx, poly.points);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.13)';
      ctx.lineWidth = Math.max(2.8, poly.radius * 0.26);
      ctx.stroke();
      ctx.restore();
    }

    // Pass 3: 90-degree Elbow Collars, Junction Flanges, Entry Collar & Brass Dead-End Caps
    for (let pi = 0; pi < polylines.length; pi++) {
      const poly = polylines[pi];
      const pts = poly.points;
      if (pts.length < 2) continue;

      // Explicit elbow entry/exit collars where straight runs meet a 90° bend
      const drawnElbows = [];
      for (const elbow of poly.elbows) {
        drawnElbows.push(elbow);
      }

      // Draw crisp flange rings only on true long straight joints or un-rounded corners
      // (skip short arc vertices generated by roundPipePath so elbows stay smooth & clean!)
      for (let i = 1; i < pts.length - 1; i++) {
        const curr = pts[i];
        const prev = pts[i - 1];
        const next = pts[i + 1];
        const dx1 = curr.x - prev.x;
        const dy1 = curr.y - prev.y;
        const dx2 = next.x - curr.x;
        const dy2 = next.y - curr.y;
        const l1 = Math.hypot(dx1, dy1) || 1;
        const l2 = Math.hypot(dx2, dy2) || 1;
        const isArcStart = l1 >= 18 && l2 < 18;
        const isArcEnd = l1 < 18 && l2 >= 18;
        const isStraightJoint = l1 >= 24 && l2 >= 24;
        if (isArcStart) {
          this._drawFlangeRing(ctx, curr.x, curr.y, Math.atan2(dy1 / l1, dx1 / l1), poly.radius + 8.5);
        } else if (isArcEnd) {
          this._drawFlangeRing(ctx, curr.x, curr.y, Math.atan2(dy2 / l2, dx2 / l2), poly.radius + 8.5);
        } else if (isStraightJoint) {
          const angle = Math.atan2(dy1 / l1 + dy2 / l2, dx1 / l1 + dx2 / l2);
          this._drawFlangeRing(ctx, curr.x, curr.y, angle, poly.radius + 8.5);
        }
      }

      // Entry collar below toilet throat
      const p0 = pts[0];
      const p1 = pts[1];
      if (Math.abs(p0.x - this.toiletCX) < 18 && p0.y <= this.floorY + 16) {
        const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        this._drawFlangeRing(ctx, p0.x, this.floorY + 8, ang, poly.radius + 9);
      }

      // Junction collar where secondary pipe meets another pipe
      if (pi > 0 || poly.isBranch) {
        const startPt = pts[0];
        const nextPt = pts[1];
        for (let oi = 0; oi < polylines.length; oi++) {
          if (oi === pi) continue;
          const other = polylines[oi];
          if (this._isPointOnPolyline(startPt.x, startPt.y, other.points, other.radius + 14)) {
            const ang = Math.atan2(nextPt.y - startPt.y, nextPt.x - startPt.x);
            this._drawJunctionFlange(ctx, startPt.x, startPt.y, ang, poly.radius + 9.5);
            break;
          }
        }
        if (!poly.deadEnd) {
          const endPt = pts[pts.length - 1];
          const prevPt = pts[pts.length - 2];
          for (let oi = 0; oi < polylines.length; oi++) {
            if (oi === pi) continue;
            const other = polylines[oi];
            if (this._isPointOnPolyline(endPt.x, endPt.y, other.points, other.radius + 14)) {
              const ang = Math.atan2(endPt.y - prevPt.y, endPt.x - prevPt.x);
              this._drawJunctionFlange(ctx, endPt.x, endPt.y, ang, poly.radius + 9.5);
              break;
            }
          }
        }
      }

      // Brass bolted dead-end inspection cap on terminal tips
      if (poly.deadEnd) {
        const prevPt = pts[pts.length - 2];
        const endPt = pts[pts.length - 1];
        const capPt =
          typeof poly.deadEnd === 'object' && poly.deadEnd.x !== undefined ? poly.deadEnd : endPt;
        const capAng = Math.atan2(endPt.y - prevPt.y, endPt.x - prevPt.x);
        this._drawDeadEndCap(ctx, capPt.x, capPt.y, capAng, poly.radius);
      }
    }
    ctx.restore();

    // Sortie des Égouts exit grate & progress ring
    const exit = normalizeExit(level.exit, this.worldW, this.worldH);
    const rawProg =
      fluid && typeof fluid.exitProgress === 'number'
        ? fluid.exitProgress
        : fluid && typeof fluid.getExitProgress === 'function'
          ? fluid.getExitProgress()
          : 0;
    const progress = clamp(rawProg, 0, 1);

    ctx.save();
    ctx.translate(exit.x, exit.y);

    ctx.beginPath();
    ctx.arc(0, 0, exit.radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#64748b';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, exit.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#070b14';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, exit.radius - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    for (let gx = -exit.radius + 6; gx <= exit.radius - 6; gx += 10) {
      ctx.beginPath();
      ctx.moveTo(gx, -exit.radius);
      ctx.lineTo(gx, exit.radius);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, exit.radius + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 5;
    ctx.stroke();

    if (progress > 0) {
      const pulse = progress >= 1 ? 1 + Math.sin(time * 8) * 0.08 : 1;
      ctx.beginPath();
      ctx.arc(0, 0, (exit.radius + 4.5) * pulse, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
      ctx.strokeStyle = progress >= 1 ? '#4ade80' : '#38bdf8';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.font = 'bold 10px "Fredoka", "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelY = -exit.radius - 17;
    drawRoundedRect(ctx, -30, labelY - 8, 60, 16, 7);
    ctx.fillStyle = progress >= 1 ? '#16a34a' : '#0f172a';
    ctx.fill();
    ctx.strokeStyle = progress >= 1 ? '#86efac' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillText('SORTIE', 0, labelY + 0.5);

    ctx.restore();
  }

  _tracePolyline(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
  }

  _isPointOnPolyline(px, py, points, tolerance) {
    for (let i = 1; i < points.length; i++) {
      const d = distPointToSegment(px, py, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
      if (d <= tolerance) return true;
    }
    return false;
  }

  _drawInnerPipeRibs(ctx, points, radius) {
    const spacing = 18;
    const ribHalf = radius * 0.88;
    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.08)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 1; i < points.length; i++) {
      const ax = points[i - 1].x;
      const ay = points[i - 1].y;
      const bx = points[i].x;
      const by = points[i].y;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < spacing) continue;
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      const nx = -uy;
      const ny = ux;
      for (let d = spacing; d <= len - spacing * 0.7; d += spacing) {
        const cx = ax + ux * d;
        const cy = ay + uy * d;
        ctx.moveTo(cx - nx * ribHalf, cy - ny * ribHalf);
        ctx.lineTo(cx + nx * ribHalf, cy + ny * ribHalf);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  _drawElbowCollar(ctx, x, y, radius, polyPoints) {
    // Determine incoming and outgoing unit vectors at nearest vertex
    let inAng = null;
    let outAng = null;
    if (polyPoints && polyPoints.length >= 3) {
      let bestIdx = -1;
      let bestDist = 14;
      for (let i = 1; i < polyPoints.length - 1; i++) {
        const d = Math.hypot(polyPoints[i].x - x, polyPoints[i].y - y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 1) {
        const prev = polyPoints[bestIdx - 1];
        const curr = polyPoints[bestIdx];
        const next = polyPoints[bestIdx + 1];
        inAng = Math.atan2(prev.y - curr.y, prev.x - curr.x);
        outAng = Math.atan2(next.y - curr.y, next.x - curr.x);
      }
    }

    const r = radius + 8;
    ctx.save();
    ctx.translate(x, y);

    // Outer cast-iron elbow sleeve sockets along incoming/outgoing legs
    if (inAng !== null && outAng !== null) {
      for (const ang of [inAng, outAng]) {
        ctx.save();
        ctx.rotate(ang);
        drawRoundedRect(ctx, 2, -r - 1.5, 11, (r + 1.5) * 2, 3.5);
        ctx.fillStyle = '#3b485b';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#090d16';
        ctx.stroke();

        // Socket lip & rivets
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(7.5, -r + 3.5, 1.8, 0, Math.PI * 2);
        ctx.arc(7.5, r - 3.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Elbow corner collar ring (hollow inside so pipe flow & clogs stay clearly visible!)
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.restore();
  }

  _drawJunctionFlange(ctx, x, y, tangentAngle, halfLen) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tangentAngle);
    drawRoundedRect(ctx, -6, -halfLen - 1, 12, (halfLen + 1) * 2, 4);
    ctx.fillStyle = '#3b485b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#090d16';
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, -halfLen + 4, 2.1, 0, Math.PI * 2);
    ctx.arc(0, halfLen - 4, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawFlangeRing(ctx, x, y, tangentAngle, halfLen) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tangentAngle);
    drawRoundedRect(ctx, -5, -halfLen, 10, halfLen * 2, 4);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(0, -halfLen + 5, 2, 0, Math.PI * 2);
    ctx.arc(0, halfLen - 5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawDeadEndCap(ctx, x, y, angle, radius) {
    const r = radius + 7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Domed brass inspection plug sealing the pipe mouth
    const brassGrad = ctx.createLinearGradient(0, -r, 0, r);
    brassGrad.addColorStop(0, '#fde68a');
    brassGrad.addColorStop(0.45, '#d97706');
    brassGrad.addColorStop(1, '#78350f');

    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.lineTo(-4, r);
    ctx.lineTo(-4, -r);
    ctx.closePath();
    ctx.fillStyle = brassGrad;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Brass bolted collar
    drawRoundedRect(ctx, -7, -(r + 3), 10, (r + 3) * 2, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Bolted rivets
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(-2, -r + 3, 2, 0, Math.PI * 2);
    ctx.arc(-2, 0, 2, 0, Math.PI * 2);
    ctx.arc(-2, r - 3, 2, 0, Math.PI * 2);
    ctx.fill();

    // Hex inspection nut detail on cap face
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const ha = (k * Math.PI) / 3;
      const hx = 9 + Math.cos(ha) * 5;
      const hy = Math.sin(ha) * 5;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  _drawCableReel(ctx, cx, cy, crankAngle, phase, snake, activeTool) {
    const toolId = typeof activeTool === 'object' ? activeTool?.id : activeTool;
    const coilColor =
      toolId === 'destop' ? '#34d399' : toolId === 'jet' ? '#38bdf8' : '#cbd5e1';

    ctx.save();
    ctx.translate(cx, cy);

    // Shadow on floor
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 17, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // A-frame metal stand legs
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-12, 16.5);
    ctx.moveTo(0, 0);
    ctx.lineTo(12, 16.5);
    ctx.stroke();

    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-12, 16.5);
    ctx.moveTo(0, 0);
    ctx.lineTo(12, 16.5);
    ctx.stroke();

    // Crossbar feet
    ctx.fillStyle = '#334155';
    drawRoundedRect(ctx, -15, 14, 30, 3.5, 1.5);
    ctx.fill();

    // Outer metallic drum wheel
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Inner recessed spool with coiled hose/cable rings
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();

    const wraps = snake && snake.nodes ? Math.max(2, 5 - Math.floor(snake.nodes.length / 22)) : 5;
    ctx.strokeStyle = coilColor;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < wraps; i++) {
      const r = 4.5 + i * 1.4;
      if (r > 10) break;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotating crank spoke + handle knob
    ctx.save();
    ctx.rotate(crankAngle);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(11, 0);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(11.5, 0, 3.3, 0, Math.PI * 2);
    ctx.fillStyle = phase === 'dig' ? '#ef4444' : '#f87171';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawMascot(ctx, baseX, baseY, mascotState, level, time) {
    ctx.save();

    let bobY = Math.sin(time * 3) * 1.5;
    let bodyTilt = 0;
    if (mascotState === 'rushing') {
      bobY = Math.abs(Math.sin(time * 16)) * -4;
      bodyTilt = Math.sin(time * 16) * 0.06;
    } else if (mascotState === 'cheering') {
      bobY = Math.abs(Math.sin(time * 9)) * -10;
    } else if (mascotState === 'eating') {
      bobY = Math.sin(time * 10) * 2;
    }

    ctx.translate(baseX, baseY + bobY);
    ctx.rotate(bodyTilt);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, -bobY - 1, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shoes
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, -15, -10, 12, 8, 4);
    ctx.fill();
    drawRoundedRect(ctx, 3, -10, 12, 8, 4);
    ctx.fill();

    // Legs / Overalls
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(-12, -24, 9, 15);
    ctx.fillRect(3, -24, 9, 15);

    // Torso
    drawRoundedRect(ctx, -15, -52, 30, 32, 9);
    ctx.fillStyle = '#fb923c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Overalls bib & straps
    drawRoundedRect(ctx, -12, -40, 24, 20, 5);
    ctx.fillStyle = '#2563eb';
    ctx.fill();
    ctx.fillRect(-11, -51, 5, 13);
    ctx.fillRect(6, -51, 5, 13);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-8.5, -39, 2, 0, Math.PI * 2);
    ctx.arc(8.5, -39, 2, 0, Math.PI * 2);
    ctx.fill();

    // Arms
    ctx.strokeStyle = '#fb923c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    if (mascotState === 'cheering') {
      const wave = Math.sin(time * 12) * 5;
      ctx.beginPath();
      ctx.moveTo(-14, -46);
      ctx.lineTo(-27, -64 + wave);
      ctx.moveTo(14, -46);
      ctx.lineTo(27, -64 - wave);
      ctx.stroke();
    } else if (mascotState === 'flushing') {
      ctx.beginPath();
      ctx.moveTo(-14, -45);
      ctx.lineTo(-32, -52);
      ctx.moveTo(14, -45);
      ctx.lineTo(22, -32);
      ctx.stroke();
    } else if (mascotState === 'eating') {
      const feedArm = Math.sin(time * 12) * 4;
      ctx.beginPath();
      ctx.moveTo(-14, -45);
      ctx.lineTo(-20, -33);
      ctx.moveTo(14, -45);
      ctx.lineTo(24, -56 + feedArm);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-14, -45);
      ctx.lineTo(-21, -30);
      ctx.moveTo(14, -45);
      ctx.lineTo(21, -30);
      ctx.stroke();
    }

    // Head
    ctx.fillStyle = '#fed7aa';
    ctx.beginPath();
    ctx.arc(0, -68, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.arc(-10, -64, 3.5, 0, Math.PI * 2);
    ctx.arc(10, -64, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Plumber cap
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -75, 17.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawRoundedRect(ctx, -19, -78, 25, 6, 3);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2, -83, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    const blink = (time % 3.6) > 3.45;
    if (mascotState === 'cheering') {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-6, -68, 3.2, Math.PI * 1.15, -Math.PI * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6, -68, 3.2, Math.PI * 1.15, -Math.PI * 0.15);
      ctx.stroke();
    } else if (blink) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, -69);
      ctx.lineTo(-3, -69);
      ctx.moveTo(3, -69);
      ctx.lineTo(9, -69);
      ctx.stroke();
    } else {
      const eyeR = mascotState === 'rushing' ? 3.8 : 2.6;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6, -69, eyeR + 1, 0, Math.PI * 2);
      ctx.arc(6, -69, eyeR + 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-6, -69, eyeR * 0.7, 0, Math.PI * 2);
      ctx.arc(6, -69, eyeR * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    if (mascotState === 'eating') {
      const chomp = 2 + Math.abs(Math.sin(time * 20)) * 5.5;
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.ellipse(0, -59, 6, chomp, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const emojis = level?.mealIcons || level?.mealEmojis || level?.foods || ['🍔'];
      const foodEmoji = Array.isArray(emojis) ? (emojis[0]?.emoji || emojis[0] || '🍔') : '🍔';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(foodEmoji), 23, -60 + Math.sin(time * 14) * 5);
    } else if (mascotState === 'rushing') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(0, -59, 4, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(16, -78);
      ctx.quadraticCurveTo(20, -72, 16, -69);
      ctx.quadraticCurveTo(12, -72, 16, -78);
      ctx.fill();
    } else if (mascotState === 'cheering' || mascotState === 'flushing') {
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.arc(0, -61, 6, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, -61, 5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawToiletBack(ctx, phase, pointer, flushActive, handlePull, time) {
    const dx = this.toiletCX - 172;
    const dy = this.floorY - 165;
    const hp = this.handlePos;

    ctx.save();
    ctx.save();
    ctx.translate(dx, dy);

    // Tank (x: 74..122, y: 60..136 relative to landscape)
    drawRoundedRect(ctx, 74, 60, 48, 76, 8);
    const tankGrad = ctx.createLinearGradient(74, 60, 122, 136);
    tankGrad.addColorStop(0, '#ffffff');
    tankGrad.addColorStop(1, '#dce7f3');
    ctx.fillStyle = tankGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Cutaway window inside tank
    drawRoundedRect(ctx, 81, 70, 34, 56, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    const waterH = flushActive ? 14 : 40;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.fillRect(82, 125 - waterH, 32, waterH);

    // Tank lid
    drawRoundedRect(ctx, 70, 54, 56, 10, 5);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Bridge from tank to bowl
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(118, 114, 18, 16);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(118, 114, 18, 16);

    // Pedestal base
    ctx.fillStyle = '#dbe6f2';
    ctx.beginPath();
    ctx.moveTo(148, 146);
    ctx.lineTo(138, 165);
    ctx.lineTo(206, 165);
    ctx.lineTo(196, 146);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Cutaway porcelain bowl interior
    const bowlGrad = ctx.createLinearGradient(132, 96, 212, 166);
    bowlGrad.addColorStop(0, '#f8fafc');
    bowlGrad.addColorStop(0.55, '#e2eef8');
    bowlGrad.addColorStop(1, '#c5d7ea');
    ctx.beginPath();
    ctx.moveTo(132, 96);
    ctx.quadraticCurveTo(138, 142, 154, 166);
    ctx.lineTo(190, 166);
    ctx.quadraticCurveTo(206, 142, 212, 96);
    ctx.closePath();
    ctx.fillStyle = bowlGrad;
    ctx.fill();

    // Inner drain throat shadow guiding into BOWL_DRAIN
    ctx.fillStyle = '#94b3d4';
    ctx.beginPath();
    ctx.moveTo(155, 146);
    ctx.lineTo(154, 166);
    ctx.lineTo(190, 166);
    ctx.lineTo(189, 146);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Interactive chrome flush handle at this.handlePos
    const hoverDist = pointer ? Math.hypot(pointer.x - hp.x, pointer.y - hp.y) : 999;
    const isHovered = hoverDist <= Math.max(20, hp.r || 18);
    const shouldGlow = phase === 'clog' || isHovered;

    if (shouldGlow) {
      const pulse = 0.55 + Math.sin(time * 7) * 0.35;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 17, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(250, 204, 21, ${0.32 * pulse})`;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.85 * pulse})`;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(hp.x, hp.y);
    ctx.rotate(-handlePull * 0.85);
    drawRoundedRect(ctx, -18, -3.5, 20, 7, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#334155';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-16, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isHovered ? '#fde047' : '#94a3b8';
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  _drawToiletFrontRim(ctx) {
    const dx = this.toiletCX - 172;
    const dy = this.floorY - 165;

    ctx.save();
    ctx.translate(dx, dy);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(132, 96);
    ctx.quadraticCurveTo(138, 142, 154, 166);
    ctx.moveTo(212, 96);
    ctx.quadraticCurveTo(206, 142, 190, 166);
    ctx.stroke();

    // Porcelain rim lip
    drawRoundedRect(ctx, 126, 90, 92, 10, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Back seat lip
    drawRoundedRect(ctx, 130, 84, 84, 7, 3.5);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  _drawPhase2Poop(ctx, poop, time) {
    const x = poop.x ?? this.toiletCX;
    const y = poop.y ?? 100;
    const sc = poop.scale ?? 1;
    const squish = poop.squish ?? 0;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(poop.rot || 0);
    ctx.scale(sc * (1 + squish * 0.28), sc * (1 - squish * 0.22));

    if (poop.racing) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, -22);
      ctx.lineTo(-14, -36);
      ctx.moveTo(14, -22);
      ctx.lineTo(14, -36);
      ctx.stroke();
    }

    ctx.fillStyle = '#7c4a2d';
    ctx.strokeStyle = '#3e2313';
    ctx.lineWidth = 2;

    const tiers = [
      { y: 8, rx: 16, ry: 7.5 },
      { y: 0, rx: 12.5, ry: 6.5 },
      { y: -8, rx: 8.5, ry: 5.5 },
    ];
    for (const t of tiers) {
      ctx.beginPath();
      ctx.ellipse(0, t.y, t.rx, t.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.quadraticCurveTo(0, -21, 5, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-5, -1, 3.8, 0, Math.PI * 2);
    ctx.arc(5, -1, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    const look = Math.sin(time * 8) * 0.8;
    ctx.beginPath();
    ctx.arc(-5 + look, -1, 1.8, 0, Math.PI * 2);
    ctx.arc(5 + look, -1, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3e2313';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 4, 4.5, 0.15, Math.PI - 0.15);
    ctx.stroke();

    ctx.restore();
  }

  _drawFlipLiquid(ctx, fluid) {
    const rawCtx = this.rawCtx;
    rawCtx.clearRect(0, 0, this.worldW, this.worldH);

    if (typeof fluid.renderTo === 'function') {
      fluid.renderTo(rawCtx);
    } else {
      return;
    }

    // Unified GPU #liquid-goo compositing (Water + Jet HP + emerald-lime Destop FLIP)
    ctx.save();
    ctx.filter = 'url(#liquid-goo)';
    ctx.globalAlpha = 0.94;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.rawCanvas, 0, 0, this.worldW, this.worldH);
    ctx.filter = 'none';
    ctx.restore();
    ctx.filter = 'none';
  }

  _drawEffectsAndCrumbs(ctx, terrain, time) {
    // Earthy poop crumbs & spicy embers
    const crumbs = terrain.crumbs;
    if (crumbs && crumbs.length > 0) {
      ctx.save();
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        const cx = c.x ?? c.wx ?? 0;
        const cy = c.y ?? c.wy ?? 0;
        const cr = c.r ?? c.size ?? 2.6;
        const alpha = clamp(c.alpha ?? (c.maxLife ? c.life / c.maxLife : c.life) ?? 1, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = c.color || '#854d0e';
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Emerald / white effervescent Destop fizz bubbles
    const sparks = terrain.fizzSparks;
    if (sparks && sparks.length > 0) {
      ctx.save();
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        const sx = s.x ?? s.wx ?? 0;
        const sy = s.y ?? s.wy ?? 0;
        const sr = s.r ?? s.radius ?? s.size ?? 2.6;
        const alpha = clamp(s.alpha ?? (s.maxLife ? s.life / s.maxLife : s.life) ?? 1, 0, 1);
        const pulse = 0.9 + Math.sin(time * 20 + i * 1.3) * 0.15;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color || (i % 3 === 0 ? '#ecfccb' : '#34d399');
        ctx.beginPath();
        ctx.arc(sx, sy, sr * pulse, 0, Math.PI * 2);
        ctx.fill();

        // Effervescent white specular highlight & emerald rim
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.85)';
        ctx.lineWidth = 0.9;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx - sr * 0.3, sy - sr * 0.3, Math.max(0.7, sr * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawSnakeAndHead(ctx, snake, activeTool, pointer, phase, sprayActiveState, destopLeft, time) {
    const tool = getToolById(activeTool);
    const toolId = tool?.id || (typeof activeTool === 'string' ? activeTool : 'brush_s');
    const isDestop = toolId === 'destop';
    const isJet = toolId === 'jet';
    const isSprayTool = isDestop || isJet;

    const rawNodes = snake.nodes || [];
    const nodes = rawNodes.map(normalizePoint);
    const fallbackHead = nodes[nodes.length - 1] || this.snakeAnchor;
    const headX =
      typeof snake.headX === 'number'
        ? snake.headX
        : typeof snake.getHead === 'function'
          ? snake.getHead()?.x ?? fallbackHead.x
          : fallbackHead.x;
    const headY =
      typeof snake.headY === 'number'
        ? snake.headY
        : typeof snake.getHead === 'function'
          ? snake.getHead()?.y ?? fallbackHead.y
          : fallbackHead.y;

    // 1. Feeder arc from drum reel into toilet anchor (styled per tool)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.reelPos.x - 2, this.reelPos.y - 10);
    ctx.bezierCurveTo(
      this.reelPos.x - 6,
      this.reelPos.y - 56,
      this.snakeAnchor.x + 14,
      this.snakeAnchor.y - 38,
      this.snakeAnchor.x,
      this.snakeAnchor.y
    );
    ctx.strokeStyle = isDestop
      ? 'rgba(6, 78, 59, 0.9)'
      : isJet
        ? 'rgba(12, 74, 110, 0.9)'
        : 'rgba(30, 41, 59, 0.85)';
    ctx.lineWidth = 6.8;
    ctx.stroke();
    ctx.strokeStyle = isDestop
      ? 'rgba(52, 211, 153, 0.95)'
      : isJet
        ? 'rgba(56, 189, 248, 0.95)'
        : 'rgba(203, 213, 225, 0.9)';
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.restore();

    // 2. Flexible hose or braided steel cable along snake.nodes
    if (nodes.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const traceSmoothSnake = () => {
        ctx.beginPath();
        ctx.moveTo(nodes[0].x, nodes[0].y);
        if (nodes.length === 2) {
          ctx.lineTo(nodes[1].x, nodes[1].y);
        } else {
          for (let i = 1; i < nodes.length - 1; i++) {
            const mx = (nodes[i].x + nodes[i + 1].x) * 0.5;
            const my = (nodes[i].y + nodes[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, mx, my);
          }
          const last = nodes[nodes.length - 1];
          ctx.lineTo(last.x, last.y);
        }
      };

      if (isDestop) {
        // Emerald-trimmed ribbed garden hose
        traceSmoothSnake();
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 9.2;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 5.6;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = 'rgba(190, 242, 100, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        this._drawCableTicks(ctx, nodes, '#047857', 5.2, 2.5, 0.2);
      } else if (isJet) {
        // Royal-cyan high-pressure hose
        traceSmoothSnake();
        ctx.strokeStyle = '#082f49';
        ctx.lineWidth = 9.2;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 5.6;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        this._drawCableTicks(ctx, nodes, '#0369a1', 6.0, 2.5, 0.15);
      } else {
        // Dark steel braided mechanical snake
        traceSmoothSnake();
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 8.5;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 5;
        ctx.stroke();

        traceSmoothSnake();
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        this._drawCableTicks(ctx, nodes, '#475569', 5.5, 2.4, 0.9);
      }

      ctx.restore();
    }

    // Determine nozzle orientation angle
    let angle = snake.headAngle;
    if (typeof angle !== 'number' || Number.isNaN(angle)) {
      const hx = snake.headingX ?? 0;
      const hy = snake.headingY ?? 1;
      angle = hx === 0 && hy === 0 ? Math.PI * 0.5 : Math.atan2(hy, hx);
    }

    const aimX = typeof snake.aimX === 'number' ? snake.aimX : pointer?.x ?? headX + Math.cos(angle) * 32;
    const aimY = typeof snake.aimY === 'number' ? snake.aimY : pointer?.y ?? headY + Math.sin(angle) * 32;
    const aimAngle =
      Math.hypot(aimX - headX, aimY - headY) > 2 ? Math.atan2(aimY - headY, aimX - headX) : angle;

    const spraying = Boolean(
      snake.isSpraying ||
        (sprayActiveState && isSprayTool && (isJet || destopLeft === undefined || destopLeft > 0))
    );

    // 3. Directional aim cone guide for Destop & Jet HP + subtle pointer aim guide
    if (phase === 'dig' && isSprayTool) {
      ctx.save();
      ctx.translate(headX, headY);
      ctx.rotate(aimAngle);
      const coneLen = isJet ? 52 : 42;
      const coneHalf = isJet ? 13 : 16;
      const coneGrad = ctx.createLinearGradient(8, 0, 8 + coneLen, 0);
      if (isDestop) {
        coneGrad.addColorStop(0, spraying ? 'rgba(163, 230, 53, 0.42)' : 'rgba(52, 211, 153, 0.22)');
        coneGrad.addColorStop(1, 'rgba(52, 211, 153, 0)');
      } else {
        coneGrad.addColorStop(0, spraying ? 'rgba(125, 211, 252, 0.45)' : 'rgba(56, 189, 248, 0.22)');
        coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      }
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(8, -2);
      ctx.lineTo(8 + coneLen, -coneHalf);
      ctx.lineTo(8 + coneLen, coneHalf);
      ctx.lineTo(8, 2);
      ctx.closePath();
      ctx.fill();

      // Subtle dashed cone edge guides
      ctx.strokeStyle = isDestop ? 'rgba(163, 230, 53, 0.45)' : 'rgba(125, 211, 252, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(10, -2.5);
      ctx.lineTo(8 + coneLen * 0.85, -coneHalf * 0.85);
      ctx.moveTo(10, 2.5);
      ctx.lineTo(8 + coneLen * 0.85, coneHalf * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    if (phase === 'dig' && pointer && pointer.inside) {
      const aimR = tool ? Math.min(20, Math.max(10, (tool.radius || 16) * 0.72)) : 14;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -time * 24;
      ctx.beginPath();
      ctx.moveTo(headX, headY);
      ctx.lineTo(pointer.x, pointer.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, aimR, 0, Math.PI * 2);
      ctx.strokeStyle = spraying
        ? isDestop
          ? 'rgba(163, 230, 53, 0.85)'
          : 'rgba(56, 189, 248, 0.85)'
        : pointer.down
          ? 'rgba(250, 204, 21, 0.72)'
          : 'rgba(255, 255, 255, 0.35)';
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = pointer.down ? 'rgba(250, 204, 21, 0.85)' : 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Oriented Tool Head / Spray Nozzle
    const vib = snake.vibration || 0;
    const jx = vib > 0.1 ? Math.sin(time * 92) * Math.min(2.6, vib * 1.8) : 0;
    const jy = vib > 0.1 ? Math.cos(time * 107) * Math.min(2.6, vib * 1.8) : 0;
    const working = Boolean(snake.isWorking || spraying || (pointer?.down && !snake.isRetracting));

    this._drawOrientedToolHead(
      ctx,
      headX + jx,
      headY + jy,
      isSprayTool ? aimAngle : angle,
      toolId,
      working,
      spraying,
      Boolean(snake.resisted),
      time
    );
  }

  _drawCableTicks(ctx, nodes, strokeStyle, tickSpacing, perpHalf, slantFactor) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1.5;
    let distAccum = 0;
    ctx.beginPath();
    for (let i = 1; i < nodes.length; i++) {
      const ax = nodes[i - 1].x;
      const ay = nodes[i - 1].y;
      const bx = nodes[i].x;
      const by = nodes[i].y;
      const segLen = Math.hypot(bx - ax, by - ay);
      if (segLen < 0.001) continue;
      const ux = (bx - ax) / segLen;
      const uy = (by - ay) / segLen;
      const px = -uy * perpHalf + ux * slantFactor;
      const py = ux * perpHalf + uy * slantFactor;

      let pos = tickSpacing - distAccum;
      while (pos <= segLen) {
        const tx = ax + ux * pos;
        const ty = ay + uy * pos;
        ctx.moveTo(tx - px, ty - py);
        ctx.lineTo(tx + px, ty + py);
        pos += tickSpacing;
      }
      distAccum = (distAccum + segLen) % tickSpacing;
    }
    ctx.stroke();
  }

  _drawOrientedToolHead(ctx, x, y, angle, id, working, spraying, resisted, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Hose/cable coupling ferrule behind tool head
    ctx.fillStyle = id === 'destop' ? '#047857' : id === 'jet' ? '#0369a1' : '#64748b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, -7, -4.5, 8, 9, 2.5);
    ctx.fill();
    ctx.stroke();

    if (id === 'brush_s' || id === 'brush_l') {
      const big = id === 'brush_l';
      const len = big ? 21 : 15;
      const halfW = big ? 11.5 : 7;
      const spinPhase = working ? time * 28 : time * 3;

      ctx.fillStyle = big ? '#fef3c7' : '#f8fafc';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.8;
      drawRoundedRect(ctx, 0, -halfW, len, halfW * 2, 4);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      drawRoundedRect(ctx, 0, -halfW, len, halfW * 2, 4);
      ctx.clip();
      ctx.strokeStyle = big ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.6;
      const offset = ((spinPhase % 1) + 1) % 1;
      for (let row = -1; row <= 3; row++) {
        const ry = -halfW + (row + offset) * (halfW * 0.65);
        ctx.beginPath();
        ctx.moveTo(1, ry);
        ctx.lineTo(len - 1, ry);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len + 1, 0);
      ctx.stroke();

      ctx.fillStyle = big ? '#ef4444' : '#3b82f6';
      ctx.beginPath();
      ctx.arc(len + 1, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (id === 'destop') {
      // Active emerald-lime spray halo & glowing tip when spraying
      if (spraying) {
        const pulse = 0.85 + Math.sin(time * 28) * 0.18;
        const halo = ctx.createRadialGradient(19, 0, 1, 19, 0, 17 * pulse);
        halo.addColorStop(0, 'rgba(236, 252, 203, 0.95)');
        halo.addColorStop(0.45, 'rgba(163, 230, 53, 0.65)');
        halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(19, 0, 17 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Realistic angled emerald/brass Destop chemical spray nozzle
      const bodyGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
      bodyGrad.addColorStop(0, '#6ee7b7');
      bodyGrad.addColorStop(0.45, '#10b981');
      bodyGrad.addColorStop(1, '#065f46');

      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(13, -4.5);
      ctx.lineTo(18, -2.5);
      ctx.lineTo(18, 2.5);
      ctx.lineTo(13, 4.5);
      ctx.lineTo(0, 6.5);
      ctx.closePath();
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // Translucent lime reagent sight-glass band
      ctx.fillStyle = spraying ? '#bef264' : '#a3e635';
      ctx.fillRect(3.5, -3.2, 6.5, 6.4);
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 1;
      ctx.strokeRect(3.5, -3.2, 6.5, 6.4);

      // Glowing nozzle orifice tip
      ctx.fillStyle = spraying ? '#ecfccb' : '#34d399';
      ctx.beginPath();
      ctx.arc(18.5, 0, spraying ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'drill') {
      const coneLen = 23;
      const baseHalf = 8.5;

      const steelGrad = ctx.createLinearGradient(0, -baseHalf, 0, baseHalf);
      steelGrad.addColorStop(0, '#f8fafc');
      steelGrad.addColorStop(0.5, '#94a3b8');
      steelGrad.addColorStop(1, '#334155');

      ctx.beginPath();
      ctx.moveTo(0, -baseHalf);
      ctx.lineTo(coneLen, 0);
      ctx.lineTo(0, baseHalf);
      ctx.closePath();
      ctx.fillStyle = steelGrad;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, -baseHalf);
      ctx.lineTo(coneLen, 0);
      ctx.lineTo(0, baseHalf);
      ctx.closePath();
      ctx.clip();
      const scroll = (time * (working || resisted ? 42 : 8)) % 7;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.2;
      for (let sx = -6 + scroll; sx < coneLen; sx += 7) {
        ctx.beginPath();
        ctx.moveTo(sx, -baseHalf);
        ctx.lineTo(sx + 5, baseHalf);
        ctx.stroke();
      }
      ctx.restore();

      if (working || resisted) {
        for (let s = 0; s < 5; s++) {
          const ang = Math.sin(time * 24 + s * 1.9) * 1.35 + Math.PI;
          const dist = 5 + ((time * 55 + s * 7) % 12);
          ctx.strokeStyle = s % 2 === 0 ? '#fef08a' : '#f97316';
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(coneLen, 0);
          ctx.lineTo(coneLen + Math.cos(ang) * dist, Math.sin(ang) * dist);
          ctx.stroke();
        }
      }
    } else if (id === 'jet') {
      // Active royal-cyan spray halo & high-pressure jet stream when spraying
      if (spraying) {
        const pulse = 0.85 + Math.sin(time * 34) * 0.16;
        const halo = ctx.createRadialGradient(17, 0, 1, 17, 0, 16 * pulse);
        halo.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        halo.addColorStop(0.4, 'rgba(56, 189, 248, 0.72)');
        halo.addColorStop(1, 'rgba(2, 132, 199, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(17, 0, 16 * pulse, 0, Math.PI * 2);
        ctx.fill();

        const sprayLen = 38 + Math.sin(time * 38) * 5;
        const sprayGrad = ctx.createLinearGradient(16, 0, 16 + sprayLen, 0);
        sprayGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        sprayGrad.addColorStop(0.35, 'rgba(56, 189, 248, 0.75)');
        sprayGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = sprayGrad;
        ctx.beginPath();
        ctx.moveTo(16, -2.5);
        ctx.lineTo(16 + sprayLen, -12);
        ctx.lineTo(16 + sprayLen, 12);
        ctx.lineTo(16, 2.5);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(16 + sprayLen * 0.72, 0);
        ctx.stroke();
      }

      // Machined royal-cyan & brass hydro-jet nozzle
      const bodyGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
      bodyGrad.addColorStop(0, '#7dd3fc');
      bodyGrad.addColorStop(0.5, '#0284c7');
      bodyGrad.addColorStop(1, '#0c4a6e');
      drawRoundedRect(ctx, 0, -6, 12, 12, 3);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // Brass high-pressure nozzle tip
      ctx.beginPath();
      ctx.moveTo(11, -4.5);
      ctx.lineTo(17, -2.3);
      ctx.lineTo(17, 2.3);
      ctx.lineTo(11, 4.5);
      ctx.closePath();
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = spraying ? '#ffffff' : '#bae6fd';
      ctx.beginPath();
      ctx.arc(17.5, 0, spraying ? 2.8 : 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawPopups(ctx, popups) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    for (let i = 0; i < popups.length; i++) {
      const p = popups[i];
      const alpha = clamp(p.life / (p.maxLife || 1), 0, 1);
      const sc = p.scale || 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.scale(sc, sc);
      ctx.font = '800 17px "Fredoka", "Nunito", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color || '#1e293b';
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}
