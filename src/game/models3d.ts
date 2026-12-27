import * as THREE from 'three';
import { AA, AW_HALF, BF_MOVE, CH, GY, H, PT, W } from './constants';
import { createTextureSuite, type TextureSuite } from './textures3d';
import {
  createSculptedHead,
  createSculptedSkinnedArm,
  createSculptedSkinnedLeg,
  createSculptedTorso,
  poseSkinnedArm,
  poseSkinnedLeg,
  type BodyProportions,
  type SkinnedLimbHandle,
  type SkinnedTorsoHandle,
} from './anatomy3d';
import {
  CHARACTER_GLB_URLS,
  createGlbCharacterHandle,
  loadCharacterGlbFile,
  onCharacterGlbChange,
  poseGlbHumanoid,
  poseGlbStaticFighter,
  registerCharacterGlb,
  updateGlbWetTime,
  type GlbCharacterHandle,
} from './glbCharacter';
import {
  createCombatSpraySystem,
  createContactShadowMaterial,
  createGpuRainSystem,
  createInteriorBuildingMaterial,
  createNightIBLTexture,
  createProceduralSurfaceMaps,
  createVolumetricConeMaterial,
  createWetFloorMaterial,
  patchWallDustAndNormalFade,
  patchWetFighterMaterial,
  type CombatSpraySystem,
  type ContactShadowUniforms,
  type GpuRainSystem,
  type ProceduralSurfaceMaps,
  type WetFloorUniforms,
} from './shaders3d';
import { createPostProcessPipeline, type PostProcessPipeline } from './postprocessing3d';
import type { GraphicsQuality } from './controls';
import type { ArenaId, CharId, ClashState, DomainState, Fighter, MahoragaState } from './types';

export { CHARACTER_GLB_URLS, loadCharacterGlbFile, registerCharacterGlb };

export interface FighterPoseCache {
  bf: [number, number];
  ff: [number, number];
  bh: [number, number];
  fh: [number, number];
  lean: number;
  twist: number;
  bob: number;
  sa: number;
  footRotB: number;
  footRotF: number;
  squashX: number;
  squashY: number;
  coatSway: number;
  swordAlpha: number;
  wheelAngle: number;
  wingSpread: number;
}

export interface FighterRig {
  ch: CharId;
  props: BodyProportions;
  G: THREE.Group;
  O: THREE.Group;
  U: THREE.Group;
  Hd: THREE.Group;
  R: THREE.Group;
  proceduralRoot: THREE.Group;
  torso: SkinnedTorsoHandle;
  torsoShell?: SkinnedTorsoHandle;
  backArm: SkinnedLimbHandle;
  frontArm: SkinnedLimbHandle;
  backLeg: SkinnedLimbHandle;
  frontLeg: SkinnedLimbHandle;
  ac: THREE.MeshStandardMaterial;
  lt: THREE.PointLight;
  fxColor: THREE.Color;
  rg: THREE.Mesh[];
  sw?: THREE.Group;
  bladeTrail?: THREE.Mesh;
  blindfold?: THREE.Mesh;
  coatTailL?: THREE.Mesh;
  coatTailR?: THREE.Mesh;
  wheel?: THREE.Group;
  wingL?: THREE.Group;
  wingR?: THREE.Group;
  auraRing?: THREE.Mesh;
  auraCoreRing?: THREE.Mesh;
  eyes?: THREE.Mesh[];
  shadowUniforms: ContactShadowUniforms;
  glbHandle?: GlbCharacterHandle | null;
  unsubGlb?: () => void;
  wasAir?: boolean;
  pose: FighterPoseCache;
}

export interface MahoragaRig {
  G: THREE.Group;
  P: THREE.Group;
  sw: THREE.Group;
  ot: THREE.Group;
  H: THREE.Group;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

interface DynamicLightAnchor {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  arena: ArenaId | 'both';
}

interface VolumetricConeEntry {
  mat: THREE.ShaderMaterial;
  baseColor: THREE.Color;
  baseOpacity: number;
}

export interface Scene3DContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  refCam: THREE.PerspectiveCamera;
  reflectRT: THREE.WebGLRenderTarget;
  postProcess: PostProcessPipeline | null;
  arenaId: ArenaId;
  lightingPreset: 'night' | 'overcast';
  quality: GraphicsQuality;
  textures: TextureSuite;
  surfaceMaps: ProceduralSurfaceMaps;
  envRooftopRT: THREE.WebGLRenderTarget;
  envShrineRT: THREE.WebGLRenderTarget;
  envOvercastRT: THREE.WebGLRenderTarget;
  sharedTimeUniform: { value: number };
  domainMixUniform: { value: number };
  domainColorUniform: { value: THREE.Color };
  rooftopStage: THREE.Group;
  shrineStage: THREE.Group;
  hospitalStage: THREE.Group;
  megumiDomStage: THREE.Group;
  floorMeshes: THREE.Object3D[];
  wetFloorUniforms: WetFloorUniforms[];
  megumiShadowRings: THREE.Mesh[];
  rooftopSkyTex: THREE.CanvasTexture;
  shrineSkyTex: THREE.CanvasTexture;
  hospitalSkyTex: THREE.CanvasTexture;
  megumiSkyTex: THREE.CanvasTexture;
  rooftopFog: THREE.Fog;
  shrineFog: THREE.Fog;
  hospitalFog: THREE.Fog;
  megumiFog: THREE.Fog;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  dynamicLights: THREE.PointLight[];
  dynamicLightAnchors: DynamicLightAnchor[];
  volumetricCones: VolumetricConeEntry[];
  rainSystem: GpuRainSystem;
  spraySystem: CombatSpraySystem;
  shrineLanternLights: THREE.PointLight[];
  rooftopBeacons: THREE.Mesh[];
  liveRigs: Map<Fighter, FighterRig>;
  mahRig: MahoragaRig | null;
  fireLight: THREE.PointLight | null;
  isSoftwareGl: boolean;
  elapsedTime: number;
  camState: {
    x: number;
    y: number;
    z: number;
    lookX: number;
    lookY: number;
    fov: number;
    actionBlur: number;
    bloomBoost: number;
    userOffX: number;
    userOffY: number;
    targetOffX: number;
    targetOffY: number;
    lockOn: boolean;
  };
  setArena: (id: ArenaId) => void;
  setLightingPreset: (preset: 'night' | 'overcast') => void;
  setQuality: (q: GraphicsQuality) => void;
  setSize: (w: number, h: number) => void;
  setCameraLookOffset: (ox: number, oy: number, lockOn: boolean) => void;
  projectWorld: (gx: number, gy: number, out?: ProjectedPoint) => ProjectedPoint;
  dispose: () => void;
}

const CLASH_LIGHT_COLOR = new THREE.Color('#ff3a6a');
const BF_LIGHT_COLOR = new THREE.Color('#ff2442');
const BASE_ROOFTOP_FOG = new THREE.Color('#121834');
const BASE_SHRINE_FOG = new THREE.Color('#25153c');
const BASE_OVERCAST_FOG = new THREE.Color('#b6c2cf');
const BASE_MEGUMI_FOG = new THREE.Color('#04060d');
const _projVec = new THREE.Vector3();
const _tmpCol = new THREE.Color();
const _tmpCol2 = new THREE.Color();
const _refLook = new THREE.Vector3();

// Shared wet time uniform updated once per frame for all fighter clearcoat droplets
const _fighterWetTime = { value: 0 };

const mat = (c: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) => {
  const clean: THREE.MeshStandardMaterialParameters = { color: c, roughness: 0.85, metalness: 0.04 };
  for (const [k, v] of Object.entries(o)) {
    if (v !== undefined) {
      (clean as Record<string, unknown>)[k] = v;
    }
  }
  return new THREE.MeshStandardMaterial(clean);
};

/** Wet clearcoat MeshPhysicalMaterial for fighter skin, leather, armor & hair (Item 9) */
const wetFighterMat = (
  c: THREE.ColorRepresentation,
  o: THREE.MeshPhysicalMaterialParameters = {},
): THREE.MeshPhysicalMaterial => {
  const clean: THREE.MeshPhysicalMaterialParameters = {
    color: c,
    roughness: 0.85,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.14,
  };
  for (const [k, v] of Object.entries(o)) {
    if (v !== undefined) {
      (clean as Record<string, unknown>)[k] = v;
    }
  }
  const m = new THREE.MeshPhysicalMaterial(clean);
  patchWetFighterMaterial(m, _fighterWetTime);
  return m;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth01 = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
const easeOutQuart = (v: number) => 1 - Math.pow(1 - clamp01(v), 4);

/** Tekken-style multi-phase punch/slash curve: fast coil -> explosive snap -> hold -> recovery */
function attackCurve(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.16) return -Math.sin((p / 0.16) * Math.PI) * 0.34;
  if (p < 0.42) return easeOutQuart((p - 0.16) / 0.26);
  if (p < 0.58) return 1.0 - (p - 0.42) * 0.45;
  return (1 - smooth01((p - 0.58) / 0.42)) * 0.928;
}

/** Tekken-style kick curve: knee chamber -> rapid extension -> impact hold -> rechamber */
function kickCurve(p: number): { chamber: number; snap: number } {
  if (p <= 0 || p >= 1) return { chamber: 0, snap: 0 };
  if (p < 0.28) {
    return { chamber: smooth01(p / 0.28), snap: 0 };
  }
  if (p < 0.5) {
    const s = easeOutQuart((p - 0.28) / 0.22);
    return { chamber: 1, snap: s };
  }
  if (p < 0.66) {
    return { chamber: 1, snap: 1 };
  }
  const rec = 1 - smooth01((p - 0.66) / 0.34);
  return { chamber: rec, snap: rec * rec };
}

/** Sculpted contoured standing jacket collar / tailored garment rim */
function createStandCollarGeo(radiusBottom: number, radiusTop: number, height: number, frontGapRad = 0.55): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(radiusBottom, 0),
    new THREE.Vector2(radiusBottom * 1.04, height * 0.45),
    new THREE.Vector2(radiusTop, height * 0.92),
    new THREE.Vector2(radiusTop * 0.94, height),
  ];
  return new THREE.LatheGeometry(pts, 20, Math.PI * 0.5 + frontGapRad, Math.PI * 2 - frontGapRad * 2);
}

/** Sculpted flared coat panel / hakama skirt fold attached cleanly around pelvis */
function createCoatPanelGeo(widthZ: number, lengthY: number, curveDepth = 2.6): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-curveDepth * 0.4, 0);
  shape.quadraticCurveTo(curveDepth * 0.35, -lengthY * 0.5, curveDepth, -lengthY);
  shape.lineTo(curveDepth - 1.2, -lengthY);
  shape.quadraticCurveTo(curveDepth * 0.2, -lengthY * 0.5, -curveDepth * 0.4 - 1.2, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: widthZ,
    bevelEnabled: true,
    bevelThickness: 0.45,
    bevelSize: 0.35,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -widthZ * 0.5);
  return geo;
}

/** Contoured skeletal lower-jaw armor visor wrapping Mahoraga's mandible cleanly */
function createMandibleVisorGeo(scaleZ = 1): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(7.6 * scaleZ, -6.4),
    new THREE.Vector2(9.2 * scaleZ, -2.5),
    new THREE.Vector2(9.6 * scaleZ, 1.8),
    new THREE.Vector2(8.4 * scaleZ, 4.4),
  ];
  return new THREE.LatheGeometry(pts, 18, -Math.PI * 0.48, Math.PI * 0.96);
}

/** Curved tapered hair lock using ExtrudeGeometry for organic layered anime-realistic locks */
function createHairLockGeo(length: number, width: number, curve: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.quadraticCurveTo(-width * 0.42, length * 0.52, curve * 0.6, length);
  shape.quadraticCurveTo(width * 0.42 + curve * 0.25, length * 0.48, width * 0.5, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width * 0.55,
    bevelEnabled: true,
    bevelThickness: width * 0.12,
    bevelSize: width * 0.1,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -width * 0.275);
  return geo;
}

function mkRooftopSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  let z = 5;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);

  // Atmospheric deep midnight blue/purple sky with subtle warm city horizon glow
  const gr = x.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#050816');
  gr.addColorStop(0.38, '#0b122b');
  gr.addColorStop(0.7, '#1d1c42');
  gr.addColorStop(0.88, '#3a2244');
  gr.addColorStop(1, '#261b3e');
  x.fillStyle = gr;
  x.fillRect(0, 0, w, h);

  // Distant scattered stars above the cloud deck
  for (let i = 0; i < 160; i++) {
    x.globalAlpha = 0.22 + R() * 0.65;
    x.fillStyle = i % 6 === 0 ? '#a8dfff' : i % 9 === 0 ? '#ffd8e8' : '#e6efff';
    const sz = i % 13 === 0 ? 2.1 : 1.1;
    x.fillRect(R() * w, R() * h * 0.56, sz, sz);
  }
  x.globalAlpha = 1;

  // Soft moonlight bloom behind nocturnal rain clouds
  const mg = x.createRadialGradient(w * 0.78, h * 0.2, 12, w * 0.78, h * 0.2, 340);
  mg.addColorStop(0, 'rgba(206, 224, 255, 0.42)');
  mg.addColorStop(0.28, 'rgba(92, 130, 210, 0.20)');
  mg.addColorStop(0.65, 'rgba(54, 48, 112, 0.08)');
  mg.addColorStop(1, 'rgba(8, 12, 32, 0)');
  x.fillStyle = mg;
  x.fillRect(0, 0, w, h);

  // Subtle magenta/warm city light pollution rising from below
  const cg = x.createLinearGradient(0, h * 0.68, 0, h);
  cg.addColorStop(0, 'rgba(130, 62, 110, 0)');
  cg.addColorStop(0.65, 'rgba(182, 78, 108, 0.22)');
  cg.addColorStop(1, 'rgba(214, 112, 92, 0.34)');
  x.fillStyle = cg;
  x.fillRect(0, h * 0.68, w, h * 0.32);

  // Moody layered storm clouds
  for (let i = 0; i < 40; i++) {
    const cx = R() * w;
    const cy = h * (0.14 + R() * 0.58);
    const rx = 68 + R() * 165;
    const ry = 14 + R() * 28;
    const g2 = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
    g2.addColorStop(0, i % 3 === 0 ? 'rgba(64, 72, 118, 0.34)' : 'rgba(30, 38, 72, 0.38)');
    g2.addColorStop(1, 'rgba(10, 14, 32, 0)');
    x.save();
    x.translate(cx, cy);
    x.scale(1, ry / rx);
    x.translate(-cx, -cy);
    x.fillStyle = g2;
    x.beginPath();
    x.arc(cx, cy, rx, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  // Distant atmospheric skyline silhouette kept slightly brighter than deep night sky for crisp separation
  x.fillStyle = 'rgba(46, 54, 96, 0.85)';
  for (let bx = 0; bx < w; bx += 26) {
    const bh = 38 + R() * 92;
    x.fillRect(bx, h - bh, 22, bh);
  }
  // Tiny distant window lights on the skyline silhouette
  for (let i = 0; i < 90; i++) {
    const wx = Math.floor(R() * w);
    const wy = h - 10 - Math.floor(R() * 88);
    x.fillStyle = i % 3 === 0 ? 'rgba(110, 228, 255, 0.45)' : i % 3 === 1 ? 'rgba(255, 198, 128, 0.45)' : 'rgba(255, 108, 172, 0.4)';
    x.fillRect(wx, wy, 2.2, 2.2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mkShrineSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  let z = 19;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);

  const gr = x.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#070516');
  gr.addColorStop(0.42, '#170f34');
  gr.addColorStop(0.78, '#4a1d48');
  gr.addColorStop(1, '#311a44');
  x.fillStyle = gr;
  x.fillRect(0, 0, w, h);

  for (let i = 0; i < 150; i++) {
    x.globalAlpha = 0.25 + R() * 0.72;
    x.fillStyle = i % 7 === 0 ? '#ffd4e6' : '#dfe8ff';
    const sz = i % 11 === 0 ? 2.2 : 1.2;
    x.fillRect(R() * w, R() * h * 0.65, sz, sz);
  }
  x.globalAlpha = 1;

  const mx = w * 0.5;
  const my = h * 0.26;
  const mg = x.createRadialGradient(mx, my, 36, mx, my, 290);
  mg.addColorStop(0, 'rgba(255,244,248,0.96)');
  mg.addColorStop(0.24, 'rgba(255,190,210,0.48)');
  mg.addColorStop(0.55, 'rgba(180,85,160,0.2)');
  mg.addColorStop(1, 'rgba(25,14,48,0)');
  x.fillStyle = mg;
  x.fillRect(0, 0, w, h);

  // Full moon with faint crater shading
  x.fillStyle = '#fff5f8';
  x.beginPath();
  x.arc(mx, my, 58, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = 'rgba(210, 175, 195, 0.22)';
  [
    [-16, -10, 14],
    [14, 12, 18],
    [8, -22, 9],
  ].forEach(([cx, cy, cr]) => {
    x.beginPath();
    x.arc(mx + cx, my + cy, cr, 0, Math.PI * 2);
    x.fill();
  });

  for (let i = 0; i < 26; i++) {
    const cx = R() * w;
    const cy = h * (0.2 + R() * 0.45);
    const rx = 80 + R() * 165;
    const ry = 12 + R() * 20;
    const g2 = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
    g2.addColorStop(0, 'rgba(130,85,175,0.24)');
    g2.addColorStop(1, 'rgba(25,14,48,0)');
    x.save();
    x.translate(cx, cy);
    x.scale(1, ry / rx);
    x.translate(-cx, -cy);
    x.fillStyle = g2;
    x.beginPath();
    x.arc(cx, cy, rx, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  // Mountain ridge silhouette kept slightly lighter than upper night sky for clear horizon readability
  x.fillStyle = '#2d1c48';
  x.beginPath();
  x.moveTo(0, h);
  for (let px = 0; px <= w; px += 24) {
    const ridge = h * 0.68 - Math.sin(px * 0.008) * 36 - Math.cos(px * 0.021) * 18 - R() * 12;
    x.lineTo(px, ridge);
  }
  x.lineTo(w, h);
  x.closePath();
  x.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mkHospitalSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  let z = 31;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);

  const gr = x.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#5386ba');
  gr.addColorStop(0.5, '#9ac0e2');
  gr.addColorStop(1, '#e1eef8');
  x.fillStyle = gr;
  x.fillRect(0, 0, w, h);

  for (let i = 0; i < 38; i++) {
    const cx = R() * w;
    const cy = h * (0.12 + R() * 0.56);
    const rx = 70 + R() * 160;
    const ry = 16 + R() * 28;
    const g2 = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
    g2.addColorStop(0, 'rgba(255,255,255,0.75)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    x.save();
    x.translate(cx, cy);
    x.scale(1, ry / rx);
    x.translate(-cx, -cy);
    x.fillStyle = g2;
    x.beginPath();
    x.arc(cx, cy, rx, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  x.fillStyle = '#8fa4ba';
  for (let bx = 0; bx < w; bx += 46) {
    const bh = 55 + R() * 98;
    x.fillRect(bx, h - bh - 28, 40, bh + 28);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mkMegumiSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  let z = 67;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);

  const gr = x.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#020308');
  gr.addColorStop(0.55, '#070b18');
  gr.addColorStop(1, '#0d192b');
  x.fillStyle = gr;
  x.fillRect(0, 0, w, h);

  for (let i = 0; i < 28; i++) {
    const cx = R() * w;
    const cy = h * (0.12 + R() * 0.65);
    const rx = 80 + R() * 190;
    const ry = 18 + R() * 34;
    const g2 = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
    g2.addColorStop(0, i % 2 === 0 ? 'rgba(38, 175, 225, 0.14)' : 'rgba(85, 65, 160, 0.14)');
    g2.addColorStop(1, 'rgba(2, 3, 8, 0)');
    x.save();
    x.translate(cx, cy);
    x.scale(1, ry / rx);
    x.translate(-cx, -cy);
    x.fillStyle = g2;
    x.beginPath();
    x.arc(cx, cy, rx, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface StageBuildContext {
  surfaceMaps: ProceduralSurfaceMaps;
  sharedTimeUniform: { value: number };
  domainMixUniform: { value: number };
  domainColorUniform: { value: THREE.Color };
  floorMeshes: THREE.Object3D[];
  wetFloorUniforms: WetFloorUniforms[];
  dynamicLightAnchors: DynamicLightAnchor[];
  volumetricCones: VolumetricConeEntry[];
}

function buildHospitalStage(stage: THREE.Group, textures: TextureSuite, sb: StageBuildContext) {
  let z = 47;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);
  const M = (c: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0.04, ...o });
  const PZ = -3.0;
  const put = <T extends THREE.Object3D>(m: T, x: number, y: number, zz: number): T => {
    m.position.set(x, y, zz);
    stage.add(m);
    return m;
  };

  const { material: floorMat, uniforms: floorU } = createWetFloorMaterial(
    textures.hospitalPlaza.map,
    sb.surfaceMaps,
    '#aab6c6',
    10,
    5,
  );
  floorU.uWetness.value = 0.68;
  floorU.uReflectionStrength.value = 0.65;
  floorU.uRippleStrength.value = 0.45;
  floorU.uArenaTint.value.set('#334a68');
  const floor = new THREE.Mesh(new THREE.BoxGeometry(68, 1.6, 30), floorMat);
  put(floor, 0, -0.8, PZ);
  sb.floorMeshes.push(floor);
  sb.wetFloorUniforms.push(floorU);

  const road = new THREE.Mesh(
    new THREE.BoxGeometry(68, 0.06, 6.2),
    M('#2e343e', { normalMap: sb.surfaceMaps.floorNormalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.6 }),
  );
  put(road, 0, 0.02, 5.4);

  const curbMat = M('#a7b1be', { normalMap: sb.surfaceMaps.wallNormalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.88 });
  patchWallDustAndNormalFade(curbMat);
  const curb = new THREE.Mesh(new THREE.BoxGeometry(68, 0.14, 0.38), curbMat);
  put(curb, 0, 0.07, 2.25);

  const stripeMat = new THREE.MeshBasicMaterial({
    color: '#f2f5fa',
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (let i = -3; i <= 3; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 4.4), stripeMat);
    stripe.rotation.x = -Math.PI / 2;
    put(stripe, i * 1.9, 0.06, 5.4);
  }

  // Interior-mapped facade depth for hospital windows
  const hospitalInterior = createInteriorBuildingMaterial('city', sb.sharedTimeUniform, sb.domainMixUniform, sb.domainColorUniform);
  const mainWing = new THREE.Mesh(new THREE.BoxGeometry(36, 15.5, 7), hospitalInterior);
  put(mainWing, 0, 7.75, -13.8);

  const pilasterMat = M('#d3dde8', { normalMap: sb.surfaceMaps.wallNormalMap, normalScale: new THREE.Vector2(0.32, 0.32), roughness: 0.88 });
  patchWallDustAndNormalFade(pilasterMat);
  [-17.8, -11.8, -5.8, 5.8, 11.8, 17.8].forEach((px) => {
    put(new THREE.Mesh(new THREE.BoxGeometry(0.58, 15.6, 0.45), pilasterMat), px, 7.8, -10.22);
  });

  const sideWingL = new THREE.Mesh(new THREE.BoxGeometry(15, 11.5, 6), hospitalInterior);
  put(sideWingL, -25.5, 5.75, -14.2);

  const sideWingR = new THREE.Mesh(new THREE.BoxGeometry(15, 11.5, 6), hospitalInterior);
  put(sideWingR, 25.5, 5.75, -14.2);

  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(36.6, 0.7, 7.4), pilasterMat);
  put(roofTrim, 0, 15.6, -13.8);
  const mechMat = M('#8d9aad', { metalness: 0.92, roughness: 0.25 });
  [-9, 9].forEach((mx) => {
    put(new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 3.2), mechMat), mx, 16.8, -13.5);
  });

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.36, 3.6),
    new THREE.MeshPhysicalMaterial({ color: '#bfe3f7', roughness: 0.04, metalness: 0.15, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
  );
  put(canopy, 0, 3.4, -8.8);
  const glassDoors = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 3.2, 0.3),
    new THREE.MeshPhysicalMaterial({
      color: '#4e80a8',
      roughness: 0.04,
      metalness: 0.2,
      emissive: '#6cc0ff',
      emissiveIntensity: 0.42,
      clearcoat: 1.0,
    }),
  );
  put(glassDoors, 0, 1.6, -10.2);
  [-4.2, 4.2].forEach((px) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 3.4, 14), M('#d0dae5', { metalness: 0.92, roughness: 0.25 }));
    put(col, px, 1.7, -7.4);
  });

  const signBack = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.35), M('#ffffff', { roughness: 0.25 }));
  put(signBack, 0, 6.4, -10.15);
  const crossMat = M('#ff3444', { emissive: '#ff2438', emissiveIntensity: 1.85, roughness: 0.2 });
  put(new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.25, 0.22), crossMat), 0, 6.4, -9.95);
  put(new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.72, 0.22), crossMat), 0, 6.4, -9.95);

  const metalDark = M('#2d3744', { metalness: 0.92, roughness: 0.25 });
  const benchWood = M('#9c6844', { roughness: 0.85 });
  [-12.5, -5.8, 5.8, 12.5].forEach((bx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 0.68), benchWood);
    put(seat, bx, 0.52, -5.6);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.52, 0.12), benchWood);
    put(back, bx, 0.84, -5.92);
    [-0.95, 0.95].forEach((lx) => {
      put(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.56), metalDark), bx + lx, 0.26, -5.6);
    });
  });

  const lampGlow = M('#fff4d4', { emissive: '#ffe9a8', emissiveIntensity: 2.1, roughness: 0.04 });
  [-18, -9, 9, 18].forEach((lx) => {
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 5.4, 10), metalDark), lx, 2.7, -4.6);
    put(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.36), lampGlow), lx, 5.38, -4.4);
  });

  const barkMat = M('#5a4332', { normalMap: sb.surfaceMaps.wallNormalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.88 });
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 });
  const treeCoords: [number, number][] = [
    [-22, -6.2],
    [-14.8, -7.2],
    [14.8, -7.2],
    [22, -6.2],
  ];
  const clusters = 14;
  const leavesInst = new THREE.InstancedMesh(leafGeo, leafMat, treeCoords.length * clusters);
  leavesInst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const leafPalette = ['#4b9e56', '#5fb565', '#3e8649', '#70c473'];
  let idx = 0;

  treeCoords.forEach(([tx, tz]) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 3.6, 10), barkMat);
    put(trunk, tx, 1.8, tz);
    [-0.45, 0.45].forEach((ang) => {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 1.8, 8), barkMat);
      branch.position.set(tx + Math.sin(ang) * 0.6, 3.4, tz);
      branch.rotation.z = -ang;
      stage.add(branch);
    });
    for (let k = 0; k < clusters; k++) {
      const ang = (k / clusters) * Math.PI * 2 + R() * 0.4;
      const rad = 0.6 + R() * 1.45;
      dummy.position.set(tx + Math.cos(ang) * rad, 3.8 + R() * 1.5, tz + Math.sin(ang) * rad * 0.8);
      const sc = 0.72 + R() * 0.65;
      dummy.scale.set(sc * 1.15, sc * 0.9, sc);
      dummy.updateMatrix();
      leavesInst.setMatrixAt(idx, dummy.matrix);
      cTmp.set(leafPalette[(R() * leafPalette.length) | 0]);
      leavesInst.setColorAt(idx, cTmp);
      idx++;
    }
  });
  leavesInst.instanceMatrix.needsUpdate = true;
  if (leavesInst.instanceColor) leavesInst.instanceColor.needsUpdate = true;
  leavesInst.computeBoundingSphere();
  stage.add(leavesInst);
}

