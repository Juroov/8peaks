import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { disposeObject3D } from "@/lib/three/dispose";
import {
  applyArchitecturalWeathering,
  createArchitecturalEnvMap,
  createBrushedSteelTextures,
  createConcreteTextures,
  createContactShadowTexture,
  createPavementTextures,
  createSoilGravelTextures,
} from "@/lib/three/materials";
import {
  createCinemaPipeline,
  type CinemaPipeline,
} from "@/lib/three/postprocessing";
import { loadOptionalGlb } from "@/lib/three/glbLoader";

export type TierId =
  | "tier_01"
  | "tier_02"
  | "tier_03"
  | "tier_04"
  | "tier_05";

export interface ExplodedBuildingSceneOptions {
  canvas: HTMLCanvasElement;
  initialExplosion?: number;
  initialSelectedTier?: TierId;
  reducedMotion?: boolean;
  onSelectTier?: (tierId: TierId) => void;
  onHoverTier?: (tierId: TierId | null) => void;
  onContextLost?: () => void;
}

interface TierEdgeRecord {
  material: THREE.LineBasicMaterial;
  baseOpacity: number;
  baseColor: THREE.Color;
}

interface TierHighlightFrame {
  group: THREE.Group;
  material: THREE.LineBasicMaterial;
}

interface TierEntry {
  id: TierId;
  group: THREE.Group;
  assembledY: number;
  explodedOffset: number;
  edges: TierEdgeRecord[];
  frame: TierHighlightFrame;
  glassMaterials: THREE.MeshPhysicalMaterial[];
  aoMaterial?: THREE.MeshBasicMaterial;
}

const TIER_ORDER: readonly TierId[] = [
  "tier_01",
  "tier_02",
  "tier_03",
  "tier_04",
  "tier_05",
];

// Bottom-up flush stack when explosion=0; exact 0.80-unit gap between every tier when explosion=1
const TIER_CONFIG: Record<
  TierId,
  {
    assembledY: number;
    explodedOffset: number;
    halfWidth: number;
    yMin: number;
    yMax: number;
  }
> = {
  tier_01: { assembledY: -1.75, explodedOffset: -1.15, halfWidth: 1.76, yMin: -0.52, yMax: 0.48 },
  tier_02: { assembledY: -1.49, explodedOffset: -0.35, halfWidth: 1.66, yMin: -0.04, yMax: 0.68 },
  tier_03: { assembledY: -0.87, explodedOffset: 0.45, halfWidth: 1.62, yMin: -0.04, yMax: 0.9 },
  tier_04: { assembledY: -0.03, explodedOffset: 1.25, halfWidth: 1.64, yMin: -0.04, yMax: 1.12 },
  tier_05: { assembledY: 1.03, explodedOffset: 2.05, halfWidth: 1.62, yMin: -0.04, yMax: 1.18 },
};

const BG_COLOR = 0xece9e2;
const EDGE_INK = 0x1e232b;
const SAFETY_ORANGE = 0xff6b2b;
const DEFAULT_YAW = -0.66;
const SHADOW_Y = -3.72;

// Initialize RectAreaLight LTC lookup tables once per module
let rectAreaLightsInitialized = false;
function ensureRectAreaLightsInit(): void {
  if (rectAreaLightsInitialized) return;
  RectAreaLightUniformsLib.init();
  rectAreaLightsInitialized = true;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function roundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.022,
  segments = 2,
): RoundedBoxGeometry {
  const safeRadius = Math.min(radius, Math.min(w, h, d) * 0.35);
  return new RoundedBoxGeometry(w, h, d, segments, safeRadius);
}

function resolveTierId(obj: THREE.Object3D | null): TierId | null {
  let cursor: THREE.Object3D | null = obj;
  while (cursor) {
    const id = cursor.userData?.tierId;
    if (
      id === "tier_01" ||
      id === "tier_02" ||
      id === "tier_03" ||
      id === "tier_04" ||
      id === "tier_05"
    ) {
      return id;
    }
    cursor = cursor.parent;
  }
  return null;
}

/** Procedural crisp monocrystalline Solar PV module albedo + matching micro-relief bump map */
function createSolarPanelTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 256;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const ctx = albedoCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext("2d");

  if (ctx && bCtx) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#0e203a");
    grad.addColorStop(0.48, "#163056");
    grad.addColorStop(1, "#0a172b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    bCtx.fillStyle = "#c8c8c8";
    bCtx.fillRect(0, 0, width, height);

    // Anodized silver outer perimeter frame
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    bCtx.strokeStyle = "#f4f4f4";
    bCtx.lineWidth = 10;
    bCtx.strokeRect(5, 5, width - 10, height - 10);

    // Inner cell grid (10 × 6 solar cells)
    const cols = 10;
    const rows = 6;
    const pad = 12;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;
    const cellW = innerW / cols;
    const cellH = innerH / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = ((r * 7 + c * 13) % 5) * 0.018;
        ctx.fillStyle = `rgba(255, 255, 255, ${shade})`;
        ctx.fillRect(pad + c * cellW + 1, pad + r * cellH + 1, cellW - 2, cellH - 2);
      }
    }

    ctx.strokeStyle = "rgba(196, 214, 232, 0.72)";
    ctx.lineWidth = 1.6;
    bCtx.strokeStyle = "#484848";
    bCtx.lineWidth = 2.0;

    for (let c = 1; c < cols; c++) {
      const x = pad + c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, height - pad);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(x, pad);
      bCtx.lineTo(x, height - pad);
      bCtx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      const y = pad + r * cellH;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(width - pad, y);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(pad, y);
      bCtx.lineTo(width - pad, y);
      bCtx.stroke();
    }

    ctx.strokeStyle = "rgba(182, 206, 230, 0.28)";
    ctx.lineWidth = 0.85;
    bCtx.strokeStyle = "#d8d8d8";
    bCtx.lineWidth = 0.9;
    for (let r = 0; r < rows; r++) {
      for (const frac of [0.25, 0.5, 0.75]) {
        const y = pad + r * cellH + cellH * frac;
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(width - pad, y);
        ctx.stroke();

        bCtx.beginPath();
        bCtx.moveTo(pad, y);
        bCtx.lineTo(width - pad, y);
        bCtx.stroke();
      }
    }
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/** Seamless GLSL photographic architectural studio cyclorama dome with micro-dithering */
function createStudioCycloramaDome(): {
  mesh: THREE.Mesh;
  resolutionUniform: { value: THREE.Vector2 };
} {
  const resolutionUniform = { value: new THREE.Vector2(1024, 620) };
  const geo = new THREE.SphereGeometry(48, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(0xf7f5f0) },
      uHorizonColor: { value: new THREE.Color(0xeae6de) },
      uSweepColor: { value: new THREE.Color(0xdfd9ce) },
      uVignetteColor: { value: new THREE.Color(0xd7d0c4) },
      uResolution: resolutionUniform,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSweepColor;
      uniform vec3 uVignetteColor;
      uniform vec2 uResolution;
      varying vec3 vWorldDir;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = dir.y;

        float upMix = smoothstep(-0.08, 0.72, y);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(upMix, 0.85));

        float downMix = smoothstep(0.02, -0.58, y);
        col = mix(col, uSweepColor, downMix * 0.72);

        // Soft studio gallery key glow calibrated for AgX rolloff
        vec3 keyDir = normalize(vec3(0.45, 0.72, 0.52));
        float keyGlow = pow(max(dot(dir, keyDir), 0.0), 4.0);
        col += vec3(0.14, 0.135, 0.125) * keyGlow;

        // Centered radial corner vignette synced to drawing buffer pixels
        vec2 ndc = (gl_FragCoord.xy / max(vec2(1.0), uResolution)) - 0.5;
        float vig = smoothstep(0.32, 0.96, length(ndc * vec2(1.25, 1.35)));
        col = mix(col, uVignetteColor, vig * 0.2);

        // Fine micro-dithering to eliminate 8-bit gradient banding
        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col += vec3(dither);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "studio_cyclorama_dome";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, resolutionUniform };
}

