/**
 * Three.js 3D Cutaway Bathroom & Toilet Scene + Fluid/Entity Synchronization
 * Renders a charming cartoon bathroom, an aquarium-style cutaway porcelain/glass
 * toilet with animated siphon pipe and interactive chrome flush handle,
 * continuous 3D translucent liquid volume with advected dye texture & wave surface,
 * and expressive 3D poops, floppy toilet paper ribbons, plunger, FX bubbles, and comic popups.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  bowlInnerRadius,
  getBowlBottomY,
  getRimY,
  getToiletStyle3D,
  clamp,
} from './flip3d.js';

const DEFAULT_CAM_POS = new THREE.Vector3(0, 1.95, 3.85);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 1.12, 0);

const tmpVecA = new THREE.Vector3();
const tmpVecB = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpObj = new THREE.Object3D();
const tmpColor = new THREE.Color();
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Create a crisp procedural tiled CanvasTexture */
function createTileTexture({
  size = 512,
  tiles = 4,
  baseColors = ['#f6efe6', '#f2e8dc'],
  groutColor = '#d2c2b2',
  groutWidth = 6,
  repeatX = 4,
  repeatY = 4,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const step = size / tiles;

  ctx.fillStyle = groutColor;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < tiles; y++) {
    for (let x = 0; x < tiles; x++) {
      const col = baseColors[(x + y) % baseColors.length];
      ctx.fillStyle = col;
      const pad = groutWidth * 0.5;
      ctx.fillRect(x * step + pad, y * step + pad, step - groutWidth, step - groutWidth);

      // Subtle glossy corner highlight on each tile
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x * step + pad + 3, y * step + pad + 3, step - groutWidth - 6, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Create a cute cartoon ducky wall-art CanvasTexture */
function createPictureTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Sky background
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#a8e6ff');
  grad.addColorStop(0.68, '#dff6ff');
  grad.addColorStop(0.68, '#4ec0f5');
  grad.addColorStop(1, '#2ca8e3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Cute sun
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.arc(54, 54, 24, 0, Math.PI * 2);
  ctx.fill();

  // Clouds
  ctx.fillStyle = '#ffffff';
  for (const [cx, cy] of [[168, 56], [190, 50], [208, 58]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rubber duck body
  ctx.fillStyle = '#ffd43b';
  ctx.strokeStyle = '#2c3e50';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(128, 174, 48, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rubber duck head
  ctx.beginPath();
  ctx.arc(154, 134, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Beak
  ctx.fillStyle = '#ff922b';
  ctx.beginPath();
  ctx.ellipse(180, 138, 14, 7, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eye
  ctx.fillStyle = '#1e272e';
  ctx.beginPath();
  ctx.arc(160, 128, 4.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Create radial soft-circle CanvasTexture for FX bubbles/stars/steam */
function createParticleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(24, 22, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Create vertical streaky water-curtain CanvasTexture for overflow waterfall */
function createWaterfallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 24; i++) {
    const x = (i / 24) * 128;
    const w = 2 + (i % 3) * 1.5;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.5, 'rgba(210,245,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build a cartoon comic popup sprite texture */
function createPopupTexture(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  ctx.font = '900 36px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(text, 192, 56);

  ctx.lineWidth = 5;
  ctx.strokeStyle = '#22303c';
  ctx.strokeText(text, 192, 56);

  ctx.fillStyle = color || '#22303c';
  ctx.fillText(text, 192, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ToiletScene3D {
  constructor(container) {
    this.container = container;
    this.width = Math.max(container.clientWidth || window.innerWidth, 1);
    this.height = Math.max(container.clientHeight || window.innerHeight, 1);

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#d8f1f0');
    this.scene.fog = new THREE.Fog('#d8f1f0', 9, 22);

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 40);
    this.camera.position.copy(DEFAULT_CAM_POS);

    // 3. OrbitControls (left click free for game interaction; right/middle orbits)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches = {
      ONE: null,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    this.controls.minDistance = 2.1;
    this.controls.maxDistance = 7.2;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minAzimuthAngle = -Math.PI * 0.65;
    this.controls.maxAzimuthAngle = Math.PI * 0.65;
    this.controls.update();

    this.resettingCamera = false;
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Shared materials
    this.porcelainMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });
    this.porcelainInnerCutMat = new THREE.MeshStandardMaterial({
      color: 0xe6f1f5,
      roughness: 0.22,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe5f8ff,
      roughness: 0.06,
      metalness: 0.0,
      transparent: true,
      opacity: 0.21,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xedf2f7,
      metalness: 0.92,
      roughness: 0.12,
    });

    // Build world
    this._setupLights();
    this._buildBathroom();
    this._buildFluidSystem();
    this._buildPlungerMesh();
    this._buildClogIndicator();
    this._buildOverflowSystem();
    this.rebuildToilet();

    // Dynamic entity mesh maps & pools
    this.poopMeshes = new Map();
    this.paperMeshes = new Map();
    this.fxSprites = [];
    this.popupSprites = [];
    this.popupTexCache = new Map();
    this.particleTex = createParticleTexture();

    this._eyeWhiteGeo = new THREE.SphereGeometry(1, 12, 10);
    this._eyePupilGeo = new THREE.SphereGeometry(1, 10, 8);
    this._eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    this._eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.15 });
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xbcd8d8, 0.92);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff9ee, 1.35);
    key.position.set(2.8, 5.2, 3.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    key.shadow.camera.left = -2.6;
    key.shadow.camera.right = 2.6;
    key.shadow.camera.top = 3.2;
    key.shadow.camera.bottom = -1.2;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xc2ebff, 0.52);
    fill.position.set(-3.2, 2.4, 2.2);
    this.scene.add(fill);

    const rimLight = new THREE.PointLight(0xffffff, 0.45, 7);
    rimLight.position.set(0, 2.4, 0.6);
    this.scene.add(rimLight);
  }

  _buildBathroom() {
    const room = new THREE.Group();

    // Warm terracotta / cream tiled floor at y = 0
    const floorTex = createTileTexture({
      size: 512,
      tiles: 4,
      baseColors: ['#f3d6bf', '#ebc4a6'],
      groutColor: '#cfa587',
      groutWidth: 8,
      repeatX: 6,
      repeatY: 6,
    });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 12),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.03 })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.set(0, 0, 1.2);
    floor.receiveShadow = true;
    room.add(floor);

    // Cute oval bathmat under/around front of toilet
    const matGeo = new THREE.CylinderGeometry(1.18, 1.2, 0.022, 36);
    const bathmat = new THREE.Mesh(
      matGeo,
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.92 })
    );
    bathmat.scale.set(1.05, 1, 0.68);
    bathmat.position.set(0, 0.011, 0.58);
    bathmat.receiveShadow = true;
    room.add(bathmat);

    // Pastel ceramic tiled back wall at z = -1.45
    const wallTex = createTileTexture({
      size: 512,
      tiles: 6,
      baseColors: ['#e3f7f6', '#d4f1ef'],
      groutColor: '#b7dedc',
      groutWidth: 5,
      repeatX: 5,
      repeatY: 3,
    });
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 6.2),
      new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.32, metalness: 0.02 })
    );
    backWall.position.set(0, 3.1, -1.45);
    backWall.receiveShadow = true;
    room.add(backWall);

    // Baseboard along back wall
    const baseboard = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.22, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
    );
    baseboard.position.set(0, 0.11, -1.42);
    baseboard.receiveShadow = true;
    room.add(baseboard);

    // Little yellow framed picture on left back wall
    const picGroup = new THREE.Group();
    picGroup.position.set(-1.52, 2.08, -1.41);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.66, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xffca3a, roughness: 0.38 })
    );
    frame.castShadow = true;
    picGroup.add(frame);
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.52),
      new THREE.MeshStandardMaterial({ map: createPictureTexture(), roughness: 0.45 })
    );
    art.position.z = 0.027;
    picGroup.add(art);
    room.add(picGroup);

    // Cute 3D wall toilet-paper roll holder on right side of back wall
    const tpHolder = new THREE.Group();
    tpHolder.position.set(1.48, 1.72, -1.33);

    const mountPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.04, 18),
      this.chromeMat
    );
    mountPlate.rotation.x = Math.PI * 0.5;
    mountPlate.position.set(-0.14, 0, -0.09);
    tpHolder.add(mountPlate);

    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.14, 12),
      this.chromeMat
    );
    arm.rotation.x = Math.PI * 0.5;
    arm.position.set(-0.14, 0, -0.02);
    tpHolder.add(arm);

    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.30, 12),
      this.chromeMat
    );
    bar.rotation.z = Math.PI * 0.5;
    bar.position.set(0.01, 0, 0.04);
    tpHolder.add(bar);

    const tpRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })
    );
    tpRoll.rotation.z = Math.PI * 0.5;
    tpRoll.position.set(0.01, 0, 0.04);
    tpRoll.castShadow = true;
    tpHolder.add(tpRoll);

    const tpCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.244, 16),
      new THREE.MeshStandardMaterial({ color: 0xc29b70, roughness: 0.9 })
    );
    tpCore.rotation.z = Math.PI * 0.5;
    tpCore.position.set(0.01, 0, 0.04);
    tpHolder.add(tpCore);

    // Dangling toilet paper flap
    const tpFlap = new THREE.Mesh(
      new THREE.BoxGeometry(0.23, 0.28, 0.012),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })
    );
    tpFlap.position.set(0.01, -0.14, 0.145);
    tpFlap.rotation.x = 0.05;
    tpFlap.castShadow = true;
    tpHolder.add(tpFlap);

    this.wallTpRollMesh = tpRoll;
    this.wallTpFlapMesh = tpFlap;
    room.add(tpHolder);

    this.scene.add(room);
  }

  rebuildToilet() {
    if (this.toiletGroup) {
      this.scene.remove(this.toiletGroup);
    }
    if (this._toiletDisposables) {
      for (const geo of this._toiletDisposables.geos) geo.dispose();
      for (const mat of this._toiletDisposables.mats) mat.dispose();
    }

    const geos = [];
    const mats = [];
    this._toiletDisposables = { geos, mats };

    const style = getToiletStyle3D();
    const rimY = getRimY();
    const bowlBottomY = getBowlBottomY();
    const rimR = bowlInnerRadius(rimY) + 0.06;

    const porcelainMat = new THREE.MeshPhysicalMaterial({
      color: style.porcelainHex,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });
    const innerCutMat = new THREE.MeshStandardMaterial({
      color: style.innerHex,
      roughness: 0.22,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const rimMat = new THREE.MeshPhysicalMaterial({
      color: style.rimHex,
      roughness: style.rimHex === 0xffd43b ? 0.18 : 0.14,
      metalness: style.rimHex === 0xffd43b ? 0.45 : 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });
    const handleMat = new THREE.MeshStandardMaterial({
      color: style.handleHex,
      metalness: 0.92,
      roughness: 0.12,
    });
    mats.push(porcelainMat, innerCutMat, rimMat, handleMat);

    const toilet = new THREE.Group();
    this.toiletGroup = toilet;

    // 1. Back half of the bowl & pedestal (z <= 0: phiStart = PI/2, phiLength = PI)
    const backPts = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const y = rimY - (i / steps) * (rimY - bowlBottomY);
      backPts.push(new THREE.Vector2(bowlInnerRadius(y), y));
    }
    backPts.push(new THREE.Vector2(style.rBot, 0.30));
    backPts.push(new THREE.Vector2(style.rBot + 0.25, 0.0));
    backPts.push(new THREE.Vector2(style.rBot + 0.25, 0.06));
    backPts.push(new THREE.Vector2(style.rBot + 0.16, 0.28));
    backPts.push(new THREE.Vector2(style.rBot + 0.16, bowlBottomY - 0.02));
    for (let i = 0; i <= steps; i++) {
      const y = bowlBottomY + (i / steps) * (rimY - bowlBottomY);
      backPts.push(new THREE.Vector2(bowlInnerRadius(y) + 0.135, y));
    }
    backPts.push(new THREE.Vector2(bowlInnerRadius(rimY) + 0.07, rimY + 0.04));
    backPts.push(new THREE.Vector2(bowlInnerRadius(rimY), rimY));

    const backBowlGeo = new THREE.LatheGeometry(backPts, 36, Math.PI * 0.5, Math.PI);
    geos.push(backBowlGeo);
    const backBowl = new THREE.Mesh(backBowlGeo, innerCutMat);
    backBowl.castShadow = true;
    backBowl.receiveShadow = true;
    toilet.add(backBowl);

    // Pedestal base ring
    const baseRingGeo = new THREE.CylinderGeometry(
      style.rBot + 0.18,
      style.rBot + 0.26,
      0.10,
      36
    );
    geos.push(baseRingGeo);
    const baseRing = new THREE.Mesh(baseRingGeo, porcelainMat);
    baseRing.position.y = 0.05;
    baseRing.castShadow = true;
    baseRing.receiveShadow = true;
    toilet.add(baseRing);

    // 2. Front half of the bowl: crystal-clear aquarium glass shell (z >= 0)
    const frontPts = [];
    for (let i = 0; i <= steps; i++) {
      const y = rimY - 0.02 - (i / steps) * (rimY - 0.02 - bowlBottomY);
      frontPts.push(new THREE.Vector2(bowlInnerRadius(y) + 0.015, y));
    }
    frontPts.push(new THREE.Vector2(style.rBot + 0.02, 0.36));
    frontPts.push(new THREE.Vector2(style.rBot + 0.15, 0.36));
    for (let i = 0; i <= steps; i++) {
      const y = bowlBottomY + (i / steps) * (rimY - 0.02 - bowlBottomY);
      frontPts.push(new THREE.Vector2(bowlInnerRadius(y) + 0.08, y));
    }
    const frontGlassGeo = new THREE.LatheGeometry(frontPts, 36, -Math.PI * 0.5, Math.PI);
    geos.push(frontGlassGeo);
    const frontGlass = new THREE.Mesh(frontGlassGeo, this.glassMat);
    frontGlass.renderOrder = 4;
    toilet.add(frontGlass);

    // 3. Full 360° Rim Collar
    const rimGeo = new THREE.TorusGeometry(rimR, 0.068, 18, 48);
    geos.push(rimGeo);
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.rotation.x = Math.PI * 0.5;
    rimMesh.position.y = rimY;
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;
    toilet.add(rimMesh);

    // 4. 3D Curved Siphon Pipe underneath bowl
    const siphonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, bowlBottomY + 0.02, 0),
      new THREE.Vector3(0, 0.28, 0),
      new THREE.Vector3(0, 0.16, -0.32),
      new THREE.Vector3(0, 0.34, style.tankZ * 0.65),
      new THREE.Vector3(0, 0.14, style.tankZ),
    ]);
    const siphonLiquidGeo = new THREE.TubeGeometry(siphonCurve, 28, 0.155, 16, false);
    const siphonLiquidMat = new THREE.MeshPhysicalMaterial({
      color: 0x2ec4ff,
      roughness: 0.12,
      transparent: true,
      opacity: 0.72,
      clearcoat: 0.8,
      depthWrite: false,
    });
    geos.push(siphonLiquidGeo);
    mats.push(siphonLiquidMat);
    this.siphonLiquidMesh = new THREE.Mesh(siphonLiquidGeo, siphonLiquidMat);
    this.siphonLiquidMesh.renderOrder = 1;
    toilet.add(this.siphonLiquidMesh);

    const siphonGeo = new THREE.TubeGeometry(siphonCurve, 28, 0.19, 18, false);
    const siphonMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff5ff,
      roughness: 0.08,
      transparent: true,
      opacity: 0.30,
      clearcoat: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    geos.push(siphonGeo);
    mats.push(siphonMat);
    const siphonMesh = new THREE.Mesh(siphonGeo, siphonMat);
    siphonMesh.renderOrder = 2;
    toilet.add(siphonMesh);

    // 5. Toilet Tank scaled to active style
    const tankBottomY = rimY - 0.30;
    const pedH = tankBottomY + 0.03;
    const tankPedGeo = new THREE.BoxGeometry(style.tankW * 0.61, pedH, 0.44);
    geos.push(tankPedGeo);
    const tankPedestal = new THREE.Mesh(tankPedGeo, porcelainMat);
    tankPedestal.position.set(0, pedH * 0.5, style.tankZ);
    tankPedestal.castShadow = true;
    tankPedestal.receiveShadow = true;
    toilet.add(tankPedestal);

    const tankBodyGeo = new THREE.BoxGeometry(style.tankW, style.tankH, 0.52);
    geos.push(tankBodyGeo);
    const tankBody = new THREE.Mesh(tankBodyGeo, porcelainMat);
    tankBody.position.set(0, tankBottomY + style.tankH * 0.5, style.tankZ);
    tankBody.castShadow = true;
    tankBody.receiveShadow = true;
    toilet.add(tankBody);

    const tankLidY = tankBottomY + style.tankH + 0.03;
    const tankLidGeo = new THREE.BoxGeometry(style.tankW + 0.08, 0.10, 0.58);
    geos.push(tankLidGeo);
    const tankLid = new THREE.Mesh(tankLidGeo, porcelainMat);
    tankLid.position.set(0, tankLidY, style.tankZ);
    tankLid.castShadow = true;
    tankLid.receiveShadow = true;
    toilet.add(tankLid);

    // Cute 3D Golden Crown on Royal Throne tank lid
    if (style.crown) {
      const crownGroup = new THREE.Group();
      crownGroup.position.set(0, tankLidY + 0.14, style.tankZ);
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xffd43b,
        metalness: 0.86,
        roughness: 0.18,
        emissive: 0x664400,
        emissiveIntensity: 0.2,
      });
      const gemMat = new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: 0x990000,
        roughness: 0.12,
      });
      mats.push(goldMat, gemMat);

      const bandGeo = new THREE.CylinderGeometry(0.18, 0.15, 0.11, 18);
      const spikeGeo = new THREE.ConeGeometry(0.052, 0.13, 10);
      const gemGeo = new THREE.SphereGeometry(0.042, 12, 10);
      geos.push(bandGeo, spikeGeo, gemGeo);

      const band = new THREE.Mesh(bandGeo, goldMat);
      band.castShadow = true;
      crownGroup.add(band);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = new THREE.Mesh(spikeGeo, goldMat);
        spike.position.set(Math.cos(a) * 0.135, 0.10, Math.sin(a) * 0.135);
        spike.castShadow = true;
        crownGroup.add(spike);
      }

      const frontGem = new THREE.Mesh(gemGeo, gemMat);
      frontGem.position.set(0, 0.0, 0.17);
      crownGroup.add(frontGem);
      toilet.add(crownGroup);
    }

    // Raised toilet seat & lid leaning back against tank
    const seatScale = rimR / 0.84;
    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, rimY + 0.05, Math.max(style.tankZ + 0.30, -rimR + 0.15));
    lidGroup.rotation.x = -0.18;

    const raisedSeatGeo = new THREE.TorusGeometry(0.76 * seatScale, 0.055, 14, 36);
    geos.push(raisedSeatGeo);
    const raisedSeat = new THREE.Mesh(raisedSeatGeo, rimMat);
    raisedSeat.scale.set(0.76, 0.62, 1.0);
    raisedSeat.position.set(0, 0.50 * seatScale, 0.04);
    raisedSeat.castShadow = true;
    lidGroup.add(raisedSeat);

    const raisedCoverGeo = new THREE.CylinderGeometry(
      0.62 * seatScale,
      0.62 * seatScale,
      0.04,
      32
    );
    geos.push(raisedCoverGeo);
    const raisedCover = new THREE.Mesh(raisedCoverGeo, porcelainMat);
    raisedCover.rotation.x = Math.PI * 0.5;
    raisedCover.scale.set(0.95, 1.0, 0.78);
    raisedCover.position.set(0, 0.50 * seatScale, -0.02);
    raisedCover.castShadow = true;
    lidGroup.add(raisedCover);
    toilet.add(lidGroup);

    // 6. Interactive Animated Flush Handle
    this.flushHandlePivot = new THREE.Group();
    this.flushHandlePivot.position.set(
      -style.tankW * 0.39,
      tankBottomY + style.tankH - 0.18,
      style.tankZ + 0.27
    );

    const collarGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.04, 16);
    const stemGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.16, 12);
    const gripGeo = new THREE.CapsuleGeometry(0.026, 0.08, 8, 12);
    const hitGeo = new THREE.SphereGeometry(0.14, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    geos.push(collarGeo, stemGeo, gripGeo, hitGeo);
    mats.push(hitMat);

    const collar = new THREE.Mesh(collarGeo, handleMat);
    collar.rotation.x = Math.PI * 0.5;
    this.flushHandlePivot.add(collar);

    const leverStem = new THREE.Mesh(stemGeo, handleMat);
    leverStem.rotation.z = Math.PI * 0.5;
    leverStem.position.set(-0.07, 0, 0.035);
    this.flushHandlePivot.add(leverStem);

    const grip = new THREE.Mesh(gripGeo, handleMat);
    grip.rotation.z = Math.PI * 0.5;
    grip.position.set(-0.14, 0, 0.035);
    grip.castShadow = true;
    this.flushHandlePivot.add(grip);

    const handleHit = new THREE.Mesh(hitGeo, hitMat);
    handleHit.position.set(-0.08, 0, 0.03);
    this.flushHandlePivot.add(handleHit);

    this.flushHandleMesh = grip;
    this.flushHandleHitTargets = [collar, leverStem, grip, handleHit];
    toilet.add(this.flushHandlePivot);

    // 7. Glossy translucent cascading waterfall curtain around exterior bowl
    const rimOuterEdge = bowlInnerRadius(rimY) + 0.135;
    const curtainPts = [
      new THREE.Vector2(bowlInnerRadius(rimY) + 0.03, rimY + 0.055),
      new THREE.Vector2(rimOuterEdge + 0.012, rimY + 0.035),
      new THREE.Vector2(rimOuterEdge + 0.024, rimY - 0.04),
    ];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const y = (rimY - 0.06) * (1 - t) + 0.03 * t;
      const wallR = y >= bowlBottomY ? bowlInnerRadius(y) + 0.155 : style.rBot + 0.27;
      const fallR = Math.max(wallR, rimOuterEdge + 0.025 + t * 0.085);
      curtainPts.push(new THREE.Vector2(fallR, y));
    }
    const curtainGeo = new THREE.LatheGeometry(curtainPts, 48);
    const curtainMat = new THREE.MeshPhysicalMaterial({
      map: this.curtainTex || null,
      color: 0x2ec4ff,
      roughness: 0.08,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    geos.push(curtainGeo);
    mats.push(curtainMat);

    this.overflowCurtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
    this.overflowCurtainMesh.visible = false;
    this.overflowCurtainMesh.renderOrder = 5;
    toilet.add(this.overflowCurtainMesh);

    // 8. Sync rim jets & clog ring to active toilet dimensions
    if (this.rimJetsGroup) {
      const jetR = bowlInnerRadius(rimY) - 0.10;
      const scaleXZ = jetR / 0.68;
      this.rimJetsGroup.scale.set(scaleXZ, 1, scaleXZ);
      this.rimJetsGroup.children.forEach((arc, i) => {
        arc.position.y = rimY - 0.10 - (i % 2) * 0.05;
      });
    }
    if (this.clogRing) {
      this.clogRing.position.y = bowlBottomY + 0.02;
    }

    this.scene.add(toilet);
  }

  _buildFluidSystem() {
    this.dyeSize = 64;
    this.dyeData = new Uint8Array(this.dyeSize * this.dyeSize * 4);
    this.dyeTexture = new THREE.DataTexture(
      this.dyeData,
      this.dyeSize,
      this.dyeSize,
      THREE.RGBAFormat
    );
    this.dyeTexture.minFilter = THREE.LinearFilter;
    this.dyeTexture.magFilter = THREE.LinearFilter;
    this.dyeTexture.colorSpace = THREE.SRGBColorSpace;
    this.dyeTexture.generateMipmaps = false;
    this.dyeTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.dyeTexture.wrapT = THREE.ClampToEdgeWrapping;

    const RADIAL_RINGS = 24;
    const ANGULAR_SEGS = 48;
    const VERT_RINGS = 10;
    this._fluidMeshDims = { RADIAL_RINGS, ANGULAR_SEGS, VERT_RINGS };

    // Precompute trig table for angular segments
    this._fluidCos = new Float32Array(ANGULAR_SEGS);
    this._fluidSin = new Float32Array(ANGULAR_SEGS);
    for (let s = 0; s < ANGULAR_SEGS; s++) {
      const theta = (s / ANGULAR_SEGS) * Math.PI * 2;
      this._fluidCos[s] = Math.cos(theta);
      this._fluidSin[s] = Math.sin(theta);
    }

    // 1. Top Wave Surface Mesh (polar disk with shared vertices)
    const topVertCount = 1 + RADIAL_RINGS * ANGULAR_SEGS;
    const topPositions = new Float32Array(topVertCount * 3);
    const topUvs = new Float32Array(topVertCount * 2);
    this._topVertMeta = new Float32Array(topVertCount * 3); // (rNorm, cosA, sinA)
    this._topVertMeta[0] = 0;
    this._topVertMeta[1] = 1;
    this._topVertMeta[2] = 0;

    for (let ring = 1; ring <= RADIAL_RINGS; ring++) {
      const rNorm = ring / RADIAL_RINGS;
      for (let s = 0; s < ANGULAR_SEGS; s++) {
        const vIdx = 1 + (ring - 1) * ANGULAR_SEGS + s;
        const m = vIdx * 3;
        this._topVertMeta[m] = rNorm;
        this._topVertMeta[m + 1] = this._fluidCos[s];
        this._topVertMeta[m + 2] = this._fluidSin[s];
      }
    }

    const topIndices = [];
    // Center fan (normals pointing +Y)
    for (let s = 0; s < ANGULAR_SEGS; s++) {
      const cur = 1 + s;
      const next = 1 + ((s + 1) % ANGULAR_SEGS);
      topIndices.push(0, next, cur);
    }
    // Concentric rings (normals pointing +Y)
    for (let ring = 1; ring < RADIAL_RINGS; ring++) {
      const innerBase = 1 + (ring - 1) * ANGULAR_SEGS;
      const outerBase = 1 + ring * ANGULAR_SEGS;
      for (let s = 0; s < ANGULAR_SEGS; s++) {
        const sNext = (s + 1) % ANGULAR_SEGS;
        const i0 = innerBase + s;
        const i1 = innerBase + sNext;
        const o0 = outerBase + s;
        const o1 = outerBase + sNext;
        topIndices.push(i0, i1, o0, i1, o1, o0);
      }
    }

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.BufferAttribute(topPositions, 3));
    topGeo.setAttribute('uv', new THREE.BufferAttribute(topUvs, 2));
    topGeo.setIndex(topIndices);

    const topMat = new THREE.MeshPhysicalMaterial({
      map: this.dyeTexture,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });

    this.waterTopMesh = new THREE.Mesh(topGeo, topMat);
    this.waterTopMesh.renderOrder = 2;
    this.scene.add(this.waterTopMesh);

    // 2. Continuous 3D Liquid Volume Side Wall + Bottom Cap
    const volVertCount = (VERT_RINGS + 1) * ANGULAR_SEGS + 1;
    const volPositions = new Float32Array(volVertCount * 3);
    const volUvs = new Float32Array(volVertCount * 2);
    const volIndices = [];

    for (let r = 0; r < VERT_RINGS; r++) {
      const rowA = r * ANGULAR_SEGS;
      const rowB = (r + 1) * ANGULAR_SEGS;
      for (let s = 0; s < ANGULAR_SEGS; s++) {
        const sNext = (s + 1) % ANGULAR_SEGS;
        const a0 = rowA + s;
        const b0 = rowA + sNext;
        const a1 = rowB + s;
        const b1 = rowB + sNext;
        volIndices.push(a0, b0, a1, b0, b1, a1);
      }
    }

    const botRingBase = VERT_RINGS * ANGULAR_SEGS;
    const botCenterIdx = (VERT_RINGS + 1) * ANGULAR_SEGS;
    for (let s = 0; s < ANGULAR_SEGS; s++) {
      const sNext = (s + 1) % ANGULAR_SEGS;
      volIndices.push(botCenterIdx, botRingBase + s, botRingBase + sNext);
    }

    const volGeo = new THREE.BufferGeometry();
    volGeo.setAttribute('position', new THREE.BufferAttribute(volPositions, 3));
    volGeo.setAttribute('uv', new THREE.BufferAttribute(volUvs, 2));
    volGeo.setIndex(volIndices);

    const volMat = new THREE.MeshPhysicalMaterial({
      map: this.dyeTexture,
      roughness: 0.10,
      metalness: 0.0,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.waterVolumeMesh = new THREE.Mesh(volGeo, volMat);
    this.waterVolumeMesh.renderOrder = 2;
    this.scene.add(this.waterVolumeMesh);

    // Animated translucent swirling rim-jet streams shown during flush
    this.rimJetsGroup = new THREE.Group();
    this.rimJetsGroup.visible = false;
    const jetMat = new THREE.MeshStandardMaterial({
      color: 0x9be7ff,
      emissive: 0x2eb9ff,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.15,
      depthWrite: false,
    });
    const rimY = getRimY();
    const jetGeo = new THREE.TorusGeometry(0.68, 0.026, 8, 20, Math.PI * 0.24);
    for (let i = 0; i < 8; i++) {
      const arc = new THREE.Mesh(jetGeo, jetMat);
      arc.rotation.x = Math.PI * 0.5 + 0.18;
      arc.rotation.z = (i / 8) * Math.PI * 2;
      arc.position.y = rimY - 0.10 - (i % 2) * 0.05;
      this.rimJetsGroup.add(arc);
    }
    this.rimJetMat = jetMat;
    this.scene.add(this.rimJetsGroup);

    const splashMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.05,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    this.splashDropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), splashMat, 180);
    this.splashDropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.splashDropMesh.count = 0;
    this.splashDropMesh.renderOrder = 3;
    tmpColor.setRGB(0.4, 0.85, 1.0);
    for (let i = 0; i < 180; i++) this.splashDropMesh.setColorAt(i, tmpColor);
    this.splashDropMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.splashDropMesh);
  }

  _buildPlungerMesh() {
    this.plungerGroup = new THREE.Group();
    this.plungerGroup.visible = false;

    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.96, 14),
      new THREE.MeshStandardMaterial({ color: 0xe09f5a, roughness: 0.55 })
    );
    handle.position.y = 0.58;
    handle.castShadow = true;
    this.plungerGroup.add(handle);

    const handleTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xd08940, roughness: 0.5 })
    );
    handleTip.position.y = 1.06;
    this.plungerGroup.add(handleTip);

    this.plungerCupGroup = new THREE.Group();
    const rubberMat = new THREE.MeshPhysicalMaterial({
      color: 0xe63946,
      roughness: 0.28,
      clearcoat: 0.45,
    });
    const cup = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      rubberMat
    );
    cup.position.y = -0.02;
    cup.castShadow = true;
    this.plungerCupGroup.add(cup);

    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(0.172, 0.022, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0xc1121f, roughness: 0.35 })
    );
    lip.rotation.x = Math.PI * 0.5;
    lip.position.y = -0.02;
    this.plungerCupGroup.add(lip);

    this.plungerGroup.add(this.plungerCupGroup);
    this.scene.add(this.plungerGroup);
  }

  _buildClogIndicator() {
    this.clogRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.024, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0xff3b3b,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.75,
      })
    );
    this.clogRing.rotation.x = Math.PI * 0.5;
    this.clogRing.position.y = getBowlBottomY() + 0.02;
    this.clogRing.visible = false;
    this.scene.add(this.clogRing);
  }

  _buildOverflowSystem() {
    this.curtainTex = createWaterfallTexture();

    const puddleGeo = new THREE.CylinderGeometry(1, 1, 0.012, 40);
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x2ec4ff,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.overflowPuddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
    this.overflowPuddleMesh.position.set(0, 0.028, 0.08);
    this.overflowPuddleMesh.visible = false;
    this.overflowPuddleMesh.renderOrder = 3;
    this.scene.add(this.overflowPuddleMesh);
  }

  _createPoopFace(scale, zOffset) {
    const face = new THREE.Group();
    face.position.set(0, 0, zOffset);

    const eyeGeo = this._eyeWhiteGeo;
    const pupilGeo = this._eyePupilGeo;

    const leftEye = new THREE.Mesh(eyeGeo, this._eyeWhiteMat);
    leftEye.scale.setScalar(0.24 * scale);
    leftEye.position.set(-0.26 * scale, 0.14 * scale, 0);

    const rightEye = new THREE.Mesh(eyeGeo, this._eyeWhiteMat);
    rightEye.scale.setScalar(0.24 * scale);
    rightEye.position.set(0.26 * scale, 0.14 * scale, 0);

    const leftPupil = new THREE.Mesh(pupilGeo, this._eyePupilMat);
    leftPupil.scale.setScalar(0.125 * scale);
    leftPupil.position.set(-0.25 * scale, 0.14 * scale, 0.16 * scale);

    const rightPupil = new THREE.Mesh(pupilGeo, this._eyePupilMat);
    rightPupil.scale.setScalar(0.125 * scale);
    rightPupil.position.set(0.25 * scale, 0.14 * scale, 0.16 * scale);

    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.14 * scale, 0.036 * scale, 8, 16, Math.PI),
      this._eyePupilMat
    );
    mouth.rotation.z = Math.PI;
    mouth.position.set(0, -0.06 * scale, 0.04 * scale);

    face.add(leftEye, rightEye, leftPupil, rightPupil, mouth);
    face.userData = { leftEye, rightEye, leftPupil, rightPupil, mouth };
    return face;
  }

  _createPoopGroup(p) {
    const group = new THREE.Group();
    const spec = p.spec;

    const makeBodyMat = (hex) => {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: spec.shimmer ? 0.18 : 0.34,
        metalness: spec.shimmer ? 0.82 : 0.05,
      });
      if (spec.glowColor) {
        mat.emissive = new THREE.Color(spec.glowColor);
        mat.emissiveIntensity = p.typeId === 'toxic' ? 0.45 : 0.22;
      }
      return mat;
    };

    if (spec.shape === 'swirl') {
      const r = spec.radius;
      const rainbowColors = ['#ff6ec7', '#c77dff', '#70d6ff', '#ffe66d'];
      const tiers = [
        { rad: r * 0.96, h: r * 0.50, y: -r * 0.36, col: spec.rainbow ? rainbowColors[0] : spec.baseColor },
        { rad: r * 0.72, h: r * 0.44, y: 0.0, col: spec.rainbow ? rainbowColors[1] : spec.baseColor },
        { rad: r * 0.46, h: r * 0.38, y: r * 0.34, col: spec.rainbow ? rainbowColors[2] : spec.lightColor },
      ];

      tiers.forEach((t) => {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1, 18, 14),
          makeBodyMat(t.col)
        );
        mesh.scale.set(t.rad, t.h, t.rad);
        mesh.position.y = t.y;
        mesh.castShadow = true;
        group.add(mesh);
      });

      // Top soft-serve curl tip
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.28, r * 0.42, 14),
        makeBodyMat(spec.rainbow ? rainbowColors[3] : spec.lightColor)
      );
      tip.position.set(r * 0.05, r * 0.66, 0);
      tip.rotation.z = -0.28;
      tip.castShadow = true;
      group.add(tip);

      // Royal gold crown for Méga Colosse
      if (spec.crown) {
        const crown = new THREE.Group();
        crown.position.set(0, r * 0.92, 0);
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xffd43b,
          metalness: 0.85,
          roughness: 0.18,
          emissive: 0x664400,
          emissiveIntensity: 0.18,
        });
        const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.28, r * 0.18, 14), goldMat);
        crown.add(band);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(r * 0.09, r * 0.22, 8), goldMat);
          spike.position.set(Math.cos(a) * r * 0.24, r * 0.17, Math.sin(a) * r * 0.24);
          crown.add(spike);
        }
        const gem = new THREE.Mesh(
          new THREE.SphereGeometry(r * 0.08, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0x990000, roughness: 0.1 })
        );
        gem.position.set(0, 0, r * 0.30);
        crown.add(gem);
        group.add(crown);
      }

      // Unicorn horn for Le Licorne
      if (spec.rainbow) {
        const horn = new THREE.Mesh(
          new THREE.ConeGeometry(r * 0.13, r * 0.48, 12),
          new THREE.MeshStandardMaterial({
            color: 0xffe066,
            metalness: 0.6,
            roughness: 0.2,
            emissive: 0xffa6e6,
            emissiveIntensity: 0.25,
          })
        );
        horn.position.set(0, r * 0.94, r * 0.10);
        horn.rotation.x = 0.22;
        group.add(horn);
      }

      const face = this._createPoopFace(r, r * 0.66);
      face.position.y = r * 0.02;
      group.add(face);
      group.userData.face = face;
    } else if (spec.shape === 'chain') {
      // Articulated segments + connecting capsules in world coordinates
      const segMeshes = [];
      const linkMeshes = [];
      const mat = makeBodyMat(spec.baseColor);
      const segGeo = new THREE.SphereGeometry(1, 14, 12);
      const linkGeo = new THREE.CylinderGeometry(1, 1, 1, 10);

      for (let i = 0; i < p.nodes.length; i++) {
        const s = new THREE.Mesh(segGeo, mat);
        s.scale.setScalar(p.nodes[i].r);
        s.castShadow = true;
        group.add(s);
        segMeshes.push(s);

        if (i < p.nodes.length - 1) {
          const link = new THREE.Mesh(linkGeo, mat);
          link.castShadow = true;
          group.add(link);
          linkMeshes.push(link);
        }
      }

      const headR = p.nodes[0].r;
      const face = this._createPoopFace(headR * 1.15, headR * 0.88);
      segMeshes[0].add(face);
      group.userData.face = face;
      group.userData.segMeshes = segMeshes;
      group.userData.linkMeshes = linkMeshes;
    } else {
      // Pebble
      const r = p.nodes[0].r;
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(r, 14, 12),
        makeBodyMat(spec.baseColor)
      );
      body.scale.set(1.06, 0.86, 1.0);
      body.castShadow = true;
      group.add(body);

      const face = this._createPoopFace(r * 1.05, r * 0.88);
      group.add(face);
      group.userData.face = face;
    }

    this.scene.add(group);
    return group;
  }

  _updatePoopExpression(face, p, time) {
    if (!face || !face.userData) return;
    const { leftEye, rightEye, leftPupil, rightPupil, mouth } = face.userData;
    const isBlinking = p.blinkTimer < 0.14;
    const eyeScaleY = isBlinking ? 0.15 : 1.0;

    leftEye.scale.y = leftEye.scale.x * eyeScaleY;
    rightEye.scale.y = rightEye.scale.x * eyeScaleY;
    leftPupil.visible = !isBlinking;
    rightPupil.visible = !isBlinking;

    if (p.expression === 'dizzy') {
      const wob = Math.sin(time * 18 + p.id) * 0.04 * p.spec.radius;
      leftPupil.position.y = leftEye.position.y + wob;
      rightPupil.position.y = rightEye.position.y - wob;
      mouth.scale.set(0.85, 1.3, 1);
    } else if (p.expression === 'shocked') {
      leftPupil.position.y = leftEye.position.y;
      rightPupil.position.y = rightEye.position.y;
      mouth.scale.set(0.7, 1.6, 1);
    } else {
      leftPupil.position.y = leftEye.position.y;
      rightPupil.position.y = rightEye.position.y;
      mouth.scale.set(1, 1, 1);
    }
  }

  _syncPoops(entities, time) {
    const alive = new Set();
    for (const p of entities.poops) {
      alive.add(p.id);
      let group = this.poopMeshes.get(p.id);
      if (!group) {
        group = this._createPoopGroup(p);
        this.poopMeshes.set(p.id, group);
      }

      if (p.spec.shape === 'chain') {
        group.position.set(0, 0, 0);
        group.rotation.set(0, 0, 0);
        const { segMeshes, linkMeshes } = group.userData;
        for (let i = 0; i < p.nodes.length; i++) {
          const n = p.nodes[i];
          segMeshes[i].position.set(n.x, n.y, n.z);
        }
        // Face head toward camera/movement
        if (p.nodes.length >= 2) {
          const a = p.nodes[0];
          const b = p.nodes[1];
          segMeshes[0].rotation.y = Math.atan2(a.x - b.x, a.z - b.z) * 0.35;
        }
        for (let i = 0; i < linkMeshes.length; i++) {
          const a = p.nodes[i];
          const b = p.nodes[i + 1];
          tmpVecA.set(a.x, a.y, a.z);
          tmpVecB.set(b.x, b.y, b.z);
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          const midZ = (a.z + b.z) * 0.5;
          const len = tmpVecA.distanceTo(tmpVecB);
          const link = linkMeshes[i];
          link.position.set(midX, midY, midZ);
          link.scale.set(a.r * 0.88, Math.max(0.01, len), a.r * 0.88);
          tmpVecB.sub(tmpVecA).normalize();
          tmpQuat.setFromUnitVectors(UP_AXIS, tmpVecB);
          link.quaternion.copy(tmpQuat);
        }
      } else {
        const n0 = p.nodes[0];
        group.position.set(n0.x, n0.y, n0.z);
        group.rotation.set(p.tiltX || 0, p.yaw || 0, p.tiltZ || 0);
      }

      this._updatePoopExpression(group.userData.face, p, time);
    }

    for (const [id, group] of this.poopMeshes.entries()) {
      if (!alive.has(id)) {
        this.scene.remove(group);
        this.poopMeshes.delete(id);
      }
    }
  }

  _createPaperMesh(tp) {
    const segs = tp.nodes.length;
    const verts = new Float32Array(segs * 2 * 3);
    const indices = [];
    for (let i = 0; i < segs - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  _syncPapers(entities) {
    const alive = new Set();
    for (const tp of entities.papers) {
      alive.add(tp.id);
      let mesh = this.paperMeshes.get(tp.id);
      if (!mesh) {
        mesh = this._createPaperMesh(tp);
        this.paperMeshes.set(tp.id, mesh);
      }

      const posAttr = mesh.geometry.getAttribute('position');
      const arr = posAttr.array;
      const halfW = 0.075;

      for (let i = 0; i < tp.nodes.length; i++) {
        const cur = tp.nodes[i];
        const prev = tp.nodes[Math.max(0, i - 1)];
        const next = tp.nodes[Math.min(tp.nodes.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz);
        // Perpendicular horizontal ribbon width vector
        let wx = 0;
        let wz = halfW;
        if (len > 1e-4) {
          wx = (-tz / len) * halfW;
          wz = (tx / len) * halfW;
        }
        const idx = i * 6;
        arr[idx] = cur.x - wx;
        arr[idx + 1] = cur.y;
        arr[idx + 2] = cur.z - wz;
        arr[idx + 3] = cur.x + wx;
        arr[idx + 4] = cur.y;
        arr[idx + 5] = cur.z + wz;
      }
      posAttr.needsUpdate = true;
      mesh.geometry.computeVertexNormals();

      mesh.material.color.setRGB(
        tp.tint[0] / 255,
        tp.tint[1] / 255,
        tp.tint[2] / 255
      );
      mesh.material.roughness = 0.85 - tp.soggy * 0.45;
    }

    for (const [id, mesh] of this.paperMeshes.entries()) {
      if (!alive.has(id)) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        this.scene.remove(mesh);
        this.paperMeshes.delete(id);
      }
    }
  }

  _syncFxAndPopups(entities) {
    // 1. FX Sprites (bubbles, sparkles, steam)
    while (this.fxSprites.length < entities.fx.length) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.particleTex,
          transparent: true,
          depthWrite: false,
        })
      );
      this.scene.add(sp);
      this.fxSprites.push(sp);
    }

    for (let i = 0; i < this.fxSprites.length; i++) {
      const sp = this.fxSprites[i];
      if (i >= entities.fx.length) {
        sp.visible = false;
        continue;
      }
      const f = entities.fx[i];
      const alpha = clamp(f.life / Math.max(f.maxLife, 0.01), 0, 1);
      sp.visible = true;
      sp.position.set(f.x, f.y, f.z);
      const sz = f.radius * (f.kind === 'steam' ? 3.8 : 2.6);
      sp.scale.set(sz, sz, 1);
      sp.material.color.set(f.color.startsWith('rgba') ? '#ffffff' : f.color);
      sp.material.opacity = alpha * (f.kind === 'steam' ? 0.55 : 0.85);
    }

    // 2. Floating Comic Text Popups
    while (this.popupSprites.length < entities.popups.length) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, depthTest: false })
      );
      sp.renderOrder = 10;
      this.scene.add(sp);
      this.popupSprites.push(sp);
    }

    for (let i = 0; i < this.popupSprites.length; i++) {
      const sp = this.popupSprites[i];
      if (i >= entities.popups.length) {
        sp.visible = false;
        continue;
      }
      const pop = entities.popups[i];
      const key = `${pop.text}|${pop.color}`;
      let tex = this.popupTexCache.get(key);
      if (!tex) {
        if (this.popupTexCache.size > 48) {
          const firstKey = this.popupTexCache.keys().next().value;
          this.popupTexCache.get(firstKey)?.dispose();
          this.popupTexCache.delete(firstKey);
        }
        tex = createPopupTexture(pop.text, pop.color);
        this.popupTexCache.set(key, tex);
      }
      if (sp.material.map !== tex) {
        sp.material.map = tex;
        sp.material.needsUpdate = true;
      }
      const alpha = clamp(pop.life / Math.max(pop.maxLife, 0.01), 0, 1);
      sp.visible = true;
      sp.position.set(pop.x, pop.y, pop.z);
      const s = 0.82 * (pop.scale || 1.0);
      sp.scale.set(s * 1.4, s * 0.42, 1);
      sp.material.opacity = alpha;
    }
  }

  _syncSplashDrops(entities) {
    if (!this.splashDropMesh) return;
    const drops = entities.splashDrops || [];
    const count = Math.min(drops.length, 180);

    for (let i = 0; i < count; i++) {
      const d = drops[i];
      tmpObj.position.set(d.x, d.y, d.z);

      const speed = Math.hypot(d.vx, d.vy, d.vz);
      if (speed > 0.05) {
        tmpVecA.set(d.vx / speed, d.vy / speed, d.vz / speed);
        tmpQuat.setFromUnitVectors(UP_AXIS, tmpVecA);
        tmpObj.quaternion.copy(tmpQuat);
      } else {
        tmpObj.quaternion.identity();
      }

      tmpObj.scale.set(
        d.r * 0.85,
        d.r * (1.0 + Math.min(speed * 0.42, 2.2)),
        d.r * 0.85
      );
      tmpObj.updateMatrix();
      this.splashDropMesh.setMatrixAt(i, tmpObj.matrix);

      tmpColor.setRGB(
        (d.rgb[0] * 0.75 + 255 * 0.25) / 255,
        (d.rgb[1] * 0.75 + 255 * 0.25) / 255,
        (d.rgb[2] * 0.75 + 255 * 0.25) / 255
      );
      this.splashDropMesh.setColorAt(i, tmpColor);
    }

    this.splashDropMesh.count = count;
    this.splashDropMesh.instanceMatrix.needsUpdate = true;
    if (this.splashDropMesh.instanceColor) {
      this.splashDropMesh.instanceColor.needsUpdate = true;
    }
  }

  sync(fluid, entities, flushState, handlePull = 0, time = 0, pourJetIntensity = 0) {
    // Smooth camera reset animation if active
    if (this.resettingCamera) {
      this.camera.position.lerp(DEFAULT_CAM_POS, 0.14);
      this.controls.target.lerp(DEFAULT_CAM_TARGET, 0.14);
      if (
        this.camera.position.distanceTo(DEFAULT_CAM_POS) < 0.015 &&
        this.controls.target.distanceTo(DEFAULT_CAM_TARGET) < 0.015
      ) {
        this.camera.position.copy(DEFAULT_CAM_POS);
        this.controls.target.copy(DEFAULT_CAM_TARGET);
        this.resettingCamera = false;
      }
    }
    this.controls.update();

    // 1. Update advected 64x64 dye texture, siphon core color, and 3D continuous liquid meshes
    fluid.fillDyeTextureBytes(this.dyeData);
    this.dyeTexture.needsUpdate = true;

    const stats = fluid.getWaterStats();
    if (this.siphonLiquidMesh) {
      this.siphonLiquidMesh.material.color.setRGB(
        stats.rgb[0] / 255,
        stats.rgb[1] / 255,
        stats.rgb[2] / 255
      );
    }

    const rimY = getRimY();
    const bowlBottomY = getBowlBottomY();
    const { RADIAL_RINGS, ANGULAR_SEGS, VERT_RINGS } = this._fluidMeshDims;
    const invSpan = 1.0 / (2 * fluid.gridHalf);
    const topMaxR = Math.max(
      0.06,
      bowlInnerRadius(clamp(fluid.baseLevel, bowlBottomY, rimY)) - 0.008
    );

    // Update top wave surface vertices & UVs
    const topGeo = this.waterTopMesh.geometry;
    const topPosAttr = topGeo.getAttribute('position');
    const topUvAttr = topGeo.getAttribute('uv');
    const topPos = topPosAttr.array;
    const topUv = topUvAttr.array;
    const meta = this._topVertMeta;
    const topVertCount = 1 + RADIAL_RINGS * ANGULAR_SEGS;

    for (let i = 0; i < topVertCount; i++) {
      const m = i * 3;
      const r = meta[m] * topMaxR;
      const x = r * meta[m + 1];
      const z = r * meta[m + 2];
      const y = fluid.getSurfaceHeightAt(x, z);

      topPos[m] = x;
      topPos[m + 1] = y;
      topPos[m + 2] = z;

      const u2 = i * 2;
      topUv[u2] = clamp(x * invSpan + 0.5, 0, 1);
      topUv[u2 + 1] = clamp(z * invSpan + 0.5, 0, 1);
    }
    topPosAttr.needsUpdate = true;
    topUvAttr.needsUpdate = true;
    topGeo.computeVertexNormals();

    // Update 3D liquid volume side wall & bottom cap stitched seamlessly to top perimeter
    const volGeo = this.waterVolumeMesh.geometry;
    const volPosAttr = volGeo.getAttribute('position');
    const volUvAttr = volGeo.getAttribute('uv');
    const volPos = volPosAttr.array;
    const volUv = volUvAttr.array;
    const botY = bowlBottomY + 0.01;

    for (let s = 0; s < ANGULAR_SEGS; s++) {
      const cosA = this._fluidCos[s];
      const sinA = this._fluidSin[s];
      const rimX = topMaxR * cosA;
      const rimZ = topMaxR * sinA;
      const surfY = Math.max(botY + 0.004, fluid.getSurfaceHeightAt(rimX, rimZ));

      for (let ring = 0; ring <= VERT_RINGS; ring++) {
        const t = ring / VERT_RINGS;
        const y = surfY + (botY - surfY) * t;
        const r = ring === 0 ? topMaxR : Math.max(0.04, bowlInnerRadius(y) - 0.008);
        const x = r * cosA;
        const z = r * sinA;

        const vIdx = ring * ANGULAR_SEGS + s;
        const p3 = vIdx * 3;
        volPos[p3] = x;
        volPos[p3 + 1] = y;
        volPos[p3 + 2] = z;

        const u2 = vIdx * 2;
        volUv[u2] = clamp(x * invSpan + 0.5, 0, 1);
        volUv[u2 + 1] = clamp(z * invSpan + 0.5, 0, 1);
      }
    }

    const botCenterIdx = (VERT_RINGS + 1) * ANGULAR_SEGS;
    volPos[botCenterIdx * 3] = 0;
    volPos[botCenterIdx * 3 + 1] = botY;
    volPos[botCenterIdx * 3 + 2] = 0;
    volUv[botCenterIdx * 2] = 0.5;
    volUv[botCenterIdx * 2 + 1] = 0.5;

    volPosAttr.needsUpdate = true;
    volUvAttr.needsUpdate = true;
    volGeo.computeVertexNormals();

    // 2. Swirling rim-jet streams when flushing or pouring water
    const activeJet = Math.max(flushState ? flushState.jetIntensity : 0, pourJetIntensity);
    if (activeJet > 0.05) {
      this.rimJetsGroup.visible = true;
      this.rimJetsGroup.rotation.y = time * 8.5;
      this.rimJetMat.opacity = clamp(activeJet * 0.62, 0, 0.72);
    } else {
      this.rimJetsGroup.visible = false;
    }

    // 2b. Overflow waterfall curtain & floor puddle
    const showCurtain =
      fluid.isOverflowing &&
      (pourJetIntensity > 0.05 || (flushState && flushState.cloggedFlush));
    if (this.overflowCurtainMesh) {
      this.overflowCurtainMesh.visible = Boolean(showCurtain);
      if (showCurtain) {
        this.overflowCurtainMesh.material.color.setRGB(
          stats.rgb[0] / 255,
          stats.rgb[1] / 255,
          stats.rgb[2] / 255
        );
        if (this.curtainTex) {
          this.curtainTex.offset.y = -(time * 2.4) % 1;
        }
        this.overflowCurtainMesh.material.opacity = 0.56 + 0.10 * Math.sin(time * 12);
      }
    }

    if (this.overflowPuddleMesh) {
      if (fluid.overflowAmount > 0.01) {
        this.overflowPuddleMesh.visible = true;
        const puddleScale = 0.55 + (1.85 - 0.55) * clamp(fluid.overflowAmount, 0, 1);
        const wobble = 1.0 + 0.015 * Math.sin(time * 5.0);
        this.overflowPuddleMesh.scale.set(
          puddleScale * wobble,
          1,
          puddleScale * (2.0 - wobble)
        );
        this.overflowPuddleMesh.material.color.setRGB(
          stats.rgb[0] / 255,
          stats.rgb[1] / 255,
          stats.rgb[2] / 255
        );
        this.overflowPuddleMesh.material.opacity = clamp(
          0.46 + fluid.overflowAmount * 0.34,
          0.46,
          0.78
        );
      } else {
        this.overflowPuddleMesh.visible = false;
      }
    }

    // 3. Animated chrome flush handle pull
    if (this.flushHandlePivot) {
      this.flushHandlePivot.rotation.z = clamp(handlePull, 0, 1.2) * 0.56;
    }

    // 4. Sync 3D poops, toilet paper, plunger, clog pulse, FX & popups
    this._syncPoops(entities, time);
    this._syncPapers(entities);

    if (entities.plunger.active) {
      this.plungerGroup.visible = true;
      this.plungerGroup.position.set(
        entities.plunger.x,
        entities.plunger.y,
        entities.plunger.z
      );
      const sq = clamp(entities.plunger.squish || 0, 0, 0.6);
      this.plungerCupGroup.scale.set(1 + sq * 0.35, 1 - sq * 0.45, 1 + sq * 0.35);
    } else {
      this.plungerGroup.visible = false;
    }

    if (entities.clogged) {
      this.clogRing.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(time * 7.5);
      this.clogRing.scale.setScalar(0.95 + pulse * 0.14);
      this.clogRing.material.opacity = 0.4 + pulse * 0.45;
    } else {
      this.clogRing.visible = false;
    }

    this._syncFxAndPopups(entities);
    this._syncSplashDrops(entities);
    this.renderer.render(this.scene, this.camera);
  }

  _updateNDC(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
  }

  /** Raycast onto a vertical play plane passing through (0,0,0) facing the camera horizontally */
  screenToPlayPlane(clientX, clientY) {
    this._updateNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const normal = tmpVecA.set(this.camera.position.x, 0, this.camera.position.z);
    if (normal.lengthSq() < 1e-4) {
      normal.set(0, 0, 1);
    } else {
      normal.normalize();
    }
    const plane = new THREE.Plane(normal, 0);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(plane, hit);
    if (!ok) {
      return { x: 0, y: 1.5, z: 0 };
    }
    return {
      x: clamp(hit.x, -2.4, 2.4),
      y: clamp(hit.y, 0.08, 3.3),
      z: clamp(hit.z, -1.8, 2.0),
    };
  }

  isPointerOnHandle(clientX, clientY) {
    if (!this.flushHandleHitTargets) return false;
    this._updateNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.flushHandleHitTargets, false);
    return hits.length > 0;
  }

  isPointerOnWallTP(clientX, clientY) {
    if (!this.wallTpRollMesh) return false;
    this._updateNDC(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(
      [this.wallTpRollMesh, this.wallTpFlapMesh],
      false
    );
    return hits.length > 0;
  }

  resetCamera() {
    this.resettingCamera = true;
  }

  resize() {
    this.width = Math.max(this.container.clientWidth || window.innerWidth, 1);
    this.height = Math.max(this.container.clientHeight || window.innerHeight, 1);
    const aspect = this.width / Math.max(1, this.height);
    this.camera.fov = aspect < 0.85 ? Math.min(64, 42 / Math.max(0.66, aspect)) : 42;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
  }
}
