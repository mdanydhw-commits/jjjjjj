import * as THREE from 'three';

export interface BodyProportions {
  /** Total height multiplier (1.0 = ~1.80m hero proportions) */
  heightScale: number;
  /** Shoulder half-width in rig units (Z axis, ~13.5..17.5) */
  shoulderHalfW: number;
  /** Chest depth (+X/-X) radius in rig units (~8.8..11.8) */
  chestDepth: number;
  /** Chest lateral (Z) half-width at ribcage (~10.5..14.8) */
  chestWidth: number;
  /** Waist depth radius */
  waistDepth: number;
  /** Waist lateral half-width */
  waistWidth: number;
  /** Hip/pelvis lateral half-width */
  hipWidth: number;
  /** Hip vertical pivot in O-space (52 matches IK leg length 27+27) */
  hipY: number;
  /** Upper arm bone length (shoulder->elbow) */
  upperArmLen: number;
  /** Forearm bone length (elbow->wrist) */
  forearmLen: number;
  /** Thigh bone length (hip->knee) */
  thighLen: number;
  /** Shin bone length (knee->ankle) */
  shinLen: number;
  /** 0.0..1.0 muscularity (pecs, abs, delts, biceps, quads, calves) */
  muscle: number;
  /** Limb thickness multiplier (e.g. 0.85 slender, 1.0 athletic, 1.22 heavyweight) */
  limbScale: number;
  /** Head scale [x, y, z] relative to base unit head (1.0 = realistic ~17.5 units tall) */
  headScale: [number, number, number];
  /** Jaw angularity (0 soft, 1 chiseled square jaw) */
  jawSquare: number;
  /** Brow ridge prominence */
  browHeavy: number;
  /** Is stylized mascot (Hello Kitty) */
  isKitty?: boolean;
}

export interface SkinnedLimbHandle {
  mesh: THREE.SkinnedMesh;
  bones: THREE.Bone[]; // [root(Shoulder/Hip), mid(Elbow/Knee), end(Wrist/Ankle), tip(Fingers/Toe)]
  side: -1 | 1;
  len1: number;
  len2: number;
}

export interface SkinnedTorsoHandle {
  mesh: THREE.SkinnedMesh;
  pelvisBone: THREE.Bone;
  spineBone: THREE.Bone;
  chestBone: THREE.Bone;
  neckBone: THREE.Bone;
}