export class ExplodedBuildingScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: CinemaPipeline;
  private readonly turntable: THREE.Group;
  private readonly envMap: THREE.Texture;

  // Shared PBR texture packs
  private readonly concreteTextures: ReturnType<typeof createConcreteTextures>;
  private readonly pavementTextures: ReturnType<typeof createPavementTextures>;
  private readonly soilTextures: ReturnType<typeof createSoilGravelTextures>;
  private readonly steelTextures: ReturnType<typeof createBrushedSteelTextures>;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly solarPanelTextures: ReturnType<typeof createSolarPanelTextures>;

  private readonly tiers = new Map<TierId, TierEntry>();
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly guideLinesMat: THREE.LineBasicMaterial;
  private readonly groundAoMesh: THREE.Mesh;
  private readonly groundAoMat: THREE.MeshBasicMaterial;
  private readonly domeResolutionUniform: { value: THREE.Vector2 };
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-10, -10);

  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;

  private readonly onSelectTier?: (tierId: TierId) => void;
  private readonly onHoverTier?: (tierId: TierId | null) => void;
  private readonly onContextLost?: () => void;

  private reducedMotion: boolean;
  private targetExplosion: number;
  private currentExplosion: number;
  private targetYaw = DEFAULT_YAW;
  private currentYaw = DEFAULT_YAW;
  private targetCameraY = 0.52;
  private currentCameraY = 0.52;
  private selectedTier: TierId;
  private hoveredTier: TierId | null = null;

  private baseDistance = 10.6;
  private isMobile = false;

  private isVisible = true;
  private isPageVisible = true;
  private isDisposed = false;
  private rafId: number | null = null;
  private lastTime = 0;

  // Pointer drag tracking
  private activePointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragLastX = 0;
  private dragDistance = 0;
  private isDragging = false;

  // Bound event listeners
  private readonly handleVisibilityChange: () => void;
  private readonly handlePointerDown: (e: PointerEvent) => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handlePointerUp: (e: PointerEvent) => void;
  private readonly handlePointerLeave: () => void;
  private readonly handleContextLost: (e: Event) => void;

  // Shared materials for procedural build
  private readonly matConcreteLight: THREE.MeshStandardMaterial;
  private readonly matConcreteMid: THREE.MeshStandardMaterial;
  private readonly matConcreteDark: THREE.MeshStandardMaterial;
  private readonly matPavement: THREE.MeshStandardMaterial;
  private readonly matPlaster: THREE.MeshStandardMaterial;
  private readonly matChb: THREE.MeshStandardMaterial;
  private readonly matGrout: THREE.MeshStandardMaterial;
  private readonly matSteel: THREE.MeshStandardMaterial;
  private readonly matGalvanized: THREE.MeshStandardMaterial;
  private readonly matAluminum: THREE.MeshStandardMaterial;
  private readonly matHdpeBlack: THREE.MeshStandardMaterial;
  private readonly matSafety: THREE.MeshStandardMaterial;
  private readonly matCopper: THREE.MeshStandardMaterial;
  private readonly matPvPanel: THREE.MeshPhysicalMaterial;
  private readonly matPvBack: THREE.MeshStandardMaterial;
  private readonly matSoil: THREE.MeshStandardMaterial;
  private readonly matSandBed: THREE.MeshStandardMaterial;
  private readonly matEnclosure: THREE.MeshStandardMaterial;

  constructor(options: ExplodedBuildingSceneOptions) {
    this.canvas = options.canvas;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.targetExplosion = clamp(options.initialExplosion ?? 0.65, 0, 1);
    this.currentExplosion = this.targetExplosion;
    this.selectedTier = options.initialSelectedTier ?? "tier_05";
    this.onSelectTier = options.onSelectTier;
    this.onHoverTier = options.onHoverTier;
    this.onContextLost = options.onContextLost;

    // Renderer (canonical PCFShadowMap; postprocessing.ts disables toneMapping when AgX runs)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false, // SMAA Ultra handles crisp edge AA inside composer
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Measure initial canvas size before pipeline creation
    const host = this.canvas.parentElement ?? this.canvas;
    const initWidth = Math.max(1, host.clientWidth);
    const initHeight = Math.max(1, host.clientHeight);
    this.isMobile = initWidth < 768;

    // Scene + cyclorama studio dome backdrop + subtle depth fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG_COLOR);
    this.scene.fog = new THREE.Fog(BG_COLOR, 24, 48);
    const cyclorama = createStudioCycloramaDome();
    this.domeResolutionUniform = cyclorama.resolutionUniform;
    this.scene.add(cyclorama.mesh);

    // HDR GLSL PMREM Studio Environment Map (boosted softbox luminance peaks for AgX + Bloom)
    this.envMap = createArchitecturalEnvMap(this.renderer, "studio");
    this.scene.environment = this.envMap;

    // Camera (architectural telephoto focal length)
    this.camera = new THREE.PerspectiveCamera(32, initWidth / initHeight, 0.2, 85);

    // Procedural PBR texture suites
    this.concreteTextures = createConcreteTextures();
    for (const tex of [
      this.concreteTextures.map,
      this.concreteTextures.bumpMap,
      this.concreteTextures.normalMap,
      this.concreteTextures.roughnessMap,
    ]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1.5, 1.5);
    }

    this.pavementTextures = createPavementTextures();
    for (const tex of [
      this.pavementTextures.map,
      this.pavementTextures.normalMap,
      this.pavementTextures.roughnessMap,
    ]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1.8, 1.8);
    }

    this.soilTextures = createSoilGravelTextures();
    for (const tex of [
      this.soilTextures.map,
      this.soilTextures.normalMap,
      this.soilTextures.roughnessMap,
    ]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2.0, 2.0);
    }

    this.steelTextures = createBrushedSteelTextures();
    for (const tex of [
      this.steelTextures.normalMap,
      this.steelTextures.roughnessMap,
    ]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2.0, 2.0);
    }

    this.contactShadowTex = createContactShadowTexture();
    this.solarPanelTextures = createSolarPanelTextures();

    // Shared photographic PBR material palette
    this.matConcreteLight = new THREE.MeshStandardMaterial({
      color: 0xe3dfd6,
      map: this.concreteTextures.map,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.8,
    });
    this.matConcreteMid = new THREE.MeshStandardMaterial({
      color: 0xc6c0b5,
      map: this.concreteTextures.map,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.75,
    });
    this.matConcreteDark = new THREE.MeshStandardMaterial({
      color: 0x99948b,
      map: this.concreteTextures.map,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.93,
      metalness: 0.03,
      envMapIntensity: 0.7,
    });
    this.matPavement = new THREE.MeshStandardMaterial({
      color: 0xe0ddd5,
      map: this.pavementTextures.map,
      normalMap: this.pavementTextures.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.pavementTextures.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.85,
    });
    this.matPlaster = new THREE.MeshStandardMaterial({
      color: 0xedeae3,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.86,
      metalness: 0.01,
      envMapIntensity: 0.78,
    });
    this.matChb = new THREE.MeshStandardMaterial({
      color: 0xaba79f,
      map: this.concreteTextures.map,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });
    this.matGrout = new THREE.MeshStandardMaterial({
      color: 0x89857d,
      normalMap: this.concreteTextures.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.93,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });

    // Subtle architectural weathering on concrete/CHB/plaster tiers (tier_01, tier_03, tier_04)
    applyArchitecturalWeathering(this.matPavement, {
      groundY: -2.0,
      dampHeight: 0.55,
      rainStrength: 0.16,
    });
    applyArchitecturalWeathering(this.matConcreteDark, {
      groundY: -2.0,
      dampHeight: 0.75,
      rainStrength: 0.22,
    });
    applyArchitecturalWeathering(this.matChb, {
      groundY: -0.9,
      dampHeight: 0.45,
      rainStrength: 0.26,
    });
    applyArchitecturalWeathering(this.matPlaster, {
      groundY: -0.05,
      dampHeight: 0.42,
      rainStrength: 0.14,
    });

    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0x343a43,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: this.steelTextures.roughnessMap,
      roughness: 0.44,
      metalness: 0.74,
      envMapIntensity: 1.15,
    });
    this.matGalvanized = new THREE.MeshStandardMaterial({
      color: 0xb2bac4,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: this.steelTextures.roughnessMap,
      roughness: 0.34,
      metalness: 0.84,
      envMapIntensity: 1.28,
    });
    this.matAluminum = new THREE.MeshStandardMaterial({
      color: 0xd5dae0,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: this.steelTextures.roughnessMap,
      roughness: 0.26,
      metalness: 0.88,
      envMapIntensity: 1.35,
    });
    this.matHdpeBlack = new THREE.MeshStandardMaterial({
      color: 0x1d2127,
      roughness: 0.46,
      metalness: 0.14,
      envMapIntensity: 0.95,
    });
    this.matSafety = new THREE.MeshStandardMaterial({
      color: SAFETY_ORANGE,
      roughness: 0.36,
      metalness: 0.12,
      envMapIntensity: 1.0,
    });
    this.matCopper = new THREE.MeshStandardMaterial({
      color: 0xc27736,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: this.steelTextures.roughnessMap,
      roughness: 0.3,
      metalness: 0.9,
      envMapIntensity: 1.32,
    });
    // Physical Solar PV glass material catching rectangular RectAreaLight softbox reflections
    this.matPvPanel = new THREE.MeshPhysicalMaterial({
      map: this.solarPanelTextures.map,
      bumpMap: this.solarPanelTextures.bumpMap,
      bumpScale: 0.008,
      roughness: 0.14,
      metalness: 0.44,
      clearcoat: 1.0,
      clearcoatRoughness: 0.045,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 1.48,
    });
    this.matPvBack = new THREE.MeshStandardMaterial({
      color: 0xcbd1d8,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.44,
      metalness: 0.52,
    });
    this.matSoil = new THREE.MeshStandardMaterial({
      color: 0x998e7c,
      map: this.soilTextures.map,
      normalMap: this.soilTextures.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: this.soilTextures.roughnessMap,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.55,
    });
    this.matSandBed = new THREE.MeshStandardMaterial({
      color: 0xc6b497,
      map: this.soilTextures.map,
      normalMap: this.soilTextures.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: this.soilTextures.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.55,
    });
    this.matEnclosure = new THREE.MeshStandardMaterial({
      color: 0xd4d8de,
      normalMap: this.steelTextures.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: this.steelTextures.roughnessMap,
      roughness: 0.34,
      metalness: 0.56,
      envMapIntensity: 1.2,
    });

    // Studio lighting rig with real RectAreaLight softboxes
    this.setupLights();

    // Turntable root
    this.turntable = new THREE.Group();
    this.turntable.rotation.y = this.currentYaw;
    this.scene.add(this.turntable);

    // Dynamic ground contact AO decal
    this.groundAoMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.groundAoMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      this.groundAoMat,
    );
    this.groundAoMesh.rotation.x = -Math.PI / 2;
    this.groundAoMesh.position.y = SHADOW_Y + 0.008;
    this.groundAoMesh.raycast = () => {};
    this.scene.add(this.groundAoMesh);

    this.buildDatumFloor();

    // Vertical explosion alignment guide rods
    this.guideLinesMat = new THREE.LineBasicMaterial({
      color: 0x5c626d,
      transparent: true,
      opacity: 0.16,
    });
    this.buildGuideRods();

    // Build all 5 beveled procedural tiers + inter-tier soft AO planes
    this.buildAllTiers();
    this.applyExplosion(this.currentExplosion);
    this.updateTierHighlights();

    // Cinema studio post-processing pipeline (N8AO + SMAA Ultra + AgX + subtle glint Bloom + Vignette)
    this.pipeline = createCinemaPipeline({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width: initWidth,
      height: initHeight,
      isMobile: this.isMobile,
      mode: "studio",
    });

    // Initial sizing & cursor
    this.canvas.style.touchAction = "pan-y";
    this.canvas.style.cursor = "grab";
    this.updateSize();
    this.updateCameraPosition(1);

    // Listeners
    this.handleVisibilityChange = () => {
      this.isPageVisible = document.visibilityState === "visible";
      if (this.isPageVisible && this.isVisible) {
        this.lastTime = performance.now();
        this.scheduleFrame();
      } else {
        this.stopLoop();
      }
    };

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
      this.onContextLost?.();
    };

    this.handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.activePointerId = e.pointerId;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragLastX = e.clientX;
      this.dragDistance = 0;
      this.isDragging = true;
      this.canvas.style.cursor = "grabbing";
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    };

    this.handlePointerMove = (e: PointerEvent) => {
      if (this.isDragging && e.pointerId === this.activePointerId) {
        const dx = e.clientX - this.dragLastX;
        const dy = e.clientY - this.dragStartY;
        this.dragLastX = e.clientX;
        this.dragDistance = Math.hypot(e.clientX - this.dragStartX, dy);
        this.targetYaw += dx * 0.0085;
        if (this.reducedMotion) {
          this.currentYaw = this.targetYaw;
          this.turntable.rotation.y = this.currentYaw;
          this.renderOnce();
        } else {
          this.scheduleFrame();
        }
        return;
      }

      if (e.pointerType !== "mouse") return;
      const hitTier = this.raycastTier(e.clientX, e.clientY);
      if (hitTier !== this.hoveredTier) {
        this.hoveredTier = hitTier;
        this.canvas.style.cursor = hitTier ? "pointer" : "grab";
        this.updateTierHighlights();
        this.onHoverTier?.(hitTier);
        this.renderOrKick();
      }
    };

    this.handlePointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      const wasClick = this.dragDistance < 6;
      this.isDragging = false;
      this.activePointerId = null;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }

      if (wasClick) {
        const hitTier = this.raycastTier(e.clientX, e.clientY);
        if (hitTier) {
          this.selectedTier = hitTier;
          this.updateTierHighlights();
          this.onSelectTier?.(hitTier);
          this.renderOrKick();
        }
      }

      this.canvas.style.cursor = this.hoveredTier ? "pointer" : "grab";
    };

    this.handlePointerLeave = () => {
      if (!this.isDragging && this.hoveredTier !== null) {
        this.hoveredTier = null;
        this.canvas.style.cursor = "grab";
        this.updateTierHighlights();
        this.onHoverTier?.(null);
        this.renderOrKick();
      }
    };

    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.canvas.addEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("pointercancel", this.handlePointerUp);
    this.canvas.addEventListener("pointerleave", this.handlePointerLeave);

    // ResizeObserver on parent container
    this.resizeObserver = new ResizeObserver(() => {
      if (this.isDisposed) return;
      this.updateSize();
      this.updateCameraPosition(1);
      this.renderOnce();
    });
    this.resizeObserver.observe(host);

    // IntersectionObserver pauses rendering when scrolled off-screen
    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        this.isVisible = Boolean(entry?.isIntersecting);
        if (this.isVisible && this.isPageVisible) {
          this.lastTime = performance.now();
          this.renderOnce();
        } else {
          this.stopLoop();
        }
      },
      { rootMargin: "200px" },
    );
    this.intersectionObserver.observe(host);

    // First crisp frame immediately
    this.renderOnce();

    // Non-blocking optional Blender GLB drop-in hook (disabled unless NEXT_PUBLIC_ENABLE_GLB=true)
    void this.tryLoadOptionalGlb();
  }

  public setExplosion(value: number): void {
    const next = clamp(value, 0, 1);
    if (Math.abs(next - this.targetExplosion) < 0.0005) return;
    this.targetExplosion = next;
    if (this.reducedMotion) {
      this.currentExplosion = next;
      this.applyExplosion(next);
      this.updateCameraPosition(1);
      this.renderOnce();
    } else {
      this.scheduleFrame();
    }
  }

  public setSelectedTier(tierId: TierId): void {
    if (this.selectedTier === tierId) return;
    this.selectedTier = tierId;
    this.updateTierHighlights();
    this.renderOrKick();
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.stopLoop();
      this.currentExplosion = this.targetExplosion;
      this.currentYaw = this.targetYaw;
      this.applyExplosion(this.currentExplosion);
      this.turntable.rotation.y = this.currentYaw;
      this.updateCameraPosition(1);
      this.renderOnce();
    }
  }

  public resetView(explosion = 0.65): void {
    this.targetYaw = DEFAULT_YAW;
    this.targetExplosion = clamp(explosion, 0, 1);
    this.hoveredTier = null;
    this.updateTierHighlights();
    if (this.reducedMotion) {
      this.currentYaw = this.targetYaw;
      this.currentExplosion = this.targetExplosion;
      this.turntable.rotation.y = this.currentYaw;
      this.applyExplosion(this.currentExplosion);
      this.updateCameraPosition(1);
      this.renderOnce();
    } else {
      this.scheduleFrame();
    }
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.stopLoop();

    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("pointercancel", this.handlePointerUp);
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);

    this.pipeline.dispose();
    disposeObject3D(this.scene);
    this.envMap.dispose();

    // Dispose all procedural PBR textures
    this.concreteTextures.map.dispose();
    this.concreteTextures.bumpMap.dispose();
    this.concreteTextures.normalMap.dispose();
    this.concreteTextures.roughnessMap.dispose();

    this.pavementTextures.map.dispose();
    this.pavementTextures.normalMap.dispose();
    this.pavementTextures.roughnessMap.dispose();

    this.soilTextures.map.dispose();
    this.soilTextures.normalMap.dispose();
    this.soilTextures.roughnessMap.dispose();

    this.steelTextures.normalMap.dispose();
    this.steelTextures.roughnessMap.dispose();

    this.contactShadowTex.dispose();
    this.solarPanelTextures.map.dispose();
    this.solarPanelTextures.bumpMap.dispose();

    // Dispose shared materials
    this.matConcreteLight.dispose();
    this.matConcreteMid.dispose();
    this.matConcreteDark.dispose();
    this.matPavement.dispose();
    this.matPlaster.dispose();
    this.matChb.dispose();
    this.matGrout.dispose();
    this.matSteel.dispose();
    this.matGalvanized.dispose();
    this.matAluminum.dispose();
    this.matHdpeBlack.dispose();
    this.matSafety.dispose();
    this.matCopper.dispose();
    this.matPvPanel.dispose();
    this.matPvBack.dispose();
    this.matSoil.dispose();
    this.matSandBed.dispose();
    this.matEnclosure.dispose();
    this.groundAoMat.dispose();
    this.guideLinesMat.dispose();

    this.renderer.dispose();
  }

  private setupLights(): void {
    ensureRectAreaLightsInit();

    // Balanced ambient sky/ground bounce so RectAreaLight softboxes carve rich sculptural form
    const hemi = new THREE.HemisphereLight(0xfdfcf8, 0xc4bdb0, 0.72);
    this.scene.add(hemi);

    // Shadow-casting warm studio key directional light
    const key = new THREE.DirectionalLight(0xfff6e8, 1.55);
    key.position.set(7.8, 12.6, 8.8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 32;
    key.shadow.camera.left = -5.8;
    key.shadow.camera.right = 5.8;
    key.shadow.camera.top = 7.5;
    key.shadow.camera.bottom = -5.5;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.022;
    key.shadow.radius = 4;
    this.scene.add(key);

    // Real RectAreaLight softbox #1: Overhead warm-neutral gallery softbox
    const softboxOverhead = new THREE.RectAreaLight(0xfff8ed, 4.4, 9.5, 6.5);
    softboxOverhead.position.set(3.2, 10.6, 4.0);
    softboxOverhead.lookAt(0, 0.6, 0);
    this.scene.add(softboxOverhead);

    // Real RectAreaLight softbox #2: Cool side fill card for crisp rectangular glass/PV glints
    const softboxFill = new THREE.RectAreaLight(0xd9e8f8, 2.9, 6.5, 8.0);
    softboxFill.position.set(-8.8, 4.6, 3.8);
    softboxFill.lookAt(0, 0.4, 0);
    this.scene.add(softboxFill);

    // Subtle cool rim directional light separating dark metals from the cyclorama
    const rim = new THREE.DirectionalLight(0xd7e4f2, 0.42);
    rim.position.set(-8.5, 6.8, -7.2);
    this.scene.add(rim);
  }

  private buildDatumFloor(): void {
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.ShadowMaterial({ color: 0x2d2924, opacity: 0.22 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = SHADOW_Y;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    const ringPts: number[] = [];
    const segments = 64;
    const r = 3.15;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      ringPts.push(
        Math.cos(a0) * r,
        SHADOW_Y + 0.012,
        Math.sin(a0) * r,
        Math.cos(a1) * r,
        SHADOW_Y + 0.012,
        Math.sin(a1) * r,
      );
    }
    const crossLen = 4.25;
    ringPts.push(
      -crossLen,
      SHADOW_Y + 0.012,
      0,
      crossLen,
      SHADOW_Y + 0.012,
      0,
      0,
      SHADOW_Y + 0.012,
      -crossLen,
      0,
      SHADOW_Y + 0.012,
      crossLen,
    );
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(ringPts, 3));
    const gridLine = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({
        color: 0xbcb7ad,
        transparent: true,
        opacity: 0.44,
      }),
    );
    this.turntable.add(gridLine);
  }

  private buildGuideRods(): void {
    const half = 1.74;
    const positions = [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ];
    const verts: number[] = [];
    for (const [x, z] of positions) {
      verts.push(x, -3.35, z, x, 4.15, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    const lines = new THREE.LineSegments(geo, this.guideLinesMat);
    lines.name = "guide_rods";
    this.turntable.add(lines);
  }

  private attachInterTierAo(
    tierGroup: THREE.Group,
    width: number,
    depth: number,
    y: number,
    zOffset = 0,
  ): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, y, zOffset);
    plane.raycast = () => {};
    plane.name = "inter_tier_ao";
    tierGroup.add(plane);
    return mat;
  }

  private addArchMesh(
    tierGroup: THREE.Group,
    edgesOut: TierEdgeRecord[],
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    options?: {
      rotation?: [number, number, number];
      edgeOpacity?: number;
      edgeThreshold?: number;
      castShadow?: boolean;
      receiveShadow?: boolean;
      skipEdges?: boolean;
      edgeColor?: number;
    },
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    if (options?.rotation) {
      mesh.rotation.set(
        options.rotation[0],
        options.rotation[1],
        options.rotation[2],
      );
    }
    mesh.castShadow = options?.castShadow ?? true;
    mesh.receiveShadow = options?.receiveShadow ?? true;
    tierGroup.add(mesh);

    if (!options?.skipEdges) {
      const edgeGeo = new THREE.EdgesGeometry(
        geometry,
        options?.edgeThreshold ?? 32,
      );
      const baseColor = new THREE.Color(options?.edgeColor ?? EDGE_INK);
      // Whisper-fine idle linework (0.05–0.08) so N8AO + bevels + softboxes lead
      const baseOpacity = clamp(options?.edgeOpacity ?? 0.065, 0.05, 0.08);
      const edgeMat = new THREE.LineBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: baseOpacity,
      });
      const lines = new THREE.LineSegments(edgeGeo, edgeMat);
      lines.raycast = () => {};
      mesh.add(lines);
      edgesOut.push({ material: edgeMat, baseOpacity, baseColor });
    }
    return mesh;
  }

  private addStrut(
    group: THREE.Group,
    material: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    thickness: number,
  ): void {
    const delta = new THREE.Vector3().subVectors(b, a);
    const len = delta.length();
    if (len < 0.001) return;
    const geom = roundedBox(thickness, len, thickness, thickness * 0.16, 1);
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.normalize(),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  private buildSelectionFrame(
    halfWidth: number,
    yMin: number,
    yMax: number,
  ): TierHighlightFrame {
    const group = new THREE.Group();
    const pad = halfWidth + 0.14;
    const arm = 0.28;
    const verts: number[] = [];

    const corners: [number, number][] = [
      [-pad, -pad],
      [pad, -pad],
      [pad, pad],
      [-pad, pad],
    ];
    for (const [cx, cz] of corners) {
      const sx = cx > 0 ? -1 : 1;
      const sz = cz > 0 ? -1 : 1;
      verts.push(cx, yMin, cz, cx + sx * arm, yMin, cz);
      verts.push(cx, yMin, cz, cx, yMin, cz + sz * arm);
      verts.push(cx, yMin, cz, cx, yMin + arm * 0.72, cz);

      verts.push(cx, yMax, cz, cx + sx * arm, yMax, cz);
      verts.push(cx, yMax, cz, cx, yMax, cz + sz * arm);
      verts.push(cx, yMax, cz, cx, yMax - arm * 0.72, cz);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    const material = new THREE.LineBasicMaterial({
      color: SAFETY_ORANGE,
      transparent: true,
      opacity: 0,
    });
    const lines = new THREE.LineSegments(geo, material);
    lines.raycast = () => {};
    group.add(lines);
    return { group, material };
  }

  private buildAllTiers(): void {
    const builders: Record<
      TierId,
      (
        group: THREE.Group,
        edges: TierEdgeRecord[],
        glassMats: THREE.MeshPhysicalMaterial[],
      ) => THREE.MeshBasicMaterial | undefined
    > = {
      tier_01: (g, e) => this.buildTier01PccpAndGrouting(g, e),
      tier_02: (g, e) => this.buildTier02HdpeConduits(g, e),
      tier_03: (g, e) => this.buildTier03RcFrameAndDeck(g, e),
      tier_04: (g, e, gm) => this.buildTier04EnvelopeAndPlaster(g, e, gm),
      tier_05: (g, e) => {
        this.buildTier05SolarPvArray(g, e);
        return undefined;
      },
    };

    for (const id of TIER_ORDER) {
      const cfg = TIER_CONFIG[id];
      const group = new THREE.Group();
      group.name = id;
      group.userData.tierId = id;

      const edges: TierEdgeRecord[] = [];
      const glassMaterials: THREE.MeshPhysicalMaterial[] = [];

      const aoMaterial = builders[id](group, edges, glassMaterials);

      const frame = this.buildSelectionFrame(cfg.halfWidth, cfg.yMin, cfg.yMax);
      group.add(frame.group);

      this.turntable.add(group);
      this.pickTargets.push(group);

      this.tiers.set(id, {
        id,
        group,
        assembledY: cfg.assembledY,
        explodedOffset: cfg.explodedOffset,
        edges,
        frame,
        glassMaterials,
        aoMaterial,
      });
    }
  }

  // Tier 01: PCCP Subbase & Foundation Grouting (Civil Works · Bulacan & Gapan)
  private buildTier01PccpAndGrouting(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): THREE.MeshBasicMaterial {
    // Compacted aggregate subbase layer (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.48, 0.24, 3.48, 0.025, 2),
      this.matSoil,
      [0, -0.22, 0],
      { edgeOpacity: 0.06 },
    );

    // Broom-finished PCCP concrete roadway / industrial slab (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.26, 0.28, 2.78, 0.024, 2),
      this.matPavement,
      [0, 0.04, -0.24],
      { edgeOpacity: 0.075 },
    );

    // PCCP saw-cut expansion joints on top of slab
    for (const x of [-0.75, 0.0, 0.75]) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.024, 0.012, 2.74),
        this.matSteel,
        [x, 0.184, -0.24],
        { skipEdges: true, castShadow: false },
      );
    }
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.22, 0.012, 0.024),
      this.matSteel,
      [0, 0.184, -0.24],
      { skipEdges: true, castShadow: false },
    );

    // Recessed concrete drainage gutter channel along front (+Z) edge
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.26, 0.12, 0.5, 0.016, 2),
      this.matConcreteDark,
      [0, -0.04, 1.38],
      { edgeOpacity: 0.06 },
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.26, 0.24, 0.08, 0.014, 2),
      this.matConcreteMid,
      [0, 0.06, 1.59],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.26, 0.24, 0.08, 0.014, 2),
      this.matConcreteMid,
      [0, 0.06, 1.17],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.16, 0.02, 0.34),
      this.matHdpeBlack,
      [0, 0.03, 1.38],
      { skipEdges: true, castShadow: false },
    );
    const grateGeo = new THREE.BoxGeometry(0.055, 0.024, 0.33);
    for (let x = -1.42; x <= 1.43; x += 0.22) {
      this.addArchMesh(g, edges, grateGeo, this.matSteel, [x, 0.145, 1.38], {
        skipEdges: true,
        castShadow: false,
      });
    }

    // 4×3 Grouted steel foundation post collars
    const groutFootGeo = new THREE.CylinderGeometry(0.14, 0.19, 0.38, 16);
    const groutPadGeo = roundedBox(0.32, 0.08, 0.32, 0.016, 2);
    const postStubGeo = roundedBox(0.095, 0.24, 0.095, 0.012, 1);
    const collarGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.035, 16);

    const xs = [-1.22, -0.4, 0.4, 1.22];
    const zs = [-1.18, -0.24, 0.7];
    for (const x of xs) {
      for (const z of zs) {
        this.addArchMesh(g, edges, groutFootGeo, this.matGrout, [x, -0.28, z], {
          edgeThreshold: 40,
          edgeOpacity: 0.05,
        });
        this.addArchMesh(g, edges, groutPadGeo, this.matGrout, [x, 0.22, z], {
          edgeOpacity: 0.06,
        });
        this.addArchMesh(
          g,
          edges,
          postStubGeo,
          this.matGalvanized,
          [x, 0.34, z],
          { edgeOpacity: 0.06 },
        );
        this.addArchMesh(g, edges, collarGeo, this.matSafety, [x, 0.275, z], {
          skipEdges: true,
          castShadow: false,
        });
      }
    }

    return this.attachInterTierAo(g, 3.35, 2.9, 0.186, -0.22);
  }

  // Tier 02: HDPE Conduit & DC Cable Network (Solar Farm Works · Peñaranda, Nueva Ecija)
  private buildTier02HdpeConduits(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): THREE.MeshBasicMaterial {
    // Open trench cutaway soil/gravel bedding base (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.2, 0.14, 3.2, 0.022, 2),
      this.matSoil,
      [0, 0.07, 0],
      { edgeOpacity: 0.06 },
    );

    // Concrete trench curbing (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.2, 0.26, 0.2, 0.022, 2),
      this.matConcreteMid,
      [0, 0.27, -1.5],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.2, 0.26, 3.0, 0.022, 2),
      this.matConcreteMid,
      [-1.5, 0.27, 0.1],
    );

    // Corner transfer piers supporting tier_03
    const pierGeo = roundedBox(0.24, 0.48, 0.24, 0.022, 2);
    for (const [x, z] of [
      [-1.34, -1.34],
      [1.34, -1.34],
      [1.34, 1.34],
      [-1.34, 1.34],
    ]) {
      this.addArchMesh(g, edges, pierGeo, this.matConcreteLight, [x, 0.38, z]);
    }
    const capX = roundedBox(2.92, 0.06, 0.12, 0.01, 1);
    const capZ = roundedBox(0.12, 0.06, 2.92, 0.01, 1);
    this.addArchMesh(g, edges, capX, this.matSteel, [0, 0.59, -1.34]);
    this.addArchMesh(g, edges, capX, this.matSteel, [0, 0.59, 1.34]);
    this.addArchMesh(g, edges, capZ, this.matSteel, [-1.34, 0.59, 0]);
    this.addArchMesh(g, edges, capZ, this.matSteel, [1.34, 0.59, 0]);

    // Compacted sand bedding strip under HDPE conduits
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(2.74, 0.04, 1.15),
      this.matSandBed,
      [-0.08, 0.16, 0.2],
      { skipEdges: true, receiveShadow: true, castShadow: false },
    );

    // Parallel routed HDPE conduits along X-axis
    const pipeXGeo = new THREE.CylinderGeometry(0.068, 0.068, 2.68, 18);
    const xPipeConfigs: { z: number; y: number; mat: THREE.Material }[] = [
      { z: -0.22, y: 0.25, mat: this.matSafety },
      { z: -0.02, y: 0.25, mat: this.matHdpeBlack },
      { z: 0.18, y: 0.25, mat: this.matSafety },
      { z: 0.38, y: 0.25, mat: this.matHdpeBlack },
      { z: 0.58, y: 0.25, mat: this.matSafety },
    ];
    for (const p of xPipeConfigs) {
      this.addArchMesh(g, edges, pipeXGeo, p.mat, [-0.08, p.y, p.z], {
        rotation: [0, 0, Math.PI / 2],
        skipEdges: true,
      });
    }

    // Cross-trench Z-axis feeder conduits
    const pipeZGeo = new THREE.CylinderGeometry(0.058, 0.058, 1.56, 16);
    for (const [x, mat] of [
      [-0.78, this.matHdpeBlack],
      [-0.58, this.matSafety],
      [0.36, this.matSafety],
      [0.56, this.matHdpeBlack],
    ] as const) {
      this.addArchMesh(g, edges, pipeZGeo, mat, [x, 0.34, -0.58], {
        rotation: [Math.PI / 2, 0, 0],
        skipEdges: true,
      });
    }

    // Exposed DC copper feeder risers
    const riserGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.28, 12);
    for (const dx of [-0.14, 0, 0.14]) {
      this.addArchMesh(
        g,
        edges,
        riserGeo,
        this.matCopper,
        [0.46 + dx, 0.32, -0.92],
        { skipEdges: true },
      );
    }

    // Conduit saddle clamps
    const clampGeo = roundedBox(0.08, 0.16, 1.02, 0.012, 1);
    for (const cx of [-1.02, -0.1, 0.82]) {
      this.addArchMesh(g, edges, clampGeo, this.matSteel, [cx, 0.24, 0.18]);
    }

    // Primary Inverter Tie-In Junction Box (beveled enclosure)
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.76, 0.44, 0.48, 0.028, 2),
      this.matEnclosure,
      [0.46, 0.36, -0.94],
      { edgeOpacity: 0.075 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.68, 0.06, 0.03),
      this.matSafety,
      [0.46, 0.48, -0.69],
      { skipEdges: true, castShadow: false },
    );

    // Secondary Concrete Pull Vault (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.56, 0.32, 0.56, 0.024, 2),
      this.matConcreteMid,
      [-0.74, 0.3, 0.94],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.46, 0.04, 0.46, 0.01, 1),
      this.matSteel,
      [-0.74, 0.47, 0.94],
    );

    return this.attachInterTierAo(g, 3.25, 3.25, 0.145);
  }

  // Tier 03: RC Structural Frame & Metal Decking (Building Construction · GMA, Cavite)
  private buildTier03RcFrameAndDeck(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): THREE.MeshBasicMaterial {
    // 12 beveled reinforced-concrete structural columns
    const colGeo = roundedBox(0.16, 0.68, 0.16, 0.016, 2);
    const colGrid = [-1.32, -0.44, 0.44, 1.32];
    for (const x of colGrid) {
      for (const z of colGrid) {
        if (Math.abs(x) < 0.8 && Math.abs(z) < 0.8) continue;
        this.addArchMesh(g, edges, colGeo, this.matConcreteLight, [x, 0.34, z]);
      }
    }

    // CHB masonry infill wall bays
    this.addArchMesh(
      g,
      edges,
      roundedBox(1.74, 0.62, 0.16, 0.016, 2),
      this.matChb,
      [-0.44, 0.31, -1.32],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.16, 0.62, 1.74, 0.016, 2),
      this.matChb,
      [-1.32, 0.31, -0.44],
    );
    for (const my of [0.16, 0.32, 0.48]) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(1.72, 0.015, 0.175),
        this.matSteel,
        [-0.44, my, -1.32],
        { skipEdges: true, castShadow: false },
      );
    }

    // Central beveled RC shear core block
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.86, 0.68, 0.86, 0.026, 2),
      this.matConcreteDark,
      [0, 0.34, 0],
    );

    // Corrugated steel metal-deck ribs
    const primaryBeamGeo = roundedBox(2.96, 0.11, 0.12, 0.012, 1);
    for (const z of [-1.32, -0.44, 0.44, 1.32]) {
      this.addArchMesh(g, edges, primaryBeamGeo, this.matConcreteMid, [0, 0.62, z]);
    }
    const deckRibGeo = new THREE.BoxGeometry(0.08, 0.06, 2.86);
    for (let x = -1.26; x <= 1.27; x += 0.24) {
      this.addArchMesh(g, edges, deckRibGeo, this.matGalvanized, [x, 0.66, 0], {
        skipEdges: true,
      });
    }

    // Concrete topping slab (beveled, partially cut away on front-right)
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.04, 0.14, 2.02, 0.018, 2),
      this.matConcreteLight,
      [0, 0.77, -0.51],
      { edgeOpacity: 0.075 },
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(2.02, 0.14, 1.02, 0.018, 2),
      this.matConcreteLight,
      [-0.51, 0.77, 1.01],
      { edgeOpacity: 0.075 },
    );

    // Exposed rebar mesh grid inside cutaway
    const barXGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.0, 8);
    const barZGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.0, 8);
    for (let i = 0; i < 6; i++) {
      const z = 0.56 + i * 0.16;
      this.addArchMesh(g, edges, barXGeo, this.matCopper, [0.98, 0.76, z], {
        rotation: [0, 0, Math.PI / 2],
        skipEdges: true,
        castShadow: false,
      });
      const x = 0.56 + i * 0.16;
      this.addArchMesh(g, edges, barZGeo, this.matCopper, [x, 0.79, 0.98], {
        rotation: [Math.PI / 2, 0, 0],
        skipEdges: true,
        castShadow: false,
      });
    }
    this.addArchMesh(
      g,
      edges,
      roundedBox(1.04, 0.14, 0.08, 0.014, 2),
      this.matConcreteMid,
      [1.0, 0.77, 1.48],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.08, 0.14, 1.04, 0.014, 2),
      this.matConcreteMid,
      [1.48, 0.77, 1.0],
    );

    // Safety-orange column rebar dowels
    const dowelGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8);
    for (const [dx, dz] of [
      [-0.04, -0.04],
      [0.04, -0.04],
      [-0.04, 0.04],
      [0.04, 0.04],
    ]) {
      this.addArchMesh(
        g,
        edges,
        dowelGeo,
        this.matSafety,
        [1.32 + dx, 0.88, 1.32 + dz],
        { skipEdges: true, castShadow: false },
      );
    }

    return this.attachInterTierAo(g, 3.08, 3.08, 0.844);
  }

  // Tier 04: Industrial Envelope & Architectural Plastering (Building Works · Field Crew)
  private buildTier04EnvelopeAndPlaster(
    g: THREE.Group,
    edges: TierEdgeRecord[],
    glassMaterials: THREE.MeshPhysicalMaterial[],
  ): THREE.MeshBasicMaterial {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbcd0dd,
      transparent: true,
      opacity: 0.34,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.035,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 1.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    glassMaterials.push(glassMat);

    const h = 1.06;
    const yMid = 0.53;
    const half = 1.54;

    // North (-Z) full beveled plastered masonry shear wall
    this.addArchMesh(
      g,
      edges,
      roundedBox(half * 2, h, 0.14, 0.018, 2),
      this.matPlaster,
      [0, yMid, -half + 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(half * 2 + 0.04, 0.14, 0.16, 0.016, 2),
      this.matConcreteDark,
      [0, 0.07, -half + 0.07],
    );
    for (let i = 0; i < 3; i++) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(2.4, 0.04, 0.16),
        this.matSteel,
        [0, 0.72 + i * 0.085, -half + 0.07],
        { rotation: [0.32, 0, 0], edgeOpacity: 0.05 },
      );
    }

    // West (-X) plastered masonry wall with horizontal industrial window strip
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.14, 0.34, half * 2, 0.018, 2),
      this.matPlaster,
      [-half + 0.07, 0.17, 0],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.14, 0.24, half * 2, 0.018, 2),
      this.matPlaster,
      [-half + 0.07, 0.94, 0],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.04, 0.48, half * 2 - 0.18),
      glassMat,
      [-half + 0.07, 0.58, 0],
      { castShadow: false, receiveShadow: false, edgeOpacity: 0.06 },
    );
    for (const mz of [-0.96, -0.32, 0.32, 0.96]) {
      this.addArchMesh(
        g,
        edges,
        roundedBox(0.09, 0.48, 0.05, 0.008, 1),
        this.matAluminum,
        [-half + 0.07, 0.58, mz],
        { skipEdges: true },
      );
    }

    // South (+Z) partially cut-away glazed facade
    const southWidth = 2.02;
    this.addArchMesh(
      g,
      edges,
      roundedBox(southWidth, 0.16, 0.14, 0.016, 2),
      this.matPlaster,
      [-half + southWidth * 0.5, 0.08, half - 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(southWidth, 0.16, 0.14, 0.016, 2),
      this.matPlaster,
      [-half + southWidth * 0.5, 0.98, half - 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(southWidth - 0.06, 0.74, 0.04),
      glassMat,
      [-half + southWidth * 0.5, 0.53, half - 0.07],
      { castShadow: false, receiveShadow: false, edgeOpacity: 0.06 },
    );
    for (const mx of [-1.42, -0.9, -0.38, 0.14, 0.46]) {
      this.addArchMesh(
        g,
        edges,
        roundedBox(0.05, 0.74, 0.09, 0.008, 1),
        this.matAluminum,
        [mx, 0.53, half - 0.07],
        { skipEdges: true },
      );
    }

    // East (+X) partially cut-away louver + weatherproofing wall section
    const eastLen = 1.98;
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.14, h, eastLen, 0.018, 2),
      this.matPlaster,
      [half - 0.07, yMid, -half + eastLen * 0.5],
    );
    for (let i = 0; i < 4; i++) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.17, 0.045, 1.38),
        this.matSteel,
        [half - 0.07, 0.36 + i * 0.12, -half + 0.88],
        { rotation: [0, 0, 0.32], edgeOpacity: 0.05 },
      );
    }

    // Top perimeter weatherproofing metal flashing trim (beveled)
    this.addArchMesh(
      g,
      edges,
      roundedBox(half * 2 + 0.06, 0.05, 0.2, 0.01, 1),
      this.matSteel,
      [0, h - 0.025, -half + 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.2, 0.05, half * 2 + 0.06, 0.01, 1),
      this.matSteel,
      [-half + 0.07, h - 0.025, 0],
    );

    // Cutaway edge highlight gasket in safety orange
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.035, h, 0.16),
      this.matSafety,
      [-half + southWidth, yMid, half - 0.07],
      { skipEdges: true, castShadow: false },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.16, h, 0.035),
      this.matSafety,
      [half - 0.07, yMid, -half + eastLen],
      { skipEdges: true, castShadow: false },
    );

    return this.attachInterTierAo(g, 3.16, 3.16, 1.064);
  }

  // Tier 05: Rooftop & MSPV Solar PV Array (Digos, Kidapawan, Isabela & Gapan)
  private buildTier05SolarPvArray(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // Beveled roof slab with raised waterproof parapet curbs
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.08, 0.16, 3.08, 0.022, 2),
      this.matConcreteLight,
      [0, 0.08, 0],
      { edgeOpacity: 0.075 },
    );
    const curbH = 0.14;
    const curbT = 0.1;
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.08, curbH, curbT, 0.016, 2),
      this.matConcreteMid,
      [0, 0.16 + curbH * 0.5, -1.49],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(3.08, curbH, curbT, 0.016, 2),
      this.matConcreteMid,
      [0, 0.16 + curbH * 0.5, 1.49],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(curbT, curbH, 2.88, 0.016, 2),
      this.matConcreteMid,
      [-1.49, 0.16 + curbH * 0.5, 0],
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(curbT, curbH, 2.88, 0.016, 2),
      this.matConcreteMid,
      [1.49, 0.16 + curbH * 0.5, 0],
    );

    // 3 rows of MSPV tilted dark-blue crystalline Solar PV module arrays
    const tilt = 0.36;
    const rowZs = [-0.9, -0.02, 0.86];
    const rowWidth = 2.48;
    const panelGeo = new THREE.BoxGeometry(0.58, 0.036, 0.66);
    const railGeo = roundedBox(rowWidth, 0.038, 0.042, 0.008, 1);

    const panelMats = [
      this.matAluminum,
      this.matAluminum,
      this.matPvPanel,
      this.matPvBack,
      this.matAluminum,
      this.matAluminum,
    ];

    for (const rz of rowZs) {
      const rack = new THREE.Group();
      rack.position.set(-0.1, 0.16, rz);

      const legXs = [-1.1, -0.36, 0.36, 1.1];
      const frontY = 0.24;
      const rearY = 0.49;
      const frontZ = 0.24;
      const rearZ = -0.24;

      for (const lx of legXs) {
        this.addArchMesh(
          rack,
          edges,
          roundedBox(0.14, 0.05, 0.66, 0.01, 1),
          this.matGrout,
          [lx, 0.025, 0],
          { skipEdges: true },
        );
        this.addStrut(
          rack,
          this.matGalvanized,
          new THREE.Vector3(lx, 0.05, frontZ),
          new THREE.Vector3(lx, frontY, frontZ),
          0.038,
        );
        this.addStrut(
          rack,
          this.matGalvanized,
          new THREE.Vector3(lx, 0.05, rearZ),
          new THREE.Vector3(lx, rearY, rearZ),
          0.038,
        );
        this.addStrut(
          rack,
          this.matAluminum,
          new THREE.Vector3(lx, 0.08, frontZ),
          new THREE.Vector3(lx, rearY - 0.04, rearZ),
          0.022,
        );
      }

      this.addStrut(
        rack,
        this.matGalvanized,
        new THREE.Vector3(-1.1, 0.08, rearZ),
        new THREE.Vector3(-0.36, rearY - 0.05, rearZ),
        0.02,
      );
      this.addStrut(
        rack,
        this.matGalvanized,
        new THREE.Vector3(1.1, 0.08, rearZ),
        new THREE.Vector3(0.36, rearY - 0.05, rearZ),
        0.02,
      );

      const arrayPlane = new THREE.Group();
      arrayPlane.position.set(0, (frontY + rearY) * 0.5 + 0.03, 0);
      arrayPlane.rotation.x = tilt;

      this.addArchMesh(arrayPlane, edges, railGeo, this.matAluminum, [0, -0.02, -0.18], {
        skipEdges: true,
      });
      this.addArchMesh(arrayPlane, edges, railGeo, this.matAluminum, [0, -0.02, 0.18], {
        skipEdges: true,
      });

      for (let i = 0; i < 4; i++) {
        const px = -0.92 + i * 0.615;
        const panel = new THREE.Mesh(panelGeo, panelMats);
        panel.position.set(px, 0.015, 0);
        panel.castShadow = true;
        panel.receiveShadow = true;
        arrayPlane.add(panel);

        // Whisper-fine idle edge (0.07); flashes crisp safety orange on hover/selection
        const eGeo = new THREE.EdgesGeometry(panelGeo, 28);
        const eColor = new THREE.Color(0x9cb2c9);
        const eMat = new THREE.LineBasicMaterial({
          color: eColor,
          transparent: true,
          opacity: 0.07,
        });
        const eLines = new THREE.LineSegments(eGeo, eMat);
        eLines.raycast = () => {};
        panel.add(eLines);
        edges.push({ material: eMat, baseOpacity: 0.07, baseColor: eColor });
      }

      rack.add(arrayPlane);
      g.add(rack);
    }

    // Beveled String Inverter Skid & DC Disconnect Switch
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.24, 0.48, 0.48, 0.024, 2),
      this.matEnclosure,
      [1.28, 0.4, -0.9],
      { edgeOpacity: 0.075 },
    );
    this.addArchMesh(
      g,
      edges,
      roundedBox(0.06, 0.16, 0.14, 0.01, 1),
      this.matSafety,
      [1.38, 0.46, -0.9],
      { skipEdges: true, castShadow: false },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.025, 0.025, 1.9, 10),
      this.matSafety,
      [1.22, 0.2, 0.0],
      { rotation: [Math.PI / 2, 0, 0], skipEdges: true },
    );
  }

  private applyExplosion(t: number): void {
    const interAoOpacity = (1 - smoothstep(0.0, 0.56, t)) * 0.42;

    for (const id of TIER_ORDER) {
      const entry = this.tiers.get(id);
      if (!entry) continue;
      entry.group.position.y = entry.assembledY + entry.explodedOffset * t;
      if (entry.aoMaterial) {
        entry.aoMaterial.opacity = interAoOpacity;
      }
    }

    const aoScale = 4.65 + t * 2.15;
    this.groundAoMesh.scale.set(aoScale, aoScale, 1);
    this.groundAoMat.opacity = 0.52 - t * 0.26;

    this.guideLinesMat.opacity = clamp((t - 0.06) * 0.28, 0, 0.22);
    this.targetCameraY = 0.52 + t * 0.65;
  }

  private updateTierHighlights(): void {
    for (const id of TIER_ORDER) {
      const entry = this.tiers.get(id);
      if (!entry) continue;
      const isSelected = id === this.selectedTier;
      const isHovered = id === this.hoveredTier;
      const highlight = isSelected || isHovered;

      for (const edge of entry.edges) {
        if (highlight) {
          edge.material.color.setHex(SAFETY_ORANGE);
          edge.material.opacity = isHovered ? 0.96 : 0.88;
        } else {
          edge.material.color.copy(edge.baseColor);
          edge.material.opacity = edge.baseOpacity;
        }
      }

      entry.frame.material.opacity = isSelected ? 0.95 : isHovered ? 0.65 : 0;

      for (const gMat of entry.glassMaterials) {
        gMat.opacity = highlight ? 0.44 : 0.32;
      }
    }
  }

  private raycastTier(clientX: number, clientY: number): TierId | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickTargets, true);
    for (const hit of hits) {
      const tierId = resolveTierId(hit.object);
      if (tierId) return tierId;
    }
    return null;
  }

  private updateSize(): void {
    const host = this.canvas.parentElement ?? this.canvas;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    this.isMobile = width < 768;

    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.pipeline.setSize(width, height);
    this.domeResolutionUniform.value.set(width * dpr, height * dpr);

    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    this.baseDistance = aspect < 0.85 ? 14.5 : aspect < 1.15 ? 12.2 : 10.6;
  }

  private updateCameraPosition(alpha: number): void {
    const dist = this.baseDistance + this.currentExplosion * 4.4;
    const desiredY = this.targetCameraY;
    this.currentCameraY += (desiredY - this.currentCameraY) * alpha;

    const targetLookY = -0.04 + this.currentExplosion * 0.45;
    this.camera.position.set(0, this.currentCameraY + dist * 0.34, dist * 0.94);
    this.camera.lookAt(0, targetLookY, 0);
  }

  private renderOnce(): void {
    if (this.isDisposed) return;
    this.pipeline.render();
  }

  private renderOrKick(): void {
    if (this.reducedMotion) {
      this.renderOnce();
    } else {
      this.scheduleFrame();
    }
  }

  private scheduleFrame(): void {
    if (this.isDisposed || !this.isVisible || !this.isPageVisible) return;
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly tick = (now: number): void => {
    this.rafId = null;
    if (this.isDisposed || !this.isVisible || !this.isPageVisible) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const alpha = 1 - Math.exp(-9 * dt);

    const expDelta = this.targetExplosion - this.currentExplosion;
    const yawDelta = this.targetYaw - this.currentYaw;
    const camDelta = this.targetCameraY - this.currentCameraY;

    let keepGoing = false;

    if (Math.abs(expDelta) > 0.0008) {
      this.currentExplosion += expDelta * alpha;
      keepGoing = true;
    } else {
      this.currentExplosion = this.targetExplosion;
    }

    if (Math.abs(yawDelta) > 0.0008) {
      this.currentYaw += yawDelta * alpha;
      keepGoing = true;
    } else {
      this.currentYaw = this.targetYaw;
    }

    if (Math.abs(camDelta) > 0.002) {
      keepGoing = true;
    }

    this.applyExplosion(this.currentExplosion);
    this.turntable.rotation.y = this.currentYaw;
    this.updateCameraPosition(alpha);
    this.pipeline.render(dt);

    if (keepGoing) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private async tryLoadOptionalGlb(): Promise<void> {
    const glbRoot = await loadOptionalGlb("/models/8peaks-cutaway.glb");
    if (!glbRoot) return;
    if (this.isDisposed) {
      disposeObject3D(glbRoot);
      return;
    }

    let replaced = 0;
    for (const id of TIER_ORDER) {
      const entry = this.tiers.get(id);
      const match = glbRoot.getObjectByName(id);
      if (!entry || !match) continue;

      const toRemove = entry.group.children.filter(
        (child) =>
          child !== entry.frame.group && child.name !== "inter_tier_ao",
      );
      for (const child of toRemove) {
        entry.group.remove(child);
        disposeObject3D(child);
      }

      entry.edges.length = 0;
      entry.glassMaterials.length = 0;

      match.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const edgeGeo = new THREE.EdgesGeometry(obj.geometry, 32);
          const baseColor = new THREE.Color(EDGE_INK);
          const edgeMat = new THREE.LineBasicMaterial({
            color: baseColor,
            transparent: true,
            opacity: 0.065,
          });
          const lines = new THREE.LineSegments(edgeGeo, edgeMat);
          lines.raycast = () => {};
          obj.add(lines);
          entry.edges.push({
            material: edgeMat,
            baseOpacity: 0.065,
            baseColor,
          });
        }
      });

      entry.group.add(match);
      replaced++;
    }

    disposeObject3D(glbRoot);

    if (replaced > 0) {
      this.applyExplosion(this.currentExplosion);
      this.updateTierHighlights();
      this.renderOnce();
    }
  }
}
