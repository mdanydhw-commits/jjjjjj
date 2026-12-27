import * as THREE from 'three';

function hash2(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, basePeriod * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Tileable Voronoi edge distance for realistic stone/concrete cracks */
function tileableCrackEdge(u: number, v: number, cells: number, seed: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  let d1 = 8;
  let d2 = 8;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ((ix + ox) % cells + cells) % cells;
      const cy = ((iy + oy) % cells + cells) % cells;
      const px = ox + 0.15 + hash2(cx, cy, seed) * 0.7;
      const py = oy + 0.15 + hash2(cx, cy, seed + 17) * 0.7;
      const d = Math.hypot(px - fx, py - fy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return d2 - d1;
}

/**
 * Generates a tileable tangent-space RGB normal map from a procedural heightfield.
 */
function heightToNormalTexture(
  size: number,
  heights: Float32Array,
  strength: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = at(x - 1, y);
      const hR = at(x + 1, y);
      const hD = at(x, y - 1);
      const hU = at(x, y + 1);
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralSurfaceMaps {
  floorNormalMap: THREE.DataTexture;
  wallNormalMap: THREE.DataTexture;
  puddleMaskMap: THREE.DataTexture;
  floorStainMap: THREE.DataTexture;
  dispose: () => void;
}

/**
 * Generates procedural repeating noise-based normal maps (Item 2):
 * - Floor: fine concrete/stone grain + realistic Voronoi cracks + subtle water stains
 * - Walls/Pillars: lighter stone roughness
 * - Puddle mask: organic interconnected wet puddle pools for Planar Reflections (Item 7)
 */
export function createProceduralSurfaceMaps(maxAnisotropy: number): ProceduralSurfaceMaps {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const S = 256;

  // Floor heightfield: FBM grain + cracks + subtle slab depressions
  const floorH = new Float32Array(S * S);
  const puddleData = new Uint8Array(S * S * 4);
  const stainData = new Uint8Array(S * S * 4);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const grain = tileableFbm(u, v, 8, 4, 11);
      const fine = tileableValueNoise(u, v, 48, 73) * 0.25;
      const crackDist = tileableCrackEdge(u, v, 4, 29);
      const crack = Math.max(0, 1 - crackDist / 0.042);
      const secondaryCrack = Math.max(0, 1 - tileableCrackEdge(u + 0.37, v + 0.19, 7, 53) / 0.025) * 0.55;
      const slabX = Math.min(Math.abs(((u * 4) % 1)), 1 - Math.abs(((u * 4) % 1)));
      const slabY = Math.min(Math.abs(((v * 4) % 1)), 1 - Math.abs(((v * 4) % 1)));
      const joint = slabX < 0.014 || slabY < 0.014 ? 0.38 : 0;

      floorH[y * S + x] = grain * 0.55 + fine - (crack * crack * 0.72 + secondaryCrack * 0.4 + joint);

      // Wet puddles (low spots + organic noise mask)
      const pNoise = tileableFbm(u + 0.13, v + 0.41, 3, 3, 97);
      const pool = Math.max(0, Math.min(1, (pNoise - 0.41) / 0.16));
      const pByte = Math.round(pool * 255);
      const idx = (y * S + x) * 4;
      puddleData[idx] = pByte;
      puddleData[idx + 1] = pByte;
      puddleData[idx + 2] = pByte;
      puddleData[idx + 3] = 255;

      // Subtle mineral & rain stain albedo modulation
      const stain = tileableFbm(u + 0.55, v + 0.21, 5, 3, 131);
      const sVal = 0.78 + stain * 0.28 - crack * 0.26 - joint * 0.22 - pool * 0.14;
      const sb = Math.max(80, Math.min(255, Math.round(sVal * 255)));
      stainData[idx] = sb;
      stainData[idx + 1] = Math.max(80, Math.min(255, Math.round(sb * 1.01)));
      stainData[idx + 2] = Math.max(85, Math.min(255, Math.round(sb * 1.04)));
      stainData[idx + 3] = 255;
    }
  }

  const wallH = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      wallH[y * S + x] =
        tileableFbm(u, v, 6, 4, 211) * 0.65 + tileableValueNoise(u, v, 32, 223) * 0.25;
    }
  }

  const floorNormalMap = heightToNormalTexture(S, floorH, 4.2, 10, 5, aniso);
  const wallNormalMap = heightToNormalTexture(S, wallH, 1.9, 3, 3, aniso);

  const puddleMaskMap = new THREE.DataTexture(puddleData, S, S, THREE.RGBAFormat);
  puddleMaskMap.colorSpace = THREE.NoColorSpace;
  puddleMaskMap.wrapS = THREE.RepeatWrapping;
  puddleMaskMap.wrapT = THREE.RepeatWrapping;
  puddleMaskMap.generateMipmaps = true;
  puddleMaskMap.minFilter = THREE.LinearMipmapLinearFilter;
  puddleMaskMap.magFilter = THREE.LinearFilter;
  puddleMaskMap.needsUpdate = true;

  const floorStainMap = new THREE.DataTexture(stainData, S, S, THREE.RGBAFormat);
  floorStainMap.colorSpace = THREE.SRGBColorSpace;
  floorStainMap.wrapS = THREE.RepeatWrapping;
  floorStainMap.wrapT = THREE.RepeatWrapping;
  floorStainMap.repeat.set(8, 4);
  floorStainMap.generateMipmaps = true;
  floorStainMap.minFilter = THREE.LinearMipmapLinearFilter;
  floorStainMap.magFilter = THREE.LinearFilter;
  floorStainMap.needsUpdate = true;

  return {
    floorNormalMap,
    wallNormalMap,
    puddleMaskMap,
    floorStainMap,
    dispose: () => {
      floorNormalMap.dispose();
      wallNormalMap.dispose();
      puddleMaskMap.dispose();
      floorStainMap.dispose();
    },
  };
}

