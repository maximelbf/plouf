export const WORLD_W = 800;
export const WORLD_H = 560;
export const GRID_W = 400;
export const GRID_H = 280;
export const CELL_SIZE = 2;

export const BOWL_DRAIN = { x: 172, y: 166 };
export const SNAKE_ANCHOR = { x: 172, y: 118 };
export const REEL_POS = { x: 228, y: 148 };
export const HANDLE_POS = { x: 114, y: 112, r: 18 };
export const MASCOT_POS = { x: 278, y: 165 };

export const LANDSCAPE_LAYOUT = {
  mode: 'landscape',
  worldW: 800, worldH: 560,
  gridW: 400, gridH: 280, cellSize: 2,
  flipNx: 100, flipNy: 70, flipH: 8,
  floorY: 165,
  bowlDrain: { x: 172, y: 166 },
  snakeAnchor: { x: 172, y: 118 },
  reelPos: { x: 228, y: 148 },
  handlePos: { x: 114, y: 112, r: 18 },
  mascotPos: { x: 278, y: 165 },
};

export const PORTRAIT_LAYOUT = {
  mode: 'portrait',
  worldW: 480, worldH: 760,
  gridW: 240, gridH: 380, cellSize: 2,
  flipNx: 60, flipNy: 95, flipH: 8,
  floorY: 158,
  bowlDrain: { x: 152, y: 158 },
  snakeAnchor: { x: 152, y: 112 },
  reelPos: { x: 210, y: 142 },
  handlePos: { x: 94, y: 106, r: 24 },
  mascotPos: { x: 278, y: 158 },
};

export const MAT = {
  EMPTY: 0,
  SOFT: 1,
  STICKY: 2,
  HARD: 3,
  GREASY: 4,
  SPICY: 5,
  FIBROUS: 6,
};

export const MAT_INFO = {
  [MAT.SOFT]: {
    name: 'Mou',
    icon: '🟤',
    label: 'Mou',
    badge: '🟤 Mou',
    color: '#7a4c28',
    dark: '#57341a',
    light: '#966238',
    fleck: '#623a1d',
    speck: '#623a1d',
    maxHp: 24,
    hardness: 24,
    desc: 'Bouchon mou classique, facile à dégager avec la Brosse S.',
    resistance: { brush_s: 1.4, brush_l: 1.8, destop: 1.3, drill: 1.5, jet: 1.6 },
  },
  [MAT.STICKY]: {
    name: 'Collant',
    icon: '🍯',
    label: 'Collant',
    badge: '🍯 Collant',
    color: '#5c3620',
    dark: '#3d2213',
    light: '#78492e',
    fleck: '#8a5b3b',
    speck: '#8a5b3b',
    maxHp: 56,
    hardness: 56,
    desc: 'Matière poisseuse : la Brosse L et le Destop la dissolvent vite.',
    resistance: { brush_s: 0.35, brush_l: 1.4, destop: 2.2, drill: 0.7, jet: 0.5 },
  },
  [MAT.HARD]: {
    name: 'Dur / Béton',
    icon: '🧱',
    label: 'Dur',
    badge: '🧱 Dur',
    color: '#58493c',
    dark: '#3b3026',
    light: '#736151',
    fleck: '#44372d',
    speck: '#44372d',
    maxHp: 115,
    hardness: 115,
    desc: 'Bouchon pétrifié : utilise la Foreuse ou attaque au Destop.',
    resistance: { brush_s: 0.08, brush_l: 0.15, destop: 1.5, drill: 2.2, jet: 0.12 },
  },
  [MAT.GREASY]: {
    name: 'Gras',
    icon: '🧈',
    label: 'Gras',
    badge: '🧈 Gras',
    color: '#7a6024',
    dark: '#594417',
    light: '#9a7c34',
    fleck: '#b4943e',
    speck: '#b4943e',
    maxHp: 64,
    hardness: 64,
    desc: 'Graisse figée tenace : Destop liquide ou Jet HP recommandé.',
    resistance: { brush_s: 0.4, brush_l: 0.6, destop: 2.4, drill: 0.85, jet: 2.1 },
  },
  [MAT.SPICY]: {
    name: 'Pimenté',
    icon: '🌶️',
    label: 'Explosif',
    badge: '🌶️ Explosif',
    color: '#7a2d1b',
    dark: '#521c10',
    light: '#9e4028',
    fleck: '#c93e1d',
    speck: '#c93e1d',
    maxHp: 78,
    hardness: 78,
    explosive: true,
    desc: 'Poches de piment explosives : perce-les pour faire sauter le béton autour !',
    resistance: { brush_s: 0.45, brush_l: 0.7, destop: 1.7, drill: 2.0, jet: 0.9 },
  },
  [MAT.FIBROUS]: {
    name: 'Fibreux',
    icon: '🌽',
    label: 'Fibreux',
    badge: '🌽 Fibreux',
    color: '#525226',
    dark: '#383817',
    light: '#6b6b36',
    fleck: '#b8a449',
    speck: '#b8a449',
    maxHp: 84,
    hardness: 84,
    desc: 'Fibres végétales tressées : Brosse L ou Foreuse pour trancher net.',
    resistance: { brush_s: 0.35, brush_l: 1.5, destop: 0.55, drill: 1.8, jet: 1.4 },
  },
};

