/**
 * Shared cutaway toilet geometry (world units: 4.0 x 3.0 meters-ish).
 * Origin (0, 0) is bottom-left; y increases upward.
 * Used identically by the FLIP grid, rigid/soft body physics, and Canvas renderer.
 */

export const WORLD_W = 4.0;
export const WORLD_H = 3.0;
export const FLOOR_Y = 0.16;

export const TOILET_STYLES = {
  classic: {
    id: 'classic',
    label: '🚽 Classique',
    rimY: 1.56,
    bowlBottomY: 0.56,
    restWaterY: 1.18,
    innerLeftBot: 1.56,
    innerLeftSpan: 0.24,
    innerLeftPow: 0.72,
    innerRightBot: 2.12,
    innerRightSpan: 0.96,
    innerRightPow: 0.58,
    outerRightBot: 2.46,
    outerRightSpan: 0.80,
    outerRightPow: 0.52,
    tankRect: { left: 0.36, right: 1.18, bottom: 1.38, top: 2.58 },
    lidRect: { left: 1.16, right: 1.29, bottom: 1.56, top: 2.46 },
    handle: { x: 1.02, y: 2.34, radius: 0.16 },
    pedestalRightFoot: 2.64,
    porcelainColors: ['#ffffff', '#eef6fa', '#d8e8f0'],
    rimColor: '#ffffff',
    handleColor: '#dce6ec',
    crown: false,
  },
  royal: {
    id: 'royal',
    label: '👑 Trône XXL',
    rimY: 1.70,
    bowlBottomY: 0.52,
    restWaterY: 1.30,
    innerLeftBot: 1.50,
    innerLeftSpan: 0.24,
    innerLeftPow: 0.70,
    innerRightBot: 2.22,
    innerRightSpan: 1.14,
    innerRightPow: 0.56,
    outerRightBot: 2.56,
    outerRightSpan: 0.96,
    outerRightPow: 0.52,
    tankRect: { left: 0.32, right: 1.16, bottom: 1.42, top: 2.74 },
    lidRect: { left: 1.14, right: 1.28, bottom: 1.70, top: 2.62 },
    handle: { x: 1.00, y: 2.48, radius: 0.16 },
    pedestalRightFoot: 2.74,
    porcelainColors: ['#fffef5', '#fbf3dc', '#ebdcb8'],
    rimColor: '#ffd43b',
    handleColor: '#ffd43b',
    crown: true,
  },
  wide: {
    id: 'wide',
    label: '🛁 Méga Vasque',
    rimY: 1.44,
    bowlBottomY: 0.54,
    restWaterY: 1.12,
    innerLeftBot: 1.48,
    innerLeftSpan: 0.24,
    innerLeftPow: 0.55,
    innerRightBot: 2.30,
    innerRightSpan: 1.18,
    innerRightPow: 0.42,
    outerRightBot: 2.62,
    outerRightSpan: 1.00,
    outerRightPow: 0.42,
    tankRect: { left: 0.36, right: 1.14, bottom: 1.28, top: 2.24 },
    lidRect: { left: 1.12, right: 1.25, bottom: 1.44, top: 2.18 },
    handle: { x: 0.98, y: 2.04, radius: 0.16 },
    pedestalRightFoot: 2.80,
    porcelainColors: ['#fff5fa', '#fce1ee', '#f2c2da'],
    rimColor: '#ffc8e2',
    handleColor: '#dce6ec',
    crown: false,
  },
};

let currentStyle = TOILET_STYLES.classic;

export let RIM_Y = currentStyle.rimY;
export let BOWL_BOTTOM_Y = currentStyle.bowlBottomY;
export let REST_WATER_Y = currentStyle.restWaterY;

// Flush handle interactive target on the side/front of the tank
export const FLUSH_HANDLE = { ...currentStyle.handle };

// Tank rectangle (solid porcelain)
export const TANK_RECT = { ...currentStyle.tankRect };

// Raised toilet lid leaning against the tank
export const LID_RECT = { ...currentStyle.lidRect };