/**
 * Patches arena walls/pillars/parapets to:
 * - Fade normal map strength with camera distance (prevents shimmering!)
 * - Accumulate realistic grime/dust near the ground (Y < 1.3m)
 */
export function patchWallDustAndNormalFade(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWallWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 nfWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          nfWp = instanceMatrix * nfWp;
        #endif
        nfWp = modelMatrix * nfWp;
        vWallWorldPos = nfWp.xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWallWorldPos;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          float nfDistFade = 1.0 - smoothstep(14.0, 56.0, length(cameraPosition - vWallWorldPos));
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale * nfDistFade;
          normal = normalize( tbn * mapN );
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float groundDust = smoothstep(1.35, 0.0, vWallWorldPos.y) * smoothstep(-1.0, 0.0, vWallWorldPos.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.16, 0.19), groundDust * 0.48);`,
      );
  };
  mat.customProgramCacheKey = () => 'wall_dust_normal_fade_v1';
}

/**
 * Patches fighter clearcoat/wetness materials to add sparkling micro water droplets
 * strictly on upward-facing surfaces (shoulders, head, upper torso).
 */
export function patchWetFighterMaterial(mat: THREE.MeshPhysicalMaterial, timeUniform: { value: number }) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldNormal;
        varying vec3 vWetWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wetWp = vec4( transformed, 1.0 );
        vec3 wetObjN = objectNormal;
        #ifdef USE_SKINNING
          wetWp = bindMatrixInverse * skinned;
          vec4 wetSkinnedN = vec4( objectNormal, 0.0 );
          vec4 sN0 = skinWeight.x * ( boneMatX * wetSkinnedN );
          vec4 sN1 = skinWeight.y * ( boneMatY * wetSkinnedN );
          vec4 sN2 = skinWeight.z * ( boneMatZ * wetSkinnedN );
          vec4 sN3 = skinWeight.w * ( boneMatW * wetSkinnedN );
          wetObjN = normalize( ( bindMatrixInverse * ( sN0 + sN1 + sN2 + sN3 ) ).xyz );
        #endif
        wetWp = modelMatrix * wetWp;
        vWetWorldPos = wetWp.xyz;
        mat3 wetNMat = mat3( modelMatrix );
        vWetWorldNormal = normalize( wetNMat * wetObjN );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetTime;
        varying vec3 vWetWorldNormal;
        varying vec3 vWetWorldPos;
        float wetHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float upMask = smoothstep(0.28, 0.78, vWetWorldNormal.y);
        vec2 dropGrid = vWetWorldPos.xz * 26.0 + vec2(0.0, uWetTime * 0.08);
        vec2 dCell = floor(dropGrid);
        vec2 dLocal = fract(dropGrid) - 0.5;
        float hDrop = wetHash(dCell);
        float dropRad = step(0.76, hDrop) * (1.0 - smoothstep(0.06, 0.24, length(dLocal - (vec2(wetHash(dCell+3.1), wetHash(dCell+7.7))-0.5)*0.4)));
        roughnessFactor = mix(roughnessFactor, 0.06, upMask * 0.42 + dropRad * upMask * 0.65);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float upSpec = smoothstep(0.32, 0.85, vWetWorldNormal.y);
        float fresnelWet = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 3.0);
        vec2 dG = vWetWorldPos.xz * 28.0 + vec2(vWetWorldPos.y * 2.0, -uWetTime * 0.25);
        float dh = wetHash(floor(dG));
        float sparkle = step(0.92, dh) * upSpec * (0.45 + 0.55 * sin(uWetTime * 4.5 + dh * 30.0));
        totalEmissiveRadiance += vec3(0.45, 0.68, 1.0) * (sparkle * 0.35 + fresnelWet * upSpec * 0.08);`,
      );
  };
  mat.customProgramCacheKey = () => 'wet_fighter_droplets_v1';
}

export interface WetFloorUniforms {
  uReflectionTex: { value: THREE.Texture | null };
  uRefViewProj: { value: THREE.Matrix4 };
  uPuddleMask: { value: THREE.Texture };
  uFloorNormal: { value: THREE.Texture };
  uTime: { value: number };
  uWetness: { value: number };
  uReflectionStrength: { value: number };
  uArenaTint: { value: THREE.Color };
  uDaylightMix: { value: number };
  uRippleStrength: { value: number };
  uBaseColor: { value: THREE.Color };
  uLightPos: { value: THREE.Vector3[] };
  uLightCol: { value: THREE.Color[] };
  uLightInt: { value: number[] };
}

/**
 * Wet Planar-Reflection Arena Floor Shader (Items 1, 2, 7 & 8):
 * - PBR stone/concrete base with roughness 0.6
 * - Repeating procedural noise normal map with cracks, grain & stains, attenuated by distance
 * - Half-resolution mirrored planar reflection: razor-sharp inside puddles, vertically stretched
 *   and softly blurred outside puddles, stronger at grazing Fresnel angles!
 * - Animated rain ripple rings on water puddles
 * - Responds smoothly to the 4 nearest dynamic arena/fighter lights!
 */