export const TOOLS = [
  {
    id: 'brush_s',
    name: 'Brosse S',
    icon: '🖌️',
    unlockLevel: 1,
    radius: 14,
    power: 140,
    isSprayTool: false,
    desc: 'Précise pour les bouchons mous',
  },
  {
    id: 'brush_l',
    name: 'Brosse L',
    icon: '🧹',
    unlockLevel: 2,
    radius: 21,
    power: 165,
    isSprayTool: false,
    desc: 'Large et forte contre le collant & fibreux',
  },
  {
    id: 'destop',
    name: 'Destop',
    icon: '🧪',
    unlockLevel: 3,
    radius: 15,
    power: 185,
    isSprayTool: true,
    desc: 'Clic gauche : diriger le tuyau • Bouton Asperger (E) : Destop liquide FLIP !',
  },
  {
    id: 'drill',
    name: 'Foreuse',
    icon: '⛏️',
    unlockLevel: 4,
    radius: 17,
    power: 215,
    isSprayTool: false,
    desc: 'Pulvérise le dur et déclenche le piment !',
  },
  {
    id: 'jet',
    name: 'Jet HP',
    icon: '🔫',
    unlockLevel: 5,
    radius: 18,
    power: 180,
    isSprayTool: true,
    desc: 'Clic gauche : diriger le tuyau • Bouton Asperger (E) : Jet HP FLIP !',
  },
];

function toPoint(pt) {
  if (Array.isArray(pt)) {
    return { x: Number(pt[0]), y: Number(pt[1]) };
  }
  return { x: Number(pt.x), y: Number(pt.y) };
}

function pushUniquePoint(out, pt) {
  if (out.length === 0) {
    out.push({ x: pt.x, y: pt.y });
    return;
  }
  const prev = out[out.length - 1];
  if (Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.25) {
    out.push({ x: pt.x, y: pt.y });
  }
}

/**
 * Replaces each interior corner of a polyline with a smooth 5-segment circular arc elbow,
 * clamped so the effective elbow radius never exceeds 0.45 * min adjacent segment length.
 * Returns { points, elbows } where elbows contains { x, y, r } at each corner apex.
 */
export function roundPipePath(rawPoints, elbowRadius = 24) {
  const pts = (rawPoints || []).map(toPoint);
  if (pts.length < 3) {
    return { points: pts, elbows: [] };
  }

  const ARC_SEGMENTS = 5;
  const points = [];
  const elbows = [];

  pushUniquePoint(points, pts[0]);

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 1e-3 || len2 < 1e-3) {
      pushUniquePoint(points, curr);
      continue;
    }

    const u1x = v1x / len1;
    const u1y = v1y / len1;
    const u2x = v2x / len2;
    const u2y = v2y / len2;

    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const theta = Math.acos(dot);

    // Nearly straight or degenerate corner: keep vertex as-is
    if (theta > Math.PI - 0.04 || theta < 0.04) {
      pushUniquePoint(points, curr);
      continue;
    }

    const minSeg = Math.min(len1, len2);
    const maxRadius = 0.45 * minSeg;
    const tanHalf = Math.tan(theta / 2);
    const maxRadiusByTangent = 0.45 * minSeg * tanHalf;
    const r = Math.min(elbowRadius, maxRadius, maxRadiusByTangent);
    const d = r / tanHalf;

    if (r < 1 || d < 1) {
      pushUniquePoint(points, curr);
      continue;
    }

    const t1x = curr.x + u1x * d;
    const t1y = curr.y + u1y * d;
    const t2x = curr.x + u2x * d;
    const t2y = curr.y + u2y * d;

    const bx = u1x + u2x;
    const by = u1y + u2y;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-4) {
      pushUniquePoint(points, curr);
      continue;
    }

    const distPC = r / Math.sin(theta / 2);
    const cx = curr.x + (bx / bLen) * distPC;
    const cy = curr.y + (by / bLen) * distPC;

    const a1 = Math.atan2(t1y - cy, t1x - cx);
    const a2 = Math.atan2(t2y - cy, t2x - cx);
    const da = Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1));

    for (let s = 0; s <= ARC_SEGMENTS; s++) {
      const ang = a1 + (da * s) / ARC_SEGMENTS;
      pushUniquePoint(points, {
        x: cx + Math.cos(ang) * r,
        y: cy + Math.sin(ang) * r,
      });
    }

    elbows.push({
      x: curr.x,
      y: curr.y,
      r,
    });
  }

  pushUniquePoint(points, pts[pts.length - 1]);
  return { points, elbows };
}