function buildMegumiStage(stage: THREE.Group, textures: TextureSuite, sb: StageBuildContext): THREE.Mesh[] {
  let z = 79;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);
  const PZ = -3.0;
  const put = <T extends THREE.Object3D>(m: T, x: number, y: number, zz: number): T => {
    m.position.set(x, y, zz);
    stage.add(m);
    return m;
  };

  // Liquid-shadow floor powered by real half-res planar reflections!
  const { material: shadowFloorMat, uniforms: floorU } = createWetFloorMaterial(
    textures.megumiPool.map,
    sb.surfaceMaps,
    '#0a1222',
    8,
    4,
  );
  floorU.uWetness.value = 1.0;
  floorU.uReflectionStrength.value = 0.96;
  floorU.uRippleStrength.value = 1.25;
  floorU.uArenaTint.value.set('#0e3256');
  const shadowFloor = new THREE.Mesh(new THREE.BoxGeometry(74, 1.4, 34), shadowFloorMat);
  put(shadowFloor, 0, -0.7, PZ);
  sb.floorMeshes.push(shadowFloor);
  sb.wetFloorUniforms.push(floorU);

  const outerPool = new THREE.Mesh(
    new THREE.PlaneGeometry(460, 460),
    new THREE.MeshBasicMaterial({ color: '#030408' }),
  );
  outerPool.rotation.x = -Math.PI / 2;
  put(outerPool, 0, -0.04, -50);

  const shadowRings: THREE.Mesh[] = [];
  const ringRadii = [
    [2.1, 2.38],
    [4.4, 4.72],
    [7.2, 7.55],
    [10.4, 10.78],
    [14.0, 14.42],
    [18.2, 18.68],
  ] as const;

  ringRadii.forEach(([rIn, rOut], idx) => {
    const rMat = new THREE.MeshBasicMaterial({
      color: idx % 2 === 0 ? '#5ce4ff' : '#1b355c',
      transparent: true,
      opacity: idx % 2 === 0 ? 0.65 : 0.78,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 72), rMat);
    ring.rotation.x = -Math.PI / 2;
    put(ring, 0, 0.025 + idx * 0.002, 0.1);
    shadowRings.push(ring);

    const darkBand = new THREE.Mesh(
      new THREE.RingGeometry(rOut + 0.05, rOut + 0.55, 72),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    darkBand.rotation.x = -Math.PI / 2;
    put(darkBand, 0, 0.022, 0.1);
  });

  const spineMat = new THREE.MeshStandardMaterial({
    color: '#090b14',
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
    metalness: 0.25,
    emissive: '#0c2d4c',
    emissiveIntensity: 0.55,
  });
  patchWallDustAndNormalFade(spineMat);
  const spineGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(1.0, 0),
      new THREE.Vector2(0.82, 0.25),
      new THREE.Vector2(0.6, 0.55),
      new THREE.Vector2(0.32, 0.8),
      new THREE.Vector2(0.05, 1.0),
    ],
    10,
  );
  for (let i = 0; i < 20; i++) {
    const px = (i - 9.5) * 4.6 + (R() - 0.5) * 1.6;
    const pz = -13.5 - R() * 9.5;
    const h = 5.5 + R() * 10.5;
    const rad = 0.65 + R() * 0.95;
    const sp = new THREE.Mesh(spineGeo, spineMat);
    sp.scale.set(rad, h, rad);
    sp.rotation.z = (R() - 0.5) * 0.38;
    sp.rotation.x = 0.15 + (R() - 0.5) * 0.25;
    put(sp, px, -0.5, pz);
  }

  return shadowRings;
}

function buildRooftopStage(stage: THREE.Group, textures: TextureSuite, sb: StageBuildContext): THREE.Mesh[] {
  let z = 11;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);
  const M = (c: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0.04, ...o });
  const PZ = -3.0;
  const put = <T extends THREE.Object3D>(m: T, x: number, y: number, zz: number): T => {
    m.position.set(x, y, zz);
    stage.add(m);
    return m;
  };

  // Wet rain-soaked rooftop concrete deck with half-resolution mirrored planar reflections
  const { material: floorMat, uniforms: floorU } = createWetFloorMaterial(
    textures.rooftopDeck.map,
    sb.surfaceMaps,
    '#5e6b82',
    11,
    5,
  );
  floorU.uWetness.value = 0.94;
  floorU.uReflectionStrength.value = 0.88;
  floorU.uRippleStrength.value = 1.05;
  floorU.uArenaTint.value.set('#141c38');
  const floor = new THREE.Mesh(new THREE.BoxGeometry(64, 1.6, 30), floorMat);
  put(floor, 0, -0.8, PZ);
  sb.floorMeshes.push(floor);
  sb.wetFloorUniforms.push(floorU);

  // Expansive helipad & combat arena ring markings
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#d8f0ff',
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  [-12, 0, 12].forEach((rx) => {
    const outerMark = new THREE.Mesh(new THREE.RingGeometry(5.6, 5.88, 56), ringMat);
    outerMark.rotation.x = -Math.PI / 2;
    put(outerMark, rx, 0.02, PZ + 1.5);
  });
  const hMat = new THREE.MeshBasicMaterial({
    color: '#ffe28a',
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  [-1.1, 1.1].forEach((hx) => {
    const leg = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 3.2), hMat);
    leg.rotation.x = -Math.PI / 2;
    put(leg, hx, 0.022, PZ + 1.5);
  });
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.42), hMat);
  cross.rotation.x = -Math.PI / 2;
  put(cross, 0, 0.022, PZ + 1.5);

  const longLine = new THREE.Mesh(new THREE.PlaneGeometry(44, 0.14), ringMat);
  longLine.rotation.x = -Math.PI / 2;
  put(longLine, 0, 0.02, 0.2);

  // Emissive arena edge neon guide strips
  const neonCyanMat = M('#54e4ff', { emissive: '#3ad4ff', emissiveIntensity: 2.1, roughness: 0.04, metalness: 0.1 });
  const neonPinkMat = M('#ff5ca8', { emissive: '#ff368e', emissiveIntensity: 2.0, roughness: 0.04, metalness: 0.1 });
  put(new THREE.Mesh(new THREE.BoxGeometry(62, 0.06, 0.14), neonCyanMat), 0, 0.56, -17.68);
  put(new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, 0.12), neonPinkMat), -14, 0.06, -15.4);
  put(new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, 0.12), neonPinkMat), 14, 0.06, -15.4);

  // Concrete parapet walls with noise normal mapping, distance fade & dust grime near ground (Y < 1.35m)
  const curbMat = M('#556074', {
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.88,
    metalness: 0.04,
  });
  patchWallDustAndNormalFade(curbMat);
  const trimMat = M('#2d3544', { metalness: 0.92, roughness: 0.25 });
  put(new THREE.Mesh(new THREE.BoxGeometry(64.4, 0.52, 0.55), curbMat), 0, 0.22, -18.0);
  put(new THREE.Mesh(new THREE.BoxGeometry(64.45, 0.08, 0.62), trimMat), 0, 0.5, -18.0);
  [-32.1, 32.1].forEach((sx) => {
    put(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 30.4), curbMat), sx, 0.22, PZ);
  });

  // Rooftop HVAC units (metallic 0.25 / 0.92) & bulkhead wall (0.88 + dust)
  const hvacMat = M('#7c8a9e', { roughness: 0.25, metalness: 0.92 });
  const grillMat = M('#1f2633', { roughness: 0.25, metalness: 0.92 });
  [-21, 21].forEach((hx) => {
    put(new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.85, 2.5), hvacMat), hx, 0.925, -14.8);
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 16), grillMat), hx - 0.85, 1.9, -14.8);
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.22, 16), grillMat), hx + 0.85, 1.9, -14.8);
    put(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.2), grillMat), hx, 0.95, -13.52);
  });
  put(new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.1, 3.6), curbMat), -28, 1.55, -14.6);
  put(new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.14), trimMat), -27.2, 1.1, -12.78);

  // Nighttime city glow haze plane far below
  const cs = new THREE.Mesh(
    new THREE.PlaneGeometry(820, 820),
    M('#161b34', { roughness: 1, emissive: '#1e1638', emissiveIntensity: 0.72 }),
  );
  cs.rotation.x = -Math.PI / 2;
  put(cs, 0, -34, -100);

  // Multi-tiered skyscrapers with ZERO-GEOMETRY GLSL Interior Mapping (fake 3D rooms, blinds, watching silhouettes!)
  const interiorCityMat = createInteriorBuildingMaterial(
    'city',
    sb.sharedTimeUniform,
    sb.domainMixUniform,
    sb.domainColorUniform,
  );
  const roofMat = M('#2d3652', { roughness: 0.88, metalness: 0.22 });
  const beaconMat = M('#ff3048', { emissive: '#ff2848', emissiveIntensity: 2.6, roughness: 0.04 });
  const beacons: THREE.Mesh[] = [];

  for (let i = 0; i < 48; i++) {
    const hh = 28 + R() * 72;
    const ww = 8 + R() * 14;
    const bx = (R() - 0.5) * 260;
    const bz = -42 - R() * 75;
    const b = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, ww), interiorCityMat);
    put(b, bx, -32 + hh / 2, bz);
    b.rotation.y = R() * 0.6;
    if (i % 5 === 0) b.rotation.z = (R() - 0.5) * 0.06;
    if (i % 2 === 0) {
      const crown = new THREE.Mesh(new THREE.BoxGeometry(ww * 0.68, 4.5, ww * 0.68), roofMat);
      put(crown, bx, -32 + hh + 2.25, bz);
      crown.rotation.y = b.rotation.y;
    }
    if (i % 3 === 0) {
      const spireH = 8 + R() * 5;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.26, spireH, 8), trimMat);
      put(spire, bx, -32 + hh + 4 + spireH / 2, bz);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), beaconMat);
      put(beacon, bx, -32 + hh + 4 + spireH, bz);
      beacons.push(beacon);
    }
  }

  // Tempered glass safety panels (roughness 0.04) & metallic rails (roughness 0.25, metalness 0.92)
  const metalMat = M('#2b303c', { metalness: 0.92, roughness: 0.25 });
  const glassRailMat = new THREE.MeshPhysicalMaterial({
    color: '#bde2ff',
    transparent: true,
    opacity: 0.22,
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  [-24, -16, -8, 0, 8, 16, 24].forEach((px) => {
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 4.4, 12), metalMat), px, 2.2, -16.8);
  });
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 50, 8), metalMat);
    rail.rotation.z = Math.PI / 2;
    put(rail, 0, 1.05 + i * 0.88, -16.8);
  }
  [-20, -12, -4, 4, 12, 20].forEach((gx) => {
    put(new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.6, 0.08), glassRailMat), gx, 2.1, -16.8);
  });

  // Rooftop Neon Streetlamp Poles + Volumetric Light Cones + Dynamic Light Anchors
  const lampConfigs: { x: number; z: number; color: string }[] = [
    { x: -16, z: -8.5, color: '#38d8ff' },
    { x: -6.5, z: -11.2, color: '#ff4fa3' },
    { x: 6.5, z: -11.2, color: '#38d8ff' },
    { x: 16, z: -8.5, color: '#ffaa4a' },
  ];
  const coneGeo = new THREE.ConeGeometry(2.6, 6.2, 20, 1, true);
  lampConfigs.forEach(({ x: lx, z: lz, color }) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 10), metalMat);
    put(pole, lx, 3.1, lz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.24), metalMat);
    put(arm, lx + (lx < 0 ? 0.5 : -0.5), 6.18, lz + 0.35);
    const bulbMat = M(color, { emissive: color, emissiveIntensity: 2.8, roughness: 0.04 });
    put(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.26), bulbMat), lx + (lx < 0 ? 0.7 : -0.7), 6.12, lz + 0.45);

    const coneMat = createVolumetricConeMaterial(color, 0.15);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    put(cone, lx + (lx < 0 ? 0.7 : -0.7), 3.05, lz + 0.45);
    sb.volumetricCones.push({ mat: coneMat, baseColor: new THREE.Color(color), baseOpacity: 0.15 });

    sb.dynamicLightAnchors.push({
      pos: new THREE.Vector3(lx + (lx < 0 ? 0.7 : -0.7), 4.6, lz + 0.8),
      color: new THREE.Color(color),
      intensity: 14.0,
      arena: 'rooftop',
    });
  });

  return beacons;
}

