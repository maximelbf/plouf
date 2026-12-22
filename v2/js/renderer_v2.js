import { WORLD_W, WORLD_H, MAT_INFO, TOOLS } from './levels_v2.js';

const TOILET_CX = 172;
const SNAKE_ANCHOR_X = 172;
const SNAKE_ANCHOR_Y = 118;
const REEL_X = 228;
const REEL_Y = 148;
const HANDLE_X = 114;
const HANDLE_Y = 112;
const FLOOR_Y = 165;

const PEBBLES = Array.from({ length: 42 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 4.56) * 23421.631;
  const s3 = Math.sin(i * 39.425 + 7.89) * 19283.412;
  const rx = s1 - Math.floor(s1);
  const ry = s2 - Math.floor(s2);
  const rs = s3 - Math.floor(s3);
  return {
    x: 18 + rx * (WORLD_W - 36),
    y: FLOOR_Y + 18 + ry * (WORLD_H - FLOOR_Y - 34),
    rw: 4 + rs * 9,
    rh: 2.5 + rs * 4.5,
    rot: rs * Math.PI,
    shade: i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,12,20,0.22)',
  };
});

const ROOTS = Array.from({ length: 14 }, (_, i) => {
  const x = 35 + i * 56 + ((i * 19) % 23);
  return {
    x,
    len: 16 + ((i * 13) % 22),
    bend: (i % 2 === 0 ? 1 : -1) * (5 + (i % 4) * 2),
  };
});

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
    return { points: poly.map(normalizePoint), radius: defaultRadius, deadEnd: false };
  }
  const rawPts = poly.points || poly.pts || poly.path || [];
  return {
    points: rawPts.map(normalizePoint),
    radius: poly.radius ?? poly.r ?? defaultRadius,
    deadEnd: poly.deadEnd || false,
  };
}

