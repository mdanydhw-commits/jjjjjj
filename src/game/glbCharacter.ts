import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { patchWetFighterMaterial } from './shaders3d';
import type { CharId } from './types';

/**
 * External .glb / .gltf character URLs per CharId (0..8).
 * Toji Fushiguro (CharId = 2) uses the extracted high-detail PBR model `/models/toji.glb`.
 *
 * Swap or clear at runtime with:
 *   registerCharacterGlb(2, null); // revert to procedural Toji
 *   registerCharacterGlb(0, '/models/gojo.glb');
 */
export const CHARACTER_GLB_URLS: Partial<Record<CharId, string>> = {
  2: '/models/toji.glb',
};

type GlbChangeListener = (ch: CharId, url: string | null) => void;
const listeners = new Set<GlbChangeListener>();
const gltfCache = new Map<string, Promise<GLTF>>();
const objectUrlMap = new Map<CharId, string>();

let sharedLoader: GLTFLoader | null = null;
const sharedWetTimeUniform = { value: 0 };

export function updateGlbWetTime(timeSec: number) {
  sharedWetTimeUniform.value = timeSec;
}

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      sharedLoader.setDRACOLoader(draco);
    } catch {
      // Optional Draco decoder; standard uncompressed GLB works without network access
    }
  }
  return sharedLoader;
}

export function onCharacterGlbChange(fn: GlbChangeListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Registers an external .glb / .gltf URL (e.g. '/models/toji.glb' or an ObjectURL)
 * for a specific character slot (0..8) and notifies active rigs to swap cleanly.
 */
export function registerCharacterGlb(ch: CharId, url: string | null) {
  const prevObj = objectUrlMap.get(ch);
  if (prevObj && prevObj !== url) {
    try {
      URL.revokeObjectURL(prevObj);
    } catch {
      // ignore
    }
    objectUrlMap.delete(ch);
  }
  if (url) {
    CHARACTER_GLB_URLS[ch] = url;
  } else {
    delete CHARACTER_GLB_URLS[ch];
  }
  listeners.forEach((fn) => fn(ch, url));
}

/**
 * Convenience helper to bind a user-selected File/Blob (.glb / .gltf) to a fighter slot.
 */
export function loadCharacterGlbFile(ch: CharId, file: File | Blob): string {
  const objUrl = URL.createObjectURL(file);
  objectUrlMap.set(ch, objUrl);
  registerCharacterGlb(ch, objUrl);
  return objUrl;
}

export function preloadGlbModel(url: string): Promise<GLTF> {
  const existing = gltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF>((resolve, reject) => {
    getLoader().load(url, resolve, undefined, reject);
  });
  gltfCache.set(url, p);
  return p;
}

export interface HumanoidBoneSlots {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  chest: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  lArm: THREE.Bone | null;
  lForeArm: THREE.Bone | null;
  rArm: THREE.Bone | null;
  rForeArm: THREE.Bone | null;
  lUpLeg: THREE.Bone | null;
  lLeg: THREE.Bone | null;
  rUpLeg: THREE.Bone | null;
  rLeg: THREE.Bone | null;
}

interface BoneBindData {
  bone: THREE.Bone;
  restLocalQuat: THREE.Quaternion;
  restChildDirParent: THREE.Vector3;
}

export interface GlbCharacterHandle {
  url: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  hipsRestY: number;
  slots: Partial<Record<keyof HumanoidBoneSlots, BoneBindData>>;
  isStaticMesh: boolean;
  scaleUnit: number;
  dispose: () => void;
}

const BONE_PATTERNS: Record<keyof HumanoidBoneSlots, RegExp[]> = {
  hips: [/hips?/i, /pelvis/i, /root_?jnt/i],
  spine: [/^.*spine$/i, /spine_?0?1/i],
  chest: [/upper_?chest/i, /chest/i, /spine_?0?2/i, /spine_?0?3/i],
  neck: [/neck/i],
  head: [/head/i],
  lArm: [/(left|l)[_.\s-]*(upper_?arm|arm|shoulder_?jnt|shldr)/i, /upperarm_l/i, /arm_l/i],
  lForeArm: [/(left|l)[_.\s-]*(fore_?arm|lower_?arm)/i, /forearm_l/i, /lowerarm_l/i],
  rArm: [/(right|r)[_.\s-]*(upper_?arm|arm|shoulder_?jnt|shldr)/i, /upperarm_r/i, /arm_r/i],
  rForeArm: [/(right|r)[_.\s-]*(fore_?arm|lower_?arm)/i, /forearm_r/i, /lowerarm_r/i],
  lUpLeg: [/(left|l)[_.\s-]*(up_?leg|thigh|upper_?leg)/i, /thigh_l/i, /upleg_l/i],
  lLeg: [/(left|l)[_.\s-]*(leg|shin|calf|lower_?leg)/i, /calf_l/i, /shin_l/i, /leg_l/i],
  rUpLeg: [/(right|r)[_.\s-]*(up_?leg|thigh|upper_?leg)/i, /thigh_r/i, /upleg_r/i],
  rLeg: [/(right|r)[_.\s-]*(leg|shin|calf|lower_?leg)/i, /calf_r/i, /shin_r/i, /leg_r/i],
};

function findHumanoidBones(root: THREE.Object3D): HumanoidBoneSlots {
  const allBones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) allBones.push(obj as THREE.Bone);
  });

  const pick = (slot: keyof HumanoidBoneSlots, rejectPattern?: RegExp): THREE.Bone | null => {
    for (const rx of BONE_PATTERNS[slot]) {
      const found = allBones.find((b) => {
        const clean = b.name.replace(/^mixamorig:?/i, '');
        if (rejectPattern && rejectPattern.test(clean)) return false;
        return rx.test(clean);
      });
      if (found) return found;
    }
    return null;
  };

  return {
    hips: pick('hips'),
    spine: pick('spine'),
    chest: pick('chest'),
    neck: pick('neck'),
    head: pick('head'),
    lArm: pick('lArm', /fore|lower|hand|clavicle/i),
    lForeArm: pick('lForeArm', /hand/i),
    rArm: pick('rArm', /fore|lower|hand|clavicle/i),
    rForeArm: pick('rForeArm', /hand/i),
    lUpLeg: pick('lUpLeg', /foot|toe/i),
    lLeg: pick('lLeg', /up|thigh|foot|toe/i),
    rUpLeg: pick('rUpLeg', /foot|toe/i),
    rLeg: pick('rLeg', /up|thigh|foot|toe/i),
  };
}