function buildShrineStage(stage: THREE.Group, textures: TextureSuite, sb: StageBuildContext) {
  let z = 37;
  const R = () => ((z = (z * 16807) % 2147483647) / 2147483647);
  const M = (c: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0.04, ...o });
  const PZ = -3.0;
  const put = <T extends THREE.Object3D>(m: T, x: number, y: number, zz: number): T => {
    m.position.set(x, y, zz);
    stage.add(m);
    return m;
  };

  // Rain-soaked mossy basalt stone courtyard with real planar reflections
  const { material: courtMat, uniforms: floorU } = createWetFloorMaterial(
    textures.shrineStone.map,
    sb.surfaceMaps,
    '#665e78',
    10,
    5,
  );
  floorU.uWetness.value = 0.9;
  floorU.uReflectionStrength.value = 0.82;
  floorU.uRippleStrength.value = 1.0;
  floorU.uArenaTint.value.set('#221338');
  const courtyard = new THREE.Mesh(new THREE.BoxGeometry(66, 1.8, 30), courtMat);
  put(courtyard, 0, -0.9, PZ);
  sb.floorMeshes.push(courtyard);
  sb.wetFloorUniforms.push(floorU);

  const runeMat = new THREE.MeshBasicMaterial({
    color: '#ff6a8a',
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  [-14, 0, 14].forEach((rx) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.8, 5.05, 48), runeMat);
    ring.rotation.x = -Math.PI / 2;
    put(ring, rx, 0.02, 0.1);
  });
  const pathLine = new THREE.Mesh(new THREE.PlaneGeometry(46, 0.14), runeMat);
  pathLine.rotation.x = -Math.PI / 2;
  put(pathLine, 0, 0.02, 0.1);

  const graniteMat = M('#38324c', {
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.88,
    metalness: 0.04,
  });
  patchWallDustAndNormalFade(graniteMat);
  put(new THREE.Mesh(new THREE.BoxGeometry(66, 0.36, 0.9), graniteMat), 0, 0.16, -16.8);

  const mist = new THREE.Mesh(
    new THREE.PlaneGeometry(820, 820),
    M('#1a1230', { roughness: 1, emissive: '#221542', emissiveIntensity: 0.55 }),
  );
  mist.rotation.x = -Math.PI / 2;
  put(mist, 0, -26, -90);

  const rockMat = M('#2d2444', {
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.46, 0.46),
    roughness: 0.88,
    metalness: 0.02,
  });
  patchWallDustAndNormalFade(rockMat);
  for (let i = 0; i < 26; i++) {
    const rad = 5 + R() * 14;
    const h = 14 + R() * 34;
    const rk = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 7), rockMat);
    put(rk, (R() - 0.5) * 210, -24 + h * 0.4, -36 - R() * 70);
    rk.rotation.y = R() * Math.PI;
  }

  const vermilionMat = M('#ffffff', {
    map: textures.shrineWood.map,
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.85,
    metalness: 0.04,
  });
  patchWallDustAndNormalFade(vermilionMat);
  const darkCapMat = M('#181622', { roughness: 0.25, metalness: 0.92 });
  const goldMat = M('#f3c44e', {
    map: textures.goldMap,
    bumpMap: textures.goldBump,
    bumpScale: 0.02,
    roughness: 0.25,
    metalness: 0.92,
    emissive: '#78500a',
    emissiveIntensity: 0.35,
  });

  const createTorii = (tx: number, tz: number, sc: number) => {
    const g = new THREE.Group();
    const span = 6.2 * sc;
    const h = 7.4 * sc;

    [-span * 0.5, span * 0.5].forEach((px) => {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * sc, 0.75 * sc, 0.95 * sc, 12), graniteMat);
      plinth.position.set(px, 0.475 * sc, 0);
      g.add(plinth);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.33 * sc, 0.42 * sc, h, 14), vermilionMat);
      col.position.set(px, h * 0.5, 0);
      g.add(col);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.37 * sc, 0.37 * sc, 0.26 * sc, 14), darkCapMat);
      band.position.set(px, h * 0.88, 0);
      g.add(band);
    });

    const nuki = new THREE.Mesh(new THREE.BoxGeometry(span * 1.32, 0.38 * sc, 0.32 * sc), vermilionMat);
    nuki.position.set(0, h * 0.78, 0);
    g.add(nuki);

    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(span * 1.48, 0.42 * sc, 0.52 * sc), vermilionMat);
    shimaki.position.set(0, h * 0.96, 0);
    g.add(shimaki);

    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(span * 1.62, 0.34 * sc, 0.64 * sc), darkCapMat);
    kasagi.position.set(0, h * 1.01, 0);
    g.add(kasagi);
    [-1, 1].forEach((side) => {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95 * sc, 0.32 * sc, 0.66 * sc), darkCapMat);
      tip.position.set(side * span * 0.85, h * 1.028, 0);
      tip.rotation.z = side * 0.14;
      g.add(tip);
    });

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.75 * sc, 1.05 * sc, 0.4 * sc), goldMat);
    crest.position.set(0, h * 0.87, 0);
    g.add(crest);

    g.position.set(tx, 0, tz);
    stage.add(g);
  };

  createTorii(0, -14.8, 1.15);
  createTorii(-17, -14.8, 0.9);
  createTorii(17, -14.8, 0.9);

  // Sanctuary Hall with GLSL Interior Mapping (warm glowing temple shoji screens & silhouettes)
  const honden = new THREE.Group();
  honden.position.set(0, 0, -26);
  const hondenBase = new THREE.Mesh(new THREE.BoxGeometry(11, 0.9, 6), graniteMat);
  hondenBase.position.set(0, 0.45, 0);
  const shrineInteriorMat = createInteriorBuildingMaterial(
    'shrine',
    sb.sharedTimeUniform,
    sb.domainMixUniform,
    sb.domainColorUniform,
  );
  const hall = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.2, 4.6), shrineInteriorMat);
  hall.position.set(0, 3.0, 0);
  const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 2.8, 4), darkCapMat);
  hallRoof.position.set(0, 6.4, 0);
  hallRoof.rotation.y = Math.PI / 4;
  honden.add(hondenBase, hall, hallRoof);
  stage.add(honden);

  // Stone Lanterns (Toro) + Volumetric Light Cones + Dynamic Light Anchors
  const paperGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe0a3',
    emissive: '#ff9d3b',
    emissiveIntensity: 2.35,
    roughness: 0.04,
  });
  const lanternConeGeo = new THREE.ConeGeometry(2.1, 3.8, 16, 1, true);
  [-21, -11, -5.2, 5.2, 11, 21].forEach((lx) => {
    const lGroup = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 1.1), graniteMat);
    base.position.y = 0.175;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.65, 10), graniteMat);
    shaft.position.y = 1.1;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.65, 0.68), paperGlowMat);
    box.position.y = 2.15;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.55, 4), graniteMat);
    roof.position.y = 2.75;
    roof.rotation.y = Math.PI / 4;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), goldMat);
    finial.position.y = 3.05;
    lGroup.add(base, shaft, box, roof, finial);
    lGroup.position.set(lx, 0, -15.2);
    stage.add(lGroup);

    const coneMat = createVolumetricConeMaterial('#ff9b42', 0.16);
    const cone = new THREE.Mesh(lanternConeGeo, coneMat);
    put(cone, lx, 1.1, -15.2);
    sb.volumetricCones.push({ mat: coneMat, baseColor: new THREE.Color('#ff9b42'), baseOpacity: 0.16 });

    sb.dynamicLightAnchors.push({
      pos: new THREE.Vector3(lx, 2.4, -13.6),
      color: new THREE.Color('#ff9b42'),
      intensity: 14.0,
      arena: 'shrine',
    });
  });

  const barkMat = M('#261829', {
    normalMap: sb.surfaceMaps.wallNormalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.88,
  });
  const blossomGeo = new THREE.IcosahedronGeometry(1, 1);
  const blossomMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.85,
    emissive: '#591e4a',
    emissiveIntensity: 0.34,
  });
  const treePositions: [number, number][] = [
    [-23, -15.5],
    [-9.5, -17.2],
    [9.5, -17.2],
    [23, -15.5],
  ];
  const clustersPerTree = 18;
  const instBlossoms = new THREE.InstancedMesh(blossomGeo, blossomMat, treePositions.length * clustersPerTree);
  instBlossoms.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const palette = ['#ff8fb8', '#ffb3d1', '#e879b9', '#ffd1e6'];
  let instIdx = 0;

  treePositions.forEach(([tx, tz]) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.58, 5.2, 10), barkMat);
    trunk.position.set(tx, 2.6, tz);
    trunk.rotation.z = (tx > 0 ? -1 : 1) * 0.12;
    stage.add(trunk);

    [-0.5, 0.5].forEach((ang) => {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 2.6, 8), barkMat);
      br.position.set(tx + Math.sin(ang) * 0.9, 4.6, tz);
      br.rotation.z = -ang * 1.1;
      stage.add(br);
    });

    for (let k = 0; k < clustersPerTree; k++) {
      const ang = (k / clustersPerTree) * Math.PI * 2 + R() * 0.4;
      const rad = 0.8 + R() * 2.5;
      dummy.position.set(tx + Math.cos(ang) * rad, 4.9 + R() * 2.3, tz + Math.sin(ang) * rad * 0.7);
      const sc = 0.82 + R() * 0.9;
      dummy.scale.set(sc * 1.2, sc * 0.85, sc);
      dummy.updateMatrix();
      instBlossoms.setMatrixAt(instIdx, dummy.matrix);
      cTmp.set(palette[(R() * palette.length) | 0]);
      instBlossoms.setColorAt(instIdx, cTmp);
      instIdx++;
    }
  });
  instBlossoms.instanceMatrix.needsUpdate = true;
  if (instBlossoms.instanceColor) instBlossoms.instanceColor.needsUpdate = true;
  instBlossoms.computeBoundingSphere();
  stage.add(instBlossoms);
}

export function createScene3D(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  initialArena: ArenaId = 'rooftop',
  initialQuality: GraphicsQuality = 'medium',
): Scene3DContext {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });

  const gl = renderer.getContext();
  const glRendererStr = String(gl?.getParameter(gl.RENDERER) || '');
  const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(glRendererStr);

  let currentQuality: GraphicsQuality = initialQuality;
  let viewWidth = Math.max(1, width);
  let viewHeight = Math.max(1, height);

  const getTargetDpr = (q: GraphicsQuality) => {
    if (isSoftwareGl) return 1.0;
    const raw = window.devicePixelRatio || 1;
    if (q === 'high') return Math.min(raw, 1.5);
    return Math.min(raw, 1.0);
  };

  const getReflectScale = (q: GraphicsQuality) => {
    if (q === 'high') return 0.5;
    if (q === 'medium') return 0.35;
    return 0.25;
  };

  renderer.setPixelRatio(getTargetDpr(currentQuality));
  renderer.setSize(viewWidth, viewHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  // Zero shadow maps for maximum mobile performance (replaced by custom single-plane contact shadows)
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();

  // Procedural Night & Overcast Image-Based Lighting (PMREM equirectangular maps)
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rooftopIblTex = createNightIBLTexture('rooftop');
  const shrineIblTex = createNightIBLTexture('shrine');
  const overcastIblTex = createNightIBLTexture('overcast');
  const envRooftopRT = pmrem.fromEquirectangular(rooftopIblTex);
  const envShrineRT = pmrem.fromEquirectangular(shrineIblTex);
  const envOvercastRT = pmrem.fromEquirectangular(overcastIblTex);
  rooftopIblTex.dispose();
  shrineIblTex.dispose();
  overcastIblTex.dispose();
  pmrem.dispose();

  scene.environment = envRooftopRT.texture;
  scene.environmentIntensity = 1.05;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures = createTextureSuite(maxAniso);
  const surfaceMaps = createProceduralSurfaceMaps(maxAniso);

  const cam = new THREE.PerspectiveCamera(38.2, viewWidth / viewHeight, 0.1, 260);
  cam.position.set(0, 2.95, 13.0);
  cam.lookAt(0, 2.75, 0);

  // Mirrored camera & resolution-scaled render target for real planar reflections on wet floors
  const refCam = new THREE.PerspectiveCamera(38.2, viewWidth / viewHeight, 0.1, 260);
  const initScale = getReflectScale(currentQuality);
  const reflectW = Math.max(128, Math.floor(viewWidth * renderer.getPixelRatio() * initScale));
  const reflectH = Math.max(128, Math.floor(viewHeight * renderer.getPixelRatio() * initScale));
  const reflectRT = new THREE.WebGLRenderTarget(reflectW, reflectH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });

  // HDR Bloom + Depth-Based Velocity Motion Blur + ACES Filmic post-processing pipeline (created lazily on High quality)
  let postProcess: PostProcessPipeline | null =
    !isSoftwareGl && currentQuality === 'high'
      ? createPostProcessPipeline(renderer, scene, cam, viewWidth, viewHeight)
      : null;

  const rooftopSkyTex = mkRooftopSkyTexture();
  const shrineSkyTex = mkShrineSkyTexture();
  const hospitalSkyTex = mkHospitalSkyTexture();
  const megumiSkyTex = mkMegumiSkyTexture();
  const rooftopFog = new THREE.Fog('#121834', 36, 175);
  const shrineFog = new THREE.Fog('#25153c', 36, 172);
  const hospitalFog = new THREE.Fog('#cadbee', 56, 195);
  const megumiFog = new THREE.Fog('#04060d', 28, 125);

  const sharedTimeUniform = { value: 0 };
  const domainMixUniform = { value: 0 };
  const domainColorUniform = { value: new THREE.Color('#ff2442') };

  const rooftopStage = new THREE.Group();
  const shrineStage = new THREE.Group();
  const hospitalStage = new THREE.Group();
  const megumiDomStage = new THREE.Group();
  hospitalStage.visible = false;
  megumiDomStage.visible = false;
  scene.add(rooftopStage);
  scene.add(shrineStage);
  scene.add(hospitalStage);
  scene.add(megumiDomStage);

  const hemiLight = new THREE.HemisphereLight('#7890df', '#261e3e', 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#b4ccf8', 1.15);
  sunLight.position.set(-5, 12, 9);
  sunLight.castShadow = false;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight('#ff5698', 0.95);
  rimLight.position.set(6, 7, -10);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight('#62a8ff', 0.42);
  fillLight.position.set(4, 3, 10);
  scene.add(fillLight);

  // Nearest 4 dynamic scene PointLights (smoothly reassigned every frame from anchors + fighter auras)
  const dynamicLights: THREE.PointLight[] = [0, 1, 2, 3].map(() => {
    const pt = new THREE.PointLight('#38d8ff', 0, 18, 1.5);
    scene.add(pt);
    return pt;
  });

  const sb: StageBuildContext = {
    surfaceMaps,
    sharedTimeUniform,
    domainMixUniform,
    domainColorUniform,
    floorMeshes: [],
    wetFloorUniforms: [],
    dynamicLightAnchors: [],
    volumetricCones: [],
  };

  const rooftopBeacons = buildRooftopStage(rooftopStage, textures, sb);
  buildShrineStage(shrineStage, textures, sb);
  buildHospitalStage(hospitalStage, textures, sb);
  const megumiShadowRings = buildMegumiStage(megumiDomStage, textures, sb);

  // 2,600 GPU-driven raindrops + impact ripples & combat foot spray particles
  const rainSystem = createGpuRainSystem(2600);
  scene.add(rainSystem.mesh);
  scene.add(rainSystem.ripples);

  const spraySystem = createCombatSpraySystem(240);
  scene.add(spraySystem.points);

  const fireLight = new THREE.PointLight('#ff9a40', 0, 14);
  fireLight.position.set(0, 3.2, 2);
  scene.add(fireLight);

  const liveRigs = new Map<Fighter, FighterRig>();
  const camState = {
    x: 0,
    y: 2.95,
    z: 13.0,
    lookX: 0,
    lookY: 2.6,
    fov: 38.2,
    actionBlur: 0,
    bloomBoost: 0,
    userOffX: 0,
    userOffY: 0,
    targetOffX: 0,
    targetOffY: 0,
    lockOn: true,
  };

  let currentArena: ArenaId = initialArena;
  let lightingPreset: 'night' | 'overcast' = 'night';

  const applyArenaAtmosphere = () => {
    const isShrine = currentArena === 'shrine';
    rooftopStage.visible = !isShrine;
    shrineStage.visible = isShrine;
    hospitalStage.visible = false;
    megumiDomStage.visible = false;

    if (lightingPreset === 'overcast') {
      scene.environment = envOvercastRT.texture;
      scene.environmentIntensity = 1.15;
      hemiLight.color.set('#dce8f4');
      hemiLight.groundColor.set('#6d7580');
      hemiLight.intensity = 1.35;
      sunLight.color.set('#f4f7fb');
      sunLight.intensity = 1.2;
      rimLight.color.set('#b8c8dc');
      rimLight.intensity = 0.55;
      fillLight.color.set('#d8e2ee');
      fillLight.intensity = 0.55;
      scene.background = new THREE.Color('#b6c2cf');
      rooftopFog.color.set('#b6c2cf');
      shrineFog.color.set('#b6c2cf');
      scene.fog = isShrine ? shrineFog : rooftopFog;
      rainSystem.uniforms.uOpacity.value = 0.0;
    } else if (isShrine) {
      scene.environment = envShrineRT.texture;
      scene.environmentIntensity = 0.92;
      hemiLight.color.set('#8f9cff');
      hemiLight.groundColor.set('#2c183c');
      hemiLight.intensity = 0.85;
      sunLight.color.set('#dce6ff');
      sunLight.intensity = 1.18;
      rimLight.color.set('#ff6b8b');
      rimLight.intensity = 1.05;
      fillLight.color.set('#829cff');
      fillLight.intensity = 0.34;
      scene.background = shrineSkyTex;
      shrineFog.color.set('#25153c');
      scene.fog = shrineFog;
      rainSystem.uniforms.uOpacity.value = 0.42;
    } else {
      scene.environment = envRooftopRT.texture;
      scene.environmentIntensity = 1.02;
      hemiLight.color.set('#6b88e2');
      hemiLight.groundColor.set('#251c3c');
      hemiLight.intensity = 0.82;
      sunLight.color.set('#b4ccf8');
      sunLight.intensity = 1.12;
      rimLight.color.set('#ff529a');
      rimLight.intensity = 0.98;
      fillLight.color.set('#55b2ff');
      fillLight.intensity = 0.38;
      scene.background = rooftopSkyTex;
      rooftopFog.color.set('#121834');
      scene.fog = rooftopFog;
      rainSystem.uniforms.uOpacity.value = 0.48;
    }
  };

  const applyRainInstanceCount = (q: GraphicsQuality) => {
    const geo = rainSystem.mesh.geometry as THREE.InstancedBufferGeometry;
    if (typeof geo.instanceCount === 'number') {
      geo.instanceCount = q === 'high' ? 2600 : q === 'medium' ? 1200 : 0;
    }
  };
  applyRainInstanceCount(currentQuality);

  const resizeTargets = (w: number, h: number) => {
    viewWidth = Math.max(1, Math.floor(w));
    viewHeight = Math.max(1, Math.floor(h));
    const dpr = getTargetDpr(currentQuality);
    renderer.setPixelRatio(dpr);
    renderer.setSize(viewWidth, viewHeight, false);
    cam.aspect = viewWidth / viewHeight;
    cam.updateProjectionMatrix();
    refCam.aspect = cam.aspect;
    refCam.updateProjectionMatrix();
    const scale = getReflectScale(currentQuality);
    const rw = Math.max(128, Math.floor(viewWidth * dpr * scale));
    const rh = Math.max(128, Math.floor(viewHeight * dpr * scale));
    reflectRT.setSize(rw, rh);
    if (postProcess) {
      postProcess.composer.setPixelRatio(dpr);
      postProcess.setSize(viewWidth, viewHeight);
    }
  };

  const setQuality = (q: GraphicsQuality) => {
    currentQuality = q;
    ctx.quality = q;
    applyRainInstanceCount(q);
    if (q === 'high' && !isSoftwareGl) {
      if (!postProcess) {
        postProcess = createPostProcessPipeline(renderer, scene, cam, viewWidth, viewHeight);
      }
      ctx.postProcess = postProcess;
    } else if (postProcess) {
      postProcess.dispose();
      postProcess = null;
      ctx.postProcess = null;
    }
    const reflStrength = q === 'low' ? 0.0 : q === 'medium' ? 0.62 : 0.86;
    sb.wetFloorUniforms.forEach((u) => {
      u.uReflectionStrength.value = reflStrength;
    });
    resizeTargets(viewWidth, viewHeight);
  };

  const setSize = (w: number, h: number) => {
    if (Math.abs(w - viewWidth) < 1 && Math.abs(h - viewHeight) < 1) return;
    resizeTargets(w, h);
  };

  const setCameraLookOffset = (ox: number, oy: number, lockOn: boolean) => {
    camState.targetOffX = THREE.MathUtils.clamp(ox, -1.8, 1.8);
    camState.targetOffY = THREE.MathUtils.clamp(oy, -0.7, 0.9);
    camState.lockOn = lockOn;
  };

  const setArena = (id: ArenaId) => {
    currentArena = id;
    ctx.arenaId = id;
    applyArenaAtmosphere();
  };

  const setLightingPreset = (preset: 'night' | 'overcast') => {
    lightingPreset = preset;
    ctx.lightingPreset = preset;
    applyArenaAtmosphere();
  };

  const projectWorld = (gx: number, gy: number, out: ProjectedPoint = { x: 0, y: 0, scale: 1 }): ProjectedPoint => {
    _projVec.set((gx - AW_HALF) * 0.02, (GY - gy) * 0.02, 0).project(cam);
    out.x = (_projVec.x * 0.5 + 0.5) * W;
    out.y = (-_projVec.y * 0.5 + 0.5) * H;
    out.scale = 13.0 / Math.max(5.5, cam.position.z);
    return out;
  };

  const dispose = () => {
    liveRigs.forEach((rig) => {
      rig.unsubGlb?.();
      rig.glbHandle?.dispose();
    });
    liveRigs.clear();
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mt) => mt.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });
    postProcess?.dispose();
    reflectRT.dispose();
    rainSystem.dispose();
    spraySystem.dispose();
    surfaceMaps.dispose();
    textures.dispose();
    envRooftopRT.dispose();
    envShrineRT.dispose();
    envOvercastRT.dispose();
    rooftopSkyTex.dispose();
    shrineSkyTex.dispose();
    hospitalSkyTex.dispose();
    megumiSkyTex.dispose();
    renderer.dispose();
  };

  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__NIGHTFIGHT_GLB__ = {
      CHARACTER_GLB_URLS,
      registerCharacterGlb,
      loadCharacterGlbFile,
    };
    (window as unknown as Record<string, unknown>).__NIGHTFIGHT_RENDER__ = {
      setLightingPreset,
      setArena,
      setQuality,
    };
  }

  const ctx: Scene3DContext = {
    renderer,
    scene,
    cam,
    refCam,
    reflectRT,
    postProcess,
    arenaId: currentArena,
    lightingPreset,
    quality: currentQuality,
    textures,
    surfaceMaps,
    envRooftopRT,
    envShrineRT,
    envOvercastRT,
    sharedTimeUniform,
    domainMixUniform,
    domainColorUniform,
    rooftopStage,
    shrineStage,
    hospitalStage,
    megumiDomStage,
    floorMeshes: sb.floorMeshes,
    wetFloorUniforms: sb.wetFloorUniforms,
    megumiShadowRings,
    rooftopSkyTex,
    shrineSkyTex,
    hospitalSkyTex,
    megumiSkyTex,
    rooftopFog,
    shrineFog,
    hospitalFog,
    megumiFog,
    hemiLight,
    sunLight,
    rimLight,
    fillLight,
    dynamicLights,
    dynamicLightAnchors: sb.dynamicLightAnchors,
    volumetricCones: sb.volumetricCones,
    rainSystem,
    spraySystem,
    shrineLanternLights: [],
    rooftopBeacons,
    liveRigs,
    mahRig: null,
    fireLight,
    isSoftwareGl,
    elapsedTime: 0,
    camState,
    setArena,
    setLightingPreset,
    setQuality,
    setSize,
    setCameraLookOffset,
    projectWorld,
    dispose,
  };

  setArena(initialArena);
  return ctx;
}

