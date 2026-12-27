import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Custom Post-Processing Pass (Items 11 & 12):
 * 1) Depth-Based Velocity Motion Blur computed from hardware DepthTexture + prevViewProjMatrix.
 *    - Keeps fighters razor-sharp (reconstructs worldPos.z; excludes active fighter combat plane & upper bodies)
 *    - Stretches background skyline & receding wet floor during dashes, teleports, or heavy impacts
 *    - Constant visual strength independent of frame rate
 *    - Automatically disabled when user prefers reduced motion (`prefers-reduced-motion: reduce`)
 * 2) ACES Filmic Tone Mapping + Linear->SRGB encoding (prevents double tone mapping)
 */
const MotionBlurAcesShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uInvViewProj: { value: new THREE.Matrix4() },
    uPrevViewProj: { value: new THREE.Matrix4() },
    uBlurStrength: { value: 0.0 },
    uExposure: { value: 1.05 },
    uEnabled: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uInvViewProj;
    uniform mat4 uPrevViewProj;
    uniform float uBlurStrength;
    uniform float uExposure;
    uniform float uEnabled;
    varying vec2 vUv;

    // ACES Filmic Tone Mapping (Narkowicz approximation)
    vec3 acesFilm(vec3 x) {
      x *= uExposure;
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSrgb(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    }

    void main() {
      vec3 hdrColor = texture2D(tDiffuse, vUv).rgb;

      if (uEnabled > 0.5 && uBlurStrength > 0.001) {
        float rawDepth = texture2D(tDepth, vUv).x;
        // Reconstruct world-space position from depth buffer
        vec4 clipPos = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
        vec4 worldPos = uInvViewProj * clipPos;
        worldPos /= max(worldPos.w, 0.0001);

        // Keep fighters 100% razor-sharp! Fighters sit around world Z in [-1.1, 1.1] above floor Y > 0.14.
        float inFighterZ = 1.0 - smoothstep(1.05, 1.85, abs(worldPos.z));
        float aboveFloor = smoothstep(0.08, 0.24, worldPos.y);
        float fighterMask = inFighterZ * aboveFloor;
        float bgMask = 1.0 - fighterMask;

        if (bgMask > 0.02) {
          vec4 prevClip = uPrevViewProj * worldPos;
          vec2 prevUv = (prevClip.xy / max(prevClip.w, 0.0001)) * 0.5 + 0.5;
          vec2 vel = (vUv - prevUv) * uBlurStrength * bgMask;
          // Clamp max blur streak so fast camera jumps stay cinematic, never tearing
          float vLen = length(vel);
          if (vLen > 0.028) {
            vel = (vel / vLen) * 0.028;
          }
          if (vLen > 0.0006) {
            vec3 acc = hdrColor * 0.24;
            acc += texture2D(tDiffuse, clamp(vUv - vel * 0.35, 0.001, 0.999)).rgb * 0.22;
            acc += texture2D(tDiffuse, clamp(vUv - vel * 0.70, 0.001, 0.999)).rgb * 0.18;
            acc += texture2D(tDiffuse, clamp(vUv - vel * 1.05, 0.001, 0.999)).rgb * 0.12;
            acc += texture2D(tDiffuse, clamp(vUv + vel * 0.35, 0.001, 0.999)).rgb * 0.14;
            acc += texture2D(tDiffuse, clamp(vUv + vel * 0.70, 0.001, 0.999)).rgb * 0.10;
            hdrColor = acc;
          }
        }
      }

      vec3 mapped = acesFilm(max(hdrColor, vec3(0.0)));
      gl_FragColor = vec4(linearToSrgb(mapped), 1.0);
    }
  `,
};

export interface PostProcessPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  finalPass: ShaderPass;
  renderTarget: THREE.WebGLRenderTarget;
  render: (
    camera: THREE.PerspectiveCamera,
    actionBlur: number,
    bloomBoost: number,
    dt: number,
    exposure?: number,
  ) => void;
  setSize: (w: number, h: number) => void;
  dispose: () => void;
}

export function createPostProcessPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): PostProcessPipeline {
  const rtWidth = Math.max(2, Math.floor(width * renderer.getPixelRatio()));
  const rtHeight = Math.max(2, Math.floor(height * renderer.getPixelRatio()));

  const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight);
  depthTexture.type = THREE.UnsignedIntType;

  // Use HalfFloatType for true HDR pipeline where supported
  const useHalfFloat = renderer.capabilities.isWebGL2;
  const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    depthTexture,
    stencilBuffer: false,
  });

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Selective HDR Bloom: high threshold (1.02) so ONLY glowing neon/eyes/special energy bloom —
  // fighter silhouettes & faces stay crisp and readable!
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.floor(width * 0.5), Math.floor(height * 0.5)),
    0.42,
    0.46,
    1.02,
  );
  composer.addPass(bloomPass);

  const finalPass = new ShaderPass(MotionBlurAcesShader);
  finalPass.uniforms.tDepth.value = depthTexture;
  composer.addPass(finalPass);

  // Automatically disable motion blur for users with `prefers-reduced-motion: reduce`
  let reducedMotion = false;
  let mq: MediaQueryList | null = null;
  const onMqChange = () => {
    reducedMotion = Boolean(mq?.matches);
  };
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = mq.matches;
    mq.addEventListener?.('change', onMqChange);
  }

  const viewProj = new THREE.Matrix4();
  const invViewProj = new THREE.Matrix4();
  const prevViewProj = new THREE.Matrix4();
  let hasPrev = false;

  const render = (
    cam: THREE.PerspectiveCamera,
    actionBlur: number,
    bloomBoost: number,
    dt: number,
    exposure = 1.05,
  ) => {
    cam.updateMatrixWorld();
    viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    invViewProj.copy(viewProj).invert();
    if (!hasPrev) {
      prevViewProj.copy(viewProj);
      hasPrev = true;
    }

    // Constant visual motion blur strength regardless of FPS (`dt` normalized to 60fps reference)
    const dtNorm = Math.max(0.25, Math.min(3.5, (1 / 60) / Math.max(dt, 0.004)));
    finalPass.uniforms.uInvViewProj.value.copy(invViewProj);
    finalPass.uniforms.uPrevViewProj.value.copy(prevViewProj);
    finalPass.uniforms.uEnabled.value = reducedMotion ? 0.0 : 1.0;
    finalPass.uniforms.uBlurStrength.value = reducedMotion ? 0.0 : Math.min(2.4, (0.35 + actionBlur) * dtNorm);
    finalPass.uniforms.uExposure.value = exposure;

    bloomPass.strength = 0.36 + bloomBoost * 0.45;
    bloomPass.threshold = 1.02 - bloomBoost * 0.14;

    // Disable renderer native toneMapping inside composer so ACES runs exactly once in finalPass
    const prevTM = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    composer.render();
    renderer.toneMapping = prevTM;

    prevViewProj.copy(viewProj);
  };

  const setSize = (w: number, h: number) => {
    composer.setSize(w, h);
    bloomPass.resolution.set(Math.floor(w * 0.5), Math.floor(h * 0.5));
  };

  const dispose = () => {
    mq?.removeEventListener?.('change', onMqChange);
    depthTexture.dispose();
    renderTarget.dispose();
    bloomPass.dispose();
    composer.dispose();
  };

  return { composer, bloomPass, finalPass, renderTarget, render, setSize, dispose };
}