function captureBindData(bone: THREE.Bone | null, fallbackDirParent: THREE.Vector3): BoneBindData | undefined {
  if (!bone || !bone.parent) return undefined;
  bone.updateMatrixWorld(true);

  const dir = new THREE.Vector3();
  const childBone = bone.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (childBone) {
    const pPos = new THREE.Vector3();
    const cPos = new THREE.Vector3();
    bone.getWorldPosition(pPos);
    childBone.getWorldPosition(cPos);
    dir.subVectors(cPos, pPos);
    if (bone.parent) {
      const invParentQ = new THREE.Quaternion();
      bone.parent.getWorldQuaternion(invParentQ).invert();
      dir.applyQuaternion(invParentQ);
    }
  }
  if (dir.lengthSq() < 1e-5) {
    dir.copy(fallbackDirParent);
  } else {
    dir.normalize();
  }

  return {
    bone,
    restLocalQuat: bone.quaternion.clone(),
    restChildDirParent: dir,
  };
}

/** Upgrade loaded GLB materials to MeshPhysicalMaterial with clearcoat wetness & upward rain droplets (Item 9) */
function upgradeGlbWetMaterial(orig: THREE.Material): THREE.Material {
  const std = orig as THREE.MeshStandardMaterial;
  if (!std || !std.isMeshStandardMaterial) return orig;
  const phys = new THREE.MeshPhysicalMaterial({
    color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
    map: std.map ?? null,
    normalMap: std.normalMap ?? null,
    normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1.15, 1.15),
    roughnessMap: std.roughnessMap ?? null,
    metalnessMap: std.metalnessMap ?? null,
    roughness: std.roughness ?? 0.65,
    metalness: std.metalness ?? 0.08,
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color('#000000'),
    emissiveIntensity: std.emissiveIntensity ?? 0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.14,
    side: THREE.DoubleSide,
  });
  patchWetFighterMaterial(phys, sharedWetTimeUniform);
  return phys;
}