/** Realistic human & hero-stylized anatomical proportions per character */
const CHAR_PROPORTIONS: Record<CharId, BodyProportions> = {
  // 0: Satoru Gojo — tall, lean, graceful sorcerer proportions (~1.90m, ~7.6 heads tall)
  0: {
    heightScale: 1.03,
    shoulderHalfW: 14.5,
    chestDepth: 9.2,
    chestWidth: 11.8,
    waistDepth: 7.4,
    waistWidth: 9.2,
    hipWidth: 10.6,
    hipY: 54,
    upperArmLen: 30,
    forearmLen: 30,
    thighLen: 28,
    shinLen: 28,
    muscle: 0.62,
    limbScale: 0.94,
    headScale: [0.88, 0.88, 0.86],
    jawSquare: 0.65,
    browHeavy: 0.45,
  },
  // 1: Ryomen Sukuna — broad, heavily muscled king of curses
  1: {
    heightScale: 1.04,
    shoulderHalfW: 16.0,
    chestDepth: 10.4,
    chestWidth: 13.0,
    waistDepth: 8.0,
    waistWidth: 9.8,
    hipWidth: 11.0,
    hipY: 54,
    upperArmLen: 30,
    forearmLen: 30,
    thighLen: 28,
    shinLen: 28,
    muscle: 0.88,
    limbScale: 1.04,
    headScale: [0.9, 0.89, 0.88],
    jawSquare: 0.82,
    browHeavy: 0.72,
  },
  // 2: Toji Fushiguro — peak sculpted V-taper assassin physique
  2: {
    heightScale: 1.05,
    shoulderHalfW: 16.6,
    chestDepth: 10.8,
    chestWidth: 13.6,
    waistDepth: 7.6,
    waistWidth: 9.4,
    hipWidth: 10.8,
    hipY: 54,
    upperArmLen: 31,
    forearmLen: 31,
    thighLen: 28,
    shinLen: 28,
    muscle: 0.96,
    limbScale: 1.08,
    headScale: [0.88, 0.88, 0.86],
    jawSquare: 0.92,
    browHeavy: 0.78,
  },
  // 3: Yuji Itadori — compact athletic martial brawler build
  3: {
    heightScale: 0.98,
    shoulderHalfW: 14.4,
    chestDepth: 9.2,
    chestWidth: 11.6,
    waistDepth: 7.4,
    waistWidth: 9.0,
    hipWidth: 10.4,
    hipY: 52,
    upperArmLen: 29,
    forearmLen: 29,
    thighLen: 27,
    shinLen: 27,
    muscle: 0.72,
    limbScale: 0.96,
    headScale: [0.86, 0.86, 0.86],
    jawSquare: 0.6,
    browHeavy: 0.55,
  },
  // 4: Hello Kitty — sleek stylized feline mascot proportions with rounded seamless limbs
  4: {
    heightScale: 0.86,
    shoulderHalfW: 11.6,
    chestDepth: 8.2,
    chestWidth: 10.2,
    waistDepth: 7.4,
    waistWidth: 9.0,
    hipWidth: 10.2,
    hipY: 46,
    upperArmLen: 25,
    forearmLen: 25,
    thighLen: 24,
    shinLen: 24,
    muscle: 0.15,
    limbScale: 0.86,
    headScale: [1.0, 1.0, 1.0],
    jawSquare: 0.0,
    browHeavy: 0.0,
    isKitty: true,
  },
  // 5: Mahoraga — towering heavyweight divine general physique
  5: {
    heightScale: 1.13,
    shoulderHalfW: 18.4,
    chestDepth: 12.2,
    chestWidth: 15.0,
    waistDepth: 8.6,
    waistWidth: 10.8,
    hipWidth: 12.0,
    hipY: 56,
    upperArmLen: 33,
    forearmLen: 33,
    thighLen: 29,
    shinLen: 29,
    muscle: 1.0,
    limbScale: 1.22,
    headScale: [0.94, 0.92, 0.92],
    jawSquare: 1.0,
    browHeavy: 0.95,
  },
  // 6: Megumi Fushiguro — slender tactical sorcerer silhouette
  6: {
    heightScale: 0.97,
    shoulderHalfW: 13.8,
    chestDepth: 8.8,
    chestWidth: 11.0,
    waistDepth: 7.0,
    waistWidth: 8.6,
    hipWidth: 10.0,
    hipY: 52,
    upperArmLen: 28,
    forearmLen: 28,
    thighLen: 27,
    shinLen: 27,
    muscle: 0.56,
    limbScale: 0.9,
    headScale: [0.85, 0.85, 0.84],
    jawSquare: 0.5,
    browHeavy: 0.48,
  },
  // 7: Aoi Todo — powerhouse heavyweight brawler with massive traps, chest & abs
  7: {
    heightScale: 1.08,
    shoulderHalfW: 18.0,
    chestDepth: 12.0,
    chestWidth: 14.6,
    waistDepth: 8.8,
    waistWidth: 10.6,
    hipWidth: 11.8,
    hipY: 54,
    upperArmLen: 31,
    forearmLen: 31,
    thighLen: 28,
    shinLen: 28,
    muscle: 0.98,
    limbScale: 1.2,
    headScale: [0.92, 0.9, 0.9],
    jawSquare: 0.98,
    browHeavy: 0.9,
  },
  // 8: Goku (Super Saiyan) — chiseled martial artist with classic V-taper & open orange gi
  8: {
    heightScale: 1.02,
    shoulderHalfW: 16.0,
    chestDepth: 10.8,
    chestWidth: 13.2,
    waistDepth: 7.6,
    waistWidth: 9.4,
    hipWidth: 10.8,
    hipY: 54,
    upperArmLen: 30,
    forearmLen: 30,
    thighLen: 28,
    shinLen: 28,
    muscle: 0.92,
    limbScale: 1.06,
    headScale: [0.88, 0.87, 0.86],
    jawSquare: 0.82,
    browHeavy: 0.72,
  },
};