export function createWetFloorMaterial(
  albedoMap: THREE.Texture,
  maps: ProceduralSurfaceMaps,
  baseColorHex = '#7c8698',
  repeatX = 10,
  repeatY = 5,
): { material: THREE.ShaderMaterial; uniforms: WetFloorUniforms } {
  const uniforms: WetFloorUniforms = {
    uReflectionTex: { value: null },
    uRefViewProj: { value: new THREE.Matrix4() },
    uPuddleMask: { value: maps.puddleMaskMap },
    uFloorNormal: { value: maps.floorNormalMap },
    uTime: { value: 0 },
    uWetness: { value: 0.92 },
    uReflectionStrength: { value: 0.82 },
    uArenaTint: { value: new THREE.Color('#131932') },
    uDaylightMix: { value: 0.0 },
    uRippleStrength: { value: 1.0 },
    uBaseColor: { value: new THREE.Color(baseColorHex) },
    uLightPos: {
      value: [
        new THREE.Vector3(-8, 2.5, -6),
        new THREE.Vector3(8, 2.5, -6),
        new THREE.Vector3(-2, 2.0, 0),
        new THREE.Vector3(2, 2.0, 0),
      ],
    },
    uLightCol: {
      value: [
        new THREE.Color('#59c8ff'),
        new THREE.Color('#ff3a6e'),
        new THREE.Color('#59c8ff'),
        new THREE.Color('#ff3a6e'),
      ],
    },
    uLightInt: { value: [1.0, 1.0, 0.8, 0.8] },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsLib.fog,
      uAlbedo: { value: albedoMap },
      uStain: { value: maps.floorStainMap },
      uRepeat: { value: new THREE.Vector2(repeatX, repeatY) },
      uReflectionTex: uniforms.uReflectionTex,
      uRefViewProj: uniforms.uRefViewProj,
      uPuddleMask: uniforms.uPuddleMask,
      uFloorNormal: uniforms.uFloorNormal,
      uTime: uniforms.uTime,
      uWetness: uniforms.uWetness,
      uReflectionStrength: uniforms.uReflectionStrength,
      uArenaTint: uniforms.uArenaTint,
      uDaylightMix: uniforms.uDaylightMix,
      uRippleStrength: uniforms.uRippleStrength,
      uBaseColor: uniforms.uBaseColor,
      uLightPos: uniforms.uLightPos,
      uLightCol: uniforms.uLightCol,
      uLightInt: uniforms.uLightInt,
    },
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      uniform mat4 uRefViewProj;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vRefClip;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vRefClip = uRefViewProj * wp;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D uAlbedo;
      uniform sampler2D uStain;
      uniform sampler2D uReflectionTex;
      uniform sampler2D uPuddleMask;
      uniform sampler2D uFloorNormal;
      uniform vec2 uRepeat;
      uniform float uTime;
      uniform float uWetness;
      uniform float uReflectionStrength;
      uniform vec3 uArenaTint;
      uniform float uDaylightMix;
      uniform float uRippleStrength;
      uniform vec3 uBaseColor;
      uniform vec3 uLightPos[4];
      uniform vec3 uLightCol[4];
      uniform float uLightInt[4];

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vRefClip;

      float rfHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      // Procedural expanding raindrop ripple rings across wet concrete/puddles
      vec2 rainRipples(vec2 wp, float t) {
        vec2 disp = vec2(0.0);
        for (int layer = 0; layer < 2; layer++) {
          float scale = layer == 0 ? 0.65 : 1.15;
          vec2 cell = floor(wp * scale);
          vec2 local = fract(wp * scale) - 0.5;
          float rnd = rfHash(cell + float(layer) * 31.7);
          float phase = fract(t * (0.9 + rnd * 0.65) + rnd * 6.28);
          vec2 center = (vec2(rfHash(cell + 1.3), rfHash(cell + 5.7)) - 0.5) * 0.45;
          vec2 d = local - center;
          float dist = length(d) + 0.0001;
          float ringR = phase * 0.42;
          float ring = exp(-pow((dist - ringR) * 28.0, 2.0)) * (1.0 - phase) * smoothstep(0.02, 0.09, dist);
          disp += (d / dist) * ring * 0.024;
        }
        return disp;
      }

      void main() {
        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = length(toCam);
        vec3 V = toCam / max(camDist, 0.001);

        // Distance-attenuated repeating noise normal map (prevents shimmering!)
        float normalFade = 1.0 - smoothstep(14.0, 58.0, camDist);
        vec2 nUv = vWorldPos.xz * 0.22;
        vec3 nSample = texture2D(uFloorNormal, nUv).xyz * 2.0 - 1.0;
        vec2 puddleUv = vWorldPos.xz * 0.055 + vec2(0.12, 0.04);
        float puddle = texture2D(uPuddleMask, puddleUv).r * uWetness;
        float sharpPool = smoothstep(0.38, 0.68, puddle);

        // Ripples appear mainly in puddles and damp zones
        vec2 rip = rainRipples(vWorldPos.xz, uTime) * uRippleStrength * (0.28 + sharpPool * 0.95) * normalFade;
        vec3 N = normalize(vec3(
          (nSample.x * (1.0 - sharpPool * 0.85) * 0.65) * normalFade + rip.x * 16.0,
          1.0,
          (nSample.y * (1.0 - sharpPool * 0.85) * 0.65) * normalFade + rip.y * 16.0
        ));

        // Base stone/concrete albedo + noise stains/cracks + puddle darkening
        vec3 albedo = texture2D(uAlbedo, vUv * vec2(2.0, 1.0)).rgb * uBaseColor;
        vec3 stain = texture2D(uStain, vWorldPos.xz * 0.09).rgb;
        albedo *= stain;
        albedo *= mix(1.0, 0.56, sharpPool * 0.85); // wet concrete darkens naturally

        // Base PBR ambient/night sky illumination (roughness 0.6 -> ~0.06 inside puddles)
        float ndv = max(dot(N, V), 0.02);
        float fresnel = pow(1.0 - ndv, 3.6);
        fresnel = mix(0.14, 0.96, fresnel);
        float rough = mix(0.60, 0.06, sharpPool);

        vec3 nightAmb = uArenaTint * 1.35 + vec3(0.14, 0.16, 0.24);
        vec3 overcastAmb = vec3(0.92, 0.96, 1.02) * (0.85 + 0.25 * max(dot(N, normalize(vec3(-0.35, 0.9, 0.45))), 0.0));
        vec3 color = albedo * mix(nightAmb, overcastAmb, uDaylightMix);

        // Nearest 4 dynamic arena / fighter lights casting crisp colored wet pools & specular
        for (int i = 0; i < 4; i++) {
          vec3 lv = uLightPos[i] - vWorldPos;
          float d2 = dot(lv, lv) + 2.2;
          float atten = uLightInt[i] / (1.0 + d2 * 0.085);
          vec3 L = normalize(lv);
          float ndl = max(dot(N, L), 0.0);
          vec3 H = normalize(L + V);
          float specPow = mix(22.0, 160.0, 1.0 - rough);
          float spec = pow(max(dot(N, H), 0.0), specPow) * mix(0.45, 2.2, sharpPool);
          color += albedo * uLightCol[i] * ndl * atten * 0.82;
          color += uLightCol[i] * spec * atten * 0.58;
        }

        // Mirrored half-resolution planar reflection lookup
        vec2 refUv = (vRefClip.xy / max(vRefClip.w, 0.001)) * 0.5 + 0.5;
        vec2 refDistort = vec2(N.x, N.z) * mix(0.032, 0.012, sharpPool);
        vec2 baseRefUv = clamp(refUv + refDistort, vec2(0.002), vec2(0.998));

        // Razor-sharp inside puddles; vertically stretched & softly blurred outside puddles
        vec3 reflSharp = texture2D(uReflectionTex, baseRefUv).rgb;
        float blurY = (1.0 - sharpPool) * (0.018 + (1.0 - ndv) * 0.022);
        vec3 reflBlur =
          texture2D(uReflectionTex, clamp(baseRefUv + vec2(0.0, -blurY * 2.0), vec2(0.002), vec2(0.998))).rgb * 0.16 +
          texture2D(uReflectionTex, clamp(baseRefUv + vec2(0.0, -blurY), vec2(0.002), vec2(0.998))).rgb * 0.22 +
          reflSharp * 0.24 +
          texture2D(uReflectionTex, clamp(baseRefUv + vec2(0.0, blurY), vec2(0.002), vec2(0.998))).rgb * 0.22 +
          texture2D(uReflectionTex, clamp(baseRefUv + vec2(0.0, blurY * 2.0), vec2(0.002), vec2(0.998))).rgb * 0.16;

        vec3 reflCol = mix(reflBlur * 0.72, reflSharp, sharpPool);
        // Stronger at grazing angles toward horizon + puddle pools
        float reflWeight = clamp(
          (fresnel * 0.72 + sharpPool * 0.42) * uReflectionStrength * smoothstep(0.0, 0.2, refUv.y),
          0.0,
          0.86
        );

        color = mix(color, reflCol * (0.95 + 0.25 * sharpPool), reflWeight);

        // Subtle crisp rain-ring specular glint
        float ripHighlight = length(rip) * 14.0 * normalFade * (0.3 + sharpPool * 0.7);
        color += vec3(0.55, 0.78, 1.0) * ripHighlight * 0.35;

        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }
    `,
  });

  return { material, uniforms };
}

/**
 * Interior Mapping Shader (Item 3):
 * Pure GLSL ray-box projection behind building windows or temple shoji screens — ZERO extra geometry!
 * Shows varied depth rooms (lit warm, cool neon cyan/magenta, dark, curtains, watching silhouettes!).
 */
export function createInteriorBuildingMaterial(
  mode: 'city' | 'shrine',
  uTime: { value: number },
  uDomainMix: { value: number },
  uDomainColor: { value: THREE.Color },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsLib.fog,
      uTime,
      uDomainMix,
      uDomainColor,
      uMode: { value: mode === 'shrine' ? 1.0 : 0.0 },
      uFogColorOverride: { value: new THREE.Color(mode === 'shrine' ? '#1c1030' : '#10152a') },
    },
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vObjPos = position;
        vObjNormal = normalize(normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform float uMode;
      uniform float uDomainMix;
      uniform vec3 uDomainColor;

      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float imHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        // Choose facade UV based on dominant normal so all sides of a box map cleanly
        vec3 n = abs(vObjNormal);
        vec2 wallUV;
        vec3 tang;
        vec3 bitang = vec3(0.0, 1.0, 0.0);
        if (n.y > 0.65) {
          // Rooftop cap
          vec3 roofCol = uMode > 0.5 ? vec3(0.06, 0.05, 0.11) : vec3(0.07, 0.08, 0.12);
          gl_FragColor = vec4(roofCol, 1.0);
          #include <fog_fragment>
          return;
        }
        if (n.z >= n.x) {
          wallUV = vWorldPos.xy;
          tang = vec3(1.0, 0.0, 0.0);
        } else {
          wallUV = vWorldPos.zy;
          tang = vec3(0.0, 0.0, 1.0);
        }

        // Window grid size
        vec2 cellScale = uMode > 0.5 ? vec2(0.45, 0.55) : vec2(0.36, 0.34);
        vec2 grid = wallUV * cellScale;
        vec2 cellId = floor(grid);
        vec2 f = fract(grid);

        float rnd = imHash(cellId + (uMode > 0.5 ? 19.0 : 3.0));
        float rnd2 = imHash(cellId * 1.7 + 7.1);

        // Mullion / concrete structural wall frame
        float padX = uMode > 0.5 ? 0.10 : 0.12;
        float padY = uMode > 0.5 ? 0.12 : 0.18;
        bool inWindow = f.x > padX && f.x < (1.0 - padX) && f.y > padY && f.y < (1.0 - padY);

        if (!inWindow) {
          // Rough matte wall (roughness 0.88 look) with ground dust accumulation
          float dust = smoothstep(2.0, 0.0, vWorldPos.y);
          vec3 frameCol = uMode > 0.5
            ? vec3(0.11, 0.05, 0.08)
            : vec3(0.075, 0.088, 0.135);
          frameCol = mix(frameCol, vec3(0.16, 0.14, 0.17), dust * 0.45);
          // Slight lit horizon rim silhouette so buildings stay legible against night sky
          float rimLift = smoothstep(-28.0, 22.0, vWorldPos.y) * 0.04;
          gl_FragColor = vec4(frameCol + rimLift, 1.0);
          #include <fog_fragment>
          return;
        }

        // Interior mapping pseudo-3D room box inside window cell [-1, 1]
        vec2 wuv = (vec2((f.x - padX) / (1.0 - 2.0 * padX), (f.y - padY) / (1.0 - 2.0 * padY)) * 2.0 - 1.0);
        vec3 viewWorld = normalize(vWorldPos - cameraPosition);
        // Project view ray into local room coordinates (x=horizontal, y=vertical, z=depth)
        vec3 ray = vec3(
          dot(viewWorld, tang),
          dot(viewWorld, bitang),
          max(0.22, abs(dot(viewWorld, vObjNormal)))
        );

        float roomDepth = 1.65;
        vec3 ro = vec3(wuv, 0.0);
        vec3 invR = 1.0 / (ray + vec3(0.0001));
        float tx = ((ray.x > 0.0 ? 1.0 : -1.0) - ro.x) * invR.x;
        float ty = ((ray.y > 0.0 ? 1.0 : -1.0) - ro.y) * invR.y;
        float tz = (roomDepth - ro.z) * invR.z;
        float tHit = min(tz, min(tx, ty));
        vec3 pHit = ro + ray * tHit;

        // Lighting variety: warm rooms, cool neon rooms, dark rooms, temple amber rooms
        float isLit = step(uMode > 0.5 ? 0.34 : 0.48, rnd);
        vec3 roomTint;
        if (uMode > 0.5) {
          roomTint = rnd2 > 0.5 ? vec3(1.55, 0.72, 0.28) : vec3(1.25, 0.32, 0.45);
        } else {
          if (rnd2 > 0.72) roomTint = vec3(0.32, 1.15, 1.85); // cyan neon office
          else if (rnd2 > 0.45) roomTint = vec3(1.65, 1.08, 0.52); // warm apartment
          else roomTint = vec3(1.45, 0.32, 0.85); // magenta city sign room
        }
        roomTint = mix(roomTint, uDomainColor * 1.4, uDomainMix * 0.45);

        // Room surface shading (bright back wall/ceiling lamp vs darker side walls)
        float depthShade = mix(0.26, 1.0, pHit.z / roomDepth);
        float wallType = 0.72;
        if (abs(tHit - ty) < 0.01) {
          wallType = pHit.y > 0.0 ? 1.18 : 0.38; // ceiling glow vs floor shadow
          if (pHit.y > 0.0 && length(vec2(pHit.x, pHit.z - 0.85)) < 0.45) {
            wallType = 1.85; // overhead fixture!
          }
        } else if (abs(tHit - tz) < 0.01) {
          wallType = 0.96;
        } else {
          wallType = 0.58;
        }

        vec3 interior = mix(vec3(0.03, 0.04, 0.07), roomTint * wallType * depthShade, isLit);

        // Curtains / blinds on ~40% of windows
        if (rnd2 < 0.42 && abs(wuv.x) > 0.52 - 0.16 * sin(wuv.y * 1.4)) {
          interior *= 0.22;
        } else if (rnd2 > 0.78 && wuv.y > 0.38) {
          // Venetian blind slats
          float slats = step(0.45, fract(wuv.y * 12.0));
          interior *= mix(0.25, 0.95, slats);
        }

        // Silhouettes of spectators watching the battle in lit windows!
        if (isLit > 0.5 && rnd > 0.78) {
          float headD = length(vec2((wuv.x - (rnd2 - 0.5) * 0.5) * 1.4, wuv.y + 0.15));
          float torso = step(abs(wuv.x - (rnd2 - 0.5) * 0.5), 0.19) * step(wuv.y, -0.30);
          float sil = max(step(headD, 0.18), torso);
          interior *= mix(1.0, 0.08, sil);
        }

        // Subtle glass Fresnel reflection on window pane (roughness 0.04)
        float paneFresnel = pow(1.0 - max(abs(dot(viewWorld, vObjNormal)), 0.0), 3.0);
        interior += vec3(0.18, 0.30, 0.55) * paneFresnel * 0.45;

        // Slight HDR bloom kick on brightest lit panes
        gl_FragColor = vec4(interior, 1.0);
        #include <fog_fragment>
      }
    `,
  });
}