function makePipe(rawPoints, radius, extra = {}, elbowRadius = 24) {
  const { points, elbows } = roundPipePath(rawPoints, elbowRadius);
  return {
    points,
    elbows,
    radius,
    ...extra,
  };
}

export const LEVELS = [
  {
    id: 1,
    title: 'Premier Coude',
    mealName: 'Burger & Frites',
    mealIcons: ['🍔', '🍟', '🥤'],
    desc: 'Une conduite classique en escalier avec coudes à 90°. Guide le furet jusqu’à la sortie !',
    materials: [MAT.SOFT],
    unlocksTool: 'brush_l',
    destopCharges: 0,
    parTimeSec: 40,
    pipes: [
      makePipe([[172, 166], [172, 310], [460, 310], [460, 445], [685, 445]], 19),
    ],
    exit: { x: 685, y: 445, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.17, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.30, tEnd: 0.43, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.56, tEnd: 0.69, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.78, tEnd: 0.90, mat: MAT.SOFT },
    ],
  },
  {
    id: 2,
    title: 'Regard de Visite',
    mealName: 'Caramel & Beignet',
    mealIcons: ['🍯', '🍩', '🥐'],
    desc: 'Un T de visite mène à un bouchon laitonné en impasse. Dégage le caramel avec la Brosse L !',
    materials: [MAT.SOFT, MAT.STICKY],
    unlocksTool: 'destop',
    destopCharges: 0,
    parTimeSec: 50,
    pipes: [
      makePipe([[172, 166], [172, 290], [320, 290], [520, 290], [520, 440], [695, 440]], 19),
      makePipe([[320, 290], [320, 455], [195, 455]], 18, { deadEnd: true }),
    ],
    exit: { x: 695, y: 440, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.17, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.28, tEnd: 0.42, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.54, tEnd: 0.68, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.78, tEnd: 0.91, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.20, tEnd: 0.50, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.60, tEnd: 0.88, mat: MAT.SOFT },
    ],
  },
  {
    id: 3,
    title: 'Bain de Destop',
    mealName: 'Fondue & Caramel',
    mealIcons: ['🧀', '🍯', '🥖'],
    desc: 'Destop débloqué ! Maintiens Asperger (E) pour verser du Destop FLIP qui dissout le collant dans les coudes.',
    materials: [MAT.STICKY, MAT.SOFT],
    unlocksTool: 'drill',
    destopCharges: 100,
    parTimeSec: 60,
    pipes: [
      makePipe([[172, 166], [172, 260], [310, 260], [520, 260], [520, 370], [590, 370], [590, 465], [655, 465], [715, 465]], 19),
      makePipe([[310, 260], [310, 385], [310, 465], [655, 465]], 18),
      makePipe([[310, 385], [135, 385], [135, 470]], 18, { deadEnd: true }),
    ],
    exit: { x: 715, y: 465, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.16, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.25, tEnd: 0.40, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.50, tEnd: 0.65, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.75, tEnd: 0.89, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.14, tEnd: 0.34, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.46, tEnd: 0.66, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.74, tEnd: 0.90, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.22, tEnd: 0.50, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.60, tEnd: 0.88, mat: MAT.SOFT },
    ],
  },
  {
    id: 4,
    title: 'Labyrinthe en Lacets',
    mealName: 'Chili Béton Armé',
    mealIcons: ['🫘', '🍖', '🥖'],
    desc: 'Un serpentin à deux étages avec cheminée centrale ! Sors la Foreuse pour percer les bouchons durs.',
    materials: [MAT.HARD, MAT.SOFT, MAT.FIBROUS],
    unlocksTool: 'jet',
    destopCharges: 85,
    parTimeSec: 65,
    pipes: [
      makePipe([[172, 166], [172, 260], [410, 260], [610, 260], [610, 315], [610, 370], [410, 370], [210, 370], [210, 480], [410, 480], [715, 480]], 18),
      makePipe([[410, 260], [410, 370], [410, 480]], 18),
      makePipe([[610, 315], [705, 315], [705, 405]], 17, { deadEnd: true }),
    ],
    exit: { x: 715, y: 480, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.14, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.54, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.62, tEnd: 0.74, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.82, tEnd: 0.93, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.16, tEnd: 0.42, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.58, tEnd: 0.86, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.24, tEnd: 0.70, mat: MAT.SOFT },
    ],
  },
  {
    id: 5,
    title: 'Dérivation Double',
    mealName: 'Pizza Triple Huile',
    mealIcons: ['🍕', '🧈', '🍟'],
    desc: 'Colonne verticale et double dérivation graisseuse ! Utilise le Jet HP (E) ou le Destop pour nettoyer.',
    materials: [MAT.GREASY, MAT.STICKY, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 95,
    parTimeSec: 70,
    pipes: [
      makePipe([[172, 166], [172, 265], [172, 370], [172, 475], [370, 475], [585, 475], [715, 475]], 18),
      makePipe([[172, 265], [370, 265], [500, 265], [585, 265], [585, 475]], 18),
      makePipe([[172, 370], [370, 370], [370, 475]], 17),
      makePipe([[500, 265], [500, 195], [685, 195]], 17, { deadEnd: true }),
    ],
    exit: { x: 715, y: 475, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.16, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.24, tEnd: 0.35, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.50, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.50, tEnd: 0.62, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.72, tEnd: 0.88, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.30, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.38, tEnd: 0.52, mat: MAT.SPICY },
      { pipeIndex: 1, tStart: 0.54, tEnd: 0.72, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.78, tEnd: 0.91, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.18, tEnd: 0.48, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.56, tEnd: 0.84, mat: MAT.GREASY },
      { pipeIndex: 3, tStart: 0.24, tEnd: 0.72, mat: MAT.GREASY },
    ],
  },
  {
    id: 6,
    title: 'Boucle & Regard',
    mealName: 'Tacos Béton & Maïs',
    mealIcons: ['🌮', '🌶️', '🌽'],
    desc: 'Un labyrinthe compact avec évent supérieur et bouchons en laiton. Exploite le piment contre le dur !',
    materials: [MAT.HARD, MAT.FIBROUS, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 95,
    parTimeSec: 75,
    pipes: [
      makePipe([[172, 166], [172, 245], [290, 245], [385, 245], [485, 245], [485, 305], [485, 360], [640, 360], [640, 420], [640, 485], [720, 485]], 18),
      makePipe([[290, 245], [290, 305], [485, 305]], 18),
      makePipe([[290, 305], [290, 420], [640, 420]], 18),
      makePipe([[385, 245], [385, 185], [610, 185]], 17, { deadEnd: true }),
      makePipe([[290, 420], [135, 420], [135, 495]], 17, { deadEnd: true }),
    ],
    exit: { x: 720, y: 485, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.15, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.50, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.50, tEnd: 0.63, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.72, tEnd: 0.89, mat: MAT.FIBROUS },
      { pipeIndex: 1, tStart: 0.16, tEnd: 0.42, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.52, tEnd: 0.66, mat: MAT.SPICY },
      { pipeIndex: 1, tStart: 0.66, tEnd: 0.86, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.14, tEnd: 0.36, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.48, tEnd: 0.72, mat: MAT.HARD },
      { pipeIndex: 2, tStart: 0.78, tEnd: 0.90, mat: MAT.SPICY },
      { pipeIndex: 3, tStart: 0.22, tEnd: 0.65, mat: MAT.HARD },
      { pipeIndex: 4, tStart: 0.24, tEnd: 0.74, mat: MAT.FIBROUS },
    ],
  },
  {
    id: 7,
    title: 'Collecteur Multi-Étages',
    mealName: 'Salade, Épinards & Fromage',
    mealIcons: ['🥗', '🌽', '🧀', '🧈'],
    desc: 'Deux galeries parallèles reliées par des colonnes verticales et des impasses trompeuses.',
    materials: [MAT.GREASY, MAT.HARD, MAT.STICKY, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 105,
    parTimeSec: 85,
    pipes: [
      makePipe([[172, 166], [172, 255], [295, 255], [455, 255], [540, 255], [625, 255], [625, 375], [625, 435], [625, 490], [720, 490]], 18),
      makePipe([[295, 255], [295, 315], [295, 375], [455, 375], [625, 375]], 18),
      makePipe([[455, 255], [455, 375]], 18),
      makePipe([[455, 375], [455, 435], [625, 435]], 18),
      makePipe([[295, 315], [135, 315], [135, 435]], 17, { deadEnd: true }),
      makePipe([[540, 255], [540, 190], [695, 190]], 17, { deadEnd: true }),
    ],
    exit: { x: 720, y: 490, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.15, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.55, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.63, tEnd: 0.72, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.76, tEnd: 0.90, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.30, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.40, tEnd: 0.58, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.68, tEnd: 0.88, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.20, tEnd: 0.78, mat: MAT.HARD },
      { pipeIndex: 3, tStart: 0.16, tEnd: 0.42, mat: MAT.STICKY },
      { pipeIndex: 3, tStart: 0.46, tEnd: 0.60, mat: MAT.SPICY },
      { pipeIndex: 3, tStart: 0.62, tEnd: 0.86, mat: MAT.HARD },
      { pipeIndex: 4, tStart: 0.22, tEnd: 0.72, mat: MAT.GREASY },
      { pipeIndex: 5, tStart: 0.24, tEnd: 0.74, mat: MAT.STICKY },
    ],
  },
  {
    id: 8,
    title: 'Grand Labyrinthe',
    mealName: 'Le Festin Complet du Cousin',
    mealIcons: ['🍔', '🧀', '🌶️', '🍕', '🌽', '🍯'],
    desc: 'Trois étages orthogonaux, raccourcis verticaux, bouchons en laiton et les 6 matières réunies !',
    materials: [MAT.SOFT, MAT.STICKY, MAT.HARD, MAT.GREASY, MAT.SPICY, MAT.FIBROUS],
    unlocksTool: null,
    destopCharges: 120,
    parTimeSec: 105,
    pipes: [
      makePipe([[172, 166], [172, 235], [275, 235], [435, 235], [525, 235], [610, 235], [610, 345], [610, 420], [610, 495], [725, 495]], 18),
      makePipe([[275, 235], [275, 290], [275, 345], [275, 420], [355, 420], [435, 420], [610, 420]], 18),
      makePipe([[275, 345], [435, 345], [610, 345]], 18),
      makePipe([[435, 235], [435, 345], [435, 420]], 18),
      makePipe([[525, 235], [525, 180], [695, 180]], 17, { deadEnd: true }),
      makePipe([[275, 290], [125, 290], [125, 425]], 17, { deadEnd: true }),
      makePipe([[355, 420], [355, 495], [185, 495]], 17, { deadEnd: true }),
    ],
    exit: { x: 725, y: 495, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.06, tEnd: 0.13, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.20, tEnd: 0.30, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.38, tEnd: 0.49, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.56, tEnd: 0.65, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.65, tEnd: 0.76, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.82, tEnd: 0.92, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.28, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.36, tEnd: 0.54, mat: MAT.FIBROUS },
      { pipeIndex: 1, tStart: 0.64, tEnd: 0.84, mat: MAT.HARD },
      { pipeIndex: 2, tStart: 0.15, tEnd: 0.36, mat: MAT.GREASY },
      { pipeIndex: 2, tStart: 0.42, tEnd: 0.54, mat: MAT.SPICY },
      { pipeIndex: 2, tStart: 0.56, tEnd: 0.82, mat: MAT.HARD },
      { pipeIndex: 3, tStart: 0.18, tEnd: 0.46, mat: MAT.FIBROUS },
      { pipeIndex: 3, tStart: 0.56, tEnd: 0.84, mat: MAT.STICKY },
      { pipeIndex: 4, tStart: 0.24, tEnd: 0.74, mat: MAT.GREASY },
      { pipeIndex: 5, tStart: 0.24, tEnd: 0.74, mat: MAT.SOFT },
      { pipeIndex: 6, tStart: 0.20, tEnd: 0.50, mat: MAT.HARD },
      { pipeIndex: 6, tStart: 0.58, tEnd: 0.86, mat: MAT.SPICY },
    ],
  },
];

