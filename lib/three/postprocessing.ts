import * as THREE from "three";
import {
  BlendFunction,
  BloomEffect,
  ChromaticAberrationEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";

const LINEAR_EXPOSURE_FRAG = /* glsl */ `
  uniform float uExposureGain;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    outputColor = vec4(max(inputColor.rgb * uExposureGain, vec3(0.0)), inputColor.a);
  }
`;

/**
 * Non-convolution linear HDR exposure adaptation effect executed immediately
 * before AgX tone mapping inside opticsPass.
 */
class LinearExposureEffect extends Effect {
  constructor(initialGain = 1.0) {
    super("LinearExposureEffect", LINEAR_EXPOSURE_FRAG, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ["uExposureGain", new THREE.Uniform(initialGain)],
      ]),
    });
  }
}

const FILMIC_HALATION_GRADE_FRAG = /* glsl */ `
  uniform float uHalationStrength;
  uniform float uHalationRadius;
  uniform float uContrast;
  uniform float uMotionOptics;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    // 0. Velocity-coupled anamorphic barrel breathing around screen center
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    vec2 lensUv = clamp(0.5 + centered * (1.0 - 0.032 * uMotionOptics * r2), vec2(0.001), vec2(0.999));
    vec3 col = uMotionOptics > 0.001 ? texture2D(inputBuffer, lensUv).rgb : inputColor.rgb;

    // 1. 35mm Film Halation & subtle peripheral velocity rack-defocus
    vec2 stepPx = texelSize * uHalationRadius;
    vec3 halSum = vec3(0.0);
    vec3 ringSum = vec3(0.0);
    const vec2 kOffsets[8] = vec2[8](
      vec2( 1.0,  0.0),
      vec2(-1.0,  0.0),
      vec2( 0.0,  1.0),
      vec2( 0.0, -1.0),
      vec2( 0.7071,  0.7071),
      vec2(-0.7071,  0.7071),
      vec2( 0.7071, -0.7071),
      vec2(-0.7071, -0.7071)
    );
    for (int i = 0; i < 8; i++) {
      vec3 s = texture2D(inputBuffer, clamp(lensUv + kOffsets[i] * stepPx, vec2(0.001), vec2(0.999))).rgb;
      float sLum = dot(s, vec3(0.2126, 0.7152, 0.0722));
      float bright = smoothstep(0.76, 1.08, sLum);
      halSum += s * bright;
      ringSum += s;
    }
    halSum *= 0.125;
    ringSum *= 0.125;

    // Keep center tack-sharp (r2 < 0.06); soften periphery smoothly during high-speed scroll / fly-tos
    if (uMotionOptics > 0.01) {
      float edgeMask = smoothstep(0.06, 0.42, r2) * uMotionOptics * 0.42;
      col = mix(col, ringSum, edgeMask);
    }

    // Authentic amber-crimson red-layer halation bleed
    col += halSum * vec3(1.0, 0.36, 0.14) * uHalationStrength;

    // 2. Editorial Split-Tone Architectural Grade (cool obsidian toe, warm tungsten-brass highlights)
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowW = 1.0 - smoothstep(0.0, 0.42, lum);
    float highlightW = smoothstep(0.55, 1.0, lum);

    vec3 shadowTint = vec3(0.94, 0.97, 1.05);   // #080d17 cool slate toe
    vec3 highlightTint = vec3(1.03, 1.00, 0.94); // warm tungsten-brass roll-off
    col *= mix(vec3(1.0), shadowTint, shadowW * 0.45);
    col *= mix(vec3(1.0), highlightTint, highlightW * 0.35);

    // Gentle Filmic S-curve micro-contrast centered around mid-grey
    vec3 curved = mix(col, col * col * (3.0 - 2.0 * col), clamp(uContrast - 1.0, 0.0, 0.25) * 3.0);
    col = max(curved, vec3(0.0));

    // Slight highlight desaturation for natural cinema shoulder roll-off
    float gradedLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(gradedLum), highlightW * 0.14);

    // Luminance-weighted 35mm midtone organic density micro-grain (protects pure blacks & bright speculars)
    float midWeight = smoothstep(0.02, 0.22, gradedLum) * (1.0 - smoothstep(0.58, 0.96, gradedLum));
    float grainHash = fract(sin(dot(uv * vec2(1298.98, 782.33), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    col = max(col + grainHash * 0.014 * midWeight, vec3(0.0));

    outputColor = vec4(col, inputColor.a);
  }
`;