/**
 * Loads, clones, scales, and binds an external rigged OR static .glb / .gltf character
 * into Nightfight rig space (ground Y=0, +X forward, targetHeight ~124 rig units).
 */
export async function createGlbCharacterHandle(
  url: string,
  targetRigHeight = 124,
  yawOffsetRad = Math.PI / 2,
): Promise<GlbCharacterHandle> {
  const gltf = await preloadGlbModel(url);
  const cloned = SkeletonUtils.clone(gltf.scene) as THREE.Group;

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = false; // Fast GPU contact shadow shader used instead of shadow maps
      m.receiveShadow = false;
      m.frustumCulled = false;
      if (Array.isArray(m.material)) {
        m.material = m.material.map(upgradeGlbWetMaterial);
      } else if (m.material) {
        m.material = upgradeGlbWetMaterial(m.material);
      }
    }
  });

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const orientationWrap = new THREE.Group();
  // Most Mixamo/VRM/Blender GLBs face +Z in local coordinates -> rotate Y by +PI/2 to face +X
  orientationWrap.rotation.y = yawOffsetRad;
  orientationWrap.add(cloned);
  bodyPivot.add(orientationWrap);
  root.add(bodyPivot);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(orientationWrap);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scaleUnit = size.y > 0.01 ? targetRigHeight / size.y : 1;
  orientationWrap.scale.setScalar(scaleUnit);
  orientationWrap.position.set(-center.x * scaleUnit, -box.min.y * scaleUnit, -center.z * scaleUnit);
  root.updateMatrixWorld(true);

  const rawSlots = findHumanoidBones(cloned);
  const down = new THREE.Vector3(0, -1, 0);
  const slots: Partial<Record<keyof HumanoidBoneSlots, BoneBindData>> = {
    hips: captureBindData(rawSlots.hips, new THREE.Vector3(0, 1, 0)),
    spine: captureBindData(rawSlots.spine, new THREE.Vector3(0, 1, 0)),
    chest: captureBindData(rawSlots.chest, new THREE.Vector3(0, 1, 0)),
    neck: captureBindData(rawSlots.neck, new THREE.Vector3(0, 1, 0)),
    head: captureBindData(rawSlots.head, new THREE.Vector3(0, 1, 0)),
    lArm: captureBindData(rawSlots.lArm, down),
    lForeArm: captureBindData(rawSlots.lForeArm, down),
    rArm: captureBindData(rawSlots.rArm, down),
    rForeArm: captureBindData(rawSlots.rForeArm, down),
    lUpLeg: captureBindData(rawSlots.lUpLeg, down),
    lLeg: captureBindData(rawSlots.lLeg, down),
    rUpLeg: captureBindData(rawSlots.rUpLeg, down),
    rLeg: captureBindData(rawSlots.rLeg, down),
  };

  const isStaticMesh = Object.values(slots).every((v) => !v);
  const hipsRestY = rawSlots.hips ? rawSlots.hips.position.y : 0;

  return {
    url,
    root,
    bodyPivot,
    hipsRestY,
    slots,
    isStaticMesh,
    scaleUnit,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
    },
  };
}

const _tmpVec = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpInvParent = new THREE.Quaternion();
const _euler = new THREE.Euler();

function aimBoneWorld(
  data: BoneBindData | undefined,
  worldDirX: number,
  worldDirY: number,
  worldDirZ: number,
  rootGroup: THREE.Object3D,
) {
  if (!data || !data.bone.parent) return;
  _tmpVec.set(worldDirX, worldDirY, worldDirZ).normalize();

  rootGroup.updateMatrixWorld(false);
  data.bone.parent.getWorldQuaternion(_tmpInvParent);
  rootGroup.getWorldQuaternion(_tmpQuat);
  _tmpInvParent.invert().multiply(_tmpQuat);
  _tmpVec.applyQuaternion(_tmpInvParent).normalize();

  _tmpQuat.setFromUnitVectors(data.restChildDirParent, _tmpVec);
  data.bone.quaternion.copy(data.restLocalQuat).premultiply(_tmpQuat);
}

/**
 * Synchronizes an external loaded humanoid GLB skeleton cleanly to Nightfight's live IK fighting pose.
 * Zero GC allocations.
 */