export interface SculptedHeadParts {
  group: THREE.Group;
  headMesh: THREE.Mesh;
  eyes: THREE.Mesh[];
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gaussian(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

/**
 * Builds a continuous sculpted anatomical Torso + Pelvis + Clavicle + Neck SkinnedMesh
 * inside `U` space (Pelvis/Hip base at Y = -3..4, Waist Y = 11..16, Chest/Pecs Y = 26..37,
 * Shoulders/Traps Y = 38..42, Neck Y = 42..53).
 *
 * Uses elliptical cross-sections (wider in Z than X) with explicit anatomical reliefs:
 * pectoralis major, sternum valley, rectus abdominis (6-pack), external obliques,
 * latissimus dorsi V-taper, spinal furrow, glutes, clavicles, and neck sternocleidomastoid.
 */
export function createSculptedTorso(
  props: BodyProportions,
  mat: THREE.Material,
  clothingShell = false,
  neckSkinMat?: THREE.Material,
): SkinnedTorsoHandle {
  const slices = 30;
  const radials = 28;
  const yMin = -4;
  const yMax = clothingShell ? 42.5 : 53.0;
  const muscle = clothingShell ? props.muscle * 0.42 : props.muscle;
  const shellPad = clothingShell ? 1.15 : 0;

  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  for (let iy = 0; iy <= slices; iy++) {
    const ty = iy / slices;
    const y = yMin + ty * (yMax - yMin);

    // Base anatomical width (Z) and depth (X) profiles along torso height
    let rx: number;
    let rz: number;
    let xShift = 0;

    if (y < 6) {
      // Pelvis & gluteal curve
      const k = smoothstep(-4, 6, y);
      rx = THREE.MathUtils.lerp(props.waistDepth * 0.96, props.waistDepth * 1.04, k);
      rz = THREE.MathUtils.lerp(props.hipWidth * 0.88, props.hipWidth, k);
      xShift = -0.7 * Math.sin(k * Math.PI);
    } else if (y < 16) {
      // Iliac crest tapering into athletic waist
      const k = smoothstep(6, 16, y);
      rx = THREE.MathUtils.lerp(props.waistDepth * 1.04, props.waistDepth * 0.92, k);
      rz = THREE.MathUtils.lerp(props.hipWidth, props.waistWidth, k);
      xShift = 0.4 * k;
    } else if (y < 33) {
      // Ribcage, serratus & latissimus V-taper flaring to broad upper chest
      const k = smoothstep(16, 33, y);
      rx = THREE.MathUtils.lerp(props.waistDepth * 0.92, props.chestDepth, Math.pow(k, 0.85));
      rz = THREE.MathUtils.lerp(props.waistWidth, props.chestWidth, Math.pow(k, 0.82));
      xShift = 0.6 + k * 0.8;
    } else if (y < 41.5) {
      // Upper pectoral / clavicle shelf & trapezius slope into neck base
      const k = smoothstep(33, 41.5, y);
      rx = THREE.MathUtils.lerp(props.chestDepth, 5.2, Math.pow(k, 1.35));
      rz = THREE.MathUtils.lerp(props.chestWidth, 6.8, Math.pow(k, 1.45));
      xShift = THREE.MathUtils.lerp(1.4, 0.4, k);
    } else {
      // Anatomical neck column with slight taper & SCM tendon curve
      const k = smoothstep(41.5, 53, y);
      rx = THREE.MathUtils.lerp(5.2, 4.4, k * 0.65);
      rz = THREE.MathUtils.lerp(6.4, 4.6, k * 0.72);
      xShift = THREE.MathUtils.lerp(0.4, 1.1, k);
    }

    rx += shellPad;
    rz += shellPad;

    // Skinning blend weights across Pelvis(0), Spine(1), Chest(2), Neck(3)
    const w0 = 1 - smoothstep(0, 14, y);
    const w3 = smoothstep(40, 48, y);
    const midSum = Math.max(0, 1 - w0 - w3);
    const spineMix = smoothstep(10, 29, y);
    const w1 = midSum * (1 - spineMix);
    const w2 = midSum * spineMix;

    const vCoord = 0.08 + smoothstep(-2, 42, y) * 0.82;

    for (let ir = 0; ir <= radials; ir++) {
      // theta = 0 faces +X (front), +/-PI faces -X (back)
      const uFrac = ir / radials;
      const theta = (uFrac - 0.5) * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      let radMod = 0;

      if (y >= 4 && y <= 41) {
        // 1. Pectoralis major (two distinct chest mounds + crisp sternum valley)
        const pecY = gaussian(y, 31.2, 4.6);
        const frontMask = Math.max(0, ct);
        const pecSplit = Math.abs(st); // 0 at sternum center, peaks around |st| ~ 0.48
        const pecLobes = smoothstep(0.06, 0.44, pecSplit) * (1 - smoothstep(0.58, 0.96, pecSplit));
        const sternumValley = gaussian(theta, 0, 0.16) * (0.45 + muscle * 0.55);
        radMod += pecY * frontMask * (pecLobes * (1.2 + muscle * 2.1) - sternumValley * 1.15);

        // 2. Rectus abdominis (6-pack ridges) + linea alba + obliques
        const abZone = smoothstep(8, 12, y) * (1 - smoothstep(24, 28, y));
        if (abZone > 0.01 && ct > 0.25) {
          const abWave = Math.pow(Math.abs(Math.sin(((y - 10) / 16) * Math.PI * 3)), 0.7);
          const abLobes = smoothstep(0.05, 0.22, Math.abs(st)) * (1 - smoothstep(0.32, 0.56, Math.abs(st)));
          const lineaAlba = gaussian(theta, 0, 0.11);
          radMod += abZone * ct * (abLobes * abWave * (0.45 + muscle * 1.15) - lineaAlba * (0.35 + muscle * 0.45));
        }

        // External oblique V-taper ridge along flanks
        const obliq = gaussian(y, 14, 5.5) * gaussian(Math.abs(st), 0.74, 0.22);
        radMod += obliq * (0.4 + muscle * 0.85);

        // 3. Latissimus dorsi + spinal furrow on back
        const backMask = Math.max(0, -ct);
        const latPeak = gaussian(y, 30, 7.0) * smoothstep(0.18, 0.68, Math.abs(st));
        const spineGroove = gaussian(Math.abs(theta) - Math.PI, 0, 0.22) * gaussian(y, 24, 14);
        radMod += backMask * (latPeak * (0.8 + muscle * 1.45) - spineGroove * (0.65 + muscle * 0.6));

        // 4. Clavicle & trapezius shoulder shelf
        const clav = gaussian(y, 39.2, 1.8) * Math.max(0, ct) * (1 - smoothstep(0.45, 0.9, Math.abs(st)));
        const traps = gaussian(y, 40.5, 3.0) * Math.max(0, -ct * 0.4 + 0.6) * gaussian(Math.abs(st), 0.55, 0.35);
        radMod += clav * (0.35 + muscle * 0.5) + traps * (0.55 + muscle * 1.1);
      }

      // 5. Gluteal fullness on lower back (y < 7)
      if (y < 8 && ct < -0.1) {
        const glutePeak = gaussian(y, 1.5, 4.2) * smoothstep(0.12, 0.55, Math.abs(st)) * (1 - smoothstep(0.68, 0.98, Math.abs(st)));
        radMod += (-ct) * glutePeak * (1.2 + muscle * 0.9);
      }

      // 6. Neck sternocleidomastoid tendons & throat notch
      if (y > 42 && y < 52) {
        const scm = gaussian(Math.abs(theta), 0.48, 0.24) * gaussian(y, 46, 4.0);
        const throatHollow = gaussian(theta, 0, 0.18) * gaussian(y, 42.5, 1.8);
        radMod += scm * (0.28 + muscle * 0.45) - throatHollow * 0.55;
      }

      const x = xShift + (rx + radMod) * ct;
      const z = (rz + radMod * 0.65) * st;

      positions.push(x, y, z);
      uvs.push(uFrac, vCoord);
      skinIndices.push(0, 1, 2, 3);
      skinWeights.push(w0, w1, w2, w3);
    }
  }

  const stride = radials + 1;
  const bodyIdx: number[] = [];
  const neckIdx: number[] = [];
  const splitNeck = Boolean(neckSkinMat && !clothingShell);
  for (let iy = 0; iy < slices; iy++) {
    const midY = yMin + ((iy + 0.5) / slices) * (yMax - yMin);
    const target = splitNeck && midY >= 41.2 ? neckIdx : bodyIdx;
    for (let ir = 0; ir < radials; ir++) {
      const a = iy * stride + ir;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      target.push(a, b, c);
      target.push(c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  if (splitNeck && neckIdx.length > 0) {
    geo.setIndex([...bodyIdx, ...neckIdx]);
    geo.addGroup(0, bodyIdx.length, 0);
    geo.addGroup(bodyIdx.length, neckIdx.length, 1);
  } else {
    geo.setIndex(bodyIdx);
  }
  geo.computeVertexNormals();

  const pelvisBone = new THREE.Bone();
  pelvisBone.position.set(0, 0, 0);
  const spineBone = new THREE.Bone();
  spineBone.position.set(0, 13, 0);
  const chestBone = new THREE.Bone();
  chestBone.position.set(0, 15, 0);
  const neckBone = new THREE.Bone();
  neckBone.position.set(0, 14, 0);

  pelvisBone.add(spineBone);
  spineBone.add(chestBone);
  chestBone.add(neckBone);

  const torsoMaterials: THREE.Material | THREE.Material[] =
    splitNeck && neckIdx.length > 0 && neckSkinMat ? [mat, neckSkinMat] : mat;
  const mesh = new THREE.SkinnedMesh(geo, torsoMaterials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.add(pelvisBone);

  const skeleton = new THREE.Skeleton([pelvisBone, spineBone, chestBone, neckBone]);
  pelvisBone.updateMatrixWorld(true);
  mesh.bind(skeleton);

  return { mesh, pelvisBone, spineBone, chestBone, neckBone };
}

/**
 * Builds a single continuous SkinnedMesh Arm:
 * Deltoid cap (wrapping smoothly into shoulder) -> Bicep / Tricep -> Elbow ->
 * Brachioradialis Forearm -> Oval Wrist -> Articulated Sculpted Hand + 4 Fingers + Thumb.
 *
 * Rest pose extends along +Y from Shoulder(0) -> Elbow(len1) -> Wrist(len1+len2) -> Fingers.
 * Inside rest pose: -X is anatomical anterior/bicep/palm-curl side; +X is posterior/elbow/knuckle side.
 */
export function createSculptedSkinnedArm(
  props: BodyProportions,
  side: -1 | 1,
  sleeveMat: THREE.Material,
  skinMat: THREE.Material,
  sleeveMode: 'none' | 'short' | 'long',
): SkinnedLimbHandle {
  const len1 = props.upperArmLen;
  const len2 = props.forearmLen;
  const ls = props.limbScale;
  const m = props.muscle;
  const kitty = Boolean(props.isKitty);

  // Use multi-group geometry when sleeves transition to bare skin
  const upperJoints = 12;
  const foreJoints = 12;
  const handJoints = 5;
  const totalRings = upperJoints + foreJoints + handJoints;
  const radials = 16;

  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const ringY: number[] = [];
  for (let i = 0; i < upperJoints; i++) {
    ringY.push(-3.6 + (i / upperJoints) * (len1 + 3.6));
  }
  for (let i = 0; i < foreJoints; i++) {
    ringY.push(len1 + (i / foreJoints) * len2);
  }
  for (let i = 0; i <= handJoints; i++) {
    ringY.push(len1 + len2 + (i / handJoints) * (kitty ? 7.5 : 10.5));
  }

  for (let iy = 0; iy < ringY.length; iy++) {
    const y = ringY[iy]!;
    let rx: number;
    let rz: number;
    let xOff = 0;
    let zOff = 0;

    if (y < len1) {
      // Shoulder deltoid -> bicep/tricep -> elbow
      const t = Math.max(0, y / len1);
      const delt = gaussian(t, 0.14, 0.18);
      const bicep = gaussian(t, 0.54, 0.24);
      const elbowPinch = gaussian(t, 0.96, 0.1);
      const baseR = (kitty ? 4.4 : 4.7) * ls;
      rx = baseR + delt * (1.8 + m * 1.4) + bicep * (0.9 + m * 1.35) - elbowPinch * 0.55;
      rz = baseR * 0.9 + delt * (1.4 + m * 1.0) + bicep * (0.5 + m * 0.65) - elbowPinch * 0.45;
      if (y < 0) {
        // Tapered rounded deltoid cap tucking cleanly into torso shoulder socket
        const cap = Math.max(0.25, Math.sqrt(Math.max(0, 1 - Math.pow(y / 4.2, 2))));
        rx *= cap;
        rz *= cap;
      }
      xOff = -bicep * (0.4 + m * 0.55) + elbowPinch * 0.3;
    } else if (y < len1 + len2) {
      // Elbow -> brachioradialis bulge -> tapered oval wrist
      const t = (y - len1) / len2;
      const fore = gaussian(t, 0.3, 0.24);
      const wristTaper = smoothstep(0.62, 1.0, t);
      const baseR = (kitty ? 4.1 : 4.3) * ls;
      rx = THREE.MathUtils.lerp(baseR + fore * (1.1 + m * 1.25), (kitty ? 3.2 : 3.4) * ls, wristTaper);
      rz = THREE.MathUtils.lerp(baseR * 0.88 + fore * (0.7 + m * 0.7), (kitty ? 3.0 : 2.6) * ls, wristTaper);
      xOff = -fore * 0.35;
    } else {
      // Hand palm -> knuckle ridge -> tapered 4-finger silhouette
      const t = (y - (len1 + len2)) / (kitty ? 7.5 : 10.5);
      if (kitty) {
        const paw = Math.sin(Math.min(1, t) * Math.PI * 0.88);
        rx = (2.8 + paw * 2.2) * ls;
        rz = (2.8 + paw * 2.2) * ls;
      } else {
        const palm = gaussian(t, 0.35, 0.28);
        const fingerTip = smoothstep(0.72, 1.0, t);
        rx = THREE.MathUtils.lerp(2.4 * ls + palm * 1.3 * ls, 1.3 * ls, fingerTip);
        rz = THREE.MathUtils.lerp(3.0 * ls + palm * 1.8 * ls, 2.7 * ls, fingerTip);
        xOff = -palm * 0.4;
      }
    }

    // Smooth skin weights across bones: Shoulder(0), Elbow(1), Wrist(2), Fingers(3)
    const w1Raw = smoothstep(len1 - 4.5, len1 + 4.5, y);
    const w2Raw = smoothstep(len1 + len2 - 3.0, len1 + len2 + 2.5, y);
    const w3Raw = smoothstep(len1 + len2 + 3.2, len1 + len2 + 6.8, y);

    const w0 = Math.max(0, 1 - w1Raw);
    const w1 = Math.max(0, w1Raw - w2Raw);
    const w2 = Math.max(0, w2Raw - w3Raw);
    const w3 = w3Raw;

    const vUv = (y + 3.6) / (len1 + len2 + 14);

    for (let ir = 0; ir <= radials; ir++) {
      const uFrac = ir / radials;
      const theta = uFrac * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      let fingerGroove = 0;
      if (!kitty && y > len1 + len2 + 4.6) {
        // Subtle sculpted finger flutes on the outer palm/back of hand
        const fDepth = smoothstep(len1 + len2 + 4.6, len1 + len2 + 7.2, y);
        fingerGroove = -fDepth * Math.abs(Math.sin(st * Math.PI * 2.2)) * 0.55 * ls;
      }

      // Deltoid cap taper / bicep-tricep asymmetry
      let muscleR = 0;
      if (y > 2 && y < len1 - 2) {
        const mid = gaussian((y - len1 * 0.5) / len1, 0, 0.35);
        // -X is anterior bicep peak; +X is posterior tricep ridge
        muscleR = ct < 0 ? mid * (-ct) * (0.45 + m * 0.9) : mid * ct * (0.25 + m * 0.55);
      }

      const px = xOff + (rx + muscleR + fingerGroove) * ct;
      const pz = zOff + (rz + muscleR * 0.4) * st;

      positions.push(px, y, pz);
      uvs.push(uFrac, vUv);
      skinIndices.push(0, 1, 2, 3);
      skinWeights.push(w0, w1, w2, w3);
    }
  }

  // Build ring triangles & partition material groups (sleeve vs bare skin)
  const stride = radials + 1;
  const sleeveIdx: number[] = [];
  const skinIdx: number[] = [];

  for (let iy = 0; iy < ringY.length - 1; iy++) {
    const midY = (ringY[iy]! + ringY[iy + 1]!) * 0.5;
    const isSleeve =
      sleeveMode === 'long'
        ? midY < len1 + len2 - 1.5
        : sleeveMode === 'short'
          ? midY < len1 * 0.56
          : false;
    const target = isSleeve ? sleeveIdx : skinIdx;
    for (let ir = 0; ir < radials; ir++) {
      const a = iy * stride + ir;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      target.push(a, b, c);
      target.push(c, b, d);
    }
  }

  // Also add an articulated sculpted thumb weighted 100% to Wrist(2)/Fingers(3)
  const baseVert = positions.length / 3;
  const thumbStartY = len1 + len2 + 2.2;
  const thumbLen = kitty ? 3.2 : 5.2;
  const tSegs = 4;
  const tRad = 8;
  for (let it = 0; it <= tSegs; it++) {
    const f = it / tSegs;
    const ty = thumbStartY + f * thumbLen;
    const tx = -1.2 * ls - f * 2.1 * ls;
    const tz = -side * (2.6 * ls + f * 1.2 * ls);
    const tr = THREE.MathUtils.lerp(1.45 * ls, 0.72 * ls, f);
    for (let ir = 0; ir <= tRad; ir++) {
      const th = (ir / tRad) * Math.PI * 2;
      positions.push(tx + Math.cos(th) * tr, ty, tz + Math.sin(th) * tr);
      uvs.push(ir / tRad, 0.9);
      skinIndices.push(0, 1, 2, 3);
      skinWeights.push(0, 0, 1 - f * 0.65, f * 0.65);
    }
  }
  const tStride = tRad + 1;
  for (let it = 0; it < tSegs; it++) {
    for (let ir = 0; ir < tRad; ir++) {
      const a = baseVert + it * tStride + ir;
      const b = a + tStride;
      const c = a + 1;
      const d = b + 1;
      skinIdx.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const allIdx = [...sleeveIdx, ...skinIdx];
  geo.setIndex(allIdx);
  if (sleeveIdx.length > 0 && skinIdx.length > 0) {
    geo.addGroup(0, sleeveIdx.length, 0);
    geo.addGroup(sleeveIdx.length, skinIdx.length, 1);
  }
  geo.computeVertexNormals();

  const b0 = new THREE.Bone(); // Shoulder
  const b1 = new THREE.Bone(); // Elbow
  b1.position.set(0, len1, 0);
  const b2 = new THREE.Bone(); // Wrist
  b2.position.set(0, len2, 0);
  const b3 = new THREE.Bone(); // Fingers
  b3.position.set(0, 4.5, 0);
  b0.add(b1);
  b1.add(b2);
  b2.add(b3);

  const materials: THREE.Material | THREE.Material[] =
    sleeveIdx.length > 0 && skinIdx.length > 0
      ? [sleeveMat, skinMat]
      : sleeveIdx.length > 0
        ? sleeveMat
        : skinMat;

  const mesh = new THREE.SkinnedMesh(geo, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.add(b0);

  const skeleton = new THREE.Skeleton([b0, b1, b2, b3]);
  b0.updateMatrixWorld(true);
  mesh.bind(skeleton);

  return { mesh, bones: [b0, b1, b2, b3], side, len1, len2 };
}

/**
 * Builds a single continuous SkinnedMesh Leg + Sculpted Footwear / Anatomical Foot:
 * Hip/Glute junction -> Quadriceps/Hamstrings -> Patella Knee -> Gastrocnemius Calf ->
 * Ankle Malleolus -> Contoured Boot/Sneaker or Bare Anatomical Foot + Zori Sandal.
 *
 * Rest pose extends DOWNWARD along -Y from Hip(0) -> Knee(-len1) -> Ankle(-(len1+len2)) -> Foot Sole(-(len1+len2+4.2)).
 * Inside rest pose: +X is anterior (kneecap, shin, instep, toes); -X is posterior (hamstring, calf, heel).
 */
export function createSculptedSkinnedLeg(
  props: BodyProportions,
  side: -1 | 1,
  pantMat: THREE.Material,
  shoeMat: THREE.Material,
  soleMat: THREE.Material,
  skinMat: THREE.Material,
  isZoriBarefoot: boolean,
  isBaggyPants: boolean,
): SkinnedLimbHandle {
  const len1 = props.thighLen;
  const len2 = props.shinLen;
  const ls = props.limbScale;
  const m = props.muscle;
  const kitty = Boolean(props.isKitty);

  const radials = 18;
  const legYs: number[] = [];
  const thighSegs = 12;
  const shinSegs = 12;

  for (let i = 0; i < thighSegs; i++) {
    legYs.push(3.5 - (i / thighSegs) * (len1 + 3.5));
  }
  for (let i = 0; i <= shinSegs; i++) {
    legYs.push(-len1 - (i / shinSegs) * len2);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const pantExpand = isBaggyPants ? 1.24 : 1.04;

  for (let iy = 0; iy < legYs.length; iy++) {
    const y = legYs[iy]!;
    let rx: number;
    let rz: number;
    let xOff = 0;

    if (y > -len1) {
      // Hip -> Quad / Hamstring -> Patella Knee
      const t = Math.max(0, -y / len1);
      const quad = gaussian(t, 0.45, 0.28);
      const baseR = (kitty ? 6.2 : 6.4) * ls * pantExpand;
      rx = THREE.MathUtils.lerp(baseR * 1.15, (kitty ? 4.8 : 5.0) * ls * (isBaggyPants ? 1.15 : 1.0), t) + quad * (0.8 + m * 1.1);
      rz = THREE.MathUtils.lerp(baseR * 1.05, (kitty ? 4.6 : 4.7) * ls * (isBaggyPants ? 1.14 : 1.0), t) + quad * (0.4 + m * 0.6);
      if (y > 0) {
        const cap = Math.max(0.35, Math.sqrt(Math.max(0, 1 - Math.pow(y / 4.2, 2))));
        rx *= cap;
        rz *= cap;
      }
      xOff = quad * 0.45;
    } else {
      // Knee -> Gastrocnemius Calf -> Ankle
      const t = (-y - len1) / len2;
      const calf = gaussian(t, 0.32, 0.22);
      const ankleTaper = smoothstep(0.68, 1.0, t);
      const topR = (kitty ? 4.8 : 5.0) * ls * (isBaggyPants ? 1.15 : 1.0);
      rx = THREE.MathUtils.lerp(topR + calf * (0.9 + m * 1.1), (kitty ? 3.5 : 3.5) * ls, ankleTaper);
      rz = THREE.MathUtils.lerp(topR * 0.94 + calf * (0.55 + m * 0.65), (kitty ? 3.2 : 3.0) * ls, ankleTaper);
      xOff = -calf * (0.45 + m * 0.55); // calf bulges backward (-X)
    }

    const w1Raw = smoothstep(-len1 + 4.5, -len1 - 4.5, y);
    const w2Raw = smoothstep(-(len1 + len2) + 3.0, -(len1 + len2) - 2.0, y);
    const w0 = Math.max(0, 1 - w1Raw);
    const w1 = Math.max(0, w1Raw - w2Raw);
    const w2 = w2Raw;
    const vUv = (3.5 - y) / (len1 + len2 + 8);

    for (let ir = 0; ir <= radials; ir++) {
      const uFrac = ir / radials;
      const theta = uFrac * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // Subtle quad ridge (+X) & hamstring curve (-X)
      let legContour = 0;
      if (!isBaggyPants && y < -3 && y > -(len1 + len2 - 3)) {
        if (y > -len1) {
          legContour = ct > 0 ? ct * (0.35 + m * 0.65) : -ct * (0.2 + m * 0.35);
        } else {
          // Shin crest (+X) + calf muscle (-X)
          legContour = ct > 0 ? Math.pow(ct, 2) * 0.4 : -ct * (0.35 + m * 0.65);
        }
      }
      // Cloth folds on baggy hakama/gi trousers
      if (isBaggyPants && y > -(len1 + len2 - 4)) {
        legContour += Math.sin(theta * 5 + y * 0.14) * 0.42;
      }

      positions.push(xOff + (rx + legContour) * ct, y, (rz + legContour * 0.5) * st);
      uvs.push(uFrac, vUv);
      skinIndices.push(0, 1, 2, 3);
      skinWeights.push(w0, w1, w2, 0);
    }
  }

  const stride = radials + 1;
  const pantIdx: number[] = [];
  const bareAnkleIdx: number[] = [];
  const shoeUpperIdx: number[] = [];
  const soleIdx: number[] = [];

  for (let iy = 0; iy < legYs.length - 1; iy++) {
    const midY = (legYs[iy]! + legYs[iy + 1]!) * 0.5;
    const isBare = isZoriBarefoot && midY < -(len1 + len2 - 4.2);
    const target = isBare ? bareAnkleIdx : pantIdx;
    for (let ir = 0; ir < radials; ir++) {
      const a = iy * stride + ir;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      target.push(a, c, b, c, d, b);
    }
  }

  // Sculpted Anatomical Foot / Contoured Shoe attached continuously at Ankle(-(len1+len2)) -> Sole(-(len1+len2+4.2))
  const ankleY = -(len1 + len2);
  const footSlices = 6;
  const footRadials = 14;
  const footBaseVert = positions.length / 3;
  const fLen = kitty ? 11.5 : 14.5 * ls;

  for (let ix = 0; ix <= footSlices; ix++) {
    const t = ix / footSlices; // 0 = heel (-X), 1 = toe tip (+X)
    const fx = -3.8 * ls + t * fLen;
    // Height profile: tall at ankle/instep (t=0.25), sloping smoothly to low contoured toe box (t=1)
    const topY = ankleY + THREE.MathUtils.lerp(1.4, -2.1, Math.pow(t, 0.85)) + Math.sin(t * Math.PI) * 0.6;
    const botY = ankleY - 4.1;
    const halfW = (kitty ? 3.8 : 3.5 * ls) * (0.72 + Math.sin(Math.pow(t, 0.7) * Math.PI) * 0.42);
    const wToe = smoothstep(0.45, 0.92, t);

    for (let ir = 0; ir <= footRadials; ir++) {
      const u = ir / footRadials;
      const th = u * Math.PI * 2;
      const st = Math.sin(th); // lateral
      const ct = Math.cos(th); // vertical: +1 = instep top, -1 = sole bottom
      const py = ct >= 0 ? THREE.MathUtils.lerp((topY + botY) * 0.5, topY, ct) : THREE.MathUtils.lerp((topY + botY) * 0.5, botY, -ct);
      const pz = halfW * st * (ct < -0.5 ? 0.92 : 1.0);
      positions.push(fx, py, pz);
      uvs.push(t, u);
      skinIndices.push(0, 1, 2, 3);
      skinWeights.push(0, 0, 1 - wToe * 0.45, wToe * 0.45);
    }
  }

  const fStride = footRadials + 1;
  for (let ix = 0; ix < footSlices; ix++) {
    for (let ir = 0; ir < footRadials; ir++) {
      const a = footBaseVert + ix * fStride + ir;
      const b = a + fStride;
      const c = a + 1;
      const d = b + 1;
      const uMid = ((ir + 0.5) / footRadials) * Math.PI * 2;
      const isSole = Math.cos(uMid) < -0.42;
      const target = isSole ? soleIdx : isZoriBarefoot ? bareAnkleIdx : shoeUpperIdx;
      target.push(a, c, b, c, d, b);
    }
  }

  // Zori sandal strap arch over bare foot for Sukuna
  if (isZoriBarefoot) {
    const strapVert = positions.length / 3;
    const strapSegs = 6;
    const strapRad = 6;
    for (let is = 0; is <= strapSegs; is++) {
      const f = is / strapSegs; // 0 = inner edge -> 0.5 = toe post -> 1 = outer edge
      const ang = (f - 0.5) * Math.PI;
      const sx = 2.0 + Math.cos(ang) * 4.2;
      const sy = ankleY - 2.6 + Math.cos(ang) * 2.4;
      const sz = Math.sin(ang) * 3.8 * ls;
      for (let ir = 0; ir <= strapRad; ir++) {
        const th = (ir / strapRad) * Math.PI * 2;
        positions.push(sx + Math.cos(th) * 0.65, sy + Math.sin(th) * 0.55, sz);
        uvs.push(f, ir / strapRad);
        skinIndices.push(0, 1, 2, 3);
        skinWeights.push(0, 0, 0.85, 0.15);
      }
    }
    const sStride = strapRad + 1;
    for (let is = 0; is < strapSegs; is++) {
      for (let ir = 0; ir < strapRad; ir++) {
        const a = strapVert + is * sStride + ir;
        const b = a + sStride;
        const c = a + 1;
        const d = b + 1;
        shoeUpperIdx.push(a, c, b, c, d, b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const mats: THREE.Material[] = [pantMat, shoeMat, soleMat];
  const groups: number[][] = [pantIdx, shoeUpperIdx, soleIdx];
  if (bareAnkleIdx.length > 0) {
    mats.push(skinMat);
    groups.push(bareAnkleIdx);
  }

  const mergedIndices: number[] = [];
  let offset = 0;
  groups.forEach((grp, matIdx) => {
    if (grp.length > 0) {
      mergedIndices.push(...grp);
      geo.addGroup(offset, grp.length, matIdx);
      offset += grp.length;
    }
  });
  geo.setIndex(mergedIndices);
  geo.computeVertexNormals();

  const b0 = new THREE.Bone(); // Hip
  const b1 = new THREE.Bone(); // Knee
  b1.position.set(0, -len1, 0);
  const b2 = new THREE.Bone(); // Ankle
  b2.position.set(0, -len2, 0);
  const b3 = new THREE.Bone(); // Toe
  b3.position.set(6, -3, 0);
  b0.add(b1);
  b1.add(b2);
  b2.add(b3);

  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.add(b0);

  const skeleton = new THREE.Skeleton([b0, b1, b2, b3]);
  b0.updateMatrixWorld(true);
  mesh.bind(skeleton);

  return { mesh, bones: [b0, b1, b2, b3], side, len1, len2 };
}

/**
 * Updates 2-bone IK pose for a continuous SkinnedMesh Arm (`Shoulder -> Elbow -> Wrist`).
 * Zero GC allocations.
 */
export function poseSkinnedArm(
  limb: SkinnedLimbHandle,
  shoulderPos: [number, number],
  elbowPos: [number, number],
  handPos: [number, number],
  shoulderZ: number,
  handZ: number,
  fistCurl = 0.65,
) {
  const dx1 = elbowPos[0] - shoulderPos[0];
  const dy1 = elbowPos[1] - shoulderPos[1];
  const dz1 = (shoulderZ + handZ) * 0.5 - shoulderZ;
  const dist1 = Math.hypot(dx1, dy1, dz1) || 0.01;

  const dx2 = handPos[0] - elbowPos[0];
  const dy2 = handPos[1] - elbowPos[1];
  const dz2 = handZ - (shoulderZ + handZ) * 0.5;
  const dist2 = Math.hypot(dx2, dy2, dz2) || 0.01;

  // Compute angle in X-Y plane anchored to rest +Y direction
  // Rest pose has -X = bicep/front, so hanging straight down is rz = -PI, reaching forward is rz = -PI/2
  let a1 = Math.atan2(dy1, dx1) - Math.PI / 2;
  const a2 = Math.atan2(dy2, dx2) - Math.PI / 2;
  let relElbow = a2 - a1;
  while (relElbow > Math.PI) relElbow -= Math.PI * 2;
  while (relElbow < -Math.PI) relElbow += Math.PI * 2;

  const [b0, b1, b2, b3] = limb.bones;
  b0.position.set(shoulderPos[0], shoulderPos[1], shoulderZ);
  b0.rotation.set(0, 0, a1);

  // Subtle natural 3D yaw/lean inward from shoulder toward hand
  _vA.set(dx1, dy1, dz1).normalize();
  _vB.set(dx1, dy1, 0).normalize();
  const zTilt = Math.asin(THREE.MathUtils.clamp(dz1 / dist1, -0.5, 0.5));
  b0.rotateOnWorldAxis(_vC.set(-dy1, dx1, 0).normalize(), zTilt);

  b1.position.set(0, limb.len1, 0);
  b1.scale.set(1, dist1 / limb.len1, 1);
  b1.rotation.set(0, 0, relElbow);

  b2.position.set(0, limb.len2, 0);
  b2.scale.set(1, dist2 / limb.len2, 1);
  b2.rotation.set(0, 0, -relElbow * 0.12);

  b3.rotation.set(0, 0, fistCurl);
}

/**
 * Updates 2-bone IK pose for a continuous SkinnedMesh Leg (`Hip -> Knee -> Ankle -> Foot`).
 * Rest pose extends downward along -Y, with +X forward (kneecap & toes).
 */
export function poseSkinnedLeg(
  limb: SkinnedLimbHandle,
  hipPos: [number, number],
  kneePos: [number, number],
  footPos: [number, number],
  hipZ: number,
  footRotZ: number,
) {
  const dx1 = kneePos[0] - hipPos[0];
  const dy1 = kneePos[1] - hipPos[1];
  const dist1 = Math.hypot(dx1, dy1) || 0.01;

  const dx2 = footPos[0] - kneePos[0];
  const dy2 = footPos[1] - kneePos[1];
  const dist2 = Math.hypot(dx2, dy2) || 0.01;

  // Rest leg points DOWN (0, -1, 0) -> angle = atan2(dy, dx) + PI/2
  const a1 = Math.atan2(dy1, dx1) + Math.PI / 2;
  const a2 = Math.atan2(dy2, dx2) + Math.PI / 2;
  let relKnee = a2 - a1;
  while (relKnee > Math.PI) relKnee -= Math.PI * 2;
  while (relKnee < -Math.PI) relKnee += Math.PI * 2;

  const [b0, b1, b2, b3] = limb.bones;
  b0.position.set(hipPos[0], hipPos[1], hipZ);
  b0.rotation.set(0, 0, a1);

  b1.position.set(0, -limb.len1, 0);
  b1.scale.set(1, dist1 / limb.len1, 1);
  b1.rotation.set(0, 0, relKnee);

  b2.position.set(0, -limb.len2, 0);
  b2.scale.set(1, dist2 / limb.len2, 1);
  // Keep foot level with ground (`-a2`) plus kick/step tilt (`footRotZ`)
  b2.rotation.set(0, 0, -a2 + footRotZ);

  b3.rotation.set(0, 0, footRotZ * 0.25);
}

/**
 * Builds a true anatomically sculpted human head mesh with brow ridge, eye sockets,
 * cheekbones, sculpted nasal bridge + tip + nostrils, contoured upper & lower lips,
 * defined mandible jawline, chin, and UVs aligned with `textures3d.getFaceMap()`.
 */
export function createSculptedHead(
  props: BodyProportions,
  faceMat: THREE.Material,
  skinMat: THREE.Material,
  browMat: THREE.Material,
  irisColor: string,
  eyeEmissive: string,
  emissiveIntensity: number,
  extraLowerEyes = false,
  isMahoraga = false,
): SculptedHeadParts {
  const group = new THREE.Group();
  const [sx, sy, sz] = props.headScale;

  if (props.isKitty) {
    // Smooth sculpted feline head (no primitive cylinder/box parts)
    const segsU = 32;
    const segsV = 22;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      const phi = v * Math.PI; // 0 top .. PI bottom
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let iu = 0; iu <= segsU; iu++) {
        const u = iu / segsU;
        const theta = (u - 0.5) * Math.PI * 2; // 0 at +X
        const ct = Math.cos(theta);
        const st = Math.sin(theta);

        let rx = 10.6;
        let ry = 9.2;
        let rz = 12.6;
        // Cheek plumpness
        const cheek = gaussian(cp, -0.18, 0.35) * gaussian(Math.abs(st), 0.72, 0.3);
        rz += cheek * 1.1;
        // Seamless pointed cat ears protruding smoothly from cranium
        const earL = gaussian(cp, 0.64, 0.24) * gaussian(theta - 0.92, 0, 0.28);
        const earR = gaussian(cp, 0.64, 0.24) * gaussian(theta + 0.92, 0, 0.28);
        const earBump = (earL + earR) * 5.2;

        const x = (rx + earBump * 0.25) * sp * ct;
        const y = ry * cp + earBump * 0.95;
        const z = (rz + earBump * 0.45) * sp * st;
        pos.push(x, y, z);
        uvs.push(u, 1 - v);
      }
    }
    const stride = segsU + 1;
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = iv * stride + iu;
        const b = a + stride;
        const c = a + 1;
        const d = b + 1;
        idx.push(a, c, b, c, d, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const headMesh = new THREE.Mesh(geo, faceMat);
    headMesh.castShadow = true;
    group.add(headMesh);
    return { group, headMesh, eyes: [] };
  }

  // Sculpted Realistic Human/Anime-Heroic Head
  const segsU = 40;
  const segsV = 30;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const vFrac = iv / segsV; // 0 top .. 1 chin
    const phi = vFrac * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi); // +1 top .. -1 bottom

    for (let iu = 0; iu <= segsU; iu++) {
      const uFrac = iu / segsU;
      const theta = (uFrac - 0.5) * Math.PI * 2; // 0 = +X front
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      // Base cranium oval
      let x = sp * ct * 9.8 * sx;
      let y = cp * 10.6 * sy;
      let z = sp * st * 7.8 * sz;

      // Elongate back cranium & flatten sides at temples
      if (ct < 0 && cp > -0.2) {
        x -= (-ct) * 1.1 * sx;
      }
      const temple = gaussian(cp, 0.22, 0.25) * gaussian(Math.abs(st), 0.88, 0.22);
      z *= 1 - temple * 0.08;

      // Taper jaw & chin into human mandible silhouette
      if (cp < -0.15) {
        const jawT = smoothstep(-0.15, -0.95, cp);
        const sidePinch = THREE.MathUtils.lerp(1.0, props.jawSquare ? 0.54 : 0.42, jawT);
        z *= sidePinch;
        // Pull jaw forward slightly toward chin tip, tucking under-chin in back
        if (ct > 0) {
          x += jawT * ct * 0.85 * sx;
          y -= jawT * 0.9 * sy;
        } else {
          x += jawT * 2.1 * sx;
          y += jawT * 1.6 * sy; // upward curve behind jaw angle
        }
        // Subtle jawline ridge
        const jawCorner = gaussian(cp, -0.45, 0.16) * gaussian(Math.abs(st), 0.72, 0.22);
        z += Math.sign(st) * jawCorner * (0.45 + props.jawSquare * 0.65) * sz;
      }

      // Facial anatomical reliefs on anterior face (ct > 0.2)
      if (ct > 0.2) {
        // 1. Supraorbital brow ridge
        const brow = gaussian(cp, 0.2, 0.09) * (1 - smoothstep(0.32, 0.75, Math.abs(st)));
        x += brow * (0.75 + props.browHeavy * 0.65) * sx;

        // 2. Recessed eye sockets (orbits)
        const eyeL = gaussian(cp, 0.06, 0.11) * gaussian(theta - 0.36, 0, 0.18);
        const eyeR = gaussian(cp, 0.06, 0.11) * gaussian(theta + 0.36, 0, 0.18);
        x -= (eyeL + eyeR) * 1.15 * sx;

        // 3. Zygomatic cheekbones
        const cheek = gaussian(cp, -0.14, 0.14) * gaussian(Math.abs(theta), 0.56, 0.22);
        x += cheek * 0.7 * sx;
        z += Math.sign(st) * cheek * 0.45 * sz;

        // 4. Sculpted Nose Bridge -> Tip -> Nostrils (smoothly extruded from face!)
        const noseLine = gaussian(theta, 0, 0.11);
        const bridge = noseLine * smoothstep(0.22, 0.02, cp) * smoothstep(-0.34, -0.18, cp);
        const noseTip = gaussian(theta, 0, 0.13) * gaussian(cp, -0.2, 0.09);
        const nostrilL = gaussian(theta - 0.14, 0, 0.07) * gaussian(cp, -0.26, 0.06);
        const nostrilR = gaussian(theta + 0.14, 0, 0.07) * gaussian(cp, -0.26, 0.06);
        x += (bridge * 1.1 + noseTip * 2.1 + (nostrilL + nostrilR) * 0.55) * sx;

        // 5. Contoured Upper & Lower Lips + Mouth Crease
        const mouthSpan = gaussian(theta, 0, 0.24);
        const upperLip = mouthSpan * gaussian(cp, -0.4, 0.05);
        const mouthCrease = mouthSpan * gaussian(cp, -0.46, 0.025);
        const lowerLip = mouthSpan * gaussian(cp, -0.52, 0.055);
        x += (upperLip * 0.78 - mouthCrease * 0.42 + lowerLip * 0.72) * sx;

        // 6. Defined Chin Mental Protuberance
        const chin = gaussian(theta, 0, 0.24) * gaussian(cp, -0.78, 0.14);
        x += chin * (0.7 + props.jawSquare * 0.45) * sx;
      }

      pos.push(x, y, z);
      // Smooth monotonic UVs centered at u=0.5 (+X face) with zero seam folds
      const uMap = uFrac;
      const vMap = THREE.MathUtils.clamp(0.515 + cp * 0.245, 0.02, 0.98);
      uvs.push(uMap, vMap);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, c, b, c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const headMesh = new THREE.Mesh(geo, faceMat);
  headMesh.castShadow = true;
  group.add(headMesh);

  // Sculpted Anatomical Ears (angled flush along sides of skull)
  const earShape = new THREE.Shape();
  earShape.moveTo(0, -1.6);
  earShape.bezierCurveTo(-1.3, -1.6, -1.7, 0.4, -1.0, 2.0);
  earShape.bezierCurveTo(-0.3, 2.8, 1.3, 2.2, 1.2, 0.4);
  earShape.bezierCurveTo(1.1, -0.8, 0.7, -1.6, 0, -1.6);
  const earGeo = new THREE.ExtrudeGeometry(earShape, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.2, bevelSegments: 2 });
  [-1, 1].forEach((s) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(-0.8 * sx, -0.4 * sy, s * 7.5 * sz);
    ear.rotation.y = s * 0.22;
    ear.rotation.z = -0.18;
    group.add(ear);
  });

  // Detailed Recessed Eyeballs (sclera + iris + pupil + highlight + upper eyelid + brow)
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#f7f8fc', roughness: 0.12 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisColor,
    emissive: eyeEmissive,
    emissiveIntensity,
    roughness: 0.18,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#0b0c12' });
  const lidMat = new THREE.MeshStandardMaterial({ color: '#1a151d', roughness: 0.45 });

  const eyes: THREE.Mesh[] = [];
  const makeEye = (ex: number, ey: number, ez: number, sc: number) => {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(ex, ey, ez);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(1.45 * sc, 12, 10), scleraMat);
    sclera.scale.set(0.65, 0.68, 1.05);
    eyeGrp.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.82 * sc, 10, 8), irisMat);
    iris.scale.set(0.5, 0.85, 0.88);
    iris.position.set(0.62 * sc, 0, 0);
    eyeGrp.add(iris);
    eyes.push(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.42 * sc, 8, 8), pupilMat);
    pupil.scale.set(0.45, 0.85, 0.85);
    pupil.position.set(0.84 * sc, 0, 0);
    eyeGrp.add(pupil);

    // Sculpted upper eyelid arch framing the eye
    const lid = new THREE.Mesh(new THREE.TorusGeometry(1.38 * sc, 0.24 * sc, 6, 12, Math.PI * 0.85), lidMat);
    lid.rotation.y = Math.PI / 2;
    lid.rotation.z = 0.22;
    lid.position.set(0.28 * sc, 0.22 * sc, 0);
    eyeGrp.add(lid);

    group.add(eyeGrp);
  };

  [-3.1 * sz, 3.1 * sz].forEach((ez, sideIdx) => {
    makeEye(8.2 * sx, 0.8 * sy, ez, isMahoraga ? 1.1 : 1.0);
    if (extraLowerEyes) {
      makeEye(7.8 * sx, -1.6 * sy, ez * 1.16, 0.72);
    }
    // 3D Sculpted Eyebrow Arch
    if (!isMahoraga) {
      const side = sideIdx === 0 ? -1 : 1;
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58 + props.browHeavy * 0.35, 3.1 * sz), browMat);
      brow.position.set(8.6 * sx, 2.35 * sy, ez);
      brow.rotation.x = side * (0.14 + props.browHeavy * 0.14);
      brow.rotation.y = -side * 0.16;
      group.add(brow);
    }
  });

  return { group, headMesh, eyes };
}