export interface ContactShadowUniforms {
  uBodyHeight: { value: number };
  uFootLOffset: { value: THREE.Vector2 };
  uFootROffset: { value: THREE.Vector2 };
  uFootLGround: { value: number };
  uFootRGround: { value: number };
  uOpacity: { value: number };
}

/**
 * Single-Plane Mobile-Friendly Contact Shadow Shader (Item 4):
 * Draws one soft elliptical body shadow + TWO darker crisp foot contact spots
 * directly beneath each foot when near/touching the ground — ZERO shadow maps!
 */
export function createContactShadowMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: ContactShadowUniforms;
} {
  const uniforms: ContactShadowUniforms = {
    uBodyHeight: { value: 0 },
    uFootLOffset: { value: new THREE.Vector2(-0.3, 0.15) },
    uFootROffset: { value: new THREE.Vector2(0.3, -0.15) },
    uFootLGround: { value: 1 },
    uFootRGround: { value: 1 },
    uOpacity: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 vLocalPos;
      void main() {
        // PlaneGeometry(3.2, 2.0) -> local coords in [-1.6..1.6, -1.0..1.0]
        vLocalPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uBodyHeight;
      uniform vec2 uFootLOffset;
      uniform vec2 uFootROffset;
      uniform float uFootLGround;
      uniform float uFootRGround;
      uniform float uOpacity;
      varying vec2 vLocalPos;

      void main() {
        float hFade = clamp(1.0 - uBodyHeight * 0.24, 0.16, 1.0);
        float spread = 1.0 + uBodyHeight * 0.18;

        // Soft ambient body shadow under center of mass
        vec2 bp = vec2(vLocalPos.x / (0.86 * spread), vLocalPos.y / (0.48 * spread));
        float bodyShadow = exp(-dot(bp, bp) * 2.5) * 0.56 * hFade;

        // Crisp dark contact spots right under each foot when touching ground
        vec2 fL = (vLocalPos - uFootLOffset) / vec2(0.28, 0.20);
        vec2 fR = (vLocalPos - uFootROffset) / vec2(0.28, 0.20);
        float spotL = exp(-dot(fL, fL) * 3.8) * 0.62 * uFootLGround * hFade;
        float spotR = exp(-dot(fR, fR) * 3.8) * 0.62 * uFootRGround * hFade;

        float alpha = clamp((bodyShadow + spotL + spotR) * uOpacity, 0.0, 0.88);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(0.01, 0.015, 0.03, alpha);
      }
    `,
  });

  return { material, uniforms };
}

/**
 * Generates procedural HDR Equirectangular Night IBL Environment Map (Item 5):
 * Deep blue/purple night sky, warm/crimson horizon glow, colored side light strips,
 * and distant silhouette horizon lift so everything glows naturally from IBL alone!
 */
export function createNightIBLTexture(mode: 'rooftop' | 'shrine' | 'overcast'): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  if (mode === 'overcast') {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#c2d0de');
    gr.addColorStop(0.5, '#e2e9f0');
    gr.addColorStop(0.56, '#7a838e');
    gr.addColorStop(1, '#3b424c');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  } else if (mode === 'shrine') {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#070414');
    gr.addColorStop(0.32, '#1a0d38');
    gr.addColorStop(0.49, '#5e1a44'); // warm/crimson horizon glow
    gr.addColorStop(0.52, '#a82c4e');
    gr.addColorStop(0.56, '#26142f');
    gr.addColorStop(1, '#090612');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);

    // Warm amber & cool indigo light strips on both sides for crisp metallic/clearcoat reflections
    const leftStrip = ctx.createLinearGradient(W * 0.14, 0, W * 0.24, 0);
    leftStrip.addColorStop(0, 'rgba(255,148,58,0)');
    leftStrip.addColorStop(0.5, 'rgba(255,168,78,0.92)');
    leftStrip.addColorStop(1, 'rgba(255,148,58,0)');
    ctx.fillStyle = leftStrip;
    ctx.fillRect(W * 0.14, H * 0.18, W * 0.1, H * 0.34);

    const rightStrip = ctx.createLinearGradient(W * 0.72, 0, W * 0.84, 0);
    rightStrip.addColorStop(0, 'rgba(255,70,130,0)');
    rightStrip.addColorStop(0.5, 'rgba(255,95,165,0.88)');
    rightStrip.addColorStop(1, 'rgba(255,70,130,0)');
    ctx.fillStyle = rightStrip;
    ctx.fillRect(W * 0.72, H * 0.18, W * 0.12, H * 0.34);

    // Full moon key hotspot
    const mg = ctx.createRadialGradient(W * 0.5, H * 0.24, 4, W * 0.5, H * 0.24, 46);
    mg.addColorStop(0, 'rgba(255,244,250,1)');
    mg.addColorStop(0.45, 'rgba(200,175,255,0.45)');
    mg.addColorStop(1, 'rgba(40,20,70,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, W, H);
  } else {
    // Rooftop Night: Deep blue/violet sky + warm crimson/amber horizon glow + cyan/magenta side light strips
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#070c22');
    gr.addColorStop(0.32, '#14173c');
    gr.addColorStop(0.48, '#381845');
    gr.addColorStop(0.52, '#b8385a'); // crimson/warm horizon band
    gr.addColorStop(0.56, '#1a203e');
    gr.addColorStop(1, '#080b18');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);

    // Cyan neon reflection strip (left side)
    const stripL = ctx.createLinearGradient(W * 0.12, 0, W * 0.26, 0);
    stripL.addColorStop(0, 'rgba(45,205,255,0)');
    stripL.addColorStop(0.5, 'rgba(85,220,255,0.95)');
    stripL.addColorStop(1, 'rgba(45,205,255,0)');
    ctx.fillStyle = stripL;
    ctx.fillRect(W * 0.12, H * 0.14, W * 0.14, H * 0.36);

    // Magenta/rose neon reflection strip (right side)
    const stripR = ctx.createLinearGradient(W * 0.72, 0, W * 0.86, 0);
    stripR.addColorStop(0, 'rgba(255,58,130,0)');
    stripR.addColorStop(0.5, 'rgba(255,82,155,0.92)');
    stripR.addColorStop(1, 'rgba(255,58,130,0)');
    ctx.fillStyle = stripR;
    ctx.fillRect(W * 0.72, H * 0.14, W * 0.14, H * 0.36);

    // Overhead cool skylight bar for fighter clearcoat/shoulder sheen
    const topBar = ctx.createRadialGradient(W * 0.5, H * 0.15, 6, W * 0.5, H * 0.15, 110);
    topBar.addColorStop(0, 'rgba(180,215,255,0.75)');
    topBar.addColorStop(1, 'rgba(30,50,110,0)');
    ctx.fillStyle = topBar;
    ctx.fillRect(0, 0, W, H * 0.45);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface GpuRainSystem {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uCenterX: { value: number };
    uColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  ripples: THREE.InstancedMesh;
  updateRipples: (dt: number, centerX: number, active: boolean) => void;
  dispose: () => void;
}

/**
 * 2,600 GPU-driven Raindrop Particles + Animated Floor Impact Ripples (Item 8):
 * - Moves 100% on GPU inside vertex shader
 * - Thin, short, transparent streaks (`DoubleSide`)
 * - Discards every drop closer than 3.0 meters from camera so it never obscures the view!
 */
export function createGpuRainSystem(count = 2600): GpuRainSystem {
  const baseGeo = new THREE.PlaneGeometry(0.018, 0.44);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseGeo.index;
  instGeo.attributes.position = baseGeo.attributes.position;
  instGeo.attributes.uv = baseGeo.attributes.uv;
  instGeo.instanceCount = count;

  const seeds = new Float32Array(count * 4);
  let s = 42;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = (rnd() - 0.5) * 44;     // x offset around camera center
    seeds[i * 4 + 1] = rnd() * 20;         // y phase start
    seeds[i * 4 + 2] = -14 + rnd() * 26;   // z spread
    seeds[i * 4 + 3] = 0.72 + rnd() * 0.65; // speed multiplier
  }
  instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  baseGeo.dispose();

  const uniforms = {
    uTime: { value: 0 },
    uCenterX: { value: 0 },
    uColor: { value: new THREE.Color('#a8cbff') },
    uOpacity: { value: 0.34 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uCenterX;
      varying vec2 vUv;
      varying float vCamFade;

      void main() {
        vUv = uv;
        float speed = 15.5 * aSeed.w;
        float y = 20.0 - mod(aSeed.y + uTime * speed, 20.0);
        // Subtle wind slant
        vec3 origin = vec3(
          uCenterX + aSeed.x + (20.0 - y) * 0.08,
          y,
          aSeed.z
        );

        // Strictly discard / hide drops closer than 3.0m from camera!
        float camDist = length(origin - cameraPosition);
        vCamFade = smoothstep(3.0, 4.2, camDist);

        // Billboard horizontally toward camera while preserving thin slanted streak
        vec3 toCam = normalize(vec3(cameraPosition.x - origin.x, 0.0, cameraPosition.z - origin.z));
        vec3 right = cross(vec3(0.0, 1.0, 0.0), toCam);
        vec3 up = normalize(vec3(-0.08, 1.0, 0.0));
        vec3 worldPos = origin + right * position.x + up * position.y * (0.75 + 0.55 * aSeed.w);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vCamFade;

      void main() {
        if (vCamFade < 0.01) discard;
        float vert = sin(vUv.y * 3.14159);
        float horiz = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float a = vert * horiz * uOpacity * vCamFade;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });

  const mesh = new THREE.Mesh(instGeo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;

  // Floor raindrop ripple rings (InstancedMesh with per-instance smooth fade-out alpha!)
  const rippleCount = 54;
  const ripGeo = new THREE.RingGeometry(0.11, 0.15, 20);
  ripGeo.rotateX(-Math.PI / 2);
  const ripAlphas = new Float32Array(rippleCount);
  const ripAlphaAttr = new THREE.InstancedBufferAttribute(ripAlphas, 1);
  ripGeo.setAttribute('aAlpha', ripAlphaAttr);

  const ripMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color('#a8d8ff') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        gl_FragColor = vec4(uColor, vAlpha);
      }
    `,
  });
  const ripples = new THREE.InstancedMesh(ripGeo, ripMat, rippleCount);
  ripples.frustumCulled = false;

  const rState = Array.from({ length: rippleCount }, (_, i) => ({
    x: (rnd() - 0.5) * 32,
    z: -10 + rnd() * 14,
    t: rnd(),
    spd: 0.78 + (i % 5) * 0.14,
  }));
  const dummy = new THREE.Object3D();

  const updateRipples = (dt: number, centerX: number, active: boolean) => {
    ripples.visible = active;
    if (!active) return;
    for (let i = 0; i < rippleCount; i++) {
      const r = rState[i]!;
      r.t += dt * r.spd;
      if (r.t >= 1) {
        r.t = 0;
        r.x = centerX + (Math.random() - 0.5) * 28;
        r.z = -9 + Math.random() * 12;
      }
      const sc = 0.22 + r.t * 2.6;
      const fadeIn = Math.min(1, r.t * 5);
      const fadeOut = 1 - r.t;
      ripAlphas[i] = fadeIn * fadeOut * fadeOut * 0.42;
      dummy.position.set(r.x, 0.024, r.z);
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      ripples.setMatrixAt(i, dummy.matrix);
    }
    ripples.instanceMatrix.needsUpdate = true;
    ripAlphaAttr.needsUpdate = true;
  };

  return {
    mesh,
    uniforms,
    ripples,
    updateRipples,
    dispose: () => {
      instGeo.dispose();
      mat.dispose();
      ripGeo.dispose();
      ripMat.dispose();
    },
  };
}