export function poseGlbHumanoid(
  glb: GlbCharacterHandle,
  rigO: THREE.Object3D,
  bob: number,
  lean: number,
  twist: number,
  shoulder: [number, number],
  elbowL: [number, number],
  handL: [number, number],
  elbowR: [number, number],
  handR: [number, number],
  hipL: [number, number],
  kneeL: [number, number],
  footL: [number, number],
  hipR: [number, number],
  kneeR: [number, number],
  footR: [number, number],
) {
  const { slots, hipsRestY } = glb;
  if (slots.hips) {
    slots.hips.bone.position.y = hipsRestY + (bob / glb.scaleUnit) * 0.45;
  }
  if (slots.spine) {
    _euler.set(0, twist * 0.5, -lean * 0.65);
    _tmpQuat.setFromEuler(_euler);
    slots.spine.bone.quaternion.copy(slots.spine.restLocalQuat).multiply(_tmpQuat);
  }
  if (slots.chest) {
    _euler.set(0, twist * 0.5, -lean * 0.35);
    _tmpQuat.setFromEuler(_euler);
    slots.chest.bone.quaternion.copy(slots.chest.restLocalQuat).multiply(_tmpQuat);
  }
  if (slots.head) {
    _euler.set(0, -twist * 0.55, lean * 0.55);
    _tmpQuat.setFromEuler(_euler);
    slots.head.bone.quaternion.copy(slots.head.restLocalQuat).multiply(_tmpQuat);
  }

  aimBoneWorld(slots.lArm, elbowL[0] - shoulder[0], elbowL[1] - shoulder[1], 1.5, rigO);
  aimBoneWorld(slots.lForeArm, handL[0] - elbowL[0], handL[1] - elbowL[1], 1.0, rigO);
  aimBoneWorld(slots.rArm, elbowR[0] - shoulder[0], elbowR[1] - shoulder[1], -1.5, rigO);
  aimBoneWorld(slots.rForeArm, handR[0] - elbowR[0], handR[1] - elbowR[1], -1.0, rigO);

  aimBoneWorld(slots.lUpLeg, kneeL[0] - hipL[0], kneeL[1] - hipL[1], 0.5, rigO);
  aimBoneWorld(slots.lLeg, footL[0] - kneeL[0], footL[1] - kneeL[1], 0.2, rigO);
  aimBoneWorld(slots.rUpLeg, kneeR[0] - hipR[0], kneeR[1] - hipR[1], -0.5, rigO);
  aimBoneWorld(slots.rLeg, footR[0] - kneeR[0], footR[1] - kneeR[1], -0.2, rigO);
}

/**
 * Dynamic kinetic whole-body combat motion for static sculpted GLB models (e.g. Toji 50K GLB):
 * keeps feet grounded during idle/walk, leans fiercely into dashes & slashes, twists dynamically
 * on attacks, stretches on jumps, and recoils on hit!
 */
export function poseGlbStaticFighter(
  glb: GlbCharacterHandle,
  bob: number,
  lean: number,
  twist: number,
  st: string,
  frame: number,
) {
  const bp = glb.bodyPivot;
  let lungeX = 0;
  let liftY = bob * 0.6;
  let pitchZ = -lean * 0.85;
  let yawY = twist * 0.45;
  let bankX = 0;

  if (st === 'walk') {
    liftY += Math.abs(Math.sin(frame * 0.34)) * 4.5;
    pitchZ -= 0.14;
    bankX = Math.sin(frame * 0.34) * 0.05;
  } else if (st === 'p' || st === 'c1') {
    lungeX = Math.max(0, lean) * 28;
    pitchZ -= 0.2;
    yawY += 0.22;
  } else if (st === 'k' || st === 'c2') {
    lungeX = 16;
    liftY += 8;
    pitchZ += 0.16;
    yawY -= 0.28;
  } else if (st === 's' || st === 'bf') {
    lungeX = 22;
    pitchZ -= 0.32;
  } else if (st === 'hit') {
    lungeX = -14;
    pitchZ += 0.28;
  } else if (st === 'block') {
    lungeX = -4;
    pitchZ += 0.12;
    liftY -= 4;
  }

  bp.position.set(lungeX, Math.max(-2, liftY), 0);
  bp.rotation.set(bankX, yawY, pitchZ);
}
