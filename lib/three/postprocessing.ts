import * as THREE from "three";
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from "postprocessing";
import { N8AOPostPass } from "n8ao";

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
  let bloomEffect: BloomEffect | null = null;
  let smaaEffect: SMAAEffect | null = null;
  let toneMappingEffect: ToneMappingEffect | null = null;
  let vignetteEffect: VignetteEffect | null = null;

  const addedPasses = new Set<object>();

  const disposeResources = () => {
    if (n8aoPass) {
      disposeN8AONestedResources(n8aoPass);
      if (!addedPasses.has(n8aoPass)) {
        n8aoPass.dispose();
      }
    }
    if (effectPass) {
      if (!addedPasses.has(effectPass)) {
        effectPass.dispose();
      }
    } else {
      bloomEffect?.dispose();
      smaaEffect?.dispose();
      toneMappingEffect?.dispose();
      vignetteEffect?.dispose();
    }
    if (renderPass && !addedPasses.has(renderPass)) {
      renderPass.dispose();
    }
    composer?.dispose();

    addedPasses.clear();
    effectPass = null;
    bloomEffect = null;
    smaaEffect = null;
    toneMappingEffect = null;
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
      n8aoPass.configuration.aoRadius = 2.4;
      n8aoPass.configuration.distanceFalloff = 1.45;
      n8aoPass.configuration.intensity = 2.15;
      n8aoPass.configuration.halfRes = true;
      n8aoPass.configuration.aoSamples = isMobile ? 8 : 12;
      n8aoPass.configuration.denoiseSamples = 4;
      n8aoPass.configuration.color = new THREE.Color("#090d16");
    }
    composer.addPass(n8aoPass);
    addedPasses.add(n8aoPass);

    if (mode === "studio") {
      bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 1.05,
        luminanceSmoothing: 0.24,
        intensity: 0.26,
        radius: 0.52,
      });
      smaaEffect = new SMAAEffect({
        preset: isMobile ? SMAAPreset.MEDIUM : SMAAPreset.ULTRA,
      });
      toneMappingEffect = new ToneMappingEffect({
        mode: ToneMappingMode.AGX,
      });
      vignetteEffect = new VignetteEffect({
        offset: 0.36,
        darkness: 0.28,
      });
    } else {
      bloomEffect = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.94,
        luminanceSmoothing: 0.28,
        intensity: 0.52,
        radius: 0.65,
      });
      smaaEffect = new SMAAEffect({
        preset: isMobile ? SMAAPreset.LOW : SMAAPreset.HIGH,
      });
      toneMappingEffect = new ToneMappingEffect({
        mode: ToneMappingMode.AGX,
      });
      vignetteEffect = new VignetteEffect({
        offset: 0.34,
        darkness: 0.38,
      });
    }

    effectPass = new EffectPass(
      camera,
      bloomEffect,
      smaaEffect,
      toneMappingEffect,
      vignetteEffect
    );
    composer.addPass(effectPass);
    addedPasses.add(effectPass);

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
