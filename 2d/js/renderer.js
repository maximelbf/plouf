/**
 * Cartoon Cutaway Canvas 2D Renderer
 * Draws the pastel tiled bathroom, interactive wall TP dispenser,
 * cutaway porcelain toilet & siphon, color-blended glossy FLIP liquid,
 * expressive animated poops, soggy toilet paper, plunger, and comic popups.
 */

import {
  WORLD_W,
  WORLD_H,
  FLOOR_Y,
  getToiletStyle,
  getBowlBottomY,
  getRimY,
  getTankRect,
  getLidRect,
  getFlushHandle,
  bowlInnerLeft,
  bowlInnerRight,
  bowlOuterRight,
  bowlOuterLeft,
  drainLeft,
  drainRight,
  clamp,
} from './geometry.js';

export const WALL_TP_DISPENSER = {
  x: 3.56,
  y: 1.98,
  radius: 0.22,
};

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 800;
    this.height = 600;
    this.scale = 180;
    this.offsetX = 0;
    this.offsetY = 0;

    // Color bucket map reused every frame for super fast batched FLIP fluid drawing
    this.buckets = new Map();

    // Offscreen particle pass (640 x 480, 4:3 world) composited through GPU SVG goo filter
    this.rawW = 640;
    this.rawH = 480;
    this.rawCanvas = document.createElement('canvas');
    this.rawCanvas.width = this.rawW;
    this.rawCanvas.height = this.rawH;
    this.rawCtx = this.rawCanvas.getContext('2d');
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(180, rect.width);
    this.height = Math.max(180, rect.height);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.height > this.width) {
      // Portrait mobile: zoom horizontally around the toilet so bowl, handle & wall TP stay generous and tappable
      const visibleW = Math.min(WORLD_W, 3.2);
      this.scale = Math.min(this.width / visibleW, this.height / WORLD_H);
      this.offsetX = this.width * 0.5 - 2.08 * this.scale;
      this.offsetY = (this.height - WORLD_H * this.scale) * 0.5;
    } else {
      // Fit 4.0 x 3.0 world cleanly with slight breathing room
      const sx = this.width / WORLD_W;
      const sy = this.height / WORLD_H;
      this.scale = Math.min(sx, sy);
      this.offsetX = (this.width - WORLD_W * this.scale) * 0.5;
      this.offsetY = (this.height - WORLD_H * this.scale) * 0.5;
    }
  }

  wx(x) {
    return this.offsetX + x * this.scale;
  }

  wy(y) {
    return this.offsetY + (WORLD_H - y) * this.scale;
  }

  ws(len) {
    return len * this.scale;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.offsetX) / this.scale,
      y: WORLD_H - (sy - this.offsetY) / this.scale,
    };
  }

  render(state) {
    const { ctx } = this;
    const { fluid, entities, pointer, flushState, pourJetIntensity, handlePull, time } = state;

    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Cartoon Bathroom Background (tiles, floor, ducky frame, wall TP dispenser)
    this.drawBathroomBackground(ctx, pointer, time);

    // 2. Toilet Back Layer (shadow, tank, lid, bowl back interior, cutaway siphon pipe)
    this.drawToiletBack(ctx, fluid, entities, flushState, handlePull, pointer, time);

    // 3. Glossy Color-Mixed FLIP Water!
    this.drawFlipFluid(ctx, fluid, time);

    // 4. Rim Flush / Pour Water Jets
    const jetIntensity = Math.max(flushState.active ? flushState.jetIntensity : 0, pourJetIntensity || 0);
    if (jetIntensity > 0.05) {
      this.drawRimJets(ctx, jetIntensity, time);
    }

    // 5. Floppy Toilet Paper Strips
    for (const tp of entities.papers) {
      this.drawToiletPaper(ctx, tp);
    }

    // 6. Expressive Cartoon Poops
    for (const p of entities.poops) {
      this.drawPoop(ctx, p, pointer, time);
    }

    // 7. Cutaway Porcelain Front Walls, Rim Collar & Glass Sheen
    this.drawToiletFrontCutaway(ctx, entities, time);

    // 8. Elastic Grab Tether when dragging an object
    if (entities.grabbed && pointer.down) {
      this.drawGrabTether(ctx, entities.grabbed, pointer);
    }

    // 9. Decorative FX Particles (bubbles, sparkles, steam)
    this.drawFx(ctx, entities.fx);

    // 10. Plunger Tool (when active)
    if (entities.plunger.active) {
      this.drawPlunger(ctx, entities.plunger);
    }

    // 11. Floating Comic Popups
    this.drawPopups(ctx, entities.popups);
  }

  drawBathroomBackground(ctx, pointer, time) {
    const floorPy = this.wy(FLOOR_Y);

    // Wall base gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, floorPy);
    wallGrad.addColorStop(0, '#e3f7f6');
    wallGrad.addColorStop(1, '#c7ebe8');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, this.width, floorPy);

    // Subtle cartoon ceramic wall tiles
    const tilePx = this.ws(0.36);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2;
    const startX = (this.offsetX % tilePx) - tilePx;
    for (let x = startX; x < this.width + tilePx; x += tilePx) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, floorPy);
      ctx.stroke();
    }
    for (let y = floorPy; y > -tilePx; y -= tilePx) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    // Cute framed rubber-ducky bathroom picture on upper right wall
    this.drawDuckyPicture(ctx, 3.35, 2.52);

    // Interactive Wall Toilet Paper Roll Dispenser (clicking it drops TP!)
    this.drawWallTpDispenser(ctx, pointer, time);

    // Baseboard molding strip
    const baseH = this.ws(0.08);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, floorPy - baseH, this.width, baseH);
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, floorPy - baseH);
    ctx.lineTo(this.width, floorPy - baseH);
    ctx.stroke();

    // Warm bathroom floor below FLOOR_Y
    const floorGrad = ctx.createLinearGradient(0, floorPy, 0, this.height);
    floorGrad.addColorStop(0, '#f4d5a6');
    floorGrad.addColorStop(1, '#e0b87d');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorPy, this.width, this.height - floorPy);

    // Floor line
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, floorPy);
    ctx.lineTo(this.width, floorPy);
    ctx.stroke();
  }

  drawDuckyPicture(ctx, cx, cy) {
    const w = this.ws(0.46);
    const h = this.ws(0.36);
    const x = this.wx(cx) - w / 2;
    const y = this.wy(cy) - h / 2;

    ctx.save();
    // Drop shadow
    ctx.fillStyle = 'rgba(44, 62, 80, 0.12)';
    this.roundRect(ctx, x + 4, y + 5, w, h, 8);
    ctx.fill();

    // Frame
    ctx.fillStyle = '#ffb703';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Sky inside frame
    ctx.fillStyle = '#a8e6ff';
    ctx.fillRect(x + 7, y + 7, w - 14, h - 14);

    // Mini cute yellow ducky silhouette
    const dx = x + w * 0.5;
    const dy = y + h * 0.58;
    const r = w * 0.14;
    ctx.fillStyle = '#ffd60a';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(dx, dy + r * 0.35, r * 1.3, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(dx + r * 0.6, dy - r * 0.5, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Beak
    ctx.fillStyle = '#fb8500';
    ctx.beginPath();
    ctx.ellipse(dx + r * 1.35, dy - r * 0.45, r * 0.4, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Eye
    ctx.fillStyle = '#2c3e50';
    ctx.beginPath();
    ctx.arc(dx + r * 0.78, dy - r * 0.62, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawWallTpDispenser(ctx, pointer, time) {
    const cx = this.wx(WALL_TP_DISPENSER.x);
    const cy = this.wy(WALL_TP_DISPENSER.y);
    const hovered = Math.hypot(pointer.x - WALL_TP_DISPENSER.x, pointer.y - WALL_TP_DISPENSER.y) < WALL_TP_DISPENSER.radius;
    const r = this.ws(0.125);

    ctx.save();
    if (hovered) {
      ctx.translate(cx, cy);
      ctx.scale(1.07, 1.07);
      ctx.translate(-cx, -cy);
    }

    // Dangling sheet swaying gently
    const sway = Math.sin(time * 2.4) * this.ws(0.015);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.85, cy + r * 0.15);
    ctx.lineTo(cx - r * 0.85 + sway, cy + r * 2.05);
    ctx.lineTo(cx + r * 0.55 + sway, cy + r * 2.05);
    ctx.lineTo(cx + r * 0.55, cy + r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Perforation line
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#b0bec5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.8 + sway * 0.5, cy + r * 1.2);
    ctx.lineTo(cx + r * 0.5 + sway * 0.5, cy + r * 1.2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Roll body
    ctx.fillStyle = hovered ? '#fffef0' : '#f8fbfc';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cardboard tube inner circle
    ctx.fillStyle = '#c9a67d';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chrome bracket
    ctx.fillStyle = '#cfd8dc';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  drawToiletBack(ctx, fluid, entities, flushState, handlePull, pointer, time) {
    const stats = fluid.getWaterStats();
    const style = getToiletStyle();
    const rimY = getRimY();
    const bowlBot = getBowlBottomY();
    const tankRect = getTankRect();
    const lidRect = getLidRect();
    const flushHandle = getFlushHandle();
    const [c0, c1, c2] = style.porcelainColors;
    const outerTopY = rimY - 0.02;
    const wallLeftX = tankRect.right - 0.12;

    // Ground contact shadow beneath pedestal
    ctx.fillStyle = 'rgba(44, 62, 80, 0.16)';
    ctx.beginPath();
    ctx.ellipse(
      this.wx((0.78 + style.pedestalRightFoot) * 0.5),
      this.wy(FLOOR_Y) + 3,
      this.ws((style.pedestalRightFoot - 0.78) * 0.57),
      this.ws(0.06),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // --- 1. Toilet Tank (Left) ---
    const tx = this.wx(tankRect.left);
    const ty = this.wy(tankRect.top);
    const tw = this.ws(tankRect.right - tankRect.left);
    const th = this.ws(tankRect.top - tankRect.bottom);

    ctx.save();
    ctx.fillStyle = c1;
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.5;
    this.roundRect(ctx, tx, ty, tw, th, 14);
    ctx.fill();
    ctx.stroke();

    // Tank porcelain highlight stripe
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    this.roundRect(ctx, tx + 8, ty + 14, tw * 0.22, th - 28, 6);
    ctx.fill();

    // Cute royal gold crown emblem on tank front for Trône XXL!
    if (style.crown) {
      const crX = tx + tw * 0.5;
      const crY = ty + th * 0.56;
      const crW = tw * 0.42;
      const crH = crW * 0.65;
      ctx.save();
      ctx.translate(crX, crY);
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-crW * 0.5, crH * 0.45);
      ctx.lineTo(-crW * 0.55, -crH * 0.32);
      ctx.lineTo(-crW * 0.22, crH * 0.04);
      ctx.lineTo(0, -crH * 0.52);
      ctx.lineTo(crW * 0.22, crH * 0.04);
      ctx.lineTo(crW * 0.55, -crH * 0.32);
      ctx.lineTo(crW * 0.5, crH * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Little royal ruby gem in center
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, crH * 0.16, crW * 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Tank Lid Cap
    const lidPad = this.ws(0.045);
    ctx.fillStyle = c0;
    this.roundRect(ctx, tx - lidPad, ty - this.ws(0.07), tw + lidPad * 2, this.ws(0.10), 10);
    ctx.fill();
    ctx.stroke();

    // Raised Toilet Seat Lid leaning against tank
    const lx = this.wx(lidRect.left);
    const ly = this.wy(lidRect.top);
    const lw = this.ws(lidRect.right - lidRect.left);
    const lh = this.ws(lidRect.top - lidRect.bottom);
    ctx.fillStyle = style.id === 'classic' ? '#e6f2f8' : style.rimColor;
    this.roundRect(ctx, lx, ly, lw, lh, 10);
    ctx.fill();
    ctx.stroke();

    // Interactive Flush Handle!
    const hx = this.wx(flushHandle.x);
    const hy = this.wy(flushHandle.y);
    const handleHover = Math.hypot(pointer.x - flushHandle.x, pointer.y - flushHandle.y) < flushHandle.radius;
    ctx.save();
    ctx.translate(hx, hy);
    const angle = handlePull * 0.65;
    ctx.rotate(angle);

    // Handle glow when hovered
    if (handleHover) {
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 12;
    }

    // Lever arm
    ctx.fillStyle = handleHover ? '#e0f7ff' : style.handleColor;
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 2.6;
    this.roundRect(ctx, -this.ws(0.20), -this.ws(0.028), this.ws(0.22), this.ws(0.056), 6);
    ctx.fill();
    ctx.stroke();

    // Pivot nut
    ctx.fillStyle = style.crown ? '#f59f00' : '#b0bec5';
    ctx.beginPath();
    ctx.arc(0, 0, this.ws(0.045), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // --- 2. Outer Ceramic Pedestal & Bowl Body Fill (Backplate) ---
    ctx.save();
    ctx.beginPath();
    // Start top-left rim collar
    ctx.moveTo(this.wx(lidRect.left - 0.02), this.wy(rimY));
    ctx.lineTo(this.wx(bowlOuterRight(outerTopY)), this.wy(rimY));
    // Curve down outer right porcelain bowl
    for (let y = outerTopY; y >= bowlBot; y -= 0.05) {
      ctx.lineTo(this.wx(bowlOuterRight(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(bowlOuterRight(bowlBot)), this.wy(bowlBot));
    // Down to pedestal right foot
    ctx.lineTo(this.wx(style.pedestalRightFoot), this.wy(FLOOR_Y));
    ctx.lineTo(this.wx(0.78), this.wy(FLOOR_Y));
    // Up outer left pedestal/wall
    for (let y = FLOOR_Y; y <= tankRect.bottom; y += 0.08) {
      ctx.lineTo(this.wx(bowlOuterLeft(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(wallLeftX), this.wy(rimY));
    ctx.closePath();

    const porcGrad = ctx.createLinearGradient(
      this.wx(1.0),
      this.wy(rimY + 0.04),
      this.wx(bowlOuterRight(outerTopY)),
      this.wy(0.2)
    );
    porcGrad.addColorStop(0, c0);
    porcGrad.addColorStop(0.65, c1);
    porcGrad.addColorStop(1, c2);
    ctx.fillStyle = porcGrad;
    ctx.fill();

    // --- 3. Hollow Interior Bowl Cavity Back Wall (clean non-crossing siphon loop) ---
    ctx.beginPath();
    ctx.moveTo(this.wx(bowlInnerLeft(rimY)), this.wy(rimY));
    for (let y = rimY; y >= bowlBot; y -= 0.04) {
      ctx.lineTo(this.wx(bowlInnerLeft(y)), this.wy(y));
    }
    // Left drain wall down to pipe roof (y=0.44)
    for (let y = bowlBot; y >= 0.44; y -= 0.03) {
      ctx.lineTo(this.wx(drainLeft(y)), this.wy(y));
    }
    // Horizontal drain pipe exit cleanly aligned with pedestal outer left wall (x=0.88)
    ctx.lineTo(this.wx(0.88), this.wy(0.44));
    ctx.lineTo(this.wx(0.88), this.wy(0.24));
    // Pipe floor right to drainRight(0.24) then up right wall
    ctx.lineTo(this.wx(drainRight(0.24)), this.wy(0.24));
    for (let y = 0.24; y <= bowlBot; y += 0.04) {
      ctx.lineTo(this.wx(drainRight(y)), this.wy(y));
    }
    for (let y = bowlBot; y <= rimY; y += 0.04) {
      ctx.lineTo(this.wx(bowlInnerRight(y)), this.wy(y));
    }
    ctx.closePath();

    const cavGrad = ctx.createLinearGradient(0, this.wy(rimY), 0, this.wy(0.25));
    cavGrad.addColorStop(0, '#ddecf4');
    cavGrad.addColorStop(0.65, '#c7dfec');
    cavGrad.addColorStop(1, '#9ab9cb');
    ctx.fillStyle = cavGrad;
    ctx.fill();

    // --- 4. Decorative Siphon Water Fill (cleanly fits inside the siphon chute!) ---
    if (!fluid.drainOpen) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.wx(drainLeft(bowlBot)), this.wy(bowlBot + 0.01));
      for (let y = bowlBot; y >= 0.44; y -= 0.03) {
        ctx.lineTo(this.wx(drainLeft(y)), this.wy(y));
      }
      ctx.lineTo(this.wx(0.88), this.wy(0.44));
      ctx.lineTo(this.wx(0.88), this.wy(0.24));
      ctx.lineTo(this.wx(drainRight(0.24)), this.wy(0.24));
      for (let y = 0.24; y <= bowlBot; y += 0.04) {
        ctx.lineTo(this.wx(drainRight(y)), this.wy(y));
      }
      ctx.closePath();

      const [r, g, b] = stats.rgb;
      ctx.fillStyle = `rgba(${Math.round(r * 0.85)}, ${Math.round(g * 0.85)}, ${Math.round(b * 0.88)}, 0.78)`;
      ctx.fill();
      ctx.restore();
    }

    // --- 5. Clogged Drain Pulsing Indicator ---
    if (entities.clogged) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 8);
      ctx.fillStyle = `rgba(230, 57, 70, ${0.18 + pulse * 0.24})`;
      ctx.beginPath();
      ctx.ellipse(this.wx(1.84), this.wy(bowlBot + 0.02), this.ws(0.32), this.ws(0.12), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * 100% GPU Liquid Surface Pass:
   * 1. Renders solid overlapping particles (bucketed by 16-level RGB) onto rawCanvas (640x480).
   * 2. Composites rawCanvas directly onto ctx through the GPU #liquid-goo SVG filter.
   */
  drawFlipFluid(ctx, fluid) {
    const count = fluid.numParticles;
    if (count === 0) return;

    const rw = this.rawW;
    const rh = this.rawH;
    const rctx = this.rawCtx;
    const sx = rw / WORLD_W;
    const sy = rh / WORLD_H;

    const buckets = this.buckets;
    buckets.clear();

    // 1. Group particles into quantized RGB buckets (16 levels per channel)
    for (let i = 0; i < count; i++) {
      const ci = 3 * i;
      const r = fluid.particleColor[ci] & 0xf0;
      const g = fluid.particleColor[ci + 1] & 0xf0;
      const b = fluid.particleColor[ci + 2] & 0xf0;
      const key = (r << 16) | (g << 8) | b;
      let arr = buckets.get(key);
      if (!arr) {
        arr = [];
        buckets.set(key, arr);
      }
      arr.push(i);
    }

    rctx.clearRect(0, 0, rw, rh);

    const rDraw = fluid.particleRadius * sx * 2.55;
    for (const [key, list] of buckets) {
      const r = Math.min(255, ((key >> 16) & 0xff) + 8);
      const g = Math.min(255, ((key >> 8) & 0xff) + 8);
      const b = Math.min(255, (key & 0xff) + 8);

      rctx.fillStyle = `rgb(${r},${g},${b})`;
      rctx.beginPath();
      for (let k = 0; k < list.length; k++) {
        const idx = list[k];
        const px = fluid.particlePos[2 * idx] * sx;
        const py = (WORLD_H - fluid.particlePos[2 * idx + 1]) * sy;
        rctx.moveTo(px + rDraw, py);
        rctx.arc(px, py, rDraw, 0, Math.PI * 2);
      }
      rctx.fill();
    }

    // 2. Composite rawCanvas directly onto main canvas using GPU SVG goo filter
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.filter = 'url(#liquid-goo)';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      this.rawCanvas,
      this.offsetX,
      this.offsetY,
      WORLD_W * this.scale,
      WORLD_H * this.scale
    );
    ctx.filter = 'none';
    ctx.restore();
  }

  /** Animated frothy water streams pouring from under the left & right rim during flush/pour */
  drawRimJets(ctx, intensity, time) {
    const rimY = getRimY();
    const jetY = rimY - 0.08;
    const xL0 = bowlInnerLeft(jetY) + 0.01;
    const xR0 = bowlInnerRight(jetY) + 0.01;
    const midY = rimY - 0.14;
    const endY = rimY - 0.40;

    ctx.save();
    ctx.strokeStyle = `rgba(180, 240, 255, ${0.72 * intensity})`;
    ctx.lineWidth = this.ws(0.055 * intensity);
    ctx.lineCap = 'round';
    const wobble = Math.sin(time * 28) * this.ws(0.015);

    // Left rim jet arc
    ctx.beginPath();
    ctx.moveTo(this.wx(xL0), this.wy(jetY));
    ctx.quadraticCurveTo(this.wx(xL0 + 0.19), this.wy(midY) + wobble, this.wx(xL0 + 0.33), this.wy(endY));
    ctx.stroke();

    // Right rim jet arc
    ctx.beginPath();
    ctx.moveTo(this.wx(xR0), this.wy(jetY));
    ctx.quadraticCurveTo(this.wx(xR0 - 0.26), this.wy(midY) - wobble, this.wx(xR0 - 0.46), this.wy(endY));
    ctx.stroke();
    ctx.restore();
  }

  /** Draw floppy segmented cartoon toilet paper ribbon */
  drawToiletPaper(ctx, tp) {
    const nodes = tp.nodes;
    if (nodes.length < 2) return;

    const r = Math.round(tp.tint[0]);
    const g = Math.round(tp.tint[1]);
    const b = Math.round(tp.tint[2]);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark comic outline
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = this.ws(0.088);
    ctx.beginPath();
    ctx.moveTo(this.wx(nodes[0].x), this.wy(nodes[0].y));
    for (let i = 1; i < nodes.length; i++) {
      ctx.lineTo(this.wx(nodes[i].x), this.wy(nodes[i].y));
    }
    ctx.stroke();

    // Inner soggy/white paper ribbon
    ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = this.ws(0.064);
    ctx.stroke();

    // Cute perforated square ticks between nodes
    ctx.fillStyle = 'rgba(130, 150, 165, 0.55)';
    for (let i = 1; i < nodes.length - 1; i++) {
      ctx.beginPath();
      ctx.arc(this.wx(nodes[i].x), this.wy(nodes[i].y), this.ws(0.008), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Draw all 8 expressive cartoon poop types */
  drawPoop(ctx, p, pointer, time) {
    const { spec, nodes } = p;
    ctx.save();

    // Optional radioactive glow
    if (spec.glowColor) {
      const n0 = nodes[0];
      const grad = ctx.createRadialGradient(
        this.wx(n0.x), this.wy(n0.y), this.ws(n0.r * 0.4),
        this.wx(n0.x), this.wy(n0.y), this.ws(n0.r * 1.8)
      );
      grad.addColorStop(0, spec.glowColor);
      grad.addColorStop(1, 'rgba(105, 255, 70, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.wx(n0.x), this.wy(n0.y), this.ws(n0.r * 1.8), 0, Math.PI * 2);
      ctx.fill();
    }

    if (spec.shape === 'chain') {
      // Articulated wobbly La Bûche!
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Dark outline
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = this.ws(spec.radius * 2.15);
      ctx.beginPath();
      ctx.moveTo(this.wx(nodes[0].x), this.wy(nodes[0].y));
      for (let i = 1; i < nodes.length; i++) {
        ctx.lineTo(this.wx(nodes[i].x), this.wy(nodes[i].y));
      }
      ctx.stroke();

      // Main body fill
      ctx.strokeStyle = spec.baseColor;
      ctx.lineWidth = this.ws(spec.radius * 1.78);
      ctx.stroke();

      // Top glossy highlight stripe
      ctx.strokeStyle = spec.lightColor;
      ctx.lineWidth = this.ws(spec.radius * 0.52);
      ctx.beginPath();
      ctx.moveTo(this.wx(nodes[0].x), this.wy(nodes[0].y) - this.ws(0.02));
      for (let i = 1; i < nodes.length; i++) {
        ctx.lineTo(this.wx(nodes[i].x), this.wy(nodes[i].y) - this.ws(0.02));
      }
      ctx.stroke();

      // Cute eyes on segment 0 (head of the log)
      const head = nodes[0];
      const next = nodes[1];
      const ang = Math.atan2(-(next.y - head.y), next.x - head.x);
      ctx.translate(this.wx(head.x), this.wy(head.y));
      ctx.rotate(ang * 0.25);
      this.drawCartoonFace(ctx, this.ws(spec.radius * 0.92), p, pointer, time);
      ctx.restore();
      return;
    }

    const n0 = nodes[0];
    const px = this.wx(n0.x);
    const py = this.wy(n0.y);
    const R = this.ws(n0.r);

    ctx.translate(px, py);
    ctx.rotate(-p.angle);

    if (spec.shape === 'pebble') {
      // Cute bouncy rabbit pebble
      ctx.fillStyle = spec.baseColor;
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Gloss
      ctx.fillStyle = spec.lightColor;
      ctx.beginPath();
      ctx.ellipse(-R * 0.3, -R * 0.32, R * 0.35, R * 0.2, -0.5, 0, Math.PI * 2);
      ctx.fill();

      this.drawCartoonFace(ctx, R * 0.9, p, pointer, time);
      ctx.restore();
      return;
    }

    // Iconic 3-tier cartoon poop swirl!
    const drawSwirlTier = (cy, rx, ry, fillStyle) => {
      ctx.fillStyle = fillStyle;
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    const cBottom = spec.rainbow ? '#80ed99' : spec.baseColor;
    const cMid = spec.rainbow ? '#70d6ff' : spec.baseColor;
    const cTop = spec.rainbow ? '#ff77c8' : spec.baseColor;

    // Bottom coil
    drawSwirlTier(R * 0.42, R * 1.02, R * 0.52, cBottom);
    // Middle coil
    drawSwirlTier(-R * 0.04, R * 0.80, R * 0.44, cMid);
    // Top curl tip
    ctx.fillStyle = cTop;
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-R * 0.52, -R * 0.30);
    ctx.quadraticCurveTo(-R * 0.42, -R * 0.96, R * 0.16, -R * 1.05);
    ctx.quadraticCurveTo(R * 0.02, -R * 0.68, R * 0.52, -R * 0.30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cute cartoon specular highlight
    ctx.fillStyle = spec.lightColor;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(-R * 0.44, R * 0.30, R * 0.24, R * 0.11, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-R * 0.30, -R * 0.15, R * 0.20, R * 0.09, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Golden animated glint
    if (spec.shimmer) {
      const shimmerPos = ((time * 1.8) % 2) - 1;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(shimmerPos * R * 0.5, -R * 0.2, R * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Royal Crown for Méga Colosse!
    if (spec.crown) {
      ctx.save();
      ctx.translate(0, -R * 0.98);
      ctx.fillStyle = '#ffd32a';
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-R * 0.38, 0);
      ctx.lineTo(-R * 0.44, -R * 0.42);
      ctx.lineTo(-R * 0.16, -R * 0.20);
      ctx.lineTo(0, -R * 0.50);
      ctx.lineTo(R * 0.16, -R * 0.20);
      ctx.lineTo(R * 0.44, -R * 0.42);
      ctx.lineTo(R * 0.38, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Unicorn horn for Le Licorne!
    if (spec.rainbow) {
      ctx.save();
      ctx.translate(R * 0.08, -R * 0.94);
      ctx.rotate(0.18);
      ctx.fillStyle = '#ffe66d';
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-R * 0.16, 0);
      ctx.lineTo(0, -R * 0.55);
      ctx.lineTo(R * 0.16, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Expressive Cartoon Face!
    this.drawCartoonFace(ctx, R, p, pointer, time);

    ctx.restore();
  }

  drawCartoonFace(ctx, R, p, pointer, time) {
    const eyeSep = R * 0.34;
    const eyeY = R * 0.08;
    const eyeR = R * 0.22;
    const blinking = p.blinkTimer < 0;

    // Pupils track velocity or cursor slightly
    const n0 = p.nodes[0];
    const lookDx = pointer.x - n0.x;
    const lookDy = pointer.y - n0.y;
    const lookD = Math.hypot(lookDx, lookDy) + 0.01;
    const pxOff = (lookDx / lookD) * eyeR * 0.34;
    const pyOff = -(lookDy / lookD) * eyeR * 0.34;

    if (p.expression === 'dizzy') {
      // Spinning X/spiral eyes when getting flushed!
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = Math.max(1.8, R * 0.09);
      [-eyeSep, eyeSep].forEach((ex) => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeR * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.save();
        ctx.translate(ex, eyeY);
        ctx.rotate(time * 12);
        ctx.beginPath();
        ctx.moveTo(-eyeR * 0.55, -eyeR * 0.55);
        ctx.lineTo(eyeR * 0.55, eyeR * 0.55);
        ctx.moveTo(eyeR * 0.55, -eyeR * 0.55);
        ctx.lineTo(-eyeR * 0.55, eyeR * 0.55);
        ctx.stroke();
        ctx.restore();
      });
    } else if (blinking && p.expression !== 'shocked') {
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = Math.max(2, R * 0.09);
      ctx.lineCap = 'round';
      [-eyeSep, eyeSep].forEach((ex) => {
        ctx.beginPath();
        ctx.moveTo(ex - eyeR * 0.8, eyeY);
        ctx.lineTo(ex + eyeR * 0.8, eyeY);
        ctx.stroke();
      });
    } else {
      const eScale = p.expression === 'shocked' ? 1.25 : 1.0;
      [-eyeSep, eyeSep].forEach((ex) => {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#2c3e50';
        ctx.lineWidth = Math.max(1.6, R * 0.08);
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeR * eScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1e272e';
        ctx.beginPath();
        ctx.arc(ex + pxOff, eyeY + pyOff, eyeR * 0.48, 0, Math.PI * 2);
        ctx.fill();

        // Eye sparkle dot
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + pxOff - eyeR * 0.16, eyeY + pyOff - eyeR * 0.16, eyeR * 0.17, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Spicy angry eyebrows
    if (p.typeId === 'spicy') {
      ctx.strokeStyle = '#2c3e50';
      ctx.lineWidth = Math.max(2, R * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-eyeSep - eyeR, eyeY - eyeR * 1.2);
      ctx.lineTo(-eyeSep + eyeR * 0.6, eyeY - eyeR * 0.7);
      ctx.moveTo(eyeSep + eyeR, eyeY - eyeR * 1.2);
      ctx.lineTo(eyeSep - eyeR * 0.6, eyeY - eyeR * 0.7);
      ctx.stroke();
    }

    // Expressive mouth
    const mouthY = R * 0.42;
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = Math.max(1.8, R * 0.09);
    ctx.lineCap = 'round';

    if (p.expression === 'shocked' || p.expression === 'dizzy') {
      ctx.fillStyle = '#d62828';
      ctx.beginPath();
      ctx.ellipse(0, mouthY + R * 0.04, R * 0.18, R * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.expression === 'chill') {
      // Cute relaxed smile
      ctx.beginPath();
      ctx.arc(0, mouthY - R * 0.06, R * 0.24, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else {
      // Big goofy happy grin
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, mouthY - R * 0.08, R * 0.28, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  /**
   * Front cutaway porcelain cross-section overlay:
   * Draws clean bold comic outlines around the porcelain shell,
   * thick cutaway ceramic walls, toilet rim, and glass reflection sheen!
   */
  drawToiletFrontCutaway(ctx, entities, time) {
    const style = getToiletStyle();
    const rimY = getRimY();
    const bowlBot = getBowlBottomY();
    const tankRect = getTankRect();
    const lidRect = getLidRect();
    const [c0, c1, c2] = style.porcelainColors;
    const outerTopY = rimY - 0.02;
    const wallLeftX = tankRect.right - 0.12;
    const outerRightTopX = bowlOuterRight(outerTopY);

    ctx.save();

    // 0. Opaque Porcelain Cutaway Frame (Outer Shell MINUS Hollow Bowl+Siphon Cavity via evenodd!)
    // Masks out any liquid edge cleanly so water NEVER bleeds onto the ceramic walls!
    ctx.beginPath();
    // Subpath A: Outer porcelain silhouette
    ctx.moveTo(this.wx(lidRect.left - 0.02), this.wy(rimY));
    ctx.lineTo(this.wx(outerRightTopX), this.wy(rimY));
    for (let y = outerTopY; y >= bowlBot; y -= 0.05) {
      ctx.lineTo(this.wx(bowlOuterRight(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(bowlOuterRight(bowlBot)), this.wy(bowlBot));
    ctx.lineTo(this.wx(style.pedestalRightFoot), this.wy(FLOOR_Y));
    ctx.lineTo(this.wx(0.78), this.wy(FLOOR_Y));
    for (let y = FLOOR_Y; y <= tankRect.bottom; y += 0.08) {
      ctx.lineTo(this.wx(bowlOuterLeft(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(wallLeftX), this.wy(rimY));
    ctx.closePath();

    // Subpath B: Hollow interior bowl + siphon cavity (punched out!)
    ctx.moveTo(this.wx(bowlInnerLeft(rimY)), this.wy(rimY + 0.01));
    for (let y = rimY; y >= bowlBot; y -= 0.04) {
      ctx.lineTo(this.wx(bowlInnerLeft(y)), this.wy(y));
    }
    for (let y = bowlBot; y >= 0.44; y -= 0.03) {
      ctx.lineTo(this.wx(drainLeft(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(0.86), this.wy(0.44));
    ctx.lineTo(this.wx(0.86), this.wy(0.24));
    ctx.lineTo(this.wx(drainRight(0.24)), this.wy(0.24));
    for (let y = 0.24; y <= bowlBot; y += 0.04) {
      ctx.lineTo(this.wx(drainRight(y)), this.wy(y));
    }
    for (let y = bowlBot; y <= rimY; y += 0.04) {
      ctx.lineTo(this.wx(bowlInnerRight(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(bowlInnerRight(rimY)), this.wy(rimY + 0.01));
    ctx.closePath();

    const porcGrad = ctx.createLinearGradient(
      this.wx(1.0),
      this.wy(rimY + 0.04),
      this.wx(outerRightTopX),
      this.wy(0.2)
    );
    porcGrad.addColorStop(0, c0);
    porcGrad.addColorStop(0.65, c1);
    porcGrad.addColorStop(1, c2);
    ctx.fillStyle = porcGrad;
    ctx.fill('evenodd');

    // 1. Cutaway cross-section solid ceramic walls (left & right of bowl/siphon)
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Outer porcelain outline
    ctx.beginPath();
    ctx.moveTo(this.wx(lidRect.left), this.wy(rimY));
    ctx.lineTo(this.wx(outerRightTopX), this.wy(rimY));
    for (let y = outerTopY; y >= bowlBot; y -= 0.05) {
      ctx.lineTo(this.wx(bowlOuterRight(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(bowlOuterRight(bowlBot)), this.wy(bowlBot));
    ctx.lineTo(this.wx(style.pedestalRightFoot), this.wy(FLOOR_Y));
    ctx.lineTo(this.wx(0.78), this.wy(FLOOR_Y));
    for (let y = FLOOR_Y; y <= tankRect.bottom; y += 0.08) {
      ctx.lineTo(this.wx(bowlOuterLeft(y)), this.wy(y));
    }
    ctx.stroke();

    // Inner cavity cutaway outline (cleanly matching siphon roof & floor!)
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(this.wx(bowlInnerLeft(rimY)), this.wy(rimY));
    for (let y = rimY; y >= bowlBot; y -= 0.04) {
      ctx.lineTo(this.wx(bowlInnerLeft(y)), this.wy(y));
    }
    for (let y = bowlBot; y >= 0.44; y -= 0.03) {
      ctx.lineTo(this.wx(drainLeft(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(0.88), this.wy(0.44));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(this.wx(bowlInnerRight(rimY)), this.wy(rimY));
    for (let y = rimY; y >= bowlBot; y -= 0.04) {
      ctx.lineTo(this.wx(bowlInnerRight(y)), this.wy(y));
    }
    for (let y = bowlBot; y >= 0.24; y -= 0.04) {
      ctx.lineTo(this.wx(drainRight(y)), this.wy(y));
    }
    ctx.lineTo(this.wx(0.88), this.wy(0.24));
    ctx.stroke();

    // Rounded Rim Lip Caps (left & right cutaway ends)
    ctx.fillStyle = style.rimColor;
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.2;
    const leftCapX = lidRect.left - 0.03;
    const leftCapW = bowlInnerLeft(rimY) + 0.03 - leftCapX;
    this.roundRect(ctx, this.wx(leftCapX), this.wy(rimY + 0.03), this.ws(leftCapW), this.ws(0.13), 8);
    ctx.fill();
    ctx.stroke();

    const rightCapX = bowlInnerRight(rimY) - 0.04;
    const rightCapW = outerRightTopX + 0.04 - rightCapX;
    this.roundRect(ctx, this.wx(rightCapX), this.wy(rimY + 0.03), this.ws(rightCapW), this.ws(0.13), 8);
    ctx.fill();
    ctx.stroke();

    // Subtle Aquarium-Glass Reflection Sheen over the cutaway window
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = this.ws(0.05);
    ctx.beginPath();
    ctx.moveTo(this.wx(bowlInnerRight(rimY) - 0.30), this.wy(rimY - 0.20));
    ctx.quadraticCurveTo(
      this.wx(bowlInnerRight(rimY) - 0.40),
      this.wy(bowlBot + 0.39),
      this.wx(bowlInnerRight(bowlBot) + 0.24),
      this.wy(bowlBot + 0.16)
    );
    ctx.stroke();

    // If Clogged, draw unclog pump progress bar right beside the bowl!
    if (entities.clogged) {
      const bx = this.wx(1.86);
      const by = this.wy(0.40);
      const pillW = this.ws(0.68);
      const pillH = this.ws(0.14);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = '#c92a2a';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, bx - pillW / 2, by - pillH / 2, pillW, pillH, 10);
      ctx.fill();
      ctx.stroke();

      // 3 pump progress dots
      for (let k = 0; k < 3; k++) {
        const dotX = bx + (k - 1) * this.ws(0.17);
        ctx.fillStyle = k < entities.unclogProgress ? '#52d17c' : '#ffd6d6';
        ctx.strokeStyle = '#2c3e50';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dotX, by, this.ws(0.044), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawGrabTether(ctx, grabbed, pointer) {
    const node = grabbed.entity.nodes[grabbed.nodeIndex];
    if (!node) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(44, 62, 80, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(this.wx(node.x), this.wy(node.y));
    ctx.lineTo(this.wx(pointer.x), this.wy(pointer.y));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawPlunger(ctx, plunger) {
    const px = this.wx(plunger.x);
    const py = this.wy(plunger.y);
    const sq = plunger.squish;

    ctx.save();
    ctx.translate(px, py);

    // Slight dynamic tilt from horizontal movement
    ctx.rotate(clamp(plunger.vx * 0.045, -0.35, 0.35));

    // Wooden handle stick going upward
    const stickW = this.ws(0.068);
    const stickH = this.ws(0.95);
    ctx.fillStyle = '#e09f5a';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3;
    this.roundRect(ctx, -stickW / 2, -stickH - this.ws(0.06), stickW, stickH, 8);
    ctx.fill();
    ctx.stroke();

    // Handle wood highlight
    ctx.fillStyle = '#f3be81';
    ctx.fillRect(-stickW * 0.22, -stickH, stickW * 0.22, stickH - this.ws(0.12));

    // Shiny red rubber suction dome (squishes wider & flatter on contact!)
    const cupW = this.ws(0.22 * (1 + sq * 0.26));
    const cupH = this.ws(0.19 * (1 - sq * 0.32));

    ctx.fillStyle = '#e63946';
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-cupW, cupH * 0.45);
    ctx.quadraticCurveTo(-cupW * 0.9, -cupH * 0.95, 0, -cupH * 0.95);
    ctx.quadraticCurveTo(cupW * 0.9, -cupH * 0.95, cupW, cupH * 0.45);
    ctx.quadraticCurveTo(0, cupH * 0.72, -cupW, cupH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rubber lip collar
    ctx.fillStyle = '#c1121f';
    ctx.beginPath();
    ctx.ellipse(0, cupH * 0.44, cupW * 1.04, this.ws(0.032), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cartoon rubber sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-cupW * 0.38, -cupH * 0.24, cupW * 0.20, cupH * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawFx(ctx, fxList) {
    if (fxList.length === 0) return;
    ctx.save();
    for (const f of fxList) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      const px = this.wx(f.x);
      const py = this.wy(f.y);
      const r = this.ws(f.radius * (0.6 + 0.5 * alpha));

      ctx.globalAlpha = alpha;
      if (f.kind === 'star') {
        ctx.fillStyle = f.color;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const rad = k % 2 === 0 ? r * 1.3 : r * 0.45;
          const sx = px + Math.cos(a) * rad;
          const sy = py + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
      } else if (f.kind === 'steam') {
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(px, py, r * 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Bubble
        ctx.fillStyle = f.color;
        ctx.strokeStyle = 'rgba(44, 62, 80, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawPopups(ctx, popups) {
    if (popups.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const pop of popups) {
      const alpha = clamp(pop.life / (pop.maxLife * 0.55), 0, 1);
      const px = this.wx(pop.x);
      const py = this.wy(pop.y);
      const size = Math.round(18 * pop.scale);

      ctx.globalAlpha = alpha;
      ctx.font = `700 ${size}px 'Fredoka', 'Nunito', sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(pop.text, px, py);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, px, py);
    }
    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