/** Switch active toilet model and mutate live geometry bindings in place */
export function setToiletStyle(id) {
  const next = TOILET_STYLES[id] || TOILET_STYLES.classic;
  currentStyle = next;
  RIM_Y = next.rimY;
  BOWL_BOTTOM_Y = next.bowlBottomY;
  REST_WATER_Y = next.restWaterY;
  Object.assign(FLUSH_HANDLE, next.handle);
  Object.assign(TANK_RECT, next.tankRect);
  Object.assign(LID_RECT, next.lidRect);
  return currentStyle;
}

export function getToiletStyle() {
  return currentStyle;
}

export function getRimY() {
  return currentStyle.rimY;
}

export function getBowlBottomY() {
  return currentStyle.bowlBottomY;
}

export function getRestWaterY() {
  return currentStyle.restWaterY;
}

export function getTankRect() {
  return TANK_RECT;
}

export function getLidRect() {
  return LID_RECT;
}

export function getFlushHandle() {
  return FLUSH_HANDLE;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Inner left wall x-coordinate of the bowl cavity for y in [bowlBottomY, rimY] */
export function bowlInnerLeft(y) {
  const bot = currentStyle.bowlBottomY;
  const t = clamp((y - bot) / (currentStyle.rimY - bot), 0, 1);
  return currentStyle.innerLeftBot - currentStyle.innerLeftSpan * Math.pow(t, currentStyle.innerLeftPow);
}

/** Inner right wall x-coordinate of the bowl cavity for y in [bowlBottomY, rimY] */
export function bowlInnerRight(y) {
  const bot = currentStyle.bowlBottomY;
  const t = clamp((y - bot) / (currentStyle.rimY - bot), 0, 1);
  return currentStyle.innerRightBot + currentStyle.innerRightSpan * Math.pow(t, currentStyle.innerRightPow);
}

/** Outer right ceramic silhouette x-coordinate for y in [bowlBottomY, rimY - 0.02] */
export function bowlOuterRight(y) {
  const bot = currentStyle.bowlBottomY;
  const top = currentStyle.rimY - 0.02;
  const t = clamp((y - bot) / (top - bot), 0, 1);
  return currentStyle.outerRightBot + currentStyle.outerRightSpan * Math.pow(t, currentStyle.outerRightPow);
}

/** Outer left ceramic silhouette of the bowl/pedestal */
export function bowlOuterLeft(y) {
  const tankBot = currentStyle.tankRect.bottom;
  if (y > tankBot) return currentStyle.tankRect.right - 0.12;
  const t = clamp((y - FLOOR_Y) / (tankBot - FLOOR_Y), 0, 1);
  return 0.78 + 0.22 * Math.pow(t, 0.6);
}

/** Drain chute walls below bowlBottomY (y in [0.22, bowlBottomY]) */
export function drainLeft(y) {
  const bot = currentStyle.bowlBottomY;
  const s = clamp((bot - y) / (bot - 0.22), 0, 1);
  return currentStyle.innerLeftBot - (currentStyle.innerLeftBot - 1.02) * s;
}

export function drainRight(y) {
  const bot = currentStyle.bowlBottomY;
  const s = clamp((bot - y) / (bot - 0.22), 0, 1);
  return currentStyle.innerRightBot - (currentStyle.innerRightBot - 1.54) * s;
}

/** Returns true if point (x, y) lies inside the hollow water-holding bowl cavity */
export function isInBowlCavity(x, y) {
  if (y < currentStyle.bowlBottomY || y > currentStyle.rimY + 0.02) return false;
  return x > bowlInnerLeft(y) && x < bowlInnerRight(y);
}

/** Returns true if point (x, y) lies inside the open drain chute below the bowl */
export function isInDrainChute(x, y) {
  if (y >= currentStyle.bowlBottomY) return false;
  if (y >= 0.22 && x > drainLeft(y) && x < drainRight(y)) return true;
  // Horizontal exit pipe leading left
  if (y >= 0.20 && y <= 0.45 && x >= 0.70 && x <= 1.25) return true;
  return false;
}

/** Returns true if point (x, y) is inside the drain evacuation zone (remove flushed items) */
export function isInDrainExit(x, y) {
  return y < 0.47 && x < 1.18;
}

/** Returns true if point (x, y) is inside the outer toilet porcelain silhouette */
export function isInOuterPorcelain(x, y) {
  const tank = currentStyle.tankRect;
  const lid = currentStyle.lidRect;
  const rimY = currentStyle.rimY;
  const bowlBot = currentStyle.bowlBottomY;

  // Tank
  if (x >= tank.left && x <= tank.right && y >= tank.bottom && y <= tank.top) {
    return true;
  }
  // Raised lid
  if (x >= lid.left && x <= lid.right && y >= lid.bottom && y <= lid.top) {
    return true;
  }
  // Rim lip collar
  const collarLeft = lid.left - 0.02;
  const collarRight = bowlOuterRight(rimY - 0.02) + 0.02;
  if (y >= rimY - 0.12 && y <= rimY + 0.02 && x >= collarLeft && x <= collarRight) {
    return true;
  }
  // Bowl outer body
  if (y >= bowlBot && y <= rimY - 0.02 && x >= bowlOuterLeft(y) && x <= bowlOuterRight(y)) {
    return true;
  }
  // Pedestal base down to floor
  const pedTop = bowlBot + 0.06;
  if (y >= FLOOR_Y && y < pedTop) {
    const t = clamp((y - FLOOR_Y) / (pedTop - FLOOR_Y), 0, 1);
    const left = 0.78 + 0.14 * t;
    const pedFoot = currentStyle.pedestalRightFoot;
    const right = pedFoot - (pedFoot - currentStyle.outerRightBot) * t;
    if (x >= left && x <= right) return true;
  }
  return false;
}

/**
 * Exact solid test for the FLIP grid cells.
 * When drainOpen is false, the drain chute acts as a closed porcelain trap-seal
 * at bowlBottomY so the resting bowl water stays crisp and leak-free.
 */
export function isSolidCell(x, y, drainOpen = false) {
  // Room boundaries & floor
  if (y <= FLOOR_Y || x <= 0.06 || x >= WORLD_W - 0.06 || y >= WORLD_H - 0.04) {
    return true;
  }

  // Inside the main bowl cavity is always fluid/air
  if (isInBowlCavity(x, y)) {
    return false;
  }

  // Inside the drain chute: open only while flushing!
  if (drainOpen && isInDrainChute(x, y)) {
    return false;
  }

  // Everything else inside the outer porcelain silhouette is solid ceramic
  if (isInOuterPorcelain(x, y)) {
    return true;
  }

  return false;
}

/**
 * Resolve collision of a circle body (poop blob, TP node, etc.) against
 * the room walls, tank, raised lid, rim lips, bowl interior, and outer porcelain.
 * Mutates and returns { x, y, vx, vy, collided, inBowl, hitRim }.
 */
export function resolveCircleCollision(body, radius, drainOpen = false, restitution = 0.25, friction = 0.85) {
  let { x, y, vx, vy } = body;
  let collided = false;

  const rimY = currentStyle.rimY;
  const bowlBot = currentStyle.bowlBottomY;
  const tank = currentStyle.tankRect;
  const lid = currentStyle.lidRect;

  const pushOut = (nx, ny, pen) => {
    if (pen <= 0) return;
    x += nx * pen;
    y += ny * pen;
    const vn = vx * nx + vy * ny;
    if (vn < 0) {
      const vtX = vx - vn * nx;
      const vtY = vy - vn * ny;
      vx = vtX * friction - vn * restitution * nx;
      vy = vtY * friction - vn * restitution * ny;
    }
    collided = true;
  };

  // 1. Room walls & floor
  if (y - radius < FLOOR_Y) pushOut(0, 1, FLOOR_Y - (y - radius));
  if (y + radius > WORLD_H - 0.04) pushOut(0, -1, (y + radius) - (WORLD_H - 0.04));
  if (x - radius < 0.06) pushOut(1, 0, 0.06 - (x - radius));
  if (x + radius > WORLD_W - 0.06) pushOut(-1, 0, (x + radius) - (WORLD_W - 0.06));

  // 2. Helper for AABB collision (tank & raised lid)
  const collideBox = (left, right, bottom, top) => {
    const cx = clamp(x, left, right);
    const cy = clamp(y, bottom, top);
    const dx = x - cx;
    const dy = y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq < radius * radius) {
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        pushOut(dx / dist, dy / dist, radius - dist);
      } else {
        // Inside box: push to nearest face
        const dl = x - left;
        const dr = right - x;
        const db = y - bottom;
        const dt = top - y;
        const m = Math.min(dl, dr, db, dt);
        if (m === dt) pushOut(0, 1, dt + radius);
        else if (m === dr) pushOut(1, 0, dr + radius);
        else if (m === dl) pushOut(-1, 0, dl + radius);
        else pushOut(0, -1, db + radius);
      }
    }
  };

  collideBox(tank.left, tank.right, tank.bottom, tank.top);
  collideBox(lid.left, lid.right, lid.bottom, lid.top);

  // 3. Rounded rim bumper circles (makes rim bounces feel super tactile!)
  const collideCircle = (ox, oy, orad) => {
    const dx = x - ox;
    const dy = y - oy;
    const minD = radius + orad;
    const distSq = dx * dx + dy * dy;
    if (distSq < minD * minD && distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      pushOut(dx / dist, dy / dist, minD - dist);
    }
  };

  const rimL = bowlInnerLeft(rimY);
  const rimR = bowlInnerRight(rimY);
  collideCircle(rimL - 0.07, rimY - 0.06, 0.08);
  collideCircle(rimR + 0.10, rimY - 0.06, 0.10);

  // 4. Determine whether the object is in the bowl/drain corridor or outside the toilet
  const inBowlHorizontal = x > rimL - 0.08 && x < rimR + 0.08;

  if (y < rimY + 0.02 && inBowlHorizontal && (y >= bowlBot - 0.02 || drainOpen)) {
    if (y >= bowlBot) {
      // Inside main bowl cavity: collide smoothly with left & right curved inner walls
      const xL = bowlInnerLeft(y);
      const xR = bowlInnerRight(y);

      // Finite-difference tangents for accurate curved normals
      const eps = 0.02;
      const dLdy = (bowlInnerLeft(y + eps) - bowlInnerLeft(y - eps)) / (2 * eps);
      const nLx = 1;
      const nLy = -dLdy;
      const lenL = Math.hypot(nLx, nLy);

      const dRdy = (bowlInnerRight(y + eps) - bowlInnerRight(y - eps)) / (2 * eps);
      const nRx = -1;
      const nRy = dRdy;
      const lenR = Math.hypot(nRx, nRy);

      const penL = (xL + radius) - x;
      if (penL > 0) {
        pushOut(nLx / lenL, nLy / lenL, penL * (1 / lenL));
      }

      const penR = x - (xR - radius);
      if (penR > 0) {
        pushOut(nRx / lenR, nRy / lenR, penR * (1 / lenR));
      }

      // Bottom trap-seal floor when not flushing
      if (!drainOpen && y - radius < bowlBot) {
        pushOut(0, 1, bowlBot - (y - radius));
      }
    } else if (drainOpen) {
      // Inside open drain chute during flush
      const xL = drainLeft(y);
      const xR = drainRight(y);
      if (x - radius < xL && y > 0.44) {
        pushOut(0.85, 0.52, (xL + radius) - x);
      }
      if (x + radius > xR) {
        pushOut(-0.85, 0.52, (x + radius) - xR);
      }
      if (y - radius < 0.22) {
        pushOut(0, 1, 0.22 - (y - radius));
      }
    }
  } else if (y < rimY + 0.02) {
    // Outside the bowl cavity: keep outside the porcelain shell!
    const pedTop = bowlBot + 0.06;
    const pedFoot = currentStyle.pedestalRightFoot;
    if (x >= currentStyle.innerRightBot) {
      // Right exterior wall of toilet
      const outR =
        y >= bowlBot
          ? bowlOuterRight(y)
          : pedFoot - (pedFoot - currentStyle.outerRightBot) * clamp((y - FLOOR_Y) / (pedTop - FLOOR_Y), 0, 1);
      if (x - radius < outR && y < rimY - 0.02) {
        pushOut(0.95, 0.31, (outR + radius) - x);
      }
    } else if (x <= rimL - 0.08) {
      // Left exterior wall of pedestal below tank
      const outL = bowlOuterLeft(y);
      if (x + radius > outL && y < tank.bottom + 0.02) {
        pushOut(-1, 0, (x + radius) - outL);
      }
    }
  }

  body.x = x;
  body.y = y;
  body.vx = vx;
  body.vy = vy;
  return collided;
}