class FilmicHalationGradeEffect extends Effect {
  constructor(options?: {
    halationStrength?: number;
    halationRadius?: number;
    contrast?: number;
    motionOptics?: number;
  }) {
    super("FilmicHalationGradeEffect", FILMIC_HALATION_GRADE_FRAG, {
      attributes: EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform<number>>([
        ["uHalationStrength", new THREE.Uniform(options?.halationStrength ?? 0.16)],
        ["uHalationRadius", new THREE.Uniform(options?.halationRadius ?? 3.2)],
        ["uContrast", new THREE.Uniform(options?.contrast ?? 1.04)],
        ["uMotionOptics", new THREE.Uniform(options?.motionOptics ?? 0.0)],
      ]),
    });
  }
}

export interface CinemaPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  isMobile: boolean;
  mode: "timelapse" | "studio";
}

export interface CinemaPipeline {
  setSize: (w: number, h: number) => void;
  setBloomIntensity: (v: number) => void;
  setChromaticOffset?: (x: number, y?: number) => void;
  setNoiseOpacity?: (v: number) => void;
  setExposureGain?: (gain: number) => void;
  setMotionOptics?: (amount: number) => void;
  render: (dt?: number) => void;
  dispose: () => void;
  usesComposer: boolean;
}

interface DisposableLike {
  dispose: () => void;
}

interface FullScreenTriangleLike {
  material?: DisposableLike;
}

interface N8AODisposableInternals {
  depthDownsampleTarget?: DisposableLike | null;
  copyQuad?: FullScreenTriangleLike;
  accumulationQuad?: FullScreenTriangleLike;
  effectShaderQuad?: FullScreenTriangleLike;
  poissonBlurQuad?: FullScreenTriangleLike;
  effectCompositerQuad?: FullScreenTriangleLike;
  depthDownsampleQuad?: FullScreenTriangleLike | null;
  depthCopyPass?: FullScreenTriangleLike | null;
  depthMipAtlas?: {
    releaseTarget?: () => void;
    quad?: FullScreenTriangleLike;
  };
}

/**
 * Release nested GPU resources inside N8AOPostPass that Pass.prototype.dispose()
 * does not traverse. Disposes quad materials (never FullScreenTriangle.dispose())
 * so the module-level shared triangle geometry stays valid for other active passes.
 */
function disposeN8AONestedResources(pass: N8AOPostPass): void {
  const internals = pass as unknown as N8AODisposableInternals;
  internals.depthDownsampleTarget?.dispose();
  internals.copyQuad?.material?.dispose();
  internals.accumulationQuad?.material?.dispose();
  internals.effectShaderQuad?.material?.dispose();
  internals.poissonBlurQuad?.material?.dispose();
  internals.effectCompositerQuad?.material?.dispose();
  internals.depthDownsampleQuad?.material?.dispose();
  internals.depthCopyPass?.material?.dispose();
  internals.depthMipAtlas?.releaseTarget?.();
  internals.depthMipAtlas?.quad?.material?.dispose();
}

function sanitizeDimension(value: number): number {
  return Math.max(1, Math.floor(Number.isFinite(value) ? value : 1));
}

function createDirectFallback(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): CinemaPipeline {
  return {
    usesComposer: false,
    setSize: (w: number, h: number) => {
      renderer.setSize(sanitizeDimension(w), sanitizeDimension(h), false);
    },
    setBloomIntensity: () => {
      // No-op without composer.
    },
    setChromaticOffset: () => {
      // No-op without composer.
    },
    setNoiseOpacity: () => {
      // No-op without composer.
    },
    setExposureGain: () => {
      // No-op without composer.
    },
    setMotionOptics: () => {
      // No-op without composer.
    },
    render: () => {
      renderer.render(scene, camera);
    },
    dispose: () => {
      // Nothing allocated for direct fallback.
    },
  };
}