export const PORTRAIT_LEVELS = [
  {
    id: 1,
    title: 'Premier Coude',
    mealName: 'Burger & Frites',
    mealIcons: ['🍔', '🍟', '🥤'],
    desc: 'Une conduite verticale en lacets avec coudes à 90°. Guide le furet jusqu’à la sortie !',
    materials: [MAT.SOFT],
    unlocksTool: 'brush_l',
    destopCharges: 0,
    parTimeSec: 40,
    pipes: [
      makePipe(
        [[152, 158], [152, 275], [360, 275], [360, 425], [115, 425], [115, 575], [345, 575], [345, 685]],
        23,
        {},
        22
      ),
    ],
    exit: { x: 345, y: 685, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.16, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.28, tEnd: 0.39, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.52, tEnd: 0.64, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.75, tEnd: 0.88, mat: MAT.SOFT },
    ],
  },
  {
    id: 2,
    title: 'Regard de Visite',
    mealName: 'Caramel & Beignet',
    mealIcons: ['🍯', '🍩', '🥐'],
    desc: 'Un T de visite mène à un bouchon laitonné en impasse. Dégage le caramel avec la Brosse L !',
    materials: [MAT.SOFT, MAT.STICKY],
    unlocksTool: 'destop',
    destopCharges: 0,
    parTimeSec: 50,
    pipes: [
      makePipe(
        [[152, 158], [152, 265], [265, 265], [385, 265], [385, 455], [195, 455], [195, 610], [355, 610], [355, 685]],
        22,
        {},
        22
      ),
      makePipe([[265, 265], [265, 355], [85, 355], [85, 515]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 355, y: 685, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.16, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.26, tEnd: 0.40, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.52, tEnd: 0.66, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.76, tEnd: 0.89, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.18, tEnd: 0.48, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.58, tEnd: 0.86, mat: MAT.SOFT },
    ],
  },
  {
    id: 3,
    title: 'Bain de Destop',
    mealName: 'Fondue & Caramel',
    mealIcons: ['🧀', '🍯', '🥖'],
    desc: 'Destop débloqué ! Maintiens Asperger pour verser du Destop FLIP qui dissout le collant dans les coudes.',
    materials: [MAT.STICKY, MAT.SOFT],
    unlocksTool: 'drill',
    destopCharges: 100,
    parTimeSec: 60,
    pipes: [
      makePipe(
        [[152, 158], [152, 255], [255, 255], [385, 255], [385, 420], [385, 535], [385, 635], [270, 635], [270, 690]],
        22,
        {},
        22
      ),
      makePipe([[255, 255], [255, 420], [255, 535], [385, 535]], 21, {}, 22),
      makePipe([[255, 420], [88, 420], [88, 565]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 270, y: 690, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.08, tEnd: 0.16, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.24, tEnd: 0.39, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.48, tEnd: 0.64, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.74, tEnd: 0.89, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.14, tEnd: 0.34, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.46, tEnd: 0.66, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.74, tEnd: 0.90, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.22, tEnd: 0.50, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.60, tEnd: 0.88, mat: MAT.SOFT },
    ],
  },
  {
    id: 4,
    title: 'Labyrinthe en Lacets',
    mealName: 'Chili Béton Armé',
    mealIcons: ['🫘', '🍖', '🥖'],
    desc: 'Un serpentin vertical avec cheminée centrale ! Sors la Foreuse pour percer les bouchons durs.',
    materials: [MAT.HARD, MAT.SOFT, MAT.FIBROUS],
    unlocksTool: 'jet',
    destopCharges: 85,
    parTimeSec: 65,
    pipes: [
      makePipe(
        [[152, 158], [152, 250], [265, 250], [390, 250], [390, 380], [265, 380], [95, 380], [95, 530], [265, 530], [375, 530], [375, 685]],
        22,
        {},
        22
      ),
      makePipe([[265, 250], [265, 380], [265, 530]], 21, {}, 22),
      makePipe([[95, 530], [95, 660], [215, 660]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 375, y: 685, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.14, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.54, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.62, tEnd: 0.74, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.82, tEnd: 0.92, mat: MAT.SOFT },
      { pipeIndex: 1, tStart: 0.16, tEnd: 0.42, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.58, tEnd: 0.86, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.24, tEnd: 0.72, mat: MAT.SOFT },
    ],
  },
  {
    id: 5,
    title: 'Dérivation Double',
    mealName: 'Pizza Triple Huile',
    mealIcons: ['🍕', '🧈', '🍟'],
    desc: 'Colonne verticale et double dérivation graisseuse ! Utilise le Jet HP ou le Destop pour nettoyer.',
    materials: [MAT.GREASY, MAT.STICKY, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 95,
    parTimeSec: 70,
    pipes: [
      makePipe(
        [[152, 158], [152, 265], [152, 415], [152, 565], [285, 565], [380, 565], [380, 685]],
        22,
        {},
        22
      ),
      makePipe([[152, 265], [285, 265], [380, 265], [380, 565]], 21, {}, 22),
      makePipe([[152, 415], [285, 415], [285, 565]], 21, {}, 22),
      makePipe([[285, 265], [285, 195], [405, 195]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 380, y: 685, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.16, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.24, tEnd: 0.35, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.50, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.50, tEnd: 0.62, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.72, tEnd: 0.88, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.30, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.38, tEnd: 0.52, mat: MAT.SPICY },
      { pipeIndex: 1, tStart: 0.54, tEnd: 0.72, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.78, tEnd: 0.91, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.18, tEnd: 0.48, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.56, tEnd: 0.84, mat: MAT.GREASY },
      { pipeIndex: 3, tStart: 0.24, tEnd: 0.72, mat: MAT.GREASY },
    ],
  },
  {
    id: 6,
    title: 'Boucle & Regard',
    mealName: 'Tacos Béton & Maïs',
    mealIcons: ['🌮', '🌶️', '🌽'],
    desc: 'Un labyrinthe vertical compact avec évent supérieur et bouchons en laiton. Exploite le piment contre le dur !',
    materials: [MAT.HARD, MAT.FIBROUS, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 95,
    parTimeSec: 75,
    pipes: [
      makePipe(
        [[152, 158], [152, 255], [270, 255], [385, 255], [385, 395], [385, 540], [385, 685]],
        22,
        {},
        22
      ),
      makePipe([[152, 255], [152, 395], [270, 395], [385, 395]], 21, {}, 22),
      makePipe([[152, 395], [152, 540], [270, 540], [385, 540]], 21, {}, 22),
      makePipe([[270, 255], [270, 195], [405, 195]], 21, { deadEnd: true }, 22),
      makePipe([[152, 540], [152, 655], [75, 655]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 385, y: 685, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.15, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.50, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.50, tEnd: 0.63, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.72, tEnd: 0.89, mat: MAT.FIBROUS },
      { pipeIndex: 1, tStart: 0.16, tEnd: 0.42, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.52, tEnd: 0.66, mat: MAT.SPICY },
      { pipeIndex: 1, tStart: 0.66, tEnd: 0.86, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.14, tEnd: 0.36, mat: MAT.FIBROUS },
      { pipeIndex: 2, tStart: 0.48, tEnd: 0.72, mat: MAT.HARD },
      { pipeIndex: 2, tStart: 0.78, tEnd: 0.90, mat: MAT.SPICY },
      { pipeIndex: 3, tStart: 0.22, tEnd: 0.68, mat: MAT.HARD },
      { pipeIndex: 4, tStart: 0.24, tEnd: 0.74, mat: MAT.FIBROUS },
    ],
  },
  {
    id: 7,
    title: 'Collecteur Multi-Étages',
    mealName: 'Salade, Épinards & Fromage',
    mealIcons: ['🥗', '🌽', '🧀', '🧈'],
    desc: 'Deux galeries verticales parallèles reliées par des ponts horizontaux et des impasses trompeuses.',
    materials: [MAT.GREASY, MAT.HARD, MAT.STICKY, MAT.SPICY],
    unlocksTool: null,
    destopCharges: 105,
    parTimeSec: 85,
    pipes: [
      makePipe(
        [[152, 158], [152, 250], [265, 250], [385, 250], [385, 385], [385, 515], [385, 630], [385, 690]],
        22,
        {},
        22
      ),
      makePipe([[152, 250], [152, 385], [265, 385], [385, 385]], 21, {}, 22),
      makePipe([[265, 250], [265, 385], [265, 515]], 21, {}, 22),
      makePipe([[152, 385], [152, 515], [265, 515], [385, 515]], 21, {}, 22),
      makePipe([[152, 385], [75, 385], [75, 535]], 21, { deadEnd: true }, 22),
      makePipe([[152, 515], [152, 650], [265, 650]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 385, y: 690, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.07, tEnd: 0.15, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.22, tEnd: 0.34, mat: MAT.STICKY },
      { pipeIndex: 0, tStart: 0.42, tEnd: 0.55, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.63, tEnd: 0.72, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.76, tEnd: 0.90, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.30, mat: MAT.HARD },
      { pipeIndex: 1, tStart: 0.40, tEnd: 0.58, mat: MAT.GREASY },
      { pipeIndex: 1, tStart: 0.68, tEnd: 0.88, mat: MAT.STICKY },
      { pipeIndex: 2, tStart: 0.20, tEnd: 0.78, mat: MAT.HARD },
      { pipeIndex: 3, tStart: 0.16, tEnd: 0.42, mat: MAT.STICKY },
      { pipeIndex: 3, tStart: 0.46, tEnd: 0.60, mat: MAT.SPICY },
      { pipeIndex: 3, tStart: 0.62, tEnd: 0.86, mat: MAT.HARD },
      { pipeIndex: 4, tStart: 0.22, tEnd: 0.72, mat: MAT.GREASY },
      { pipeIndex: 5, tStart: 0.24, tEnd: 0.74, mat: MAT.STICKY },
    ],
  },
  {
    id: 8,
    title: 'Grand Labyrinthe',
    mealName: 'Le Festin Complet du Cousin',
    mealIcons: ['🍔', '🧀', '🌶️', '🍕', '🌽', '🍯'],
    desc: 'Trois étages verticaux orthogonaux, raccourcis centraux, bouchons en laiton et les 6 matières réunies !',
    materials: [MAT.SOFT, MAT.STICKY, MAT.HARD, MAT.GREASY, MAT.SPICY, MAT.FIBROUS],
    unlocksTool: null,
    destopCharges: 120,
    parTimeSec: 105,
    pipes: [
      makePipe(
        [[152, 158], [152, 245], [265, 245], [390, 245], [390, 380], [390, 515], [390, 640], [390, 692]],
        22,
        {},
        22
      ),
      makePipe([[152, 245], [152, 380], [152, 515], [152, 640], [265, 640], [390, 640]], 21, {}, 22),
      makePipe([[152, 380], [265, 380], [390, 380]], 21, {}, 22),
      makePipe([[265, 245], [265, 380], [265, 515], [390, 515]], 21, {}, 22),
      makePipe([[152, 380], [75, 380], [75, 505]], 21, { deadEnd: true }, 22),
      makePipe([[152, 640], [75, 640], [75, 700]], 21, { deadEnd: true }, 22),
      makePipe([[325, 245], [325, 192], [415, 192]], 21, { deadEnd: true }, 22),
    ],
    exit: { x: 390, y: 692, radius: 30 },
    clogs: [
      { pipeIndex: 0, tStart: 0.06, tEnd: 0.13, mat: MAT.SOFT },
      { pipeIndex: 0, tStart: 0.20, tEnd: 0.30, mat: MAT.GREASY },
      { pipeIndex: 0, tStart: 0.38, tEnd: 0.49, mat: MAT.HARD },
      { pipeIndex: 0, tStart: 0.56, tEnd: 0.65, mat: MAT.SPICY },
      { pipeIndex: 0, tStart: 0.65, tEnd: 0.76, mat: MAT.FIBROUS },
      { pipeIndex: 0, tStart: 0.82, tEnd: 0.92, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.12, tEnd: 0.28, mat: MAT.STICKY },
      { pipeIndex: 1, tStart: 0.36, tEnd: 0.54, mat: MAT.FIBROUS },
      { pipeIndex: 1, tStart: 0.64, tEnd: 0.84, mat: MAT.HARD },
      { pipeIndex: 2, tStart: 0.15, tEnd: 0.36, mat: MAT.GREASY },
      { pipeIndex: 2, tStart: 0.42, tEnd: 0.54, mat: MAT.SPICY },
      { pipeIndex: 2, tStart: 0.56, tEnd: 0.82, mat: MAT.HARD },
      { pipeIndex: 3, tStart: 0.18, tEnd: 0.46, mat: MAT.FIBROUS },
      { pipeIndex: 3, tStart: 0.56, tEnd: 0.84, mat: MAT.STICKY },
      { pipeIndex: 4, tStart: 0.24, tEnd: 0.74, mat: MAT.GREASY },
      { pipeIndex: 5, tStart: 0.24, tEnd: 0.74, mat: MAT.SOFT },
      { pipeIndex: 6, tStart: 0.20, tEnd: 0.50, mat: MAT.HARD },
      { pipeIndex: 6, tStart: 0.58, tEnd: 0.86, mat: MAT.SPICY },
    ],
  },
];

export function getLevelsForLayout(layout) {
  return layout?.mode === 'portrait' ? PORTRAIT_LEVELS : LEVELS;
}