export interface CombatSpraySystem {
  points: THREE.Points;
  burst: (x: number, y: number, z: number, dirX: number, count: number, colorHex?: string) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Pooled water spray / dust kick-up particles under fighters' feet on Dash / Land / Hit (Item 8).
 */
export function createCombatSpraySystem(maxParticles = 240): CombatSpraySystem {
  const pos = new Float32Array(maxParticles * 3);
  const col = new Float32Array(maxParticles * 3);
  const baseCol = new Float32Array(maxParticles * 3);
  const life = new Float32Array(maxParticles);
  const maxLife = new Float32Array(maxParticles);
  const vel = new Float32Array(maxParticles * 3);

  for (let i = 0; i < maxParticles; i++) {
    pos[i * 3 + 1] = -999;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.24,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;

  let cursor = 0;
  const _c = new THREE.Color();

  const burst = (x: number, y: number, z: number, dirX: number, count: number, colorHex = '#9cd4ff') => {
    _c.set(colorHex);
    for (let k = 0; k < count; k++) {
      const i = cursor;
      cursor = (cursor + 1) % maxParticles;
      pos[i * 3] = x + (Math.random() - 0.5) * 0.45;
      pos[i * 3 + 1] = y + Math.random() * 0.16;
      pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      vel[i * 3] = dirX * (1.8 + Math.random() * 2.8) + (Math.random() - 0.5) * 1.4;
      vel[i * 3 + 1] = 1.2 + Math.random() * 2.8;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 1.8;
      baseCol[i * 3] = col[i * 3] = _c.r;
      baseCol[i * 3 + 1] = col[i * 3 + 1] = _c.g;
      baseCol[i * 3 + 2] = col[i * 3 + 2] = _c.b;
      life[i] = maxLife[i] = 0.28 + Math.random() * 0.3;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };

  const update = (dt: number) => {
    let any = false;
    for (let i = 0; i < maxParticles; i++) {
      if (life[i]! <= 0) continue;
      any = true;
      life[i] = life[i]! - dt;
      if (life[i]! <= 0) {
        pos[i * 3 + 1] = -999;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
        continue;
      }
      vel[i * 3 + 1] = vel[i * 3 + 1]! - 9.2 * dt;
      pos[i * 3] = pos[i * 3]! + vel[i * 3]! * dt;
      pos[i * 3 + 1] = Math.max(0.02, pos[i * 3 + 1]! + vel[i * 3 + 1]! * dt);
      pos[i * 3 + 2] = pos[i * 3 + 2]! + vel[i * 3 + 2]! * dt;
      const fade = Math.max(0, life[i]! / Math.max(0.01, maxLife[i]!));
      const f2 = fade * fade;
      col[i * 3] = baseCol[i * 3]! * f2;
      col[i * 3 + 1] = baseCol[i * 3 + 1]! * f2;
      col[i * 3 + 2] = baseCol[i * 3 + 2]! * f2;
    }
    if (any) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  };

  return {
    points,
    burst,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Volumetric Light Cone Shader beneath streetlamps & shrine lanterns (Item 10):
 * Soft Fresnel-faded additive beam whose tint shifts smoothly during Domain Expansion.
 */
export function createVolumetricConeMaterial(colorHex: string, opacity = 0.16): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uBaseColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float verticalFade = smoothstep(0.0, 0.78, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float edgeFade = pow(abs(dot(vNormal, vViewDir)), 1.65);
        float a = verticalFade * edgeFade * uOpacity;
        gl_FragColor = vec4(uColor * 1.4, a);
      }
    `,
  });
}