function normalizeExit(exit) {
  if (!exit) return { x: WORLD_W - 44, y: WORLD_H - 64, radius: 26 };
  if (Array.isArray(exit)) return { x: exit[0], y: exit[1], radius: 26 };
  return {
    x: exit.x ?? WORLD_W - 44,
    y: exit.y ?? WORLD_H - 64,
    radius: exit.radius ?? exit.r ?? 26,
  };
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
 * Cutaway cartoon renderer for PLOUF ! v2 — Forage Dirigé.
 * Renders the bathroom, underground cutaway, branching sewer pipes,
 * cable drum reel, flexible braided plumber's snake, and GPU-filtered FLIP water.
 */
export class AdventureRendererV2 {
  /**
   * @param {HTMLCanvasElement} canvas
   */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.dpr = 1;

    // Offscreen half-res canvas for 100%-GPU SVG #liquid-goo FLIP water compositing
    this.rawCanvas = document.createElement('canvas');
    this.rawCanvas.width = 400;
    this.rawCanvas.height = 280;
    this.rawCtx = this.rawCanvas.getContext('2d');

    this._colorBuckets = new Map();
    this._reelAngle = 0;
    this._reelTargetAngle = 0;
    this._prevSnakeLen = null;

    this.resize();
  }

  /**
   * Recomputes responsive fit for 800x560 world inside parent container (HiDPI capped at 2).
   */
  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : { width: WORLD_W, height: WORLD_H };
    const cssW = Math.max(320, Math.floor(rect.width || WORLD_W));
    const cssH = Math.max(240, Math.floor(rect.height || WORLD_H));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    this.scale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
    this.offsetX = (cssW - WORLD_W * this.scale) * 0.5;
    this.offsetY = (cssH - WORLD_H * this.scale) * 0.5;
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
    ctx.fillStyle = '#1b1726';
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
    ctx.rect(0, 0, WORLD_W, WORLD_H);
    ctx.clip();

    // 2. Pastel Bathroom (y = 0..165)
    this._drawBathroom(ctx, time);

    // 3. Underground Soil (y = 165..560)
    this._drawUnderground(ctx, time);

    // 4. Branching Cutaway Sewer Pipe Network & Sortie des Égouts
    if (level) {
      this._drawPipes(ctx, level, fluid, time);
    }

    // 5. Pipe-Conforming Diggable Clogs
    if (terrain && typeof terrain.renderToCanvas === 'function') {
      terrain.renderToCanvas();
      if (terrain.canvas) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(terrain.canvas, 0, 0, WORLD_W, WORLD_H);
        ctx.restore();
      }
    }

    // 6. Mascot (278, 165) & Hand-Cranked Cable Drum Reel (228, 148)
    this._drawCableReel(ctx, REEL_X, REEL_Y, this._reelAngle, phase, snake);
    this._drawMascot(ctx, 278, FLOOR_Y, mascotState, level, time);

    // 7. Cutaway Toilet Back & Interactive Glowing Chrome Flush Handle (114, 112)
    this._drawToiletBack(ctx, phase, pointer, flushActive, handlePull, time);

    // 8. Phase 2 Falling Poop
    if (phase2Poop) {
      this._drawPhase2Poop(ctx, phase2Poop, time);
    }

    // 9. GPU-Filtered #liquid-goo FLIP Water
    if (fluid) {
      this._drawFlipLiquid(ctx, fluid);
    }

    // 10. Destop Acid Drops & Dug-out Crumbs
    if (terrain) {
      this._drawChemicalsAndCrumbs(ctx, terrain, time);
    }

    // 11. Front Toilet Rim Cutaway Outline
    this._drawToiletFrontRim(ctx);

    // 12. Flexible Braided Steel Plumber's Snake & Oriented Tool Head
    if ((phase === 'dig' || phase === 'victory') && snake) {
      this._drawSnakeAndHead(ctx, snake, activeTool, pointer, phase, time);
    }

    // 13. Floating Comic Popups
    if (popups && popups.length > 0) {
      this._drawPopups(ctx, popups);
    }

    ctx.restore();
  }

  _drawBathroom(ctx, time) {
    // Pastel mint tiled wall
    const wallGrad = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    wallGrad.addColorStop(0, '#dffaf1');
    wallGrad.addColorStop(1, '#c8f0e4');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, WORLD_W, FLOOR_Y);

    // Subtle tile grid
    ctx.strokeStyle = 'rgba(130, 196, 178, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FLOOR_Y - 12);
    }
    for (let y = 0; y < FLOOR_Y - 12; y += 32) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
    }
    ctx.stroke();

    // Bathroom window on right side
    ctx.save();
    drawRoundedRect(ctx, 648, 22, 108, 76, 10);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(702, 24);
    ctx.lineTo(702, 96);
    ctx.moveTo(650, 60);
    ctx.lineTo(754, 60);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // Framed rubber-ducky picture
    const fx = 430;
    const fy = 22;
    const fw = 84;
    const fh = 64;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    drawRoundedRect(ctx, fx + 3, fy + 4, fw, fh, 6);
    ctx.fill();
    drawRoundedRect(ctx, fx, fy, fw, fh, 6);
    ctx.fillStyle = '#b4743e';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#6f421d';
    ctx.stroke();
    drawRoundedRect(ctx, fx + 7, fy + 7, fw - 14, fh - 14, 3);
    ctx.fillStyle = '#bae6fd';
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(fx + 7, fy + 40, fw - 14, 17);
    const duckY = fy + 36 + Math.sin(time * 2.5) * 1.2;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(fx + 42, duckY + 2, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(fx + 49, duckY - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(fx + 54, duckY - 6);
    ctx.lineTo(fx + 61, duckY - 4);
    ctx.lineTo(fx + 54, duckY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(fx + 51, duckY - 6.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Toilet paper dispenser on left wall
    ctx.save();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(36, 94, 24, 5);
    drawRoundedRect(ctx, 38, 96, 20, 22, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(40, 112, 16, 12);
    ctx.restore();

    // Baseboard
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, FLOOR_Y - 14, WORLD_W, 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, FLOOR_Y - 14, WORLD_W, 2);

    // Warm wooden floor line at y = 165
    const woodGrad = ctx.createLinearGradient(0, FLOOR_Y - 6, 0, FLOOR_Y + 4);
    woodGrad.addColorStop(0, '#e3ae74');
    woodGrad.addColorStop(0.5, '#c98849');
    woodGrad.addColorStop(1, '#8c5828');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(0, FLOOR_Y - 6, WORLD_W, 10);

    ctx.strokeStyle = 'rgba(92, 52, 20, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 48; x < WORLD_W; x += 92) {
      ctx.moveTo(x, FLOOR_Y - 6);
      ctx.lineTo(x - 6, FLOOR_Y + 3);
    }
    ctx.stroke();

    ctx.fillStyle = '#2d1c12';
    ctx.fillRect(0, FLOOR_Y + 3, WORLD_W, 2);
  }

  _drawUnderground(ctx, time) {
    const soilGrad = ctx.createLinearGradient(0, FLOOR_Y + 4, 0, WORLD_H);
    soilGrad.addColorStop(0, '#734a2e');
    soilGrad.addColorStop(0.18, '#613c26');
    soilGrad.addColorStop(0.52, '#4a2f2a');
    soilGrad.addColorStop(0.82, '#35262e');
    soilGrad.addColorStop(1, '#231c29');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, FLOOR_Y + 4, WORLD_W, WORLD_H - FLOOR_Y - 4);

    // Stratum bands
    ctx.fillStyle = 'rgba(30, 20, 32, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 310);
    for (let x = 0; x <= WORLD_W; x += 80) {
      ctx.lineTo(x, 310 + Math.sin(x * 0.015) * 14);
    }
    ctx.lineTo(WORLD_W, WORLD_H);
    ctx.lineTo(0, WORLD_H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(18, 14, 26, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 440);
    for (let x = 0; x <= WORLD_W; x += 80) {
      ctx.lineTo(x, 440 + Math.cos(x * 0.018) * 12);
    }
    ctx.lineTo(WORLD_W, WORLD_H);
    ctx.lineTo(0, WORLD_H);
    ctx.closePath();
    ctx.fill();

    // Roots below floor
    ctx.strokeStyle = '#8b5e3c';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const r of ROOTS) {
      ctx.beginPath();
      ctx.moveTo(r.x, FLOOR_Y + 5);
      ctx.quadraticCurveTo(r.x + r.bend, FLOOR_Y + 5 + r.len * 0.55, r.x + r.bend * 0.4, FLOOR_Y + 5 + r.len);
      ctx.stroke();
    }

    // Pebbles
    for (const p of PEBBLES) {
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
    const wy = 478;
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

    // Pass 1: Outer dark border + thick PVC outer casing (radius + 7)
    for (const poly of polylines) {
      if (poly.points.length < 2) continue;
      this._tracePolyline(ctx, poly.points);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = (poly.radius + 9.5) * 2;
      ctx.stroke();

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = (poly.radius + 7) * 2;
      ctx.stroke();
    }

    // Pass 2: Recessed hollow inner dark pipe (radius) & subtle inner highlight
    for (const poly of polylines) {
      if (poly.points.length < 2) continue;
      this._tracePolyline(ctx, poly.points);
      ctx.strokeStyle = '#182130';
      ctx.lineWidth = poly.radius * 2;
      ctx.stroke();

      ctx.strokeStyle = '#233045';
      ctx.lineWidth = poly.radius * 1.48;
      ctx.stroke();

      ctx.save();
      ctx.translate(0, -poly.radius * 0.4);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = Math.max(3, poly.radius * 0.28);
      ctx.stroke();
      ctx.restore();
    }

    // Pass 3: Flange joint rings & dead-end brass caps
    for (const poly of polylines) {
      const pts = poly.points;
      if (pts.length < 2) continue;

      for (let i = 1; i < pts.length - 1; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const next = pts[i + 1];
        const dx1 = curr.x - prev.x;
        const dy1 = curr.y - prev.y;
        const dx2 = next.x - curr.x;
        const dy2 = next.y - curr.y;
        const l1 = Math.hypot(dx1, dy1) || 1;
        const l2 = Math.hypot(dx2, dy2) || 1;
        const angle = Math.atan2(dy1 / l1 + dy2 / l2, dx1 / l1 + dx2 / l2);
        this._drawFlangeRing(ctx, curr.x, curr.y, angle, poly.radius + 9);
      }

      // Entry collar below toilet throat
      const p0 = pts[0];
      const p1 = pts[1];
      if (Math.abs(p0.x - TOILET_CX) < 16 && p0.y <= FLOOR_Y + 12) {
        const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        this._drawFlangeRing(ctx, p0.x, FLOOR_Y + 8, ang, poly.radius + 8.5);
      }

      // Dead-end brass cap on branch pipes
      if (poly.deadEnd) {
        const prevPt = pts[pts.length - 2];
        const endPt = pts[pts.length - 1];
        const capPt = typeof poly.deadEnd === 'object' && poly.deadEnd.x !== undefined ? poly.deadEnd : endPt;
        const capAng = Math.atan2(endPt.y - prevPt.y, endPt.x - prevPt.x);
        this._drawDeadEndCap(ctx, capPt.x, capPt.y, capAng, poly.radius);
      }
    }
    ctx.restore();

    // Sortie des Égouts exit grate
    const exit = normalizeExit(level.exit);
    const progress = clamp(fluid && typeof fluid.getExitProgress === 'function' ? fluid.getExitProgress() : 0, 0, 1);

    ctx.save();
    ctx.translate(exit.x, exit.y);

    ctx.beginPath();
    ctx.arc(0, 0, exit.radius + 8, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#64748b';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, exit.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#090f19';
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
    ctx.arc(0, 0, exit.radius + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 5;
    ctx.stroke();

    if (progress > 0) {
      const pulse = progress >= 1 ? 1 + Math.sin(time * 8) * 0.08 : 1;
      ctx.beginPath();
      ctx.arc(0, 0, (exit.radius + 4) * pulse, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
      ctx.strokeStyle = progress >= 1 ? '#4ade80' : '#38bdf8';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.font = 'bold 10px "Fredoka", "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelY = -exit.radius - 16;
    drawRoundedRect(ctx, -30, labelY - 8, 60, 16, 7);
    ctx.fillStyle = progress >= 1 ? '#16a34a' : '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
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

    // Domed brass plug sealing the pipe mouth
    const brassGrad = ctx.createLinearGradient(0, -r, 0, r);
    brassGrad.addColorStop(0, '#fcd34d');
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

    // Flange rivets
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(-2, -r + 3, 2, 0, Math.PI * 2);
    ctx.arc(-2, 0, 2, 0, Math.PI * 2);
    ctx.arc(-2, r - 3, 2, 0, Math.PI * 2);
    ctx.fill();

    // Subtle "X" closed mark on cap face
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, -5);
    ctx.lineTo(14, 5);
    ctx.moveTo(14, -5);
    ctx.lineTo(6, 5);
    ctx.stroke();

    ctx.restore();
  }

  _drawCableReel(ctx, cx, cy, crankAngle, phase, snake) {
    ctx.save();
    ctx.translate(cx, cy);

    // Shadow on floor (floor is at y=165 => local y=+17)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 17, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // A-frame metal stand legs down to local y=17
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

    // Inner recessed spool with coiled steel cable rings
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();

    const wraps = snake && snake.nodes ? Math.max(2, 5 - Math.floor(snake.nodes.length / 22)) : 5;
    ctx.strokeStyle = '#cbd5e1';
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

    // Center axle cap
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Red crank grip knob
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
    ctx.save();

    // Tank (x: 74..122, y: 60..136)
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

    // Cutaway porcelain bowl interior: [132..212] at y=96 tapering to [154..190] at y=166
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

    // Inner drain throat shadow guiding into (172, 166)
    ctx.fillStyle = '#94b3d4';
    ctx.beginPath();
    ctx.moveTo(155, 146);
    ctx.lineTo(154, 166);
    ctx.lineTo(190, 166);
    ctx.lineTo(189, 146);
    ctx.closePath();
    ctx.fill();

    // Interactive chrome flush handle at (114, 112)
    const hoverDist = pointer ? Math.hypot(pointer.x - HANDLE_X, pointer.y - HANDLE_Y) : 999;
    const isHovered = hoverDist <= 20;
    const shouldGlow = phase === 'clog' || isHovered;

    if (shouldGlow) {
      const pulse = 0.55 + Math.sin(time * 7) * 0.35;
      ctx.beginPath();
      ctx.arc(HANDLE_X, HANDLE_Y, 17, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(250, 204, 21, ${0.32 * pulse})`;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.85 * pulse})`;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(HANDLE_X, HANDLE_Y);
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
    ctx.save();

    // Outer cutaway bowl walls: [132..212] at y=96 tapering to [154..190] at y=166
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
    const x = poop.x ?? TOILET_CX;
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
    const count = fluid.numParticles || 0;
    const rawCtx = this.rawCtx;
    rawCtx.clearRect(0, 0, 400, 280);
    if (count <= 0 || !fluid.particlePos) return;

    const pos = fluid.particlePos;
    const col = fluid.particleColor;
    const r = (fluid.particleRadius || 4) * 0.5 * 1.48;

    for (const arr of this._colorBuckets.values()) {
      arr.length = 0;
    }

    for (let i = 0; i < count; i++) {
      const px = pos[i * 2] * 0.5;
      const py = pos[i * 2 + 1] * 0.5;
      let colorKey = 'rgb(30,175,255)';

      if (col) {
        if (typeof col[i] === 'string') {
          colorKey = col[i];
        } else {
          let cr = col[i * 3] ?? 0.15;
          let cg = col[i * 3 + 1] ?? 0.72;
          let cb = col[i * 3 + 2] ?? 1.0;
          if (cr <= 1 && cg <= 1 && cb <= 1) {
            cr = Math.round(cr * 255);
            cg = Math.round(cg * 255);
            cb = Math.round(cb * 255);
          } else {
            cr = Math.round(cr);
            cg = Math.round(cg);
            cb = Math.round(cb);
          }
          cr = (cr >> 3) << 3;
          cg = (cg >> 3) << 3;
          cb = (cb >> 3) << 3;
          colorKey = `rgb(${cr},${cg},${cb})`;
        }
      }

      let bucket = this._colorBuckets.get(colorKey);
      if (!bucket) {
        bucket = [];
        this._colorBuckets.set(colorKey, bucket);
      }
      bucket.push(px, py);
    }

    for (const [colorKey, coords] of this._colorBuckets.entries()) {
      if (coords.length === 0) continue;
      rawCtx.fillStyle = colorKey;
      rawCtx.beginPath();
      for (let j = 0; j < coords.length; j += 2) {
        const px = coords[j];
        const py = coords[j + 1];
        rawCtx.moveTo(px + r, py);
        rawCtx.arc(px, py, r, 0, Math.PI * 2);
      }
      rawCtx.fill();
    }

    // 100%-GPU SVG filter compositing onto main canvas
    ctx.save();
    ctx.filter = 'url(#liquid-goo)';
    ctx.globalAlpha = 0.92;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.rawCanvas, 0, 0, WORLD_W, WORLD_H);
    ctx.restore();
  }

  _drawChemicalsAndCrumbs(ctx, terrain, time) {
    const crumbs = terrain.crumbs;
    if (crumbs && crumbs.length > 0) {
      ctx.save();
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        const cx = c.x ?? c.wx ?? 0;
        const cy = c.y ?? c.wy ?? 0;
        const cr = c.r ?? c.size ?? 2.6;
        ctx.globalAlpha = clamp(c.alpha ?? c.life ?? 1, 0, 1);
        ctx.fillStyle = c.color || '#854d0e';
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const drops = terrain.destopDrops;
    if (drops && drops.length > 0) {
      ctx.save();
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        const dx = d.x ?? d.wx ?? 0;
        const dy = d.y ?? d.wy ?? 0;
        const dr = d.r ?? 3.6;
        const pulse = 0.85 + Math.sin(time * 18 + i) * 0.25;

        ctx.fillStyle = 'rgba(192, 38, 211, 0.38)';
        ctx.beginPath();
        ctx.arc(dx, dy, dr * 2.1 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = i % 2 === 0 ? '#a3e635' : '#d946ef';
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ecfccb';
        ctx.beginPath();
        ctx.arc(dx - 1, dy - 1.2, dr * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawSnakeAndHead(ctx, snake, activeTool, pointer, phase, time) {
    const rawNodes = snake.nodes || [];
    const nodes = rawNodes.map(normalizePoint);
    const headRaw = typeof snake.getHead === 'function' ? snake.getHead() : nodes[nodes.length - 1];
    const head = headRaw ? normalizePoint(headRaw) : { x: SNAKE_ANCHOR_X, y: SNAKE_ANCHOR_Y };

    // 1. Subtle steel feeder arc from drum reel (228, 148) into toilet top (172, 118)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(REEL_X - 2, REEL_Y - 10);
    ctx.bezierCurveTo(222, 92, 186, 80, SNAKE_ANCHOR_X, SNAKE_ANCHOR_Y);
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.82)';
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.88)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    // 2. Flexible braided steel cable along snake.nodes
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

      // Thick dark outline
      traceSmoothSnake();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 8.5;
      ctx.stroke();

      // Metallic steel core
      traceSmoothSnake();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Subtle central specular sheen
      traceSmoothSnake();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Spaced spiral coil ticks along the braided steel core
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      const tickSpacing = 5.5;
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
        // Slanted perpendicular for spiral braid look
        const px = -uy * 2.4 + ux * 0.9;
        const py = ux * 2.4 + uy * 0.9;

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
      ctx.restore();
    }

    // 3. Subtle dashed aim guide line & faint target ring when digging
    if (phase === 'dig' && pointer && pointer.inside) {
      const tool = getToolById(activeTool);
      const aimR = tool ? Math.min(20, Math.max(10, (tool.radius || 16) * 0.72)) : 14;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -time * 24;
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.lineTo(pointer.x, pointer.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, aimR, 0, Math.PI * 2);
      ctx.strokeStyle = pointer.down ? 'rgba(250, 204, 21, 0.72)' : 'rgba(255, 255, 255, 0.36)';
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = pointer.down ? 'rgba(250, 204, 21, 0.85)' : 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Oriented Tool Head at snake.getHead()
    const hx = snake.headingX ?? 0;
    const hy = snake.headingY ?? 1;
    const angle = hx === 0 && hy === 0 ? Math.PI * 0.5 : Math.atan2(hy, hx);
    const vib = snake.vibration || 0;
    const jx = vib > 0.1 ? Math.sin(time * 92) * Math.min(2.6, vib * 1.8) : 0;
    const jy = vib > 0.1 ? Math.cos(time * 107) * Math.min(2.6, vib * 1.8) : 0;

    this._drawOrientedToolHead(
      ctx,
      head.x + jx,
      head.y + jy,
      angle,
      activeTool,
      Boolean(snake.isWorking),
      Boolean(snake.resisted),
      time
    );
  }

  _drawOrientedToolHead(ctx, x, y, angle, activeTool, working, resisted, time) {
    const tool = getToolById(activeTool);
    const id = tool?.id || (typeof activeTool === 'string' ? activeTool : 'brush_s');

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Cable coupling ferrule behind tool head
    ctx.fillStyle = '#64748b';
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

      // Bristled cylinder silhouette
      ctx.fillStyle = big ? '#fef3c7' : '#f8fafc';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.8;
      drawRoundedRect(ctx, 0, -halfW, len, halfW * 2, 4);
      ctx.fill();
      ctx.stroke();

      // Animated spinning bristle rows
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

      // Twisted steel core wire + tip cap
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
      // Sleek purple chemical nozzle
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(14, -4);
      ctx.lineTo(19, -2);
      ctx.lineTo(19, 2);
      ctx.lineTo(14, 4);
      ctx.lineTo(0, 6.5);
      ctx.closePath();
      ctx.fillStyle = '#9333ea';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // Neon indicator band
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(4, -3.5, 6, 7);

      // Dripping neon green acid drop at tip
      const dripOffset = (time * (working ? 28 : 12)) % 8;
      const dropR = working ? 3.2 : 2.4;
      ctx.fillStyle = 'rgba(163, 230, 53, 0.35)';
      ctx.beginPath();
      ctx.arc(21 + dripOffset * 0.5, dripOffset * 0.35, dropR * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.arc(21 + dripOffset * 0.5, dripOffset * 0.35, dropR, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'drill') {
      // Metallic spiral auger cone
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

      // Animated spiral flutes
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

      // Bright orange/yellow sparks when working or resisted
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
      // White/cyan high-pressure spray cone when working
      if (working) {
        const sprayLen = 36 + Math.sin(time * 38) * 5;
        const sprayGrad = ctx.createLinearGradient(15, 0, 15 + sprayLen, 0);
        sprayGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        sprayGrad.addColorStop(0.35, 'rgba(56, 189, 248, 0.72)');
        sprayGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = sprayGrad;
        ctx.beginPath();
        ctx.moveTo(15, -2.5);
        ctx.lineTo(15 + sprayLen, -13);
        ctx.lineTo(15 + sprayLen, 13);
        ctx.lineTo(15, 2.5);
        ctx.closePath();
        ctx.fill();

        // Inner white core jet streak
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(15 + sprayLen * 0.7, 0);
        ctx.stroke();
      }

      // Machined brass hydro-jet nozzle
      const brassGrad = ctx.createLinearGradient(0, -6.5, 0, 6.5);
      brassGrad.addColorStop(0, '#fde047');
      brassGrad.addColorStop(0.5, '#eab308');
      brassGrad.addColorStop(1, '#a16207');
      drawRoundedRect(ctx, 0, -6, 12, 12, 3);
      ctx.fillStyle = brassGrad;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // Tapered brass tip
      ctx.beginPath();
      ctx.moveTo(11, -4.5);
      ctx.lineTo(16, -2.5);
      ctx.lineTo(16, 2.5);
      ctx.lineTo(11, 4.5);
      ctx.closePath();
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.stroke();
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
