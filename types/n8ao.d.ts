declare module "n8ao" {
  import type * as THREE from "three";
  import type { Pass } from "postprocessing";

  export type N8AODepthBufferType = 1 | 2 | 3;
  export type N8AORenderMode = 0 | 1 | 2 | 3 | 4;
  export type N8AODisplayMode = "Combined" | "AO" | "No AO" | "Split" | "Split AO";
  export type N8AOQualityMode =
    | "Performance"
    | "Low"
    | "Medium"
    | "High"
    | "Ultra"
    | "Neural-Performance"
    | "Neural-Low"
    | "Neural-Medium"
    | "Neural-High";

  export const DepthType: {
    readonly Default: 1;
    readonly Log: 2;
    readonly Reverse: 3;
  };

  export interface N8AOConfiguration {
    aoSamples: number;
    aoRadius: number;
    aoTones: number;
    denoiseSamples: number;
    denoiseRadius: number;
    distanceFalloff: number;
    intensity: number;
    denoiseIterations: number;
    renderMode: N8AORenderMode;
    biasOffset: number;
    biasMultiplier: number;
    color: THREE.Color;
    gammaCorrection: boolean;
    depthBufferType: N8AODepthBufferType;
    screenSpaceRadius: boolean;
    halfRes: boolean;
    depthAwareUpsampling: boolean;
    colorMultiply: boolean;
    transparencyAware: boolean;
    accumulate: boolean;
    neuralDenoise: boolean;
    depthMips: boolean;
  }

  export interface N8AOPassConfiguration extends N8AOConfiguration {
    autoRenderBeauty: boolean;
    stencil: boolean;
  }

  export class N8AOPostPass extends Pass {
    scene: THREE.Scene;
    camera: THREE.Camera;
    width: number;
    height: number;
    autosetGamma: boolean;
    depthTexture?: THREE.DepthTexture;
    configuration: N8AOConfiguration;
    lastTime: number;
    timeRollingAverage: number;

    constructor(
      scene: THREE.Scene,
      camera: THREE.Camera,
      width?: number,
      height?: number
    );

    setSize(width: number, height: number): void;
    setDepthTexture(depthTexture: THREE.DepthTexture): void;
    firstFrame(): void;
    enableDebugMode(): void;
    disableDebugMode(): void;
    setDisplayMode(mode: N8AODisplayMode): void;
    setQualityMode(mode: N8AOQualityMode): void;
    render(
      renderer: THREE.WebGLRenderer,
      inputBuffer: THREE.WebGLRenderTarget,
      outputBuffer: THREE.WebGLRenderTarget
    ): void;
  }

  export class N8AOPass extends Pass {
    scene: THREE.Scene;
    camera: THREE.Camera;
    width: number;
    height: number;
    configuration: N8AOPassConfiguration;

    constructor(
      scene: THREE.Scene,
      camera: THREE.Camera,
      width?: number,
      height?: number
    );

    setSize(width: number, height: number): void;
    firstFrame(): void;
    enableDebugMode(): void;
    disableDebugMode(): void;
    setDisplayMode(mode: N8AODisplayMode): void;
    setQualityMode(mode: N8AOQualityMode): void;
  }
}