export function createFighterRig(ch: CharId, textures?: TextureSuite): FighterRig {
  const h = CH[ch];
  const props = CHAR_PROPORTIONS[ch];
  const G = new THREE.Group();
  const O = new THREE.Group();
  const proceduralRoot = new THREE.Group();
  const U = new THREE.Group();
  const R = new THREE.Group();
  G.add(O);
  O.add(proceduralRoot);
  proceduralRoot.add(U);
  G.scale.setScalar(0.02);

  const hn = h.kind === 'horn';
  const tj = h.kind === 'toji';
  const mh = h.kind === 'mahoraga';
  const td = h.kind === 'todo';
  const gk = h.kind === 'goku';
  const kt = h.kind === 'kitty';
  const isMuscular = hn || tj || mh || td || gk;

  // Wet Clearcoat PBR Skin, Face, Clothing, Hair, and Metal Materials (Items 1 & 9)
  const sk = wetFighterMat(kt ? '#ffffff' : h.skin, {
    bumpMap: textures?.skinBump,
    bumpScale: kt ? 0.08 : 0.16,
    roughnessMap: textures?.skinRoughness,
    roughness: kt ? 0.85 : 0.48,
    metalness: 0.02,
    clearcoat: kt ? 0.5 : 1.0,
    clearcoatRoughness: 0.12,
  });

  const faceMat = wetFighterMat('#ffffff', {
    map: textures?.getFaceMap(ch),
    bumpMap: textures?.skinBump,
    bumpScale: kt ? 0.06 : 0.14,
    roughnessMap: textures?.skinRoughness,
    roughness: kt ? 0.85 : 0.46,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const torsoPattern: 'twill' | 'gi' | 'hoodie' | 'kimono' | 'compression' | 'hakama' = gk
    ? 'gi'
    : hn
      ? 'kimono'
      : tj
        ? 'compression'
        : ch === 3
          ? 'hoodie'
          : 'twill';

  const cl = wetFighterMat(textures ? '#ffffff' : h.top, {
    map: textures?.getTorsoMap(ch),
    bumpMap: isMuscular && (hn || tj || mh || td) ? textures?.skinBump : textures?.fabricBump,
    bumpScale: 0.18,
    roughnessMap: textures?.fabricRoughness,
    roughness: tj || hn || mh || td ? 0.52 : 0.85,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.18,
  });

  const sleeveMat = wetFighterMat(textures ? '#ffffff' : h.top, {
    map: textures?.getFabricColoredMap(h.top, torsoPattern),
    bumpMap: textures?.fabricBump,
    bumpScale: 0.16,
    roughnessMap: textures?.fabricRoughness,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
    clearcoat: 1.0,
    clearcoatRoughness: 0.2,
  });

  const cl2 = wetFighterMat(textures ? '#ffffff' : h.top2, {
    map: textures?.getFabricColoredMap(h.top2, ch === 3 ? 'hoodie' : gk ? 'gi' : 'twill'),
    bumpMap: textures?.fabricBump,
    bumpScale: 0.16,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
    clearcoat: 1.0,
    clearcoatRoughness: 0.2,
  });

  const pantPattern = hn || mh ? 'hakama' : gk ? 'gi' : 'twill';
  const pn = wetFighterMat(textures ? '#ffffff' : h.pant, {
    map: textures?.getFabricColoredMap(h.pant, pantPattern),
    bumpMap: textures?.fabricBump,
    bumpScale: 0.18,
    roughnessMap: textures?.fabricRoughness,
    roughness: 0.85,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.2,
  });

  const ac = wetFighterMat(h.acc, {
    emissive: h.acc,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const hr = wetFighterMat(textures ? '#ffffff' : h.hair, {
    map: textures?.getHairColoredMap(ch),
    bumpMap: textures?.hairBump,
    bumpScale: 0.2,
    roughness: 0.85,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const bk = wetFighterMat('#13141c', {
    bumpMap: textures?.fabricBump,
    bumpScale: 0.12,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const goldTrimMat = wetFighterMat('#f3c44e', {
    map: textures?.goldMap,
    bumpMap: textures?.goldBump,
    bumpScale: 0.08,
    metalness: 0.92,
    roughness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const shoeMat = wetFighterMat(h.shoe, { roughness: 0.35, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.08 });
  const soleMat = wetFighterMat(hn ? '#5f4938' : '#e6ebf2', { roughness: 0.85, metalness: 0.04 });

  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, par?: THREE.Object3D) => {
    const x = new THREE.Mesh(geo, m);
    x.castShadow = false;
    (par || proceduralRoot).add(x);
    return x;
  };
  const sp = (r: number, m: THREE.Material, par?: THREE.Object3D) =>
    mesh(new THREE.SphereGeometry(r, 16, 12), m, par);

  // 1. Continuous Sculpted Anatomical Torso + Pelvis + Neck SkinnedMesh
  // Shirtless characters (`hn`, `mh`, `td`) show bare sculpted pecs/abs + seamless skin neck
  // Clothed characters split at collarbone (`neckSkinMat = sk`) so natural skin neck rises cleanly from collar
  const torso = createSculptedTorso(props, cl, false, sk);
  U.add(torso.mesh);

  // Optional draped open outer jacket/haori shell for Goku & Sukuna
  let torsoShell: SkinnedTorsoHandle | undefined;
  if (gk) {
    // Open sashiko orange gi shoulder/back layer leaving front chest muscles visible
    const giWrap = createStandCollarGeo(props.chestWidth * 0.92, props.chestWidth * 0.72, 22, 0.72);
    const giVest = mesh(giWrap, sleeveMat, torso.chestBone);
    giVest.position.set(0, -10, 0);
  }

  // 2. Continuous Sculpted SkinnedMesh Arms (`Shoulder -> Elbow -> Wrist -> Hand/Fingers/Thumb`)
  const sleeveMode: 'none' | 'short' | 'long' =
    ch === 0 || ch === 3 || ch === 6
      ? 'long'
      : tj || kt
        ? 'short'
        : 'none';
  const backArm = createSculptedSkinnedArm(props, -1, sleeveMat, sk, sleeveMode);
  const frontArm = createSculptedSkinnedArm(props, 1, sleeveMat, sk, sleeveMode);
  proceduralRoot.add(backArm.mesh, frontArm.mesh);

  // 3. Continuous Sculpted SkinnedMesh Legs + Contoured Boots/Sneakers or Bare Zori Feet
  const isBaggyPants = hn || tj || mh || td || gk;
  const backLeg = createSculptedSkinnedLeg(props, -1, pn, shoeMat, soleMat, sk, hn, isBaggyPants);
  const frontLeg = createSculptedSkinnedLeg(props, 1, pn, shoeMat, soleMat, sk, hn, isBaggyPants);
  proceduralRoot.add(backLeg.mesh, frontLeg.mesh);

  // 4. Sculpted Anatomical Head (`Hd`) attached directly to `torso.neckBone`
  const irisColor =
    ch === 0
      ? '#59d6ff'
      : ch === 1
        ? '#ff343c'
        : ch === 3
          ? '#cc5828'
          : ch === 5
            ? '#ff2e3d'
            : ch === 6
              ? '#2fb5e8'
              : ch === 8
                ? '#36dcff'
                : '#191a24';
  const eyeEmissive =
    ch === 0 || ch === 6 || ch === 8
      ? irisColor
      : ch === 1 || ch === 5
        ? '#ff2636'
        : ch === 3
          ? '#ff4838'
          : '#000000';
  const eyeEmissiveIntensity = ch === 5 ? 0.95 : ch === 0 || ch === 8 ? 0.72 : ch === 1 ? 0.65 : ch === 3 || ch === 6 ? 0.42 : 0;

  const sculptedHead = createSculptedHead(
    props,
    faceMat,
    sk,
    hr,
    irisColor,
    eyeEmissive,
    eyeEmissiveIntensity,
    ch === 1 || ch === 5,
    mh,
  );
  const Hd = sculptedHead.group;
  Hd.position.set(1.0, 15.8, 0);
  torso.neckBone.add(Hd);

  const [hsx, hsy, hsz] = props.headScale;

  // Hair cap hugging the upper cranium silhouette
  if (!kt && !mh) {
    const hairCap = mesh(
      new THREE.SphereGeometry(9.9 * hsx, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hr,
      Hd,
    );
    hairCap.scale.set(1.06, 1.08 * (hsy / hsx), 0.85 * (hsz / hsx));
    hairCap.position.set(-0.6 * hsx, 1.1 * hsy, 0);
  }

  const addCurvedLock = (
    len: number,
    wid: number,
    curve: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
  ) => {
    const lock = mesh(createHairLockGeo(len, wid, curve), hr, Hd);
    lock.position.set(px, py, pz);
    lock.rotation.set(rx, ry, rz);
    return lock;
  };

  let blindfold: THREE.Mesh | undefined;
  let coatTailL: THREE.Mesh | undefined;
  let coatTailR: THREE.Mesh | undefined;
  let sw: THREE.Group | undefined;
  let bladeTrail: THREE.Mesh | undefined;
  let wheel: THREE.Group | undefined;
  let wingL: THREE.Group | undefined;
  let wingR: THREE.Group | undefined;
  const eyes: THREE.Mesh[] = sculptedHead.eyes;

  // 5. Character-Specific Tailored Clothing, Weapons & Layered Hairstyles
  if (ch === 0) {
    // Satoru Gojo: contoured Jujutsu collar, gold button, articulated coat tails, blindfold, swept silver hair
    const collar = mesh(createStandCollarGeo(6.8, 7.6, 8.8, 0.35), sleeveMat, torso.chestBone);
    collar.position.set(0.5, 11.5, 0);
    const btn = mesh(new THREE.SphereGeometry(1.75, 12, 10), goldTrimMat, torso.chestBone);
    btn.position.set(props.chestDepth * 0.94, 8.2, 0);

    const panelGeo = createCoatPanelGeo(10.5, 22, 2.2);
    coatTailL = mesh(panelGeo, sleeveMat, torso.pelvisBone);
    coatTailL.position.set(-2.5, 1.5, -5.8);
    coatTailR = mesh(panelGeo, sleeveMat, torso.pelvisBone);
    coatTailR.position.set(-2.5, 1.5, 5.8);

    blindfold = mesh(
      new THREE.CylinderGeometry(8.9 * hsx, 8.7 * hsx, 4.9 * hsy, 24),
      mat('#0e0f17', { bumpMap: textures?.fabricBump, bumpScale: 0.14, roughness: 0.72 }),
      Hd,
    );
    blindfold.scale.set(1.06, 1.0, 0.85 * (hsz / hsx));
    blindfold.position.set(0.4 * hsx, 1.4 * hsy, 0);

    for (let k = 0; k < 14; k++) {
      const an = (k / 14) * Math.PI * 2;
      const len = k % 2 === 0 ? 16.5 : 12.5;
      addCurvedLock(
        len,
        4.6,
        2.1,
        Math.cos(an) * 6.0 * hsx,
        8.2 * hsy + (k % 2) * 1.3,
        Math.sin(an) * 5.2 * hsz,
        Math.sin(an) * 0.68,
        -an,
        -Math.cos(an) * 0.65,
      );
    }
    for (let k = 0; k < 5; k++) {
      addCurvedLock(13.5, 4.2, 1.8, -1.5 + k * 1.4, 9.6 * hsy, ((k % 2) - 0.5) * 3.4, 0, 0, -0.22 + k * 0.1);
    }
  } else if (ch === 1) {
    // Ryomen Sukuna: open white/crimson silk kimono shoulder cape, crimson lining, black obi belt & knot, forearm bandages, hakama flaps
    const haoriGeo = createStandCollarGeo(props.chestWidth * 0.94, props.chestWidth * 0.84, 24, 0.98);
    const haori = mesh(haoriGeo, sleeveMat, torso.chestBone);
    haori.position.set(-0.6, -12, 0);

    const lapelGeo = createCoatPanelGeo(4.2, 26, 1.2);
    [-1, 1].forEach((sd) => {
      const lapel = mesh(lapelGeo, cl2, torso.chestBone);
      lapel.position.set(props.chestDepth * 0.65, 11.5, sd * 5.2);
      lapel.rotation.y = sd * 0.28;
    });

    const obiBelt = mesh(new THREE.CylinderGeometry(props.waistDepth * 1.06, props.hipWidth * 0.96, 6.8, 22), bk, torso.pelvisBone);
    obiBelt.scale.set(1.0, 1.0, props.waistWidth / props.waistDepth);
    obiBelt.position.set(0, 3.0, 0);
    const obiKnot = mesh(new THREE.TorusGeometry(2.6, 1.25, 10, 18), cl2, torso.pelvisBone);
    obiKnot.position.set(-props.waistDepth * 1.02, 3.0, 1.5);
    obiKnot.rotation.y = Math.PI / 2;

    const hakamaGeo = createCoatPanelGeo(11.5, 21, 2.4);
    coatTailL = mesh(hakamaGeo, pn, torso.pelvisBone);
    coatTailL.position.set(-2.0, 2.0, -6.2);
    coatTailR = mesh(hakamaGeo, pn, torso.pelvisBone);
    coatTailR.position.set(-2.0, 2.0, 6.2);

    // Sculpted forearm dark wrist/forearm markings wrapped directly to Elbow bones
    const wrapMat = mat('#181720', { map: textures?.bandageMap, roughness: 0.72 });
    [backArm, frontArm].forEach((arm) => {
      const cuff = mesh(new THREE.CylinderGeometry(3.8 * props.limbScale, 3.1 * props.limbScale, 9.5, 14), wrapMat, arm.bones[1]);
      cuff.position.set(0, props.forearmLen - 6.0, 0);
    });

    for (let k = 0; k < 12; k++) {
      const an = (k / 12) * Math.PI * 2;
      addCurvedLock(
        13.5,
        4.4,
        2.0,
        Math.cos(an) * 6.0 * hsx - 1.0,
        8.2 * hsy,
        Math.sin(an) * 5.2 * hsz,
        Math.sin(an) * 0.55,
        -an,
        -Math.cos(an) * 0.65 - 0.3,
      );
    }
  } else if (ch === 2) {
    // Toji Fushiguro: tight compression crew neck, undulating segmented Inventory Curse Worm, waist martial sash, tousled black hair, Damascus Inverted Spear
    const crewNeck = mesh(new THREE.TorusGeometry(5.6, 0.9, 8, 18), sleeveMat, torso.chestBone);
    crewNeck.rotation.x = Math.PI / 2;
    crewNeck.position.set(0.3, 12.2, 0);

    const belt = mesh(new THREE.CylinderGeometry(props.waistDepth * 1.03, props.hipWidth * 0.92, 4.4, 20), cl2, torso.pelvisBone);
    belt.scale.set(1.0, 1.0, props.waistWidth / props.waistDepth);
    belt.position.set(0, 2.0, 0);

    // Organic Catmull-Rom spline Inventory Curse Worm draped naturally over chest & left shoulder
    const wormMat = mat('#ffffff', {
      map: textures?.wormMap,
      bumpMap: textures?.wormBump,
      bumpScale: 0.25,
      roughness: 0.42,
      metalness: 0.08,
    });
    const wormCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-props.chestDepth * 0.85, -8, 10.2),
        new THREE.Vector3(2.0, -5, 11.4),
        new THREE.Vector3(props.chestDepth * 0.95, 1.5, 4.5),
        new THREE.Vector3(props.chestDepth * 0.82, 8.5, -5.5),
        new THREE.Vector3(2.5, 11.5, -11.5),
        new THREE.Vector3(-props.chestDepth * 0.82, 4.5, -11.8),
        new THREE.Vector3(-props.chestDepth * 0.95, -4, -3.5),
      ],
      true,
    );
    mesh(new THREE.TubeGeometry(wormCurve, 34, 3.0, 12, true), wormMat, torso.chestBone);
    const wormHead = sp(4.1, wormMat, torso.chestBone);
    wormHead.scale.set(1.15, 0.95, 0.95);
    wormHead.position.set(4.5, 11.2, -10.8);
    [-1.4, 1.4].forEach((ez) => {
      const we = sp(0.85, mat('#ffdf80', { emissive: '#ffdf80', emissiveIntensity: 0.65 }), wormHead);
      we.position.set(3.5, 1.1, ez);
    });

    for (let k = 0; k < 10; k++) {
      const an = (k / 10) * Math.PI * 2;
      addCurvedLock(
        10.8,
        4.2,
        1.7,
        Math.cos(an) * 6.4 * hsx,
        7.8 * hsy,
        Math.sin(an) * 5.6 * hsz,
        Math.sin(an) * 0.8,
        -an,
        -Math.cos(an) * 0.8,
      );
    }
    [-2.8, 0, 2.8].forEach((bz, idx) => {
      addCurvedLock(9.2, 3.2, 1.2, 7.2 * hsx, 5.8 * hsy, bz, 0, 0, -2.35 + (idx - 1) * 0.12);
    });

    // Damascus Inverted Spear of Heaven
    sw = new THREE.Group();
    const steel = wetFighterMat('#ffffff', {
      map: textures?.damascusMap,
      bumpMap: textures?.damascusBump,
      bumpScale: 0.14,
      metalness: 0.92,
      roughness: 0.25,
      emissive: '#356a52',
      emissiveIntensity: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const edgeGlow = mat('#7cffa0', { emissive: '#7cffa0', emissiveIntensity: 1.65, roughness: 0.04 });
    mesh(new THREE.BoxGeometry(1.9, 46, 5.8), steel, sw).position.y = 33;
    const tip = mesh(new THREE.ConeGeometry(3.8, 13, 4), steel, sw);
    tip.position.y = 61;
    tip.rotation.y = Math.PI / 4;
    const prong = mesh(new THREE.BoxGeometry(1.8, 18, 4.0), steel, sw);
    prong.position.set(0, 34, 6.8);
    prong.rotation.x = 0.22;
    mesh(new THREE.BoxGeometry(1.0, 44, 1.2), edgeGlow, sw).position.set(1.0, 33, 0);
    mesh(new THREE.CylinderGeometry(2.0, 1.9, 16, 12), bk, sw).position.y = -3;
    mesh(new THREE.BoxGeometry(4.8, 2.8, 13), goldTrimMat, sw).position.y = 7;

    const trailGeo = new THREE.RingGeometry(40, 70, 24, 1, -0.4, 2.2);
    const trailMat = new THREE.MeshBasicMaterial({
      color: '#7cffa0',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    bladeTrail = new THREE.Mesh(trailGeo, trailMat);
    bladeTrail.position.set(0, 10, 0);
    sw.add(bladeTrail);

    proceduralRoot.add(sw);
  } else if (ch === 3) {
    // Yuji Itadori: crimson fleece hoodie collar + soft sculpted back hood, Jujutsu gold button, pink hair locks
    const hoodCollar = mesh(new THREE.TorusGeometry(6.8, 2.4, 12, 22), cl2, torso.chestBone);
    hoodCollar.rotation.x = Math.PI / 2;
    hoodCollar.position.set(-0.6, 13.0, 0);
    const backHood = mesh(new THREE.SphereGeometry(7.2, 14, 12), cl2, torso.chestBone);
    backHood.scale.set(0.7, 0.72, 1.04);
    backHood.position.set(-8.6, 7.6, 0);

    const btn = mesh(new THREE.SphereGeometry(1.6, 12, 10), goldTrimMat, torso.chestBone);
    btn.position.set(props.chestDepth * 0.94, 7.8, 0);

    for (let k = 0; k < 12; k++) {
      const an = (k / 12) * Math.PI * 2;
      addCurvedLock(
        13.0,
        4.4,
        1.8,
        Math.cos(an) * 6.0 * hsx - 0.5,
        8.4 * hsy + (k % 2) * 1.4,
        Math.sin(an) * 5.2 * hsz,
        Math.sin(an) * 0.74,
        -an,
        -Math.cos(an) * 0.74,
      );
    }
    for (let k = 0; k < 4; k++) {
      addCurvedLock(9.8, 3.4, 1.2, 7.0 * hsx, 6.2 * hsy, (k - 1.5) * 2.5, 0, 0, -2.28);
    }
  } else if (ch === 4) {
    // Hello Kitty: continuous sculpted plush cat head & ears, satin bow, dark eyes, whiskers, pleated pink overalls dress
    const dress = mesh(new THREE.CylinderGeometry(props.waistWidth * 0.88, props.hipWidth * 1.28, 17, 22), sleeveMat, torso.pelvisBone);
    dress.position.y = -2;
    [-4.2, 4.2].forEach((zz) => {
      const strap = mesh(new THREE.CylinderGeometry(1.5, 1.5, 18, 10), cl2, torso.chestBone);
      strap.scale.set(1.3, 1, 0.75);
      strap.position.set(props.chestDepth * 0.52, -2, zz);
      const btn = sp(1.45, mat('#ffd43b', { roughness: 0.28, metalness: 0.3 }), torso.chestBone);
      btn.position.set(props.chestDepth * 0.92, -6, zz);
    });

    const innerEarMat = mat('#ffb8d9', { roughness: 0.7 });
    [-6.6, 6.6].forEach((zz) => {
      const inner = mesh(new THREE.ConeGeometry(2.3, 5.2, 10), innerEarMat, Hd);
      inner.position.set(4.2, 11.4, zz * 0.92);
      inner.rotation.x = zz > 0 ? 0.42 : -0.42;
      inner.rotation.z = -0.2;
    });

    const bowMat = mat('#ff2468', { emissive: '#ff2468', emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.1 });
    const bowCenter = sp(2.6, bowMat, Hd);
    bowCenter.position.set(3.8, 10.6, 8.6);
    [-3.5, 3.5].forEach((bz) => {
      const loop = sp(3.3, bowMat, Hd);
      loop.scale.set(0.85, 0.72, 1.25);
      loop.position.set(3.8, 11.1 + (bz > 0 ? -1.0 : 1.0), 8.6 + bz);
    });

    const kittyEye = mat('#15141e', { roughness: 0.15, metalness: 0.1 });
    [-4.8, 4.8].forEach((zz) => {
      const e = sp(1.55, kittyEye, Hd);
      e.position.set(10.1, 0.4, zz);
      e.scale.set(0.5, 1.25, 0.85);
      eyes.push(e);
    });
    const nose = sp(1.6, mat('#ffd43b', { roughness: 0.25 }), Hd);
    nose.position.set(10.9, -1.8, 0);
    nose.scale.set(0.65, 0.75, 1.35);

    [-1, 1].forEach((side) => {
      [-1, 0, 1].forEach((wi) => {
        const wh = mesh(new THREE.CylinderGeometry(0.28, 0.2, 5.4, 6), bk, Hd);
        wh.rotation.x = Math.PI / 2 + side * wi * 0.14;
        wh.position.set(8.8, -1.6 + wi * 1.9, side * 11.2);
      });
    });
  } else if (ch === 5) {
    // Mahoraga: massive bone-white musculature, contoured skeletal jaw armor, cranial fins, hakama panels, Dharma wheel, feathered wings
    const visor = mesh(createMandibleVisorGeo(hsz), bk, Hd);
    visor.position.set(1.2 * hsx, -3.2 * hsy, 0);

    [-1, 1].forEach((side) => {
      const fin1 = mesh(createHairLockGeo(22, 6.4, 2.8), sk, Hd);
      fin1.position.set(-2.2, 3.8, side * 7.6 * hsz);
      fin1.rotation.set(side * 1.05, 0, 0.58);
      const fin2 = mesh(createHairLockGeo(16, 5.0, 2.2), sk, Hd);
      fin2.position.set(-4.0, -0.5, side * 7.2 * hsz);
      fin2.rotation.set(side * 1.22, 0, 0.72);
    });

    const hakamaGeo = createCoatPanelGeo(13.0, 21, 2.6);
    coatTailL = mesh(hakamaGeo, pn, torso.pelvisBone);
    coatTailL.position.set(-2.5, 2.0, -6.8);
    coatTailR = mesh(hakamaGeo, pn, torso.pelvisBone);
    coatTailR.position.set(-2.5, 2.0, 6.8);

    const goldWheelMat = wetFighterMat('#f3cc5c', {
      map: textures?.goldMap,
      bumpMap: textures?.goldBump,
      bumpScale: 0.1,
      emissive: '#b87f12',
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    wheel = new THREE.Group();
    wheel.position.set(-8, 76, 0);
    wheel.rotation.y = Math.PI * 0.42;
    mesh(new THREE.TorusGeometry(19, 2.3, 12, 36), goldWheelMat, wheel);
    mesh(new THREE.TorusGeometry(6.5, 1.3, 10, 24), goldWheelMat, wheel);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const spoke = mesh(new THREE.CylinderGeometry(1.1, 1.1, 38, 10), goldWheelMat, wheel);
      spoke.rotation.z = a;
      const handle = mesh(new THREE.SphereGeometry(2.6, 10, 10), goldWheelMat, wheel);
      handle.position.set(Math.cos(a) * 23, Math.sin(a) * 23, 0);
    }
    U.add(wheel);

    const wingFeatherMat = mat('#f8fbff', { emissive: '#dce8ff', emissiveIntensity: 0.36, roughness: 0.32 });
    const featherGeo = createHairLockGeo(42, 9.5, 5.5);
    const buildWing = (side: -1 | 1) => {
      const wg = new THREE.Group();
      wg.position.set(-10, 4, side * 6.5);
      for (let fi = 0; fi < 5; fi++) {
        const feather = mesh(featherGeo, wingFeatherMat, wg);
        const fScale = 1 - fi * 0.1;
        feather.scale.set(fScale, fScale, 0.45);
        feather.position.set(-8 + fi * 1.5, 12 - fi * 5.8, side * (6 + fi * 2.4));
        feather.rotation.z = 1.25 - fi * 0.14;
        feather.rotation.y = side * 0.34;
      }
      wg.visible = false;
      wg.scale.setScalar(0.001);
      torso.chestBone.add(wg);
      return wg;
    };
    wingL = buildWing(-1);
    wingR = buildWing(1);
  } else if (ch === 6) {
    // Megumi Fushiguro: tall Jujutsu collar, gold button, spiky sea-urchin dark layered hair
    const collar = mesh(createStandCollarGeo(6.4, 7.3, 8.2, 0.32), cl2, torso.chestBone);
    collar.position.set(0.4, 11.4, 0);
    const btn = mesh(new THREE.SphereGeometry(1.6, 12, 10), goldTrimMat, torso.chestBone);
    btn.position.set(props.chestDepth * 0.94, 7.8, 0);

    for (let k = 0; k < 14; k++) {
      const an = (k / 14) * Math.PI * 2;
      const tilt = 0.82 + (k % 3) * 0.14;
      addCurvedLock(
        14.8 + (k % 2) * 3.0,
        4.6,
        2.3,
        Math.cos(an) * 5.8 * hsx - 0.8,
        7.8 * hsy + (k % 3) * 1.5,
        Math.sin(an) * 5.4 * hsz,
        Math.sin(an) * tilt,
        -an,
        -Math.cos(an) * tilt,
      );
    }
    for (let k = 0; k < 4; k++) {
      addCurvedLock(10.8, 3.4, 1.3, 7.2 * hsx, 5.8 * hsy, (k - 1.5) * 2.5, 0, 0, -2.22);
    }
  } else if (ch === 7) {
    // Aoi Todo: massive bare muscular torso, wide purple martial obi sash + knot, white forearm wraps, top-knot ponytail
    const obiBelt = mesh(new THREE.CylinderGeometry(props.waistDepth * 1.07, props.hipWidth * 0.96, 7.2, 22), cl2, torso.pelvisBone);
    obiBelt.scale.set(1.0, 1.0, props.waistWidth / props.waistDepth);
    obiBelt.position.set(0, 3.0, 0);
    const sashKnot = mesh(new THREE.TorusGeometry(2.6, 1.3, 10, 16), cl2, torso.pelvisBone);
    sashKnot.position.set(-props.waistDepth * 1.02, 3.0, 2.5);
    sashKnot.rotation.y = Math.PI / 2;

    const whiteWrapMat = mat('#e8ecf5', { roughness: 0.72 });
    [backArm, frontArm].forEach((arm) => {
      const band = mesh(new THREE.CylinderGeometry(3.8 * props.limbScale, 3.1 * props.limbScale, 8.8, 14), whiteWrapMat, arm.bones[1]);
      band.position.set(0, props.forearmLen - 5.2, 0);
    });

    const bun = sp(3.6, hr, Hd);
    bun.position.set(-3.4 * hsx, 12.6 * hsy, 0);
    addCurvedLock(16.0, 5.2, 2.8, -5.8 * hsx, 12.6 * hsy, 0, 0, 0, 1.05);
  } else {
    // Goku (Super Saiyan): open orange sashiko gi jacket over muscular blue compression tee, tied royal blue sash, wristbands, golden SSJ hair
    const giBelt = mesh(new THREE.CylinderGeometry(props.waistDepth * 1.05, props.hipWidth * 0.95, 5.8, 22), cl2, torso.pelvisBone);
    giBelt.scale.set(1.0, 1.0, props.waistWidth / props.waistDepth);
    giBelt.position.set(0, 2.5, 0);
    const sashEnds = mesh(createCoatPanelGeo(3.6, 14.5, 1.8), cl2, torso.pelvisBone);
    sashEnds.position.set(props.waistDepth * 0.9, 2.0, 2.2);

    [backArm, frontArm].forEach((arm) => {
      const band = mesh(new THREE.CylinderGeometry(3.6 * props.limbScale, 3.0 * props.limbScale, 7.6, 14), cl2, arm.bones[1]);
      band.position.set(0, props.forearmLen - 4.4, 0);
    });

    for (let k = 0; k < 12; k++) {
      const an = (k / 12) * Math.PI * 2;
      const len = k % 2 === 0 ? 18.0 : 14.0;
      addCurvedLock(
        len,
        5.2,
        2.3,
        Math.cos(an) * 5.8 * hsx - 1.2,
        9.0 * hsy + (k % 2) * 1.6,
        Math.sin(an) * 5.4 * hsz,
        Math.sin(an) * 0.65,
        -an,
        -Math.cos(an) * 0.65 + 0.15,
      );
    }
    for (let k = 0; k < 4; k++) {
      addCurvedLock(11.5, 3.6, 1.3, 7.4 * hsx, 6.2 * hsy, (k - 1.5) * 2.5, 0, 0, -2.26);
    }
  }

  // HDR Aura Fringe + Pure White Core Ring (Item 11)
  const auraGeo = new THREE.RingGeometry(24, 38, 40);
  const auraMat = new THREE.MeshBasicMaterial({
    color: h.fx,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const auraRing = new THREE.Mesh(auraGeo, auraMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 2;
  O.add(auraRing);

  const auraCoreRing = new THREE.Mesh(
    new THREE.RingGeometry(26, 31, 40),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.4, 2.4),
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  auraCoreRing.rotation.x = -Math.PI / 2;
  auraCoreRing.position.y = 2.5;
  O.add(auraCoreRing);

  // Kept unattached from live light budget (nearest 4 dynamic lights are driven centrally in updateScene3D)
  const lt = new THREE.PointLight(h.fx, 0, 11);
  lt.visible = false;

  // Single-plane Mobile-Friendly Custom Contact Shadow Shader (soft body + 2 darker foot spots, ZERO shadow maps!)
  const { material: contactShadowMat, uniforms: shadowUniforms } = createContactShadowMaterial();
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.0), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  R.add(contactShadow);

  const rg = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1, 40),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    r.rotation.x = -Math.PI / 2;
    R.add(r);
    return r;
  });

  const rig: FighterRig = {
    ch,
    props,
    G,
    O,
    U,
    Hd,
    R,
    proceduralRoot,
    torso,
    torsoShell,
    backArm,
    frontArm,
    backLeg,
    frontLeg,
    ac,
    lt,
    fxColor: new THREE.Color(h.fx),
    rg,
    sw,
    bladeTrail,
    blindfold,
    coatTailL,
    coatTailR,
    wheel,
    wingL,
    wingR,
    auraRing,
    auraCoreRing,
    eyes,
    shadowUniforms,
    glbHandle: null,
    wasAir: false,
    pose: {
      bf: [-14, 0],
      ff: [16, 0],
      bh: [12, -74],
      fh: [24, -80],
      lean: 0,
      twist: 0,
      bob: 0,
      sa: -0.5,
      footRotB: 0,
      footRotF: 0,
      squashX: 1,
      squashY: 1,
      coatSway: 0,
      swordAlpha: 0,
      wheelAngle: 0,
      wingSpread: 0,
    },
  };

  // Optional external rigged GLB/GLTF binding (if registered in CHARACTER_GLB_URLS or via registerCharacterGlb)
  const syncGlb = (url: string | null | undefined) => {
    if (rig.glbHandle) {
      O.remove(rig.glbHandle.root);
      rig.glbHandle.dispose();
      rig.glbHandle = null;
    }
    proceduralRoot.visible = true;
    if (!url) return;
    createGlbCharacterHandle(url, 122 * props.heightScale)
      .then((handle) => {
        if (CHARACTER_GLB_URLS[ch] !== url) {
          handle.dispose();
          return;
        }
        rig.glbHandle = handle;
        O.add(handle.root);
        proceduralRoot.visible = false;
      })
      .catch(() => {
        proceduralRoot.visible = true;
      });
  };

  if (CHARACTER_GLB_URLS[ch]) {
    syncGlb(CHARACTER_GLB_URLS[ch]);
  }
  rig.unsubGlb = onCharacterGlbChange((changedCh, url) => {
    if (changedCh === ch) syncGlb(url);
  });

  return rig;
}

function ik(S: [number, number], T: [number, number], l: number, dir: number): [[number, number], [number, number]] {
  const dx = T[0] - S[0];
  const dy = T[1] - S[1];
  const L = Math.hypot(dx, dy) || 0.01;
  const d = Math.min(L, 2 * l - 0.1);
  const ux = dx / L;
  const uy = dy / L;
  const hh = Math.sqrt(Math.max(0, l * l - (d * d) / 4));
  return [
    [S[0] + (ux * d) / 2 - uy * hh * dir, S[1] + (uy * d) / 2 + ux * hh * dir],
    [S[0] + ux * d, S[1] + uy * d],
  ];
}

export function applyFighterPose(
  a: Fighter,
  rig: FighterRig,
  dt: number,
  frame: number,
  dom: DomainState | null,
  cl: ClashState | null,
  alpha = 1,
) {
  const h = CH[a.ch];
  const props = rig.props;
  const st = a.st;
  const d =
    st === 'bf'
      ? BF_MOVE
      : st === 'p' || st === 'k' || st === 's' || st === 'c1' || st === 'c2'
        ? AA[a.ch][st]
        : undefined;
  const p = d && a.t ? 1 - a.t / d.d : 0;
  const e = attackCurve(p);
  const kc = kickCurve(p);
  const hn = h.kind === 'horn';
  const tj = h.kind === 'toji';

  const pulse = Math.sin(frame * 0.11 + a.ch * 1.3);
  const bounce = Math.abs(Math.cos(frame * 0.11 + a.ch * 1.3));
  let breath = pulse * 1.8 + bounce * 1.4;

  let bf: [number, number] = tj ? [-19, 0] : hn ? [-18, 0] : [-15, 0];
  let ff: [number, number] = tj ? [21, 0] : hn ? [20, 0] : [17, 0];
  let bh: [number, number] = tj ? [10, -78 + pulse * 2] : hn ? [6, -78 + pulse * 2.5] : [13, -84 + pulse * 2];
  let fh: [number, number] = tj ? [26, -86 - pulse * 2] : hn ? [28, -86 - pulse * 2.5] : [25, -92 - pulse * 2];
  let lean = tj ? 0.12 : hn ? 0.06 : 0.02;
  let twist = pulse * 0.08 + (tj ? 0.12 : 0.04);
  let sa = -0.45 + pulse * 0.06;
  let footRotB = 0;
  let footRotF = 0;
  let squashX = 1;
  let squashY = 1;
  let swordAlpha = 0;

  if (st === 'walk') {
    const dir = Math.sign(a.vx * a.f) || 1;
    const fast = a.ch === 3 || a.ch === 5;
    const cycle = frame * (fast ? 0.68 : 0.34) * dir;
    const stride = Math.sin(cycle);
    const liftA = Math.max(0, Math.cos(cycle)) * (fast ? 24 : 16);
    const liftB = Math.max(0, -Math.cos(cycle)) * (fast ? 24 : 16);
    bf = [-14 + stride * (fast ? 28 : 22), -liftA];
    ff = [16 - stride * (fast ? 28 : 22), -liftB];
    bh = [10 - stride * (fast ? 20 : 15), -78 + Math.abs(stride) * 4];
    fh = [24 + stride * (fast ? 20 : 15), -84 + Math.abs(stride) * 4];
    lean = dir * (fast ? 0.34 : 0.18);
    twist = Math.cos(cycle) * (fast ? 0.32 : 0.24);
    breath = Math.abs(Math.sin(cycle)) * (fast ? 6 : 4.5);
    footRotB = Math.cos(cycle) * 0.28;
    footRotF = -Math.cos(cycle) * 0.28;
  } else if (st === 'jump') {
    const flying = a.ch === 5 && a.wingT > 0;
    const rising = a.vy < 0;
    if (flying) {
      const hover = Math.sin(frame * 0.18) * 4;
      const moveDir = Math.sign(a.vx * a.f);
      bf = [-14 - moveDir * 10, -14 + hover];
      ff = [18 - moveDir * 8, -22 + hover];
      bh = [4, -92 + hover];
      fh = [26, -100 + hover];
      lean = moveDir * 0.26;
      twist = 0.08;
      footRotB = -0.35;
      footRotF = -0.25;
    } else {
      bf = rising ? [-12, -32] : [-6, -16];
      ff = rising ? [24, -44] : [18, -20];
      bh = rising ? [-4, -92] : [10, -86];
      fh = rising ? [28, -104] : [26, -94];
      lean = rising ? 0.14 : -0.06;
      twist = rising ? 0.18 : 0.05;
      footRotB = rising ? -0.42 : 0.18;
      footRotF = rising ? -0.35 : 0.15;
      squashX = rising ? 0.93 : 1.04;
      squashY = rising ? 1.08 : 0.96;
    }
  } else if (st === 'block') {
    bf = [-20, 0];
    ff = [18, 0];
    fh = [24, -110];
    bh = [20, -96];
    lean = -0.12;
    twist = -0.28;
    breath = -2.2;
  } else if (st === 'p') {
    if (a.ch === 3) {
      fh = [32 + e * 62, -96];
      bh = [-12, -80];
      bf = [-26, 0];
      ff = [30, 0];
      lean = 0.32 * e;
      twist = 0.68 * e;
      breath = -Math.max(0, e) * 4;
    } else if (a.ch === 5) {
      fh = [26 + e * 66, -100 + e * 14];
      bh = [6 - e * 18, -82];
      bf = [-24, 0];
      ff = [28, 0];
      lean = 0.26 * e;
      twist = 0.58 * e;
    } else if (a.ch === 6) {
      fh = [32 + e * 38, -104];
      bh = [26 + e * 32, -96];
      bf = [-20, 0];
      ff = [22, 0];
      lean = -0.06 + 0.16 * e;
      twist = 0.18 * e;
    } else if (a.ch === 4) {
      fh = [26 + e * 46, -98];
      bh = [20 + e * 38, -92];
      lean = 0.12 * e;
      twist = 0.28 * e;
    } else if (a.ch === 7) {
      fh = [30 + e * 62, -96];
      bh = [8 - e * 18, -82];
      bf = [-24, 0];
      ff = [28, 0];
      lean = 0.26 * e;
      twist = 0.58 * e;
      breath = -Math.max(0, e) * 4;
    } else if (a.ch === 8) {
      fh = [30 + e * 64, -95];
      bh = [-10, -84];
      bf = [-24, 0];
      ff = [28, 0];
      lean = 0.28 * e;
      twist = 0.6 * e;
    } else if (hn) {
      fh = [28 + e * 56, -102 + e * 28];
      bh = [8 - e * 18, -82];
      bf = [-22, 0];
      ff = [24 + Math.max(0, e) * 12, 0];
      lean = 0.22 * e;
      twist = 0.56 * e;
      breath = -Math.max(0, e) * 4;
    } else {
      fh = [26 + e * 62, -94];
      bh = [8 - e * 16, -80];
      bf = [-22, 0];
      ff = [24 + Math.max(0, e) * 12, 0];
      lean = 0.18 * e;
      twist = 0.48 * e;
      breath = -Math.max(0, e) * 3;
    }
  } else if (st === 'k') {
    if (a.ch === 1) {
      const draw = smooth01(Math.min(1, p * 1.45));
      fh = [32 + draw * 28, -104];
      bh = [18 - draw * 34, -108];
      bf = [-20, 0];
      ff = [22, 0];
      lean = -0.08 * draw;
      twist = 0.44 * draw;
    } else if (a.ch === 0) {
      fh = [24 + e * 44, -102];
      bh = [14 + e * 24, -92];
      lean = -0.12 * e;
      twist = 0.34 * e;
    } else if (a.ch === 6) {
      const lift = smooth01(Math.min(1, p * 1.5));
      fh = [24 + lift * 22, -124 - lift * 16];
      bh = [-12 + lift * 16, -118 - lift * 14];
      lean = -0.14 * lift;
      twist = 0.22 * lift;
    } else if (a.ch === 8) {
      if (p < 0.34) {
        const chg = smooth01(p / 0.34);
        fh = [-14 * chg, -80];
        bh = [-22 * chg, -88];
        bf = [-22, 0];
        ff = [22, 0];
        lean = -0.18 * chg;
        twist = -0.62 * chg;
      } else {
        const rel = smooth01(Math.min(1, (p - 0.34) / 0.24));
        fh = [22 + rel * 52, -96];
        bh = [18 + rel * 48, -92];
        bf = [-24, 0];
        ff = [26, 0];
        lean = 0.24 * rel;
        twist = 0.14;
      }
    } else if (a.ch === 4) {
      const push = smooth01(Math.min(1, p * 1.6));
      fh = [24 + push * 48, -96];
      bh = [22 + push * 46, -92];
      bf = [-20, 0];
      ff = [24, 0];
      lean = 0.16 * push;
      twist = 0.12;
    } else if (a.ch === 5) {
      if (p < 0.32) {
        fh = [44, -96];
        bh = [36, -88];
        lean = 0.25;
      } else if (p < 0.65) {
        fh = [26, -138];
        bh = [18, -130];
        lean = -0.1;
        bf = [-12, -20];
        ff = [14, -24];
      } else {
        const spk = smooth01((p - 0.65) / 0.25);
        fh = [28 + spk * 56, -96];
        bh = [-8, -82];
        lean = 0.35 * spk;
        twist = 0.65 * spk;
      }
    } else if (a.ch === 3) {
      if (p < 0.34) {
        const s1 = smooth01(p / 0.26);
        fh = [28 + s1 * 62, -96];
        bh = [6, -84];
        lean = 0.24 * s1;
        twist = 0.55 * s1;
      } else if (p < 0.66) {
        const s2 = smooth01((p - 0.34) / 0.24);
        fh = [14, -84];
        bh = [28 + s2 * 64, -98];
        lean = 0.28 * s2;
        twist = -0.62 * s2;
      } else {
        const rec = smooth01((p - 0.66) / 0.34);
        fh = [24, -90];
        bh = [14, -84];
        lean = -0.28 * (1 - rec * 0.5);
        twist = 0;
        bf = [-22, -6];
        ff = [22, -4];
      }
    } else {
      bf = [-14, 0];
      ff = [14 + kc.chamber * 10 + kc.snap * 48, -(kc.chamber * 24 + kc.snap * 52)];
      fh = [24, -104];
      bh = [12, -94];
      lean = -0.28 * kc.snap - 0.08 * kc.chamber;
      twist = -0.48 * kc.snap - 0.16 * kc.chamber;
      footRotF = kc.snap * 0.55;
      breath = kc.chamber * 3;
    }
  } else if (st === 's') {
    if (a.ch === 3) {
      bf = [-16, 0];
      ff = [18 + kc.chamber * 10 + kc.snap * 52, -(kc.chamber * 26 + kc.snap * 56)];
      fh = [28, -96];
      bh = [8, -88];
      lean = -0.34 * kc.snap - 0.08 * kc.chamber;
      twist = -0.52 * kc.snap;
      footRotF = kc.snap * 0.6;
    } else if (a.ch === 4) {
      const lift = Math.sin(p * Math.PI);
      fh = [18, -118 - lift * 22];
      bh = [-10, -118 - lift * 22];
      lean = -0.05;
      breath = lift * 5;
    } else if (a.ch === 5) {
      const open = Math.sin(p * Math.PI);
      fh = [-14, -108 - open * 16];
      bh = [18, -108 - open * 16];
      lean = -0.14;
      breath = open * 6;
    } else if (a.ch === 6) {
      fh = [26 + e * 56, -94];
      bh = [18 + e * 44, -92];
      lean = 0.18 * e;
      twist = 0.25 * e;
    } else if (a.ch === 7) {
      const clap = Math.sin(p * Math.PI);
      fh = [30 + clap * 24, -104];
      bh = [28 + clap * 22, -102];
      lean = 0.14 * clap;
      twist = 0.1;
    } else if (a.ch === 8) {
      const alt = Math.sin(p * Math.PI * 3);
      fh = [28 + alt * 34, -96];
      bh = [26 - alt * 34, -92];
      lean = 0.16;
      twist = alt * 0.4;
    } else {
      bf = [-24, 0];
      ff = [26, 0];
      fh = [28 + e * 60, -94];
      bh = [22 + e * 56, -88];
      lean = 0.24 * Math.max(0.3, e);
      twist = 0.28;
      breath = -5;
    }
  } else if (st === 'c1') {
    if (a.ch === 0) {
      bf = [-16, 0];
      ff = [16 + kc.chamber * 12 + kc.snap * 54, -(kc.chamber * 24 + kc.snap * 50)];
      fh = [28 + kc.snap * 16, -98];
      bh = [10, -88];
      lean = -0.22 * kc.snap + 0.14 * kc.chamber;
      twist = -0.45 * kc.snap;
      footRotF = kc.snap * 0.55;
      breath = kc.chamber * 3;
    } else if (a.ch === 1) {
      bf = [-24, 0];
      ff = [26, 0];
      fh = [24 + e * 58, -108 + e * 32];
      bh = [22 - e * 44, -84 + e * 24];
      lean = 0.16 * e;
      twist = 0.68 * e;
      breath = -4;
    } else if (a.ch === 3) {
      const flr = Math.sin(p * Math.PI * 5);
      fh = [32 + flr * 42, -96 + flr * 8];
      bh = [32 - flr * 42, -92 - flr * 8];
      lean = 0.24;
      twist = flr * 0.55;
    } else if (a.ch === 6) {
      fh = [34 + e * 44, -102];
      bh = [30 + e * 38, -98];
      lean = 0.2 * e;
      twist = 0.26 * e;
    } else if (a.ch === 4) {
      fh = [30 + e * 48, -102];
      bh = [26 + e * 44, -96];
      lean = 0.16 * e;
      twist = 0.22;
    } else if (a.ch === 5) {
      fh = [26 + e * 64, -108 + e * 26];
      bh = [20 - e * 30, -86];
      lean = 0.3 * e;
      twist = 0.64 * e;
    } else if (a.ch === 7 || a.ch === 8) {
      bf = [-16, 0];
      ff = [16 + kc.chamber * 12 + kc.snap * 56, -(kc.chamber * 24 + kc.snap * 54)];
      fh = [32 + kc.chamber * 32, -98];
      bh = [10, -88];
      lean = -0.24 * kc.snap + 0.14 * kc.chamber;
      twist = -0.48 * kc.snap + 0.24 * kc.chamber;
      footRotF = kc.snap * 0.6;
    } else {
      bf = [-28, 0];
      ff = [30, 0];
      fh = [24 + e * 62, -96 + e * 18];
      bh = [4 - e * 22, -82];
      lean = 0.34 * e;
      twist = 0.62 * e;
      sa = -0.2 - 2.1 * e;
      swordAlpha = Math.max(0, Math.min(0.95, Math.abs(e)));
    }
  } else if (st === 'c2') {
    if (a.ch === 0) {
      bf = [-24, 0];
      ff = [26, 0];
      fh = [14 + e * 54, -98];
      bh = [14 + e * 54, -92];
      lean = -0.08 + 0.28 * e;
      twist = 0.18;
      breath = -3;
    } else if (a.ch === 1) {
      bf = [-22, 0];
      ff = [26, 0];
      fh = [30 + e * 62, -114 + e * 42];
      bh = [4 - e * 18, -86];
      lean = 0.28 * e;
      twist = 0.64 * e;
    } else if (a.ch === 3) {
      fh = [30 + e * 38, -124 + e * 78];
      bh = [28 + e * 36, -122 + e * 76];
      lean = 0.32 * e;
      breath = -6 * e;
    } else if (a.ch === 5) {
      fh = [28 + e * 50, -120 + e * 72];
      bh = [24 + e * 46, -118 + e * 70];
      lean = 0.34 * e;
      twist = 0.28;
    } else if (a.ch === 6) {
      fh = [28 + e * 44, -128 + e * 52];
      bh = [18 + e * 34, -122 + e * 46];
      lean = 0.26 * e;
    } else if (a.ch === 8) {
      const ui = Math.sin(p * Math.PI * 6);
      fh = [34 + ui * 42, -98 + ui * 12];
      bh = [30 - ui * 42, -94 - ui * 12];
      lean = 0.28;
      twist = ui * 0.6;
    } else {
      bf = [-14, -4];
      ff = [12 + kc.chamber * 12 + kc.snap * 48, -(kc.chamber * 30 + kc.snap * 64)];
      fh = [26, -108];
      bh = [14, -94];
      lean = -0.32 * kc.snap;
      twist = -0.52 * kc.snap;
      footRotF = kc.snap * 0.65;
      sa = 0.58;
    }
  } else if (st === 'bf') {
    if (!a.hit) {
      const dashPulse = Math.sin(frame * 0.55);
      bf = [-26 + dashPulse * 14, -6];
      ff = [28 - dashPulse * 14, -12];
      bh = [-18, -78];
      fh = [20, -86];
      lean = 0.44;
      twist = 0.32;
      breath = -6;
      footRotB = -0.32;
      footRotF = 0.18;
    } else {
      const imp = smooth01(Math.min(1, p * 1.4));
      bf = [-26, 0];
      ff = [30, 0];
      fh = [32 + imp * 42, -98];
      bh = [-12, -80];
      lean = 0.28 * imp;
      twist = 0.72 * imp;
      breath = -4;
    }
  } else if (st === 'x') {
    fh = [16, -124];
    bh = [-14, -124];
    lean = -0.06;
  }

  if (st === 'x' && dom && dom.o === a && a.ch !== 3 && a.ch !== 6) {
    const t = dom.t;
    if (a.ch === 0) {
      if (t < 30) {
        fh = [26, -96];
        bh = [20, -100];
      } else if (t < 60) {
        fh = [22, -118];
        bh = [16, -124];
        bf = [-10, -18];
        ff = [12, -30];
      } else if (t < 175) {
        fh = [3, -154];
        bh = [-20, -92];
        lean = -0.04;
        bf = [-10, -18];
        ff = [12, -30];
      } else {
        fh = [30, -104];
        bh = [-10, -92];
        bf = [-8, -10];
        ff = [12, -18];
      }
    } else if (a.ch === 4) {
      if (t < 45) {
        const stride = Math.sin(frame * 0.45) * 18;
        bf = [-12 + stride, -6];
        ff = [14 - stride, -6];
        fh = [32, -94];
        bh = [28, -90];
        lean = 0.24;
      } else if (t < 108) {
        fh = [44, -92];
        bh = [42, -84];
        bf = [-16, 0];
        ff = [18, 0];
        lean = 0.14;
      } else {
        fh = [26, -114];
        bh = [-14, -110];
        lean = -0.14;
      }
    } else if (a.ch === 7) {
      if (t % 24 < 6) {
        fh = [34, -104];
        bh = [32, -102];
        lean = 0.08;
      } else if (t < 118) {
        const sw = Math.sin(t * 0.5);
        fh = [34 + sw * 32, -96];
        bh = [22 - sw * 28, -90];
        ff = [24 + Math.max(0, sw) * 32, -Math.max(0, -sw) * 44];
        lean = 0.22;
        twist = sw * 0.55;
      } else {
        ff = [48, -52];
        fh = [28, -106];
        bh = [10, -90];
        lean = -0.3;
        twist = -0.5;
      }
    } else if (a.ch === 8) {
      bf = [-12, -18];
      ff = [14, -26];
      if (t < 96) {
        fh = [8, -148];
        bh = [-8, -148];
        lean = -0.1;
      } else {
        fh = [56, -86];
        bh = [48, -82];
        lean = 0.34;
      }
    } else {
      fh = [66, -92];
      bh = [-14, -108];
      lean = 0.14;
    }
  }

  if (st === 'purple') {
    const t = a.pt;
    bf = [-12, -20];
    ff = [14, -32];
    if (t < 30) {
      fh = [8, -128];
      bh = [-6, -128];
      lean = -0.05;
    } else if (t < PT.split) {
      fh = [48, -100];
      bh = [-42, -104];
      lean = -0.06;
    } else if (t < PT.merge) {
      const k = smooth01((t - PT.split) / 26);
      fh = [48 + 2 * k, -100 - 8 * k];
      bh = [-42 + 90 * k, -104 - 4 * k];
    } else if (t < PT.rel) {
      fh = [52, -112];
      bh = [46, -108];
      lean = 0.06;
    } else {
      fh = [66, -106];
      bh = [58, -104];
      lean = 0.22;
      twist = 0.34;
    }
  }

  if (st === 'shadow') {
    const k = smooth01(a.sht / 10);
    fh = [26 + 38 * k, -100 + 66 * k];
    bh = [14, -96 + 8 * k];
    lean = 0.16 * k;
    bf = [-18, 0];
    ff = [24, 0];
  }

  if (st === 'hit') {
    lean = -0.4;
    twist = -0.32;
    fh = [-12, -94];
    bh = [2, -62];
    bf = [-18, 0];
    ff = [12, -6];
    squashX = 0.91;
    squashY = 1.07;
  }

  if (tj) {
    if (st === 'p') {
      fh = [18 + e * 64, -102 + e * 14];
      bh = [4 - e * 14, -84];
      lean = 0.28 * e;
      twist = 0.58 * e;
      sa = -0.25 - 1.85 * e;
      swordAlpha = Math.max(0, Math.min(0.88, Math.abs(e) * 0.95));
      if (e > 0.35) {
        bf = [-28, 0];
        ff = [32, 0];
        footRotB = -0.22;
      }
    } else if (st === 'k') {
      bf = [-16, 0];
      ff = [16 + kc.chamber * 12 + kc.snap * 52, -(kc.chamber * 26 + kc.snap * 54)];
      fh = [28, -102];
      bh = [16, -94];
      lean = -0.3 * kc.snap - 0.08 * kc.chamber;
      twist = -0.52 * kc.snap - 0.16 * kc.chamber;
      footRotF = kc.snap * 0.62;
      sa = 0.52;
    } else if (st === 'block') {
      sa = -0.98;
    } else if (st === 'hit') {
      sa = 0.48;
    } else if (st === 'jump') {
      sa = -0.22;
    }
  }

  const dampRate = st === 'p' || st === 'k' || st === 'c1' || st === 'c2' || st === 'bf' || st === 'hit' ? 30 : 22;
  const P = rig.pose;
  P.bf[0] = THREE.MathUtils.damp(P.bf[0], bf[0], dampRate, dt);
  P.bf[1] = THREE.MathUtils.damp(P.bf[1], bf[1], dampRate, dt);
  P.ff[0] = THREE.MathUtils.damp(P.ff[0], ff[0], dampRate, dt);
  P.ff[1] = THREE.MathUtils.damp(P.ff[1], ff[1], dampRate, dt);
  P.bh[0] = THREE.MathUtils.damp(P.bh[0], bh[0], dampRate, dt);
  P.bh[1] = THREE.MathUtils.damp(P.bh[1], bh[1], dampRate, dt);
  P.fh[0] = THREE.MathUtils.damp(P.fh[0], fh[0], dampRate, dt);
  P.fh[1] = THREE.MathUtils.damp(P.fh[1], fh[1], dampRate, dt);
  P.lean = THREE.MathUtils.damp(P.lean, lean, 22, dt);
  P.twist = THREE.MathUtils.damp(P.twist, twist, 20, dt);
  P.bob = THREE.MathUtils.damp(P.bob, breath, 18, dt);
  P.sa = THREE.MathUtils.damp(P.sa, sa, 26, dt);
  P.footRotB = THREE.MathUtils.damp(P.footRotB, footRotB, 22, dt);
  P.footRotF = THREE.MathUtils.damp(P.footRotF, footRotF, 22, dt);
  P.squashX = THREE.MathUtils.damp(P.squashX, squashX, 18, dt);
  P.squashY = THREE.MathUtils.damp(P.squashY, squashY, 18, dt);
  P.coatSway = THREE.MathUtils.damp(P.coatSway, -a.vx * a.f * 0.05, 14, dt);
  P.swordAlpha = THREE.MathUtils.damp(P.swordAlpha, swordAlpha, 24, dt);
  P.wheelAngle = THREE.MathUtils.damp(P.wheelAngle, a.wheelAngle, 16, dt);
  P.wingSpread = THREE.MathUtils.damp(P.wingSpread, a.wingT > 0 ? 1 : 0, 14, dt);

  const fl = st === 'ko' ? 1 : a.fall || 0;
  const ko = fl > 0;
  let curLean = P.lean;
  let curFh = P.fh;
  let curBh = P.bh;
  if (ko) {
    const L = (p0: number, q0: number) => p0 + (q0 - p0) * fl;
    curLean = L(P.lean, -0.1);
    curFh = [L(P.fh[0], -10), L(P.fh[1], -70)];
    curBh = [L(P.bh[0], 10), L(P.bh[1], -40)];
  }

  const rx = a.prevX + (a.x - a.prevX) * alpha;
  const ry = a.prevY + (a.y - a.prevY) * alpha;
  const X = (rx - AW_HALF) * 0.02;
  const Z = a.ch === 0 ? 0.32 : a.ch === 5 ? 0.24 : -0.32;
  const sh = Math.max(0.4, 1 - (GY - ry) / 260);

  rig.G.position.set(X, (GY - ry) * 0.02, Z);
  rig.G.rotation.y = a.f > 0 ? 0 : Math.PI;
  rig.O.rotation.z = 1.45 * fl;
  rig.O.position.y = 14 * fl;
  rig.O.scale.set(P.squashX, P.squashY, 1);
  rig.G.scale.setScalar(a.bz > 0 ? 1e-4 : 0.02);

  // Spine & torso organic S-twist
  rig.U.position.set(0, props.hipY + P.bob, 0);
  rig.U.rotation.z = -curLean;
  rig.U.rotation.y = P.twist * 0.45;
  rig.torso.spineBone.rotation.y = P.twist * 0.35;
  rig.torso.chestBone.rotation.y = P.twist * 0.4;
  rig.torso.neckBone.rotation.z = curLean * 0.55 + (st === 'hit' ? -0.22 : 0);
  rig.torso.neckBone.rotation.y = -P.twist * 0.85;

  if (rig.coatTailL && rig.coatTailR) {
    rig.coatTailL.rotation.z = P.coatSway - Math.sin(frame * 0.1) * 0.05;
    rig.coatTailR.rotation.z = P.coatSway + Math.sin(frame * 0.1) * 0.05;
  }

  if (rig.wheel) {
    rig.wheel.rotation.z = P.wheelAngle;
  }
  if (rig.wingL && rig.wingR) {
    const showWings = P.wingSpread > 0.02;
    rig.wingL.visible = showWings;
    rig.wingR.visible = showWings;
    if (showWings) {
      const flap = Math.sin(frame * 0.34) * 0.38;
      rig.wingL.scale.setScalar(P.wingSpread);
      rig.wingR.scale.setScalar(P.wingSpread);
      rig.wingL.rotation.y = -0.35 - flap;
      rig.wingR.rotation.y = 0.35 + flap;
      rig.wingL.rotation.z = flap * 0.25;
      rig.wingR.rotation.z = flap * 0.25;
    }
  }

  if (rig.blindfold) {
    const showSixEyes = st === 'x' || st === 'purple' || (a.m >= 100 && !cl);
    rig.blindfold.position.y = THREE.MathUtils.damp(rig.blindfold.position.y, showSixEyes ? 6.6 : 1.4 * props.headScale[1], 16, dt);
    rig.blindfold.scale.y = THREE.MathUtils.damp(rig.blindfold.scale.y, showSixEyes ? 0.32 : 1, 16, dt);
  }

  const bodyHeightWorld = Math.max(0, (GY - ry) * 0.02);
  rig.R.position.set(X, 0.015, Z);
  rig.R.visible = !(a.bz > 0);
  rig.rg.forEach((r, idx) => {
    const s = (0.55 + idx * 0.3 + Math.sin(frame * 0.08 + idx) * 0.05) * sh;
    r.scale.set(s, s * 0.35, 1);
    r.visible = false;
  });

  // Inverse Kinematics anchored cleanly to torso shoulder socket & hip sockets
  const c = Math.cos(curLean);
  const s = Math.sin(curLean);
  const shoulderLocalY = 36;
  const rp = (q: [number, number]): [number, number] => {
    const dx = q[0];
    const dy = -q[1] - props.hipY;
    return [dx * c + dy * s, -dx * s + dy * c + props.hipY + P.bob];
  };
  const shoulder = rp([0, -(props.hipY + shoulderLocalY)]);

  const legL = props.thighLen;
  const armL = props.upperArmLen;
  const hipZ = props.hipWidth * 0.54;
  const shoulderZ = props.shoulderHalfW;
  const handZ = props.shoulderHalfW * 0.72;

  const hipB: [number, number] = [-3.5, props.hipY];
  const hipF: [number, number] = [3.5, props.hipY];
  const [k1, f1] = ik(hipB, [P.bf[0], -P.bf[1] + 4.1], legL, 1);
  const [k2, f2] = ik(hipF, [P.ff[0], -P.ff[1] + 4.1], legL, 1);

  poseSkinnedLeg(rig.backLeg, hipB, k1, f1, -hipZ, P.footRotB);
  poseSkinnedLeg(rig.frontLeg, hipF, k2, f2, hipZ, P.footRotF);

  const [e1, h1] = ik(shoulder, rp(curBh), armL, -1);
  const [e2, h2] = ik(shoulder, rp(curFh), armL, -1);
  const fistCurl = st === 's' || st === 'purple' || st === 'shadow' ? 0.15 : st === 'idle' || st === 'walk' ? 0.45 : 0.85;

  poseSkinnedArm(rig.backArm, shoulder, e1, h1, -shoulderZ, -handZ, fistCurl);
  poseSkinnedArm(rig.frontArm, shoulder, e2, h2, shoulderZ, handZ, fistCurl);

  // Update custom single-plane contact shadow shader (soft body shadow + 2 darker foot spots!)
  const fDir = a.f > 0 ? 1 : -1;
  rig.shadowUniforms.uBodyHeight.value = bodyHeightWorld;
  rig.shadowUniforms.uFootLOffset.value.set(P.bf[0] * 0.02 * fDir, -hipZ * 0.02);
  rig.shadowUniforms.uFootROffset.value.set(P.ff[0] * 0.02 * fDir, hipZ * 0.02);
  rig.shadowUniforms.uFootLGround.value = clamp01(1 - (bodyHeightWorld + Math.max(0, -P.bf[1]) * 0.02) / 0.72);
  rig.shadowUniforms.uFootRGround.value = clamp01(1 - (bodyHeightWorld + Math.max(0, -P.ff[1]) * 0.02) / 0.72);
  rig.shadowUniforms.uOpacity.value = a.bz > 0 ? 0 : 1;

  if (rig.sw) {
    rig.sw.position.set(h2[0], h2[1], handZ + 2.5);
    rig.sw.rotation.z = P.sa;
    if (rig.bladeTrail) {
      (rig.bladeTrail.material as THREE.MeshBasicMaterial).opacity = P.swordAlpha;
    }
  }

  // Synchronize optional loaded external .glb/.gltf fighter (rigged OR static kinetic mesh like Toji!)
  if (rig.glbHandle) {
    if (rig.glbHandle.isStaticMesh) {
      poseGlbStaticFighter(rig.glbHandle, P.bob, curLean, P.twist, st, frame);
    } else {
      poseGlbHumanoid(
        rig.glbHandle,
        rig.O,
        P.bob,
        curLean,
        P.twist,
        shoulder,
        e2,
        h2,
        e1,
        h1,
        hipF,
        k2,
        f2,
        hipB,
        k1,
        f1,
      );
    }
  }

  const isBf = st === 'bf';
  const isSpecial = st === 'x' || st === 'purple' || st === 'c1' || st === 'c2' || st === 's';
  const charged = isBf || (a.ch !== 2 && a.m >= 100) || isSpecial || !!cl;
  rig.ac.emissiveIntensity = a.hitFlash > 0 || isBf ? 2.6 : charged ? 1.45 + 0.55 * Math.sin(frame * 0.22) : 0.45;
  rig.lt.intensity = isBf || st === 'x' || st === 'purple' ? 16.0 : charged ? 10.0 : 0;
  rig.lt.color.copy(isBf ? BF_LIGHT_COLOR : cl ? CLASH_LIGHT_COLOR : rig.fxColor);

  // Outer colored HDR fringe + inner pure white core for Bloom (Item 11)
  if (rig.auraRing) {
    const auraMat = rig.auraRing.material as THREE.MeshBasicMaterial;
    auraMat.color.copy(isBf ? BF_LIGHT_COLOR : rig.fxColor).multiplyScalar(isBf || st === 'x' || st === 'purple' ? 2.2 : 1.45);
    auraMat.opacity = charged ? 0.36 + 0.16 * Math.sin(frame * 0.18) : 0;
    const sc = 1 + Math.sin(frame * 0.15) * 0.08;
    rig.auraRing.scale.set(sc, sc, 1);
  }
  if (rig.auraCoreRing) {
    const coreMat = rig.auraCoreRing.material as THREE.MeshBasicMaterial;
    coreMat.opacity = isBf || st === 'x' || st === 'purple' ? 0.65 + 0.2 * Math.sin(frame * 0.24) : isSpecial ? 0.38 : 0;
    const sc = 1 + Math.sin(frame * 0.18) * 0.06;
    rig.auraCoreRing.scale.set(sc, sc, 1);
  }
}

export function createMahoragaRig(textures?: TextureSuite): MahoragaRig {
  const G = new THREE.Group();
  const P = new THREE.Group();
  const props: BodyProportions = {
    ...CHAR_PROPORTIONS[5],
    heightScale: 1.24,
    shoulderHalfW: 20.5,
    chestDepth: 13.6,
    chestWidth: 16.5,
    waistDepth: 9.6,
    waistWidth: 12.0,
    hipWidth: 13.2,
    hipY: 56,
    upperArmLen: 36,
    forearmLen: 36,
    thighLen: 29,
    shinLen: 29,
    muscle: 1.0,
    limbScale: 1.34,
    headScale: [0.96, 0.94, 0.94],
  };

  const sk = wetFighterMat('#dcd7c9', {
    map: textures?.getTorsoMap(5),
    bumpMap: textures?.skinBump,
    bumpScale: 0.2,
    roughnessMap: textures?.skinRoughness,
    roughness: 0.5,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const faceMat = wetFighterMat('#ffffff', {
    map: textures?.getFaceMap(5),
    bumpMap: textures?.skinBump,
    bumpScale: 0.18,
    roughnessMap: textures?.skinRoughness,
    roughness: 0.48,
    metalness: 0.02,
    clearcoat: 0.9,
  });
  const dk = wetFighterMat('#15121d', {
    map: textures?.getFabricColoredMap('#15121d', 'hakama'),
    bumpMap: textures?.fabricBump,
    bumpScale: 0.16,
    roughness: 0.85,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const gd = wetFighterMat('#f3cc5c', {
    map: textures?.goldMap,
    bumpMap: textures?.goldBump,
    bumpScale: 0.12,
    emissive: '#b87f12',
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const bl = wetFighterMat('#eef2fb', {
    map: textures?.damascusMap,
    bumpMap: textures?.damascusBump,
    bumpScale: 0.12,
    emissive: '#8d6aff',
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, par?: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = false;
    o.position.set(x, y, z);
    (par || G).add(o);
    return o;
  };

  // Sculpted continuous muscular legs standing on ground
  const legL = createSculptedSkinnedLeg(props, -1, dk, dk, dk, sk, false, true);
  const legR = createSculptedSkinnedLeg(props, 1, dk, dk, dk, sk, false, true);
  poseSkinnedLeg(legL, [-2, 56], [4, 29], [-2, 4.1], -8.2, 0);
  poseSkinnedLeg(legR, [2, 56], [8, 29], [2, 4.1], 8.2, 0);
  G.add(legL.mesh, legR.mesh);

  // Sculpted massive anatomical torso + hakama waist sash & skirt flaps
  const body = createSculptedTorso(props, sk, false, sk);
  body.mesh.position.set(0, 56, 0);
  G.add(body.mesh);
  const obi = add(new THREE.CylinderGeometry(11.4, 13.4, 9.0, 22), dk, body.pelvisBone, 0, 2.5, 0);
  obi.scale.set(1, 1, 1.12);
  [-1, 1].forEach((side) => {
    add(createCoatPanelGeo(14, 24, 2.8), dk, body.pelvisBone, -2, 2.0, side * 8.2);
  });

  // Sculpted Mahoraga head with jaw visor, 4 glowing eyes & cranial fins
  const head = createSculptedHead(props, faceMat, sk, sk, '#ff2e3d', '#ff2e3d', 0.95, true, true);
  head.group.position.set(1.2, 16.5, 0);
  body.neckBone.add(head.group);
  add(createMandibleVisorGeo(props.headScale[2]), dk, head.group, 1.2, -3.0, 0);
  [-1, 1].forEach((side) => {
    const fin = add(createHairLockGeo(26, 7.6, 3.2), sk, head.group, -3.5, 4.5, side * 8.2);
    fin.rotation.x = side * 1.12;
    fin.rotation.z = 0.56;
  });

  // Continuous sculpted muscular arms hanging down from shoulder sockets (`sw` & `ot` pivots)
  const buildArm = (side: -1 | 1, sword: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 96, side * props.shoulderHalfW);
    G.add(pivot);

    const limb = createSculptedSkinnedArm(props, side, dk, sk, 'none');
    // Rotate +Y rest arm by PI around Z so it points -Y with +X anterior/bicep forward
    limb.bones[0].rotation.z = Math.PI;
    limb.bones[1].rotation.z = -0.25;
    limb.bones[3].rotation.z = 1.05;
    pivot.add(limb.mesh);

    if (sword) {
      add(new THREE.BoxGeometry(4.8, 84, 13.5), bl, pivot, 8, -94, 0);
      add(new THREE.BoxGeometry(6.2, 5.2, 25), gd, pivot, 4, -52, 0);
    }
    return pivot;
  };

  const sw = buildArm(1, true);
  const ot = buildArm(-1, false);

  const H = new THREE.Group();
  H.position.set(-6, 136, 0);
  G.add(H);
  add(new THREE.TorusGeometry(20, 2.5, 12, 36), gd, H);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const c = add(new THREE.ConeGeometry(3.2, 12, 8), gd, H, Math.cos(a) * 25, Math.sin(a) * 25, 0);
    c.rotation.z = a - Math.PI / 2;
  }

  G.scale.setScalar(0.0185);
  P.rotation.x = -Math.PI / 2;
  const pd = new THREE.Mesh(
    new THREE.CircleGeometry(1, 40),
    new THREE.MeshBasicMaterial({ color: '#06020d', transparent: true, opacity: 0.94, depthWrite: false }),
  );
  const rg = new THREE.Mesh(
    new THREE.RingGeometry(0.86, 1, 40),
    new THREE.MeshBasicMaterial({ color: '#9a5cff', transparent: true, opacity: 0.92, depthWrite: false }),
  );
  rg.position.z = 0.002;
  P.add(pd, rg);

  return { G, P, sw, ot, H };
}

export function updateScene3D(
  ctx: Scene3DContext,
  fighters: Fighter[],
  mah: MahoragaState | null,
  dom: DomainState | null,
  cl: ClashState | null,
  shake: number,
  frame: number,
  dt: number,
  alpha = 1,
) {
  const {
    renderer,
    scene,
    cam,
    refCam,
    reflectRT,
    postProcess,
    arenaId,
    lightingPreset,
    textures,
    surfaceMaps,
    sharedTimeUniform,
    domainMixUniform,
    domainColorUniform,
    envRooftopRT,
    envShrineRT,
    envOvercastRT,
    rooftopStage,
    shrineStage,
    hospitalStage,
    megumiDomStage,
    floorMeshes,
    wetFloorUniforms,
    megumiShadowRings,
    rooftopBeacons,
    rooftopSkyTex,
    shrineSkyTex,
    hospitalSkyTex,
    megumiSkyTex,
    rooftopFog,
    shrineFog,
    hospitalFog,
    megumiFog,
    hemiLight,
    sunLight,
    rimLight,
    fillLight,
    dynamicLights,
    dynamicLightAnchors,
    volumetricCones,
    rainSystem,
    spraySystem,
    liveRigs,
    camState,
  } = ctx;

  // Advance unified time uniforms for water ripples, interior windows, raindrops & fighter droplets
  ctx.elapsedTime += dt;
  sharedTimeUniform.value = ctx.elapsedTime;
  _fighterWetTime.value = ctx.elapsedTime;
  updateGlbWetTime(ctx.elapsedTime);

  fighters.forEach((f) => {
    if (!liveRigs.has(f)) {
      const rig = createFighterRig(f.ch, textures);
      liveRigs.set(f, rig);
      scene.add(rig.G);
      scene.add(rig.R);
    }
  });
  for (const [f, rig] of liveRigs.entries()) {
    if (!fighters.includes(f)) {
      rig.unsubGlb?.();
      rig.glbHandle?.dispose();
      scene.remove(rig.G);
      scene.remove(rig.R);
      liveRigs.delete(f);
    }
  }

  let anyFastDash = false;
  let anySpecial = false;
  let anyHeavyHit = false;

  fighters.forEach((f) => {
    const rig = liveRigs.get(f);
    if (!rig) return;
    applyFighterPose(f, rig, dt, frame, dom, cl, alpha);

    // Spray / water kick-up particles under feet on dash, landing & heavy impacts (Item 8)
    const rx = (f.prevX + (f.x - f.prevX) * alpha - AW_HALF) * 0.02;
    const rz = f.ch === 0 ? 0.32 : f.ch === 5 ? 0.24 : -0.32;
    const inAir = f.y < GY - 6;
    if (rig.wasAir && !inAir) {
      spraySystem.burst(rx, 0.05, rz, -Math.sign(f.vx || f.f), 14, '#c8e4ff');
    }
    rig.wasAir = inAir;
    if ((f.st === 'walk' && Math.abs(f.vx) > 6.5 && frame % 4 === 0) || (f.st === 'bf' && frame % 2 === 0)) {
      spraySystem.burst(rx, 0.06, rz, -Math.sign(f.vx || f.f), 4, f.st === 'bf' ? '#ff6488' : '#b8dcff');
    }
    if (f.hitFlash > 8 && frame % 2 === 0) {
      spraySystem.burst(rx, 1.35, rz, -f.f, 8, '#ffe2b8');
      anyHeavyHit = true;
    }
    if (f.st === 'bf' || f.st === 'shadow' || (f.st === 'walk' && Math.abs(f.vx) > 7.5)) anyFastDash = true;
    if (f.st === 'x' || f.st === 'purple' || f.st === 's' || f.st === 'bf') anySpecial = true;
  });

  if (!mah || (dom && dom.o.ch !== 3 && dom.o.ch !== 6) || cl) {
    if (ctx.mahRig) {
      ctx.mahRig.G.visible = false;
      ctx.mahRig.P.visible = false;
    }
  } else {
    if (!ctx.mahRig) {
      ctx.mahRig = createMahoragaRig(textures);
      scene.add(ctx.mahRig.G);
      scene.add(ctx.mahRig.P);
    }
    const t = mah.t;
    const sm = (x: number) => smooth01(x);
    const up = sm((t - 24) / 28) * (1 - sm((t - 94) / 24));
    const pk = sm(t / 22) * (1 - sm((t - 112) / 22));
    const X = (mah.x - AW_HALF) * 0.02;
    const Z = -1;
    ctx.mahRig.P.visible = pk > 0.01;
    ctx.mahRig.P.position.set(X, 0.03, Z);
    ctx.mahRig.P.scale.set(1.45 * pk + 0.001, 0.98 * pk + 0.001, 1);
    ctx.mahRig.G.visible = up > 0.01;
    ctx.mahRig.G.position.set(X, -3.4 * (1 - up), Z);
    ctx.mahRig.G.rotation.y = mah.side > 0 ? Math.PI : 0;

    const sw =
      t < 52
        ? 0.35
        : t < 64
          ? 0.35 - 3.05 * sm((t - 52) / 12)
          : t < 68
            ? -2.7
            : t < 80
              ? -2.7 + 3.7 * (1 - Math.pow(1 - clamp01((t - 68) / 12), 3))
              : 1.0 - 0.7 * sm((t - 94) / 20);
    ctx.mahRig.sw.rotation.z = sw;
    ctx.mahRig.ot.rotation.z = 0.25 + Math.sin(frame * 0.1) * 0.06;
    ctx.mahRig.H.rotation.z = frame * 0.06;
  }

  const yujiDomActive = Boolean(dom && dom.o.ch === 3 && !cl);
  const megumiDomActive = Boolean(dom && dom.o.ch === 6 && !cl);
  const dm = Boolean((dom && dom.o.ch !== 3 && dom.o.ch !== 6) || cl);
  const isShrine = arenaId === 'shrine';

  rooftopStage.visible = !dm && !yujiDomActive && !megumiDomActive && !isShrine;
  shrineStage.visible = !dm && !yujiDomActive && !megumiDomActive && isShrine;
  hospitalStage.visible = yujiDomActive;
  megumiDomStage.visible = megumiDomActive;

  // Domain Expansion volumetric & fog smooth color transitions (Item 10)
  const targetDomMix = dm || megumiDomActive ? 1.0 : yujiDomActive ? 0.35 : 0.0;
  domainMixUniform.value = THREE.MathUtils.damp(domainMixUniform.value, targetDomMix, 5, dt);
  if (megumiDomActive) {
    _tmpCol.set('#22b8ff');
  } else if (dom?.o.ch === 1) {
    _tmpCol.set('#ff3428');
  } else if (dom?.o.ch === 4) {
    _tmpCol.set('#ff55b8');
  } else if (dom?.o.ch === 0) {
    _tmpCol.set('#74b8ff');
  } else if (cl) {
    _tmpCol.set('#ff3a6a');
  } else {
    _tmpCol.set('#38d8ff');
  }
  domainColorUniform.value.lerp(_tmpCol, Math.min(1, dt * 4));

  volumetricCones.forEach((cone) => {
    _tmpCol2.copy(cone.baseColor).lerp(domainColorUniform.value, domainMixUniform.value * 0.65);
    cone.mat.uniforms.uColor.value.copy(_tmpCol2);
    cone.mat.uniforms.uOpacity.value =
      lightingPreset === 'overcast' ? 0.0 : cone.baseOpacity * (1 + domainMixUniform.value * 0.45);
  });

  if (megumiDomActive) {
    scene.environment = envShrineRT.texture;
    scene.environmentIntensity = 0.85;
    scene.background = megumiSkyTex;
    megumiFog.color.copy(BASE_MEGUMI_FOG).lerp(domainColorUniform.value, 0.22 * domainMixUniform.value);
    scene.fog = megumiFog;
    hemiLight.color.set('#38a8e8');
    hemiLight.groundColor.set('#03050a');
    hemiLight.intensity = 0.85;
    sunLight.color.set('#b8e6ff');
    sunLight.intensity = 1.05;
    rimLight.color.set('#38d2ff');
    rimLight.intensity = 1.25;
    fillLight.intensity = 0.28;
    megumiShadowRings.forEach((ring, idx) => {
      const pulse = 1 + Math.sin(frame * 0.08 - idx * 0.7) * 0.04;
      ring.scale.set(pulse, pulse, 1);
      const rMat = ring.material as THREE.MeshBasicMaterial;
      rMat.opacity = (idx % 2 === 0 ? 0.48 : 0.76) + 0.15 * Math.sin(frame * 0.1 + idx);
    });
  } else if (yujiDomActive) {
    scene.environment = envOvercastRT.texture;
    scene.environmentIntensity = 0.92;
    scene.background = hospitalSkyTex;
    scene.fog = hospitalFog;
    hemiLight.color.set('#f4f9ff');
    hemiLight.groundColor.set('#758496');
    hemiLight.intensity = 1.2;
    sunLight.color.set('#fffaf0');
    sunLight.intensity = 1.4;
    rimLight.color.set('#bfe0ff');
    rimLight.intensity = 0.68;
    fillLight.intensity = 0.42;
  } else if (dm) {
    scene.environment = envShrineRT.texture;
    scene.environmentIntensity = 0.55;
    scene.background = null;
    scene.fog = null;
  } else if (lightingPreset === 'overcast') {
    scene.environment = envOvercastRT.texture;
    scene.environmentIntensity = 1.15;
    scene.background = BASE_OVERCAST_FOG;
    rooftopFog.color.lerp(BASE_OVERCAST_FOG, Math.min(1, dt * 6));
    shrineFog.color.lerp(BASE_OVERCAST_FOG, Math.min(1, dt * 6));
    scene.fog = isShrine ? shrineFog : rooftopFog;
  } else if (isShrine) {
    scene.environment = envShrineRT.texture;
    scene.environmentIntensity = 0.92;
    scene.background = shrineSkyTex;
    _tmpCol2.copy(BASE_SHRINE_FOG).lerp(domainColorUniform.value, domainMixUniform.value * 0.55);
    shrineFog.color.lerp(_tmpCol2, Math.min(1, dt * 5));
    scene.fog = shrineFog;
    hemiLight.color.set('#8f9cff');
    hemiLight.groundColor.set('#2c183c');
    hemiLight.intensity = 0.85;
    sunLight.color.set('#dce6ff');
    sunLight.intensity = 1.18;
    rimLight.color.set('#ff6b8b');
    rimLight.intensity = 1.05;
    fillLight.intensity = 0.34;
  } else {
    scene.environment = envRooftopRT.texture;
    scene.environmentIntensity = 1.02;
    scene.background = rooftopSkyTex;
    _tmpCol2.copy(BASE_ROOFTOP_FOG).lerp(domainColorUniform.value, domainMixUniform.value * 0.55);
    rooftopFog.color.lerp(_tmpCol2, Math.min(1, dt * 5));
    scene.fog = rooftopFog;
    hemiLight.color.set('#6b88e2');
    hemiLight.groundColor.set('#251c3c');
    hemiLight.intensity = 0.82;
    sunLight.color.set('#b4ccf8');
    sunLight.intensity = 1.12;
    rimLight.color.set('#ff529a');
    rimLight.intensity = 0.98;
    fillLight.intensity = 0.38;
    const blink = frame % 72 < 36;
    rooftopBeacons.forEach((b) => {
      b.visible = blink;
    });
  }

  // Wide Tekken-style scrolling camera across the 44m arena + cinematic zoom & FOV punch
  if (fighters.length >= 2) {
    const [a, b] = fighters;
    const living = fighters.filter((f) => !f.isAlly && f.st !== 'ko');
    const camPool = living.length >= 2 ? living : fighters.filter((f) => !f.isAlly);
    let minAx = Infinity;
    let maxAx = -Infinity;
    let maxAir = 0;
    let anyHitFlash = false;
    let bfCaster: Fighter | undefined;
    let purpleCaster: Fighter | undefined;
    for (const f of camPool) {
      const rfx = f.prevX + (f.x - f.prevX) * alpha;
      const fx = (rfx - AW_HALF) * 0.02;
      if (fx < minAx) minAx = fx;
      if (fx > maxAx) maxAx = fx;
      const air = (GY - f.y) * 0.02;
      if (air > maxAir) maxAir = air;
      if (f.hitFlash > 4) anyHitFlash = true;
      if (f.st === 'bf') bfCaster = f;
      if (f.st === 'purple') purpleCaster = f;
    }
    if (!Number.isFinite(minAx) || !Number.isFinite(maxAx)) {
      const rax = a.prevX + (a.x - a.prevX) * alpha;
      const rbx = b.prevX + (b.x - b.prevX) * alpha;
      minAx = Math.min((rax - AW_HALF) * 0.02, (rbx - AW_HALF) * 0.02);
      maxAx = Math.max((rax - AW_HALF) * 0.02, (rbx - AW_HALF) * 0.02);
    }
    const midX = (minAx + maxAx) * 0.5;
    const sep = Math.max(0, maxAx - minAx);

    let targetX = THREE.MathUtils.clamp(midX, -14.5, 14.5);
    let targetY = 2.85 + maxAir * 0.38;
    let targetZ = THREE.MathUtils.clamp(11.0 + sep * 0.48 + maxAir * 0.35, 11.2, 20.8);
    let targetLookX = targetX;
    let targetLookY = 2.65 + maxAir * 0.32;
    let targetFov = sep < 4.5 && anyHitFlash ? 36.2 : 38.2;

    if (dom && (dom.o.ch === 4 || dom.o.ch === 7 || dom.v.ch === 5)) {
      targetX = THREE.MathUtils.clamp(midX, -14.5, 14.5);
      targetLookX = targetX;
      targetZ = THREE.MathUtils.clamp(11.4 + sep * 0.36, 11.2, 16.5);
      targetFov = 41.2;
    } else if (dom && dom.o.ch !== 3 && dom.o.ch !== 6) {
      const rox = dom.o.prevX + (dom.o.x - dom.o.prevX) * alpha;
      const ox = (rox - AW_HALF) * 0.02;
      targetX = ox;
      targetLookX = ox;
      targetZ = 11.6;
      targetFov = 41.8;
    } else if (bfCaster) {
      const raxBf = bfCaster.prevX + (bfCaster.x - bfCaster.prevX) * alpha;
      const cxBf = (raxBf - AW_HALF) * 0.02;
      targetX = THREE.MathUtils.clamp((cxBf + midX) * 0.5, -14.5, 14.5);
      targetLookX = targetX;
      targetZ = THREE.MathUtils.clamp(10.4 + sep * 0.3, 10.4, 14.8);
      targetFov = 41.6;
    } else if (purpleCaster) {
      const rcx = purpleCaster.prevX + (purpleCaster.x - purpleCaster.prevX) * alpha;
      const cx = (rcx - AW_HALF) * 0.02;
      targetX = THREE.MathUtils.clamp((cx + midX) * 0.5, -14.5, 14.5);
      targetLookX = targetX;
      targetZ = 12.2;
      targetFov = 41.4;
    } else if (anySpecial) {
      targetFov += 2.6;
    }

    camState.x = THREE.MathUtils.damp(camState.x, targetX, 10, dt);
    camState.y = THREE.MathUtils.damp(camState.y, targetY, 9, dt);
    camState.z = THREE.MathUtils.damp(camState.z, targetZ, 8, dt);
    camState.lookX = THREE.MathUtils.damp(camState.lookX, targetLookX, 11, dt);
    camState.lookY = THREE.MathUtils.damp(camState.lookY, targetLookY, 10, dt);
    camState.fov = THREE.MathUtils.damp(camState.fov, targetFov, 14, dt);
  }

  // Smooth action motion blur & selective HDR bloom boost during specials/dashes/hits
  const targetBlur = anyFastDash || anyHeavyHit || anySpecial || shake > 1.5 ? 0.85 : 0.0;
  const targetBloom = dm || anySpecial ? 0.34 : anyHeavyHit ? 0.22 : 0.0;
  camState.actionBlur = THREE.MathUtils.damp(camState.actionBlur, targetBlur, 12, dt);
  camState.bloomBoost = THREE.MathUtils.damp(camState.bloomBoost, targetBloom, 8, dt);

  if (Math.abs(cam.fov - camState.fov) > 0.01) {
    cam.fov = camState.fov;
    cam.updateProjectionMatrix();
  }

  // Right Stick camera look / orbit offset with gentle return-to-center lock-on damping
  const dampRate = camState.lockOn ? 9 : 4.5;
  camState.userOffX = THREE.MathUtils.damp(camState.userOffX, camState.targetOffX, dampRate, dt);
  camState.userOffY = THREE.MathUtils.damp(camState.userOffY, camState.targetOffY, dampRate, dt);

  const jx = (Math.random() - 0.5) * shake * 0.018;
  const jy = (Math.random() - 0.5) * shake * 0.018;
  cam.position.set(camState.x + camState.userOffX * 1.1 + jx, camState.y + camState.userOffY * 0.65 + jy, camState.z);
  cam.lookAt(camState.lookX + camState.userOffX * 0.45, camState.lookY + camState.userOffY * 0.3, 0);
  cam.updateMatrixWorld();

  // Select nearest 4 dynamic light sources (stage lamps/lanterns + charged fighter auras), smoothly damped
  const candidates: { pos: THREE.Vector3; color: THREE.Color; intensity: number; score: number }[] = [];
  for (const a of dynamicLightAnchors) {
    if (a.arena !== 'both' && a.arena !== arenaId) continue;
    if (dm || yujiDomActive || megumiDomActive || lightingPreset === 'overcast') continue;
    const dist = Math.abs(a.pos.x - camState.x);
    candidates.push({ pos: a.pos, color: a.color, intensity: a.intensity, score: dist });
  }
  liveRigs.forEach((rig) => {
    if (rig.lt.intensity > 0.5) {
      candidates.push({
        pos: _projVec.set(rig.G.position.x, rig.G.position.y + 1.5, rig.G.position.z + 0.6).clone(),
        color: rig.lt.color,
        intensity: rig.lt.intensity,
        score: Math.abs(rig.G.position.x - camState.x) - 8.0, // prioritize active combat aura lights!
      });
    }
  });
  candidates.sort((c1, c2) => c1.score - c2.score);
  const lerpK = Math.min(1, dt * 7);
  for (let i = 0; i < 4; i++) {
    const pt = dynamicLights[i];
    const c = candidates[i];
    if (c) {
      pt.position.lerp(c.pos, lerpK);
      pt.color.lerp(c.color, lerpK);
      pt.intensity = THREE.MathUtils.damp(pt.intensity, c.intensity, 8, dt);
    } else {
      pt.intensity = THREE.MathUtils.damp(pt.intensity, 0, 8, dt);
    }
  }

  // Update GPU Rain, floor ripples & combat spray (respecting graphics quality preset)
  const rainActive =
    ctx.quality !== 'low' && !dm && !yujiDomActive && !megumiDomActive && lightingPreset === 'night';
  rainSystem.mesh.visible = rainActive;
  rainSystem.ripples.visible = rainActive;
  rainSystem.uniforms.uTime.value = ctx.elapsedTime;
  rainSystem.uniforms.uCenterX.value = camState.x;
  rainSystem.updateRipples(dt, camState.x, rainActive);
  spraySystem.update(dt);

  // Sync dynamic lights, overcast daylight blend & time into all wet planar floor shaders
  const targetDaylight = lightingPreset === 'overcast' ? 1.0 : 0.0;
  for (const u of wetFloorUniforms) {
    u.uTime.value = ctx.elapsedTime;
    u.uReflectionTex.value = reflectRT.texture;
    u.uDaylightMix.value = THREE.MathUtils.damp(u.uDaylightMix.value, targetDaylight, 6, dt);
    for (let i = 0; i < 4; i++) {
      u.uLightPos.value[i].copy(dynamicLights[i].position);
      u.uLightCol.value[i].copy(dynamicLights[i].color);
      u.uLightInt.value[i] = dynamicLights[i].intensity;
    }
  }

  // Resolution-scaled mirrored planar reflection pass across Y = 0 (skip on Low quality or inside closed Domain)
  if (!dm && !ctx.isSoftwareGl && ctx.quality !== 'low') {
    refCam.fov = cam.fov;
    refCam.aspect = cam.aspect;
    refCam.near = cam.near;
    refCam.far = cam.far;
    refCam.position.set(cam.position.x, -cam.position.y, cam.position.z);
    _refLook.set(camState.lookX, -camState.lookY, 0);
    refCam.lookAt(_refLook);
    refCam.updateProjectionMatrix();
    refCam.updateMatrixWorld();

    // Compute refViewProj matrix for sampling reflection UVs in wet floor fragment shader
    const refViewProj = wetFloorUniforms[0]?.uRefViewProj.value;
    if (refViewProj) {
      refViewProj.multiplyMatrices(refCam.projectionMatrix, refCam.matrixWorldInverse);
      for (let i = 1; i < wetFloorUniforms.length; i++) {
        wetFloorUniforms[i].uRefViewProj.value.copy(refViewProj);
      }
    }

    // Hide floors, contact shadows, rain & spray during mirror capture so reflections stay crisp
    const prevFloorVis = floorMeshes.map((m) => m.visible);
    floorMeshes.forEach((m) => {
      m.visible = false;
    });
    const prevShadowVis: [THREE.Object3D, boolean][] = [];
    liveRigs.forEach((rig) => {
      prevShadowVis.push([rig.R, rig.R.visible]);
      rig.R.visible = false;
    });
    const prevRainVis = rainSystem.mesh.visible;
    const prevRipVis = rainSystem.ripples.visible;
    const prevSprayVis = spraySystem.points.visible;
    rainSystem.mesh.visible = false;
    rainSystem.ripples.visible = false;
    spraySystem.points.visible = false;

    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(scene, refCam);
    renderer.setRenderTarget(prevRT);

    floorMeshes.forEach((m, i) => {
      m.visible = prevFloorVis[i];
    });
    prevShadowVis.forEach(([obj, v]) => {
      obj.visible = v;
    });
    rainSystem.mesh.visible = prevRainVis;
    rainSystem.ripples.visible = prevRipVis;
    spraySystem.points.visible = prevSprayVis;
  }

  // Note: unused surfaceMaps reference silence
  void surfaceMaps;

  sunLight.position.set(camState.x - 5, 12, 9);
  sunLight.target.position.set(camState.x, 0, 0);
  sunLight.target.updateMatrixWorld();

  if (ctx.fireLight) {
    ctx.fireLight.position.x = camState.x;
    if (dom?.o.ch === 1) {
      ctx.fireLight.color.set('#ff9a40');
      ctx.fireLight.intensity = 2.4 + Math.sin(frame * 0.3) * 0.5;
    } else if (dom?.o.ch === 4) {
      ctx.fireLight.color.set('#ff6bb5');
      ctx.fireLight.intensity = 2.5 + Math.sin(frame * 0.25) * 0.45;
    } else {
      ctx.fireLight.intensity = 0;
    }
  }

  if (postProcess) {
    const exposure = lightingPreset === 'overcast' ? 0.96 : 1.08;
    postProcess.render(cam, camState.actionBlur, camState.bloomBoost, dt, exposure);
  } else {
    renderer.render(scene, cam);
  }
}