export function createCinemaPipeline(
  opts: CinemaPipelineOptions
): CinemaPipeline {
  const { renderer, scene, camera, isMobile, mode } = opts;
  const safeWidth = sanitizeDimension(opts.width);
  const safeHeight = sanitizeDimension(opts.height);

  if (!renderer.capabilities.isWebGL2) {
    return createDirectFallback(renderer, scene, camera);
  }

  const previousToneMapping = renderer.toneMapping;
  let composer: EffectComposer | null = null;
  let renderPass: RenderPass | null = null;
  let n8aoPass: N8AOPostPass | null = null;
  let effectPass: EffectPass | null = null;
  let opticsPass: EffectPass | null = null;
  let gradePass: EffectPass | null = null;
  let bloomEffect: BloomEffect | null = null;
  let smaaEffect: SMAAEffect | null = null;
  let chromaticAberrationEffect: ChromaticAberrationEffect | null = null;
  let linearExposureEffect: LinearExposureEffect | null = null;
  let toneMappingEffect: ToneMappingEffect | null = null;
  let filmicGradeEffect: FilmicHalationGradeEffect | null = null;
  let noiseEffect: NoiseEffect | null = null;
  let vignetteEffect: VignetteEffect | null = null;

  const addedPasses = new Set<object>();
  const createdEffects: DisposableLike[] = [];
  const effectsOwnedByPass = new Set<DisposableLike>();

  const trackEffect = <T extends DisposableLike>(effect: T): T => {
    createdEffects.push(effect);
    return effect;
  };

  const disposeResources = () => {
    if (n8aoPass) {
      disposeN8AONestedResources(n8aoPass);
      if (!addedPasses.has(n8aoPass)) {
        n8aoPass.dispose();
      }
    }
    if (gradePass && !addedPasses.has(gradePass)) {
      gradePass.dispose();
    }
    if (opticsPass && !addedPasses.has(opticsPass)) {
      opticsPass.dispose();
    }
    if (effectPass && !addedPasses.has(effectPass)) {
      effectPass.dispose();
    }
    for (const effect of createdEffects) {
      if (!effectsOwnedByPass.has(effect)) {
        effect.dispose();
      }
    }
    if (renderPass && !addedPasses.has(renderPass)) {
      renderPass.dispose();
    }
    composer?.dispose();

    addedPasses.clear();
    createdEffects.length = 0;
    effectsOwnedByPass.clear();
    gradePass = null;
    opticsPass = null;
    effectPass = null;
    bloomEffect = null;
    smaaEffect = null;
    chromaticAberrationEffect = null;
    linearExposureEffect = null;
    toneMappingEffect = null;
    filmicGradeEffect = null;
    noiseEffect = null;
    vignetteEffect = null;
    n8aoPass = null;
    renderPass = null;
    composer = null;
  };

  try {
    composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
    composer.setSize(safeWidth, safeHeight, false);
    const drawingSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    const drawW = sanitizeDimension(drawingSize.width);
    const drawH = sanitizeDimension(drawingSize.height);

    // Disable renderer tone mapping so ToneMappingEffect runs AgX exactly once.
    renderer.toneMapping = THREE.NoToneMapping;

    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    addedPasses.add(renderPass);

    n8aoPass = new N8AOPostPass(scene, camera, drawW, drawH);
    if (mode === "studio") {
      n8aoPass.configuration.aoRadius = 0.72;
      n8aoPass.configuration.distanceFalloff = 1.35;
      n8aoPass.configuration.intensity = 2.65;
      n8aoPass.configuration.halfRes = isMobile;
      n8aoPass.configuration.aoSamples = isMobile ? 8 : 16;
      n8aoPass.configuration.denoiseSamples = isMobile ? 4 : 8;
      // Deep obsidian-basalt AO matching the dark architectural studio
      n8aoPass.configuration.color = new THREE.Color("#07090e");
    } else {
      // Refined architectural contact shadows & slab-edge crease occlusion
      n8aoPass.configuration.aoRadius = 2.65;
      n8aoPass.configuration.distanceFalloff = 1.38;
      n8aoPass.configuration.intensity = 2.28;
      n8aoPass.configuration.halfRes = true;
      n8aoPass.configuration.aoSamples = isMobile ? 8 : 14;
      n8aoPass.configuration.denoiseSamples = isMobile ? 4 : 6;
      // Cool twilight architectural shadow tint so creases stay grounded, never muddy
      n8aoPass.configuration.color = new THREE.Color("#070c17");
    }
    composer.addPass(n8aoPass);
    addedPasses.add(n8aoPass);

    if (mode === "studio") {
      bloomEffect = trackEffect(
        new BloomEffect({
          mipmapBlur: true,
          luminanceThreshold: 1.05,
          luminanceSmoothing: 0.24,
          intensity: 0.26,
          radius: 0.52,
        })
      );
      smaaEffect = trackEffect(
        new SMAAEffect({
          preset: isMobile ? SMAAPreset.MEDIUM : SMAAPreset.ULTRA,
        })
      );
      toneMappingEffect = trackEffect(
        new ToneMappingEffect({
          mode: ToneMappingMode.AGX,
        })
      );
      noiseEffect = trackEffect(
        new NoiseEffect({
          blendFunction: BlendFunction.SOFT_LIGHT,
          premultiply: false,
        })
      );
      noiseEffect.blendMode.setOpacity(isMobile ? 0.018 : 0.024);
      vignetteEffect = trackEffect(
        new VignetteEffect({
          offset: 0.36,
          darkness: 0.28,
        })
      );

      effectPass = new EffectPass(
        camera,
        bloomEffect,
        smaaEffect,
        toneMappingEffect,
        noiseEffect,
        vignetteEffect
      );
      effectsOwnedByPass.add(bloomEffect);
      effectsOwnedByPass.add(smaaEffect);
      effectsOwnedByPass.add(toneMappingEffect);
      effectsOwnedByPass.add(noiseEffect);
      effectsOwnedByPass.add(vignetteEffect);
      composer.addPass(effectPass);
      addedPasses.add(effectPass);
    } else {
      // Pass A (Linear HDR): Selective HDR practical bloom + SMAA (single CONVOLUTION effect)
      bloomEffect = trackEffect(
        new BloomEffect({
          mipmapBlur: true,
          luminanceThreshold: 1.04,
          luminanceSmoothing: 0.22,
          intensity: 0.42,
          radius: 0.62,
        })
      );
      smaaEffect = trackEffect(
        new SMAAEffect({
          preset: isMobile ? SMAAPreset.LOW : SMAAPreset.HIGH,
        })
      );
      effectPass = new EffectPass(camera, bloomEffect, smaaEffect);
      effectsOwnedByPass.add(bloomEffect);
      effectsOwnedByPass.add(smaaEffect);
      composer.addPass(effectPass);
      addedPasses.add(effectPass);

      // Pass B (Filmic Camera Optics): Radial lens dispersion (single CONVOLUTION effect)
      // -> Linear HDR exposure adaptation (non-convolution) -> Blender 4 AgX tone mapping
      const caAmount = isMobile ? 0.00038 : 0.00055;
      chromaticAberrationEffect = trackEffect(
        new ChromaticAberrationEffect({
          offset: new THREE.Vector2(caAmount, caAmount),
          radialModulation: true,
          modulationOffset: 0.22,
        })
      );
      linearExposureEffect = trackEffect(new LinearExposureEffect(1.0));
      toneMappingEffect = trackEffect(
        new ToneMappingEffect({
          mode: ToneMappingMode.AGX,
        })
      );
      opticsPass = new EffectPass(
        camera,
        chromaticAberrationEffect,
        linearExposureEffect,
        toneMappingEffect
      );
      effectsOwnedByPass.add(chromaticAberrationEffect);
      effectsOwnedByPass.add(linearExposureEffect);
      effectsOwnedByPass.add(toneMappingEffect);
      composer.addPass(opticsPass);
      addedPasses.add(opticsPass);

      // Pass C (35mm Film Halation & Split-Tone Grade): single CONVOLUTION effect
      // -> ultra-fine soft-light film grain -> restrained vignette
      filmicGradeEffect = trackEffect(
        new FilmicHalationGradeEffect({
          halationStrength: isMobile ? 0.1 : 0.16,
          halationRadius: isMobile ? 2.4 : 3.2,
          contrast: 1.04,
        })
      );
      noiseEffect = trackEffect(
        new NoiseEffect({
          blendFunction: BlendFunction.SOFT_LIGHT,
          premultiply: false,
        })
      );
      noiseEffect.blendMode.setOpacity(isMobile ? 0.024 : 0.032);
      vignetteEffect = trackEffect(
        new VignetteEffect({
          offset: 0.36,
          darkness: 0.34,
        })
      );

      gradePass = new EffectPass(
        camera,
        filmicGradeEffect,
        noiseEffect,
        vignetteEffect
      );
      effectsOwnedByPass.add(filmicGradeEffect);
      effectsOwnedByPass.add(noiseEffect);
      effectsOwnedByPass.add(vignetteEffect);
      composer.addPass(gradePass);
      addedPasses.add(gradePass);
    }

    // Sync every pass (including N8AO) to exact drawingBufferSize.
    composer.setSize(safeWidth, safeHeight, false);

    let disposed = false;

    return {
      usesComposer: true,
      setSize: (w: number, h: number) => {
        if (disposed || !composer) return;
        const nextWidth = sanitizeDimension(w);
        const nextHeight = sanitizeDimension(h);
        composer.setSize(nextWidth, nextHeight, false);
      },
      setBloomIntensity: (v: number) => {
        if (disposed || !bloomEffect) return;
        bloomEffect.intensity = v;
      },
      setChromaticOffset: (x: number, y: number = x) => {
        if (disposed || !chromaticAberrationEffect) return;
        chromaticAberrationEffect.offset.set(x, y);
      },
      setNoiseOpacity: (v: number) => {
        if (disposed || !noiseEffect) return;
        noiseEffect.blendMode.setOpacity(Math.max(0, Math.min(1, v)));
      },
      setExposureGain: (gain: number) => {
        if (disposed || !linearExposureEffect) return;
        const u = linearExposureEffect.uniforms.get("uExposureGain");
        if (u) u.value = Math.max(0.15, Math.min(2.5, gain));
      },
      setMotionOptics: (amount: number) => {
        if (disposed || !filmicGradeEffect) return;
        const u = filmicGradeEffect.uniforms.get("uMotionOptics");
        if (u) u.value = Math.max(0, Math.min(1, amount));
      },
      render: (dt?: number) => {
        if (disposed || !composer) return;
        composer.render(dt);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        disposeResources();
        renderer.toneMapping = previousToneMapping;
      },
    };
  } catch {
    disposeResources();
    renderer.toneMapping = previousToneMapping;
    return createDirectFallback(renderer, scene, camera);
  }
}
