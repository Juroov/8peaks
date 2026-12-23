import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Lensflare, LensflareElement } from "three/addons/objects/Lensflare.js";
import { disposeObject3D } from "@/lib/three/dispose";
import {
  applyArchitecturalWeathering,
  createArchitecturalEnvMap,
  createBrushedSteelTextures,
  createConcreteTextures,
  createContactShadowTexture,
  createLensFlareTextures,
  createPavementTextures,
  createSoilGravelTextures,
} from "@/lib/three/materials";
import { createCinemaPipeline, type CinemaPipeline } from "@/lib/three/postprocessing";
import { loadOptionalGlb } from "@/lib/three/glbLoader";

export interface TimelapseTelemetry {
  phase: 0 | 1 | 2 | 3;
  day: number;
  elevationLabel: string;
}

export interface TowerTimelapseSceneOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  reducedMotion?: boolean;
  initialProgress?: number;
  getProgress?: () => number;
  onTelemetry?: (data: TimelapseTelemetry) => void;
  onContextLost?: () => void;
}

interface CraneRig {
  group: THREE.Group;
  mastGroup: THREE.Group;
  slewGroup: THREE.Group;
  trolleyGroup: THREE.Group;
  hookCable: THREE.Mesh;
  hookBlock: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  cabGlowMat: THREE.MeshBasicMaterial;
  aoDecal: THREE.Mesh;
  baseAngle: number;
  slewDir: number;
  phaseOffset: number;
  mastScaleBase: number;
}

interface SlabMeta {
  y: number;
  sx: number;
  sz: number;
  sy: number;
}

interface ColumnMeta {
  x: number;
  z: number;
  floor: number;
}

interface MullionMeta {
  x: number;
  z: number;
  rotY: number;
  floor: number;
  isHorizontal: boolean;
  width: number;
}

const TOTAL_FLOORS = 28;
const FLOOR_HEIGHT = 1.24;
const PIT_DEPTH = 5.6;
const PIT_WIDTH = 17.6;
const PIT_LENGTH = 13.8;
const TOWER_W = 10.6;
const TOWER_D = 8.0;
const TOWER_HEIGHT = TOTAL_FLOORS * FLOOR_HEIGHT;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uMorning;
  uniform float uGolden;
  uniform float uDusk;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.05 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float h = clamp(dir.y, -0.08, 1.0);
    float sunDot = max(dot(dir, sunDir), 0.0);

    vec3 dawnZenith = vec3(0.075, 0.115, 0.195);
    vec3 dayZenith = vec3(0.105, 0.245, 0.445);
    vec3 goldenZenith = vec3(0.095, 0.145, 0.295);
    vec3 duskZenith = vec3(0.022, 0.032, 0.068);

    vec3 zenith = mix(dawnZenith, dayZenith, uMorning);
    zenith = mix(zenith, goldenZenith, uGolden);
    zenith = mix(zenith, duskZenith, uDusk);

    vec3 col = mix(uHorizonColor, zenith, pow(max(h, 0.0), 0.52));

    // Warm Mie scattering band near horizon
    float horizonBand = exp(-max(h, 0.0) * 6.5);
    float mieStrength = mix(0.32, 1.05, uGolden) * (1.0 - uDusk * 0.72);
    vec3 mieCol = mix(vec3(0.85, 0.68, 0.54), vec3(1.15, 0.58, 0.24), uGolden);
    col += mieCol * pow(sunDot, 5.0) * horizonBand * mieStrength;

    // HDR solar disc & soft aureole (triggers subtle AgX + mipmap bloom)
    float discMask = smoothstep(0.9985, 0.9996, sunDot) * smoothstep(-0.02, 0.06, dir.y);
    float aureole = pow(sunDot, 42.0) * smoothstep(-0.04, 0.12, dir.y);
    float sunVis = (1.0 - uDusk * 0.92);
    col += mix(vec3(1.2, 1.05, 0.90), vec3(1.4, 0.78, 0.36), uGolden) * (aureole * 0.75 + discMask * 4.5) * sunVis;

    // Layered drifting FBM clouds
    if (dir.y > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.16);
      float c1 = fbm(cloudUv * 1.15 + vec2(uTime * 0.009, -uTime * 0.005));
      float c2 = fbm(cloudUv * 2.35 - vec2(uTime * 0.006, uTime * 0.004));
      float density = smoothstep(0.46, 0.78, c1 * 0.7 + c2 * 0.3);
      float cloudFade = smoothstep(0.02, 0.22, dir.y) * smoothstep(0.98, 0.45, dir.y);
      density *= cloudFade * 0.58;

      vec3 cloudBase = mix(vec3(0.28, 0.33, 0.42), vec3(0.58, 0.66, 0.76), uMorning);
      cloudBase = mix(cloudBase, vec3(0.32, 0.25, 0.30), uGolden);
      cloudBase = mix(cloudBase, vec3(0.075, 0.095, 0.145), uDusk);

      vec3 cloudLit = mix(vec3(0.96, 0.82, 0.68), vec3(1.15, 0.68, 0.34), uGolden);
      float backlight = pow(sunDot, 3.0) * (1.0 - density * 0.45) * (1.0 - uDusk * 0.85);
      vec3 cloudCol = mix(cloudBase, cloudLit, clamp(0.18 + backlight * 0.88, 0.0, 1.0));
      col = mix(col, cloudCol, density);
    }

    // Subtle high-altitude stars during blue-hour twilight
    if (uDusk > 0.15 && dir.y > 0.1) {
      vec2 starGrid = floor(dir.xz / max(dir.y, 0.15) * 95.0);
      float sRand = hash21(starGrid);
      float starMask = step(0.9965, sRand) * smoothstep(0.12, 0.55, dir.y);
      float twinkle = 0.7 + 0.3 * sin(uTime * 1.4 + sRand * 120.0);
      col += vec3(0.85, 0.90, 1.05) * starMask * uDusk * 0.9 * twinkle;
    }

    // Distant Philippine mountain ridge silhouette fading into horizon aerial haze
    float ang = atan(dir.z, dir.x);
    float ridge =
      0.032 +
      sin(ang * 3.0 + 0.6) * 0.018 +
      sin(ang * 7.0 - 1.2) * 0.009 +
      sin(ang * 13.0 + 2.4) * 0.004;
    if (dir.y < ridge && dir.y > -0.04) {
      float ridgeAlpha = smoothstep(ridge, ridge - 0.006, dir.y);
      vec3 ridgeCol = mix(uHorizonColor * 0.56, vec3(0.032, 0.04, 0.058), 0.35 + uDusk * 0.3);
      col = mix(col, ridgeCol, ridgeAlpha * 0.78);
    }

    if (dir.y < 0.0) {
      col = mix(col, uHorizonColor * 0.52, clamp(-dir.y * 8.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GODRAY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GODRAY_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float across = sin(vUv.x * 3.14159265);
    across = pow(max(across, 0.0), 2.2);
    float along = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
    float streaks = 0.65 + 0.35 * sin(vUv.x * 24.0) * sin(vUv.x * 9.0 + 1.2);
    float alpha = across * along * streaks * uOpacity;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.y += mod(uTime * 0.38 + aPhase * 12.0, 32.0) - 16.0;
    p.x += sin(uTime * 0.35 + aPhase * 6.28) * 1.1;
    p.z += cos(uTime * 0.28 + aPhase * 4.71) * 0.9;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(42.0 / max(-mvPos.z, 2.0), 1.5, 5.5);
    float edgeY = smoothstep(0.5, 5.0, p.y) * smoothstep(34.0, 26.0, p.y);
    vAlpha = edgeY * (0.28 + 0.22 * sin(uTime * 0.8 + aPhase * 9.0));
  }
`;

const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float mask = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(uColor, mask * vAlpha * uOpacity);
  }
`;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x: number): number {
  const t = clamp01(x);
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeTimelapseTelemetry(progress: number): TimelapseTelemetry {
  const p = clamp01(progress);

  if (p < 0.30) {
    const local = p / 0.30;
    return { phase: 0, day: Math.round(lerp(0, 30, local)), elevationLabel: "CIVIL" };
  }

  if (p < 0.56) {
    const local = (p - 0.30) / 0.26;
    return { phase: 1, day: Math.round(lerp(31, 60, local)), elevationLabel: "BUILDING" };
  }

  if (p < 0.80) {
    const local = (p - 0.56) / 0.24;
    return { phase: 2, day: Math.round(lerp(61, 89, local)), elevationLabel: "SOLAR PV" };
  }

  const local = clamp01((p - 0.80) / 0.12);
  const pct = Math.min(100, Math.round(lerp(90, 100, local)));
  return {
    phase: 3,
    day: pct,
    elevationLabel: pct >= 100 ? "08 SITES · NATIONAL" : "COMMISSIONING",
  };
}

export class TowerTimelapseScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: CinemaPipeline;
  private readonly getProgress?: () => number;
  private readonly onTelemetry?: (data: TimelapseTelemetry) => void;
  private readonly onContextLost?: () => void;

  private readonly envMap: THREE.Texture;
  private readonly extraTextures: THREE.Texture[] = [];
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color("#131924");

  // Sky, volumetric god-rays, optical lensflare & dust motes
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly godRayGroup: THREE.Group;
  private readonly godRayMat: THREE.ShaderMaterial;
  private readonly lensflare: Lensflare;
  private readonly dustPoints: THREE.Points;
  private readonly dustMat: THREE.ShaderMaterial;

  // Curtain-wall 3D interior parallax uniform reference
  private readonly facadeParallaxUniforms = {
    uRoomGlow: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  // Horizon/lighting palette
  private readonly dawnHorizon = new THREE.Color("#45546c");
  private readonly morningHorizon = new THREE.Color("#6b87a8");
  private readonly goldenHorizon = new THREE.Color("#8e553b");
  private readonly duskHorizon = new THREE.Color("#121826");

  private readonly dawnSunColor = new THREE.Color("#d0dff0");
  private readonly morningSunColor = new THREE.Color("#f5f7fb");
  private readonly goldenSunColor = new THREE.Color("#ffad61");
  private readonly duskSunColor = new THREE.Color("#6f88b8");

  private readonly dawnHemiSky = new THREE.Color("#7387a6");
  private readonly goldenHemiSky = new THREE.Color("#de9d6e");
  private readonly duskHemiSky = new THREE.Color("#253252");

  private readonly tmpColor = new THREE.Color();
  private readonly tmpColor2 = new THREE.Color();
  private readonly tmpObj = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpSunDir = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly pitLight: THREE.PointLight;
  private readonly plazaLight: THREE.PointLight;
  private readonly roadLampLeft: THREE.PointLight;
  private readonly roadLampRight: THREE.PointLight;
  private readonly crownLight: THREE.PointLight;

  // Procedural assembly references
  private readonly proceduralRoot = new THREE.Group();
  private readonly towerGroup = new THREE.Group();
  private readonly towerAoDecal: THREE.Mesh;
  private readonly matFoundation: THREE.Mesh;
  private readonly coreGroup: THREE.Group;
  private readonly coreMesh: THREE.Mesh;
  private readonly slabsMesh: THREE.InstancedMesh;
  private readonly slabMeta: SlabMeta[] = [];
  private readonly columnsMesh: THREE.InstancedMesh;
  private readonly columnMeta: ColumnMeta[] = [];
  private readonly facadeMesh: THREE.Mesh;
  private readonly facadeMat: THREE.MeshPhysicalMaterial;
  private readonly mullionsMesh: THREE.InstancedMesh;
  private readonly mullionMeta: MullionMeta[] = [];
  private readonly crownGroup: THREE.Group;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly plazaGlowGroup: THREE.Group;
  private readonly roadLampsGroup: THREE.Group;
  private readonly fieldOfficeGlowMat: THREE.MeshBasicMaterial;
  private readonly safetyFenceGroup: THREE.Group;
  private readonly mspvRowGroups: THREE.Group[] = [];
  private readonly mspvAoDecals: THREE.Mesh[] = [];
  private readonly rooftopSolarGroup: THREE.Group;
  private readonly cranes: CraneRig[] = [];
  private readonly cityWindowsMat: THREE.MeshStandardMaterial;

  private glbGroup: THREE.Group | null = null;

  private readonly cameraCurve: THREE.CatmullRomCurve3;
  private readonly targetCurve: THREE.CatmullRomCurve3;

  private targetProgress: number;
  private currentProgress: number;
  private reducedMotion: boolean;
  private pointerX = 0;
  private pointerY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;
  private elapsed = 0;
  private lastTime = 0;
  private rafId: number | null = null;
  private isVisible = true;
  private isPageVisible = true;
  private disposed = false;
  private lastTelemetryKey = "";

  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;
  private readonly handleVisibilityChange: () => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handleContextLost: (e: Event) => void;

  constructor(options: TowerTimelapseSceneOptions) {
    this.canvas = options.canvas;
    this.container = options.container;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.targetProgress = clamp01(options.initialProgress ?? 0);
    this.currentProgress = this.targetProgress;
    this.getProgress = options.getProgress;
    this.onTelemetry = options.onTelemetry;
    this.onContextLost = options.onContextLost;

    const isMobile = window.innerWidth < 768;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isMobile,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2("#45546c", 0.0085);
    this.scene.fog = this.fog;

    this.envMap = createArchitecturalEnvMap(this.renderer, "dusk");
    this.scene.environment = this.envMap;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 290);
    this.renderer.setSize(width, height, false);

    // Cinema Postprocessing Pipeline (N8AO + Mipmap Bloom + SMAA + Blender 4 AgX + Vignette)
    this.pipeline = createCinemaPipeline({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width,
      height,
      isMobile,
      mode: "timelapse",
    });

    // Atmospheric sky dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.6, 0.4, 0.5).normalize() },
        uTime: { value: 0 },
        uMorning: { value: 0 },
        uGolden: { value: 0 },
        uDusk: { value: 0 },
        uHorizonColor: { value: this.dawnHorizon.clone() },
      },
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(215, 48, 32), this.skyMat);
    skyDome.renderOrder = -10;
    this.scene.add(skyDome);

    // Subtle volumetric golden-hour god-rays streaming across tower & cranes
    const { group: godRayGroup, mat: godRayMat } = this.buildVolumetricGodRays();
    this.godRayGroup = godRayGroup;
    this.godRayMat = godRayMat;
    this.scene.add(this.godRayGroup);

    // Sunlit atmospheric dust motes (hidden when reducedMotion is true)
    const { points: dustPoints, mat: dustMat } = this.buildAtmosphericDust();
    this.dustPoints = dustPoints;
    this.dustMat = dustMat;
    this.dustPoints.visible = !this.reducedMotion;
    this.scene.add(this.dustPoints);

    // Lighting rig with tight high-resolution soft shadows
    this.hemiLight = new THREE.HemisphereLight(0x7387a6, 0x1a1e26, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xd0dff0, 2.35);
    this.sunLight.position.set(28, 18, 22);
    this.sunLight.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 115;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = 44;
    this.sunLight.shadow.camera.bottom = -14;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 3.5;

    // Optical solar lensflare attached to sunLight
    const flareTextures = createLensFlareTextures();
    this.extraTextures.push(flareTextures.glow, flareTextures.hex);
    this.lensflare = new Lensflare();
    this.lensflare.addElement(new LensflareElement(flareTextures.glow, 220, 0.0, new THREE.Color("#ffd099")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 58, 0.35, new THREE.Color("#ffad66")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 92, 0.62, new THREE.Color("#a8c4e8")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 44, 0.88, new THREE.Color("#ffdca8")));
    this.lensflare.visible = !this.reducedMotion;
    this.sunLight.add(this.lensflare);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x7ca2d8, 0.9);
    this.rimLight.position.set(-28, 24, -26);
    this.scene.add(this.rimLight);

    this.pitLight = new THREE.PointLight(0xffad66, 20, 28, 1.8);
    this.pitLight.position.set(-4.5, -1.6, 3.2);
    this.scene.add(this.pitLight);

    this.plazaLight = new THREE.PointLight(0xf3c98a, 0, 28, 1.6);
    this.plazaLight.position.set(0, 2.8, 7.6);
    this.scene.add(this.plazaLight);

    this.roadLampLeft = new THREE.PointLight(0xffbf75, 0, 20, 1.7);
    this.roadLampLeft.position.set(-9.6, 4.2, 9.6);
    this.scene.add(this.roadLampLeft);

    this.roadLampRight = new THREE.PointLight(0xffbf75, 0, 22, 1.7);
    this.roadLampRight.position.set(9.6, 4.2, 9.6);
    this.scene.add(this.roadLampRight);

    this.crownLight = new THREE.PointLight(0xff6b2b, 0, 30, 1.8);
    this.crownLight.position.set(0, TOWER_HEIGHT + 2.5, 0);
    this.scene.add(this.crownLight);

    // Full photorealistic procedural PBR texture suite
    const concrete = createConcreteTextures();
    concrete.map.repeat.set(2, 6);
    concrete.normalMap.repeat.set(2, 6);
    concrete.roughnessMap.repeat.set(2, 6);
    this.extraTextures.push(concrete.map, concrete.bumpMap, concrete.normalMap, concrete.roughnessMap);

    const pavement = createPavementTextures();
    pavement.map.repeat.set(8, 2);
    pavement.normalMap.repeat.set(8, 2);
    pavement.roughnessMap.repeat.set(8, 2);
    this.extraTextures.push(pavement.map, pavement.normalMap, pavement.roughnessMap);

    const soil = createSoilGravelTextures();
    soil.map.repeat.set(16, 16);
    soil.normalMap.repeat.set(16, 16);
    soil.roughnessMap.repeat.set(16, 16);
    this.extraTextures.push(soil.map, soil.normalMap, soil.roughnessMap);

    const brushedSteel = createBrushedSteelTextures();
    brushedSteel.normalMap.repeat.set(2, 4);
    brushedSteel.roughnessMap.repeat.set(2, 4);
    this.extraTextures.push(brushedSteel.normalMap, brushedSteel.roughnessMap);

    const contactShadowTex = createContactShadowTexture();
    this.extraTextures.push(contactShadowTex);

    // Weathered concrete pit & climbing shear core materials
    const pitConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x767a80,
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    });
    applyArchitecturalWeathering(pitConcreteMat, {
      groundY: -PIT_DEPTH,
      dampHeight: 2.5,
      rainStrength: 0.34,
    });

    const coreConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x91969c,
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.84,
      metalness: 0.06,
    });
    applyArchitecturalWeathering(coreConcreteMat, {
      groundY: 0,
      dampHeight: 2.6,
      rainStrength: 0.28,
    });

    const soilGroundMat = new THREE.MeshStandardMaterial({
      color: 0x45413e,
      map: soil.map,
      normalMap: soil.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: soil.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    });

    // Wet-cured PCCP concrete roadway with specular puddle sheen catching dusk lamps & tower
    const roadMat = new THREE.MeshPhysicalMaterial({
      color: 0x6f757e,
      map: pavement.map,
      normalMap: pavement.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: pavement.roughnessMap,
      roughness: 0.44,
      metalness: 0.14,
      clearcoat: 0.38,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.25,
    });

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xa6abb1,
      roughnessMap: concrete.roughnessMap,
      roughness: 0.76,
      metalness: 0.14,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2c3440,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.36,
      metalness: 0.84,
    });

    const safetyOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.36,
      metalness: 0.36,
    });

    const brassMullionMat = new THREE.MeshStandardMaterial({
      color: 0xc9a870,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.3,
      metalness: 0.86,
    });

    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0xa4aeb9,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.32,
      metalness: 0.86,
    });

    this.cityWindowsMat = new THREE.MeshStandardMaterial({
      color: 0x212938,
      emissive: new THREE.Color(0xdcb878),
      emissiveIntensity: 0.05,
      roughness: 0.46,
      metalness: 0.52,
      envMapIntensity: 0.92,
    });

    // Build ground, excavation, PCCP roadway, dusk streetlamps, site props & city context
    this.buildSiteAndExcavation(soilGroundMat, pitConcreteMat, steelMat, safetyOrangeMat, roadMat);
    this.buildPccpRoadwayAndGrouting(roadMat, coreConcreteMat, steelMat, safetyOrangeMat);
    const lightPoolTex = this.createLightPoolTexture();
    this.extraTextures.push(lightPoolTex);
    this.roadLampsGroup = this.buildRoadwayLamps(steelMat, lightPoolTex);
    this.scene.add(this.roadLampsGroup);
    this.fieldOfficeGlowMat = this.buildSiteProps(coreConcreteMat, steelMat, safetyOrangeMat, galvSteelMat, contactShadowTex);
    this.safetyFenceGroup = this.buildSafetyPerimeter(safetyOrangeMat, steelMat);
    this.scene.add(this.safetyFenceGroup);
    this.buildSurroundingCity();

    // Shared clearcoated photovoltaic panel material for MSPV ground arrays & rooftop Solar PV
    const solarTex = this.createSolarPanelTexture();
    this.extraTextures.push(solarTex);
    const solarPanelMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: solarTex,
      roughness: 0.16,
      metalness: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 1.5,
    });
    this.buildGroundMspvArrays(solarPanelMat, galvSteelMat, coreConcreteMat, contactShadowTex);

    // Procedural tower root
    this.scene.add(this.proceduralRoot);
    this.proceduralRoot.add(this.towerGroup);

    // Grounded soft contact AO decal directly under tower footprint
    this.towerAoDecal = this.createAoDecal(contactShadowTex, TOWER_W + 7.5, TOWER_D + 7.0, 0.58);
    this.towerAoDecal.position.set(0, 0.04, 0);
    this.towerAoDecal.visible = false;
    this.scene.add(this.towerAoDecal);

    // Micro-beveled mat foundation rising inside excavation pit
    const matGeo = new RoundedBoxGeometry(PIT_WIDTH - 0.6, PIT_DEPTH, PIT_LENGTH - 0.6, 2, 0.14);
    this.matFoundation = new THREE.Mesh(matGeo, pitConcreteMat);
    this.matFoundation.position.y = -PIT_DEPTH * 0.5;
    this.matFoundation.receiveShadow = true;
    this.matFoundation.castShadow = true;
    this.towerGroup.add(this.matFoundation);

    // Central climbing shear core
    this.coreGroup = new THREE.Group();
    const coreGeo = new THREE.BoxGeometry(3.4, 1, 2.7);
    coreGeo.translate(0, 0.5, 0);
    this.coreMesh = new THREE.Mesh(coreGeo, coreConcreteMat);
    this.coreMesh.castShadow = true;
    this.coreMesh.receiveShadow = true;
    this.coreGroup.add(this.coreMesh);

    const ribGeo = new THREE.BoxGeometry(0.18, 1, 2.84);
    ribGeo.translate(0, 0.5, 0);
    for (const ox of [-0.95, 0, 0.95]) {
      const rib = new THREE.Mesh(ribGeo, steelMat);
      rib.position.x = ox;
      this.coreGroup.add(rib);
    }
    this.towerGroup.add(this.coreGroup);

    // 28 Instanced micro-beveled composite floor slabs
    const slabGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.06);
    this.slabsMesh = new THREE.InstancedMesh(slabGeo, slabMat, TOTAL_FLOORS);
    this.slabsMesh.castShadow = true;
    this.slabsMesh.receiveShadow = true;
    for (let i = 0; i < TOTAL_FLOORS; i++) {
      const isPodium = i < 2;
      const isSetback = i >= TOTAL_FLOORS - 3;
      const sx = isPodium ? TOWER_W + 1.4 : isSetback ? TOWER_W - 1.3 : TOWER_W;
      const sz = isPodium ? TOWER_D + 1.2 : isSetback ? TOWER_D - 1.0 : TOWER_D;
      const sy = isPodium ? 0.34 : 0.24;
      this.slabMeta.push({ y: (i + 1) * FLOOR_HEIGHT, sx, sz, sy });
      this.tmpObj.position.set(0, 0, 0);
      this.tmpObj.scale.set(0, 0, 0);
      this.tmpObj.updateMatrix();
      this.slabsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.slabsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.slabsMesh);

    // Instanced perimeter steel columns
    const colOffsets: [number, number][] = [];
    const hx = TOWER_W * 0.5 - 0.35;
    const hz = TOWER_D * 0.5 - 0.35;
    for (const x of [-hx, -hx * 0.5, 0, hx * 0.5, hx]) {
      colOffsets.push([x, hz], [x, -hz]);
    }
    for (const z of [-hz * 0.34, hz * 0.34]) {
      colOffsets.push([hx, z], [-hx, z]);
    }
    const colGeo = new THREE.BoxGeometry(0.28, FLOOR_HEIGHT, 0.28);
    this.columnsMesh = new THREE.InstancedMesh(colGeo, steelMat, colOffsets.length * TOTAL_FLOORS);
    this.columnsMesh.castShadow = true;
    this.columnsMesh.receiveShadow = true;
    let colIdx = 0;
    for (let f = 0; f < TOTAL_FLOORS; f++) {
      const inset = f >= TOTAL_FLOORS - 3 ? 0.88 : 1.0;
      for (const [cx, cz] of colOffsets) {
        this.columnMeta.push({ x: cx * inset, z: cz * inset, floor: f });
        this.tmpObj.position.set(0, 0, 0);
        this.tmpObj.scale.set(0, 0, 0);
        this.tmpObj.updateMatrix();
        this.columnsMesh.setMatrixAt(colIdx++, this.tmpObj.matrix);
      }
    }
    this.columnsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.columnsMesh);

    // Curtain wall with GLSL 3D Interior Room Parallax (traced behind clearcoat Fresnel glass)
    const facadeGeo = new THREE.BoxGeometry(TOWER_W + 0.14, 1, TOWER_D + 0.14);
    facadeGeo.translate(0, 0.5, 0);
    this.facadeMat = this.createInteriorParallaxFacadeMaterial();
    const roofCapMat = new THREE.MeshStandardMaterial({
      color: 0x1b212a,
      roughness: 0.72,
      metalness: 0.35,
    });
    this.facadeMesh = new THREE.Mesh(facadeGeo, [
      this.facadeMat,
      this.facadeMat,
      roofCapMat,
      roofCapMat,
      this.facadeMat,
      this.facadeMat,
    ]);
    this.facadeMesh.castShadow = true;
    this.facadeMesh.receiveShadow = true;
    this.towerGroup.add(this.facadeMesh);

    // Instanced warm anodized vertical mullions & horizontal transoms
    const mullionBaseW = 0.09;
    const fhx = (TOWER_W + 0.22) * 0.5;
    const fhz = (TOWER_D + 0.22) * 0.5;
    for (let f = 0; f < TOTAL_FLOORS - 3; f++) {
      for (let i = 0; i < 7; i++) {
        const x = lerp(-fhx, fhx, i / 6);
        this.mullionMeta.push({ x, z: fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x, z: -fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      for (let i = 1; i < 4; i++) {
        const z = lerp(-fhz, fhz, i / 4);
        this.mullionMeta.push({ x: fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x: -fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      this.mullionMeta.push({ x: 0, z: fhz, rotY: 0, floor: f, isHorizontal: true, width: TOWER_W + 0.24 });
      this.mullionMeta.push({ x: 0, z: -fhz, rotY: 0, floor: f, isHorizontal: true, width: TOWER_W + 0.24 });
      this.mullionMeta.push({ x: fhx, z: 0, rotY: Math.PI * 0.5, floor: f, isHorizontal: true, width: TOWER_D + 0.24 });
      this.mullionMeta.push({ x: -fhx, z: 0, rotY: Math.PI * 0.5, floor: f, isHorizontal: true, width: TOWER_D + 0.24 });
    }
    const mullionGeo = new THREE.BoxGeometry(1, 1, 1);
    this.mullionsMesh = new THREE.InstancedMesh(mullionGeo, brassMullionMat, this.mullionMeta.length);
    for (let i = 0; i < this.mullionMeta.length; i++) {
      this.tmpObj.scale.set(0, 0, 0);
      this.tmpObj.updateMatrix();
      this.mullionsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.mullionsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.mullionsMesh);

    // Crown parapet & mechanical penthouse beacon
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: new THREE.Color(0xff6b2b),
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.crownGroup = this.buildCrownAssembly(steelMat, brassMullionMat, coreConcreteMat, this.beaconMat);
    this.crownGroup.position.y = TOWER_HEIGHT;
    this.towerGroup.add(this.crownGroup);

    // Rooftop Solar PV array around mechanical penthouse
    this.rooftopSolarGroup = this.buildRooftopSolarArray(solarPanelMat, galvSteelMat);
    this.rooftopSolarGroup.position.y = TOWER_HEIGHT + 0.14;
    this.towerGroup.add(this.rooftopSolarGroup);

    // Warm plaza entrance glow bollards (Phase 4)
    this.plazaGlowGroup = this.buildPlazaLights();
    this.scene.add(this.plazaGlowGroup);

    // Twin articulated safety-orange tower cranes with diagonal cross-bracing & glowing cabs
    const craneA = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, contactShadowTex, {
      x: -7.7,
      z: -4.8,
      baseAngle: 0.55,
      slewDir: 1,
      phaseOffset: 0.2,
      mastScaleBase: 1.0,
    });
    const craneB = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, contactShadowTex, {
      x: 7.9,
      z: 5.0,
      baseAngle: -2.45,
      slewDir: -1,
      phaseOffset: 1.65,
      mastScaleBase: 0.86,
    });
    this.cranes.push(craneA, craneB);
    this.proceduralRoot.add(craneA.group, craneB.group);
    this.scene.add(craneA.aoDecal, craneB.aoDecal);

    // Dual CatmullRomCurve3 camera & look-at spline
    this.cameraCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19.5, 22.0, 21.5),
      new THREE.Vector3(-18.5, 11.5, 19.0),
      new THREE.Vector3(24.0, 14.5, 23.0),
      new THREE.Vector3(31.0, 24.5, 29.0),
      new THREE.Vector3(-27.5, 20.0, 44.0),
      new THREE.Vector3(-26.0, 18.5, 48.0),
    ]);

    this.targetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -3.2, 0.0),
      new THREE.Vector3(0.0, -1.8, 0.0),
      new THREE.Vector3(0.5, 11.0, 0.0),
      new THREE.Vector3(0.0, 15.8, 0.0),
      new THREE.Vector3(1.8, 16.5, 0.0),
      new THREE.Vector3(2.2, 16.8, 0.0),
    ]);

    // Optional non-blocking GLB hook (skips fetch unless explicitly enabled)
    this.tryLoadOptionalGlb();

    // Observers & listeners
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        this.isVisible = Boolean(entry?.isIntersecting);
        if (this.isVisible && this.isPageVisible) {
          this.renderFrame(0);
          if (!this.reducedMotion) this.startLoop();
        } else {
          this.stopLoop();
        }
      },
      { rootMargin: "200px" },
    );
    this.intersectionObserver.observe(this.container);

    this.handleVisibilityChange = () => {
      this.isPageVisible = document.visibilityState === "visible";
      if (this.isPageVisible && this.isVisible) {
        this.lastTime = performance.now();
        this.renderFrame(0);
        if (!this.reducedMotion) this.startLoop();
      } else {
        this.stopLoop();
      }
    };
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.handlePointerMove = (e: PointerEvent) => {
      if (this.reducedMotion) return;
      const rect = this.container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
      this.onContextLost?.();
    };
    this.canvas.addEventListener("webglcontextlost", this.handleContextLost, false);

    this.applySceneState(this.currentProgress);
    this.renderOnce(0);
    if (!this.reducedMotion) {
      this.startLoop();
    }
  }

  /**
   * MeshPhysicalMaterial with GLSL 3D Interior Room Parallax traced in world space
   * so recessed illuminated office rooms stay locked to real floors while the facade climbs.
   */
  private createInteriorParallaxFacadeMaterial(): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x152336,
      roughness: 0.14,
      metalness: 0.72,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 1.65,
    });

    const uniforms = this.facadeParallaxUniforms;
    mat.customProgramCacheKey = () => "8peaks-curtainwall-ipm-v1";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoomGlow = uniforms.uRoomGlow;
      shader.uniforms.uIpmTime = uniforms.uTime;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vIpmWorldPos;
          varying vec3 vIpmWorldNormal;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vec4 ipmWp = modelMatrix * vec4(transformed, 1.0);
          vIpmWorldPos = ipmWp.xyz;
          vIpmWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uRoomGlow;
          uniform float uIpmTime;
          varying vec3 vIpmWorldPos;
          varying vec3 vIpmWorldNormal;

          float ipmHash(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.5);
            return fract(p.x * p.y);
          }`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          vec3 ipmN = normalize(vIpmWorldNormal);
          float isZFace = step(0.5, abs(ipmN.z));
          float uWorld = mix(vIpmWorldPos.z, vIpmWorldPos.x, isZFace);
          float vWorld = vIpmWorldPos.y;

          float bayW = 2.65;
          float flH = 1.24;
          vec2 roomUv = vec2(fract(uWorld / bayW), fract(vWorld / flH));
          vec2 roomCell = floor(vec2(uWorld / bayW + (isZFace * 11.3), vWorld / flH));
          float floorIdx = floor(vWorld / flH);

          // Crisp dark anodized spandrel & vertical mullion frame mask
          float windowMask = smoothstep(0.15, 0.19, roomUv.y) * smoothstep(0.96, 0.92, roomUv.y) *
                             smoothstep(0.03, 0.06, roomUv.x) * smoothstep(0.97, 0.94, roomUv.x);

          // Project view ray into local 3D room box (x: [0,1], y: [0,1], z: [0, depth])
          vec3 viewDir = normalize(vIpmWorldPos - cameraPosition);
          vec3 tanX = isZFace > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
          vec3 tanZ = -ipmN;
          vec3 ray = vec3(
            dot(viewDir, tanX) / bayW,
            viewDir.y / flH,
            max(dot(viewDir, tanZ), 0.12)
          );

          float roomDepth = 0.72;
          float tBack = roomDepth / ray.z;
          float tFloor = (0.0 - roomUv.y) / min(ray.y, -0.001);
          float tCeil = (1.0 - roomUv.y) / max(ray.y, 0.001);
          float tSideX = (step(0.0, ray.x) - roomUv.x) / (abs(ray.x) > 0.001 ? ray.x : 0.001);

          float tHit = tBack;
          int hitPlane = 0; // 0=back, 1=ceil, 2=floor, 3=side
          if (ray.y > 0.001 && tCeil > 0.0 && tCeil < tHit) { tHit = tCeil; hitPlane = 1; }
          if (ray.y < -0.001 && tFloor > 0.0 && tFloor < tHit) { tHit = tFloor; hitPlane = 2; }
          if (abs(ray.x) > 0.001 && tSideX > 0.0 && tSideX < tHit) { tHit = tSideX; hitPlane = 3; }

          vec3 hitPos = vec3(roomUv, 0.0) + ray * tHit;
          float occ = ipmHash(roomCell);
          float isMechFloor = max(step(abs(floorIdx - 12.0), 0.1), step(abs(floorIdx - 24.0), 0.1));
          float isLit = step(0.42, occ) * (1.0 - isMechFloor);

          // Warm / neutral Kelvin architectural office palette
          vec3 warmCol = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.90, 0.72), ipmHash(roomCell + 3.1));
          float depthFade = 1.0 - clamp(hitPos.z / roomDepth, 0.0, 1.0) * 0.45;

          vec3 roomCol = vec3(0.03);
          if (hitPlane == 0) {
            // Back wall with subtle structural core divider silhouette
            float roomDivider = 0.72 + 0.28 * smoothstep(0.32, 0.36, abs(hitPos.x - 0.5));
            roomCol = warmCol * 0.48 * roomDivider * depthFade;
          } else if (hitPlane == 1) {
            // Ceiling with recessed linear LED troffer strip
            float ledStrip = smoothstep(0.18, 0.04, abs(hitPos.x - 0.5)) * smoothstep(0.62, 0.14, hitPos.z);
            roomCol = warmCol * (0.28 + ledStrip * 1.45) * depthFade;
          } else if (hitPlane == 2) {
            // Floor slab catching warm ceiling reflection
            roomCol = warmCol * 0.22 * depthFade;
          } else {
            // Side wall bay column
            roomCol = warmCol * 0.32 * depthFade;
          }

          // Subtle occasional closed blind
          float blind = step(0.76, ipmHash(roomCell + 7.7)) * smoothstep(0.52, 0.56, roomUv.y);
          float litMult = mix(1.0, 0.28, blind);

          // Fresnel suppresses interior glare at sharp grazing angles so sky reflection leads
          float fres = pow(1.0 - abs(dot(ipmN, viewDir)), 3.0);
          totalEmissiveRadiance += roomCol * isLit * litMult * windowMask * uRoomGlow * (1.0 - fres * 0.72);`,
        );
    };

    return mat;
  }

  private buildVolumetricGodRays(): { group: THREE.Group; mat: THREE.ShaderMaterial } {
    const group = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      vertexShader: GODRAY_VERT,
      fragmentShader: GODRAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: 0.0 },
        uColor: { value: new THREE.Color("#ffb56b") },
      },
    });

    const planeGeo = new THREE.PlaneGeometry(14, 52);
    for (let i = 0; i < 3; i++) {
      const ray = new THREE.Mesh(planeGeo, mat);
      ray.position.set(-4 + i * 5.2, 20, -2 + i * 2.1);
      ray.rotation.set(0.18, 0.55 + i * 0.38, -0.58);
      group.add(ray);
    }

    group.visible = false;
    return { group, mat };
  }

  private createAoDecal(tex: THREE.CanvasTexture, w: number, d: number, opacity: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI * 0.5;
    return mesh;
  }

  private buildAtmosphericDust(): { points: THREE.Points; mat: THREE.ShaderMaterial } {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    let seed = 8801;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 52;
      positions[i * 3 + 1] = 1 + rand() * 34;
      positions[i * 3 + 2] = (rand() - 0.5) * 38;
      phases[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#ffd09c") },
        uOpacity: { value: 0.4 },
      },
    });

    return { points: new THREE.Points(geo, mat), mat };
  }

  private buildSiteAndExcavation(
    soilMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
    curbMat: THREE.MeshPhysicalMaterial,
  ): void {
    const outer = 120;
    const hw = PIT_WIDTH * 0.5;
    const hd = PIT_LENGTH * 0.5;

    const northSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), soilMat);
    northSlab.position.set(0, -0.3, -(hd + (outer - hd) * 0.5));
    northSlab.receiveShadow = true;

    const southSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), soilMat);
    southSlab.position.set(0, -0.3, hd + (outer - hd) * 0.5);
    southSlab.receiveShadow = true;

    const westSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), soilMat);
    westSlab.position.set(-(hw + (outer - hw) * 0.5), -0.3, 0);
    westSlab.receiveShadow = true;

    const eastSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), soilMat);
    eastSlab.position.set(hw + (outer - hw) * 0.5, -0.3, 0);
    eastSlab.receiveShadow = true;

    this.scene.add(northSlab, southSlab, westSlab, eastSlab);

    // Beveled site concrete apron curbing
    const apronW = PIT_WIDTH + 4.4;
    const curbThickness = 2.2;
    const curbN = new THREE.Mesh(new RoundedBoxGeometry(apronW, 0.14, curbThickness, 2, 0.04), curbMat);
    curbN.position.set(0, 0.07, -(hd + curbThickness * 0.5));
    curbN.receiveShadow = true;
    const curbS = curbN.clone();
    curbS.position.z = hd + curbThickness * 0.5;
    const curbW = new THREE.Mesh(new RoundedBoxGeometry(curbThickness, 0.14, PIT_LENGTH, 2, 0.04), curbMat);
    curbW.position.set(-(hw + curbThickness * 0.5), 0.07, 0);
    curbW.receiveShadow = true;
    const curbE = curbW.clone();
    curbE.position.x = hw + curbThickness * 0.5;
    this.scene.add(curbN, curbS, curbW, curbE);

    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(PIT_WIDTH + 0.4, 0.5, PIT_LENGTH + 0.4), soilMat);
    pitFloor.position.y = -PIT_DEPTH - 0.25;
    pitFloor.receiveShadow = true;
    this.scene.add(pitFloor);

    const wallThick = 0.55;
    const wallN = new THREE.Mesh(new THREE.BoxGeometry(PIT_WIDTH + wallThick * 2, PIT_DEPTH, wallThick), concreteMat);
    wallN.position.set(0, -PIT_DEPTH * 0.5, -(hd + wallThick * 0.5));
    wallN.receiveShadow = true;
    const wallS = wallN.clone();
    wallS.position.z = hd + wallThick * 0.5;
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(wallThick, PIT_DEPTH, PIT_LENGTH), concreteMat);
    wallW.position.set(-(hw + wallThick * 0.5), -PIT_DEPTH * 0.5, 0);
    wallW.receiveShadow = true;
    const wallE = wallW.clone();
    wallE.position.x = hw + wallThick * 0.5;
    this.scene.add(wallN, wallS, wallW, wallE);

    const waleXGeo = new THREE.BoxGeometry(PIT_WIDTH - 0.2, 0.28, 0.3);
    const waleZGeo = new THREE.BoxGeometry(0.3, 0.28, PIT_LENGTH - 0.2);
    for (const wy of [-1.4, -3.2]) {
      const wn = new THREE.Mesh(waleXGeo, steelMat);
      wn.position.set(0, wy, -hd + 0.16);
      const ws = wn.clone();
      ws.position.z = hd - 0.16;
      const ww = new THREE.Mesh(waleZGeo, steelMat);
      ww.position.set(-hw + 0.16, wy, 0);
      const we = ww.clone();
      we.position.x = hw - 0.16;
      this.scene.add(wn, ws, ww, we);
    }

    const strutGeo = new THREE.BoxGeometry(4.6, 0.22, 0.22);
    for (const [cx, cz, ry] of [
      [-hw + 1.4, -hd + 1.4, Math.PI * 0.25],
      [hw - 1.4, -hd + 1.4, -Math.PI * 0.25],
      [-hw + 1.4, hd - 1.4, -Math.PI * 0.25],
      [hw - 1.4, hd - 1.4, Math.PI * 0.25],
    ]) {
      const strut = new THREE.Mesh(strutGeo, steelMat);
      strut.position.set(cx, -1.4, cz);
      strut.rotation.y = ry;
      strut.castShadow = true;
      this.scene.add(strut);
    }

    const caissons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10), concreteMat, 20);
    caissons.castShadow = true;
    caissons.receiveShadow = true;
    let cIdx = 0;
    for (let ix = 0; ix < 5; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        this.tmpObj.position.set(lerp(-6.2, 6.2, ix / 4), -PIT_DEPTH + 0.75, lerp(-4.5, 4.5, iz / 3));
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        caissons.setMatrixAt(cIdx++, this.tmpObj.matrix);
      }
    }
    caissons.instanceMatrix.needsUpdate = true;
    this.scene.add(caissons);

    const rebarCaps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.65, 8), orangeMat, 6);
    [
      [-6.2, -4.5],
      [6.2, -4.5],
      [-6.2, 4.5],
      [6.2, 4.5],
      [0, -1.5],
      [0, 1.5],
    ].forEach(([px, pz], idx) => {
      this.tmpObj.position.set(px, -PIT_DEPTH + 1.65, pz);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      rebarCaps.setMatrixAt(idx, this.tmpObj.matrix);
    });
    rebarCaps.instanceMatrix.needsUpdate = true;
    this.scene.add(rebarCaps);
  }

  private buildSiteProps(
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
    galvMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
  ): THREE.MeshBasicMaterial {
    // 1. Concrete jersey barriers flanking site entrance on PCCP road
    const barrierGeo = new RoundedBoxGeometry(2.4, 0.86, 0.56, 2, 0.08);
    const barriers = new THREE.InstancedMesh(barrierGeo, concreteMat, 6);
    barriers.castShadow = true;
    barriers.receiveShadow = true;
    const barrierPos: [number, number][] = [
      [-11.8, 9.2],
      [-9.1, 9.2],
      [-6.4, 9.2],
      [6.4, 9.2],
      [9.1, 9.2],
      [11.8, 9.2],
    ];
    barrierPos.forEach(([bx, bz], i) => {
      this.tmpObj.position.set(bx, 0.43, bz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      barriers.setMatrixAt(i, this.tmpObj.matrix);
    });
    barriers.instanceMatrix.needsUpdate = true;
    this.scene.add(barriers);

    // 2. Stacked steel rebar bundles on timber dunnage beside East solar pad
    const dunnageMat = new THREE.MeshStandardMaterial({ color: 0x5d452c, roughness: 0.92 });
    const rebarGroup = new THREE.Group();
    rebarGroup.position.set(11.6, 0, 7.2);
    for (const dx of [-1.2, 1.2]) {
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 1.4), dunnageMat);
      sleeper.position.set(dx, 0.08, 0);
      rebarGroup.add(sleeper);
    }
    const barGeo = new THREE.CylinderGeometry(0.055, 0.055, 4.4, 6);
    barGeo.rotateZ(Math.PI * 0.5);
    for (let r = 0; r < 6; r++) {
      const bar = new THREE.Mesh(barGeo, steelMat);
      bar.position.set(0, 0.22 + Math.floor(r / 3) * 0.12, -0.3 + (r % 3) * 0.26);
      bar.castShadow = true;
      rebarGroup.add(bar);
    }
    this.scene.add(rebarGroup);

    // 3. Lit 8Peaks field-office container on west apron
    const officeGroup = new THREE.Group();
    officeGroup.position.set(-14.6, 0, 6.2);
    officeGroup.rotation.y = 0.08;

    const shell = new THREE.Mesh(new RoundedBoxGeometry(4.8, 2.35, 2.2, 2, 0.06), galvMat);
    shell.position.y = 1.18;
    shell.castShadow = true;
    shell.receiveShadow = true;
    officeGroup.add(shell);

    // Safety-orange company fascia stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.86, 0.26, 2.26), orangeMat);
    stripe.position.y = 2.08;
    officeGroup.add(stripe);

    // Glowing dusk interior office windows
    const officeGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffd79e,
      transparent: true,
      opacity: 0.2,
    });
    for (const wx of [-1.25, 0.45]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.08), officeGlowMat);
      win.position.set(wx, 1.32, 1.12);
      officeGroup.add(win);
    }
    const officeAo = this.createAoDecal(contactShadowTex, 6.2, 3.6, 0.46);
    officeAo.position.set(0, 0.02, 0);
    officeGroup.add(officeAo);
    this.scene.add(officeGroup);

    return officeGlowMat;
  }

  private buildSafetyPerimeter(
    orangeMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    const hw = PIT_WIDTH * 0.5 + 0.25;
    const hd = PIT_LENGTH * 0.5 + 0.25;
    const railH = 0.92;

    const railX = new THREE.BoxGeometry(PIT_WIDTH + 0.6, 0.1, 0.08);
    const railZ = new THREE.BoxGeometry(0.08, 0.1, PIT_LENGTH + 0.6);

    const n = new THREE.Mesh(railX, orangeMat);
    n.position.set(0, railH, -hd);
    const s = n.clone();
    s.position.z = hd;
    const w = new THREE.Mesh(railZ, orangeMat);
    w.position.set(-hw, railH, 0);
    const e = w.clone();
    e.position.x = hw;
    group.add(n, s, w, e);

    const postGeo = new THREE.BoxGeometry(0.12, railH + 0.1, 0.12);
    for (const [px, pz] of [
      [-hw, -hd], [0, -hd], [hw, -hd],
      [-hw, hd], [0, hd], [hw, hd],
      [-hw, 0], [hw, 0],
    ]) {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(px, railH * 0.5, pz);
      group.add(p);
    }
    return group;
  }

  private buildSurroundingCity(): void {
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    blockGeo.translate(0, 0.5, 0);

    let seed = 4208;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const blocks: { x: number; z: number; sx: number; sy: number; sz: number }[] = [];
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
        // Clear full south/SW/SE foreground camera-to-tower corridor for unobstructed dusk & solar framing
        if (gz >= 2 && gx >= -2 && gx <= 2) continue;

        const dist = Math.hypot(gx, gz);
        if (dist > 5.6) continue;

        const x = gx * 14.5 + (rand() - 0.5) * 2.2;
        const z = gz * 13.8 + (rand() - 0.5) * 2.2;
        const sx = 6.5 + rand() * 5.2;
        const sz = 6.5 + rand() * 5.2;
        const tallFactor = dist < 2.9 ? 0.55 : dist < 4.2 ? 0.85 : 1.0;
        const rawHeight = (4.5 + rand() * 21.0) * tallFactor;
        const sy = z > 14 ? Math.min(rawHeight, 8.0) : rawHeight;
        blocks.push({ x, z, sx, sy, sz });
      }
    }

    const cityMesh = new THREE.InstancedMesh(blockGeo, this.cityWindowsMat, blocks.length);
    cityMesh.receiveShadow = true;
    cityMesh.castShadow = true;
    blocks.forEach((b, i) => {
      this.tmpObj.position.set(b.x, 0, b.z);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(b.sx, b.sy, b.sz);
      this.tmpObj.updateMatrix();
      cityMesh.setMatrixAt(i, this.tmpObj.matrix);
    });
    cityMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(cityMesh);
  }

  private buildCrownAssembly(
    steelMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    beaconMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();

    const pent = new THREE.Mesh(new RoundedBoxGeometry(6.8, 2.2, 4.9, 2, 0.1), concreteMat);
    pent.position.y = 1.1;
    pent.castShadow = true;
    group.add(pent);

    const cw = TOWER_W - 1.15;
    const cd = TOWER_D - 0.85;
    const parapetH = 1.75;
    const railThick = 0.24;
    const pN = new THREE.Mesh(new RoundedBoxGeometry(cw, parapetH, railThick, 2, 0.04), steelMat);
    pN.position.set(0, parapetH * 0.5, -cd * 0.5);
    const pS = pN.clone();
    pS.position.z = cd * 0.5;
    const pW = new THREE.Mesh(new RoundedBoxGeometry(railThick, parapetH, cd, 2, 0.04), steelMat);
    pW.position.set(-cw * 0.5, parapetH * 0.5, 0);
    const pE = pW.clone();
    pE.position.x = cw * 0.5;
    group.add(pN, pS, pW, pE);

    const trimH = 0.16;
    const tN = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.16, trimH, railThick + 0.12), brassMat);
    tN.position.set(0, parapetH + 0.06, -cd * 0.5);
    const tS = tN.clone();
    tS.position.z = cd * 0.5;
    const tW = new THREE.Mesh(new THREE.BoxGeometry(railThick + 0.12, trimH, cd + 0.16), brassMat);
    tW.position.set(-cw * 0.5, parapetH + 0.06, 0);
    const tE = tW.clone();
    tE.position.x = cw * 0.5;
    group.add(tN, tS, tW, tE);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 4.4, 8), steelMat);
    spire.position.set(0, 4.4, 0);
    group.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), beaconMat);
    beacon.position.set(0, 6.75, 0);
    group.add(beacon);

    return group;
  }

  private createSolarPanelTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d")!;

    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, "#0b1e3b");
    grad.addColorStop(0.5, "#153461");
    grad.addColorStop(1, "#09182e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    const cw = 512 / 10;
    const ch = 256 / 4;
    ctx.strokeStyle = "rgba(190, 214, 240, 0.62)";
    ctx.lineWidth = 2;
    for (let c = 1; c < 10; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 256);
      ctx.stroke();
    }
    for (let r = 1; r < 4; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(512, r * ch);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(218, 232, 248, 0.22)";
    ctx.lineWidth = 1;
    for (let c = 0; c < 10; c++) {
      for (const offset of [0.33, 0.66]) {
        ctx.beginPath();
        ctx.moveTo(c * cw + cw * offset, 0);
        ctx.lineTo(c * cw + cw * offset, 256);
        ctx.stroke();
      }
    }

    ctx.strokeStyle = "#bcc6d2";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  private buildPccpRoadwayAndGrouting(
    roadMat: THREE.MeshPhysicalMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
  ): void {
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x22272f, roughness: 0.96 });

    const roadW = 46;
    const roadD = 4.6;
    const roadZ = 11.4;
    const pccpRoad = new THREE.Mesh(new RoundedBoxGeometry(roadW, 0.16, roadD, 2, 0.03), roadMat);
    pccpRoad.position.set(0, 0.08, roadZ);
    pccpRoad.receiveShadow = true;
    this.scene.add(pccpRoad);

    const joints = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, roadD - 0.1), jointMat, 11);
    for (let i = 0; i < 11; i++) {
      this.tmpObj.position.set(lerp(-20, 20, i / 10), 0.17, roadZ);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      joints.setMatrixAt(i, this.tmpObj.matrix);
    }
    joints.instanceMatrix.needsUpdate = true;
    this.scene.add(joints);

    const gutterCurb = new THREE.Mesh(new RoundedBoxGeometry(roadW, 0.24, 0.55, 2, 0.05), concreteMat);
    gutterCurb.position.set(0, 0.12, roadZ - roadD * 0.5 - 0.28);
    gutterCurb.receiveShadow = true;
    gutterCurb.castShadow = true;
    this.scene.add(gutterCurb);

    const gutterChannel = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.06, 0.42), jointMat);
    gutterChannel.position.set(0, 0.03, roadZ - roadD * 0.5 - 0.72);
    this.scene.add(gutterChannel);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.02, 0.16), orangeMat);
    stripe.position.set(0, 0.17, roadZ - roadD * 0.5 + 0.22);
    this.scene.add(stripe);

    const padCoords: [number, number][] = [];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) padCoords.push([12.6 + ix * 3.4, -3.6 + iz * 4.2]);
    }
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) padCoords.push([-16.8 + ix * 3.8, -1.8 + iz * 4.4]);
    }

    const grouts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.42, 0.46, 10), concreteMat, padCoords.length);
    const collars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 8), steelMat, padCoords.length);
    grouts.receiveShadow = true;
    grouts.castShadow = true;

    padCoords.forEach(([px, pz], idx) => {
      this.tmpObj.position.set(px, 0.22, pz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      grouts.setMatrixAt(idx, this.tmpObj.matrix);

      this.tmpObj.position.set(px, 0.5, pz);
      this.tmpObj.updateMatrix();
      collars.setMatrixAt(idx, this.tmpObj.matrix);
    });
    grouts.instanceMatrix.needsUpdate = true;
    collars.instanceMatrix.needsUpdate = true;
    this.scene.add(grouts, collars);
  }

  private createLightPoolTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, "rgba(255, 224, 176, 0.92)");
    grad.addColorStop(0.35, "rgba(255, 186, 102, 0.45)");
    grad.addColorStop(0.7, "rgba(255, 152, 68, 0.12)");
    grad.addColorStop(1.0, "rgba(255, 152, 68, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildRoadwayLamps(
    steelMat: THREE.MeshStandardMaterial,
    lightPoolTex: THREE.CanvasTexture,
  ): THREE.Group {
    const group = new THREE.Group();
    const bulbMat = new THREE.MeshBasicMaterial({
      color: 0xffd196,
      transparent: true,
      opacity: 0.0,
    });
    const poolMat = new THREE.MeshBasicMaterial({
      map: lightPoolTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 4.2, 8);
    const armGeo = new THREE.BoxGeometry(0.1, 0.08, 0.9);
    const headGeo = new THREE.BoxGeometry(0.45, 0.08, 0.22);
    const poolGeo = new THREE.PlaneGeometry(7.2, 5.2);

    for (const x of [-16, -9.6, -3.2, 3.2, 9.6, 16]) {
      const pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.set(x, 2.1, 8.92);
      pole.castShadow = true;

      const arm = new THREE.Mesh(armGeo, steelMat);
      arm.position.set(x, 4.18, 9.35);

      const head = new THREE.Mesh(headGeo, bulbMat);
      head.position.set(x, 4.12, 9.75);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI * 0.5;
      pool.position.set(x, 0.19, 10.6);

      group.add(pole, arm, head, pool);
    }

    group.userData.bulbMat = bulbMat;
    group.userData.poolMat = poolMat;
    return group;
  }

  private buildGroundMspvArrays(
    solarPanelMat: THREE.MeshPhysicalMaterial,
    galvMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
  ): void {
    const buildMspvRow = (cx: number, cz: number, width: number) => {
      const row = new THREE.Group();
      row.position.set(cx, 0, cz);

      for (const px of [-width * 0.36, 0, width * 0.36]) {
        const footing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.32, 8), concreteMat);
        footing.position.set(px, 0.16, 0);
        row.add(footing);

        const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.35, 0.11), galvMat);
        frontPost.position.set(px, 0.68, 0.55);
        frontPost.castShadow = true;
        row.add(frontPost);

        const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.05, 0.11), galvMat);
        rearPost.position.set(px, 1.02, -0.55);
        rearPost.castShadow = true;
        row.add(rearPost);

        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 0.06), galvMat);
        brace.position.set(px, 1.05, 0);
        brace.rotation.x = 0.85;
        row.add(brace);
      }

      const tiltGroup = new THREE.Group();
      tiltGroup.position.set(0, 1.68, 0);
      tiltGroup.rotation.x = 0.38;

      const railGeo = new THREE.BoxGeometry(width + 0.3, 0.08, 0.1);
      const railFront = new THREE.Mesh(railGeo, galvMat);
      railFront.position.set(0, -0.05, 0.65);
      const railRear = new THREE.Mesh(railGeo, galvMat);
      railRear.position.set(0, -0.05, -0.65);
      tiltGroup.add(railFront, railRear);

      const panelMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 2.35), solarPanelMat);
      panelMesh.castShadow = true;
      panelMesh.receiveShadow = true;
      tiltGroup.add(panelMesh);

      row.add(tiltGroup);
      row.visible = false;
      this.scene.add(row);
      this.mspvRowGroups.push(row);

      const ao = this.createAoDecal(contactShadowTex, width + 1.8, 4.1, 0.42);
      ao.position.set(cx, 0.03, cz);
      ao.visible = false;
      this.scene.add(ao);
      this.mspvAoDecals.push(ao);
    };

    buildMspvRow(16.0, -3.6, 8.2);
    buildMspvRow(16.0, 0.6, 8.2);
    buildMspvRow(16.0, 4.8, 8.2);
    buildMspvRow(-14.9, -1.8, 6.2);
    buildMspvRow(-14.9, 2.6, 6.2);
  }

  private buildRooftopSolarArray(
    solarPanelMat: THREE.MeshPhysicalMaterial,
    galvMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    for (const rz of [-2.95, 2.95]) {
      const rack = new THREE.Group();
      rack.position.set(0, 0, rz);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.16), galvMat);
      rail.position.y = 0.25;
      rack.add(rail);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.06, 1.35), solarPanelMat);
      panel.position.y = 0.56;
      panel.rotation.x = 0.28;
      panel.castShadow = true;
      panel.receiveShadow = true;
      rack.add(panel);

      group.add(rack);
    }
    group.visible = false;
    return group;
  }

  private buildPlazaLights(): THREE.Group {
    const group = new THREE.Group();
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xe8c988,
      transparent: true,
      opacity: 0.0,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      roughness: 0.6,
      metalness: 0.6,
    });

    for (const [x, z] of [
      [-5.2, 6.2],
      [-2.2, 6.2],
      [2.2, 6.2],
      [5.2, 6.2],
      [-7.2, 2.8],
      [7.2, -2.8],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), postMat);
      post.position.set(x, 0.575, z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), glowMat);
      cap.position.set(x, 1.18, z);
      group.add(post, cap);
    }

    group.userData.glowMat = glowMat;
    return group;
  }

  private buildTowerCrane(
    orangeMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
    cfg: {
      x: number;
      z: number;
      baseAngle: number;
      slewDir: number;
      phaseOffset: number;
      mastScaleBase: number;
    },
  ): CraneRig {
    const group = new THREE.Group();
    group.position.set(cfg.x, -0.1, cfg.z);

    const plinth = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.2, 1.9, 2, 0.08), concreteMat);
    plinth.position.y = -0.3;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    group.add(plinth);

    // Lattice mast with instanced diagonal cross-bracing struts
    const mastGroup = new THREE.Group();
    const chordGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
    chordGeo.translate(0, 0.5, 0);
    for (const [cx, cz] of [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ]) {
      const chord = new THREE.Mesh(chordGeo, orangeMat);
      chord.position.set(cx, 0, cz);
      chord.castShadow = true;
      mastGroup.add(chord);
    }

    const ringGeo = new THREE.BoxGeometry(0.98, 0.06, 0.98);
    for (const ry of [0.25, 0.5, 0.75, 0.98]) {
      const ring = new THREE.Mesh(ringGeo, steelMat);
      ring.position.y = ry;
      mastGroup.add(ring);
    }

    // 16 instanced diagonal lattice braces (4 bays × 4 sides) inside the mast unit
    const diagLen = Math.hypot(0.84, 0.25);
    const diagGeo = new THREE.BoxGeometry(0.045, diagLen, 0.045);
    const diagMesh = new THREE.InstancedMesh(diagGeo, orangeMat, 16);
    const diagAngle = Math.atan2(0.84, 0.25);
    let dIdx = 0;
    for (let bay = 0; bay < 4; bay++) {
      const by = bay * 0.25 + 0.125;
      const sign = bay % 2 === 0 ? 1 : -1;
      // Front/back faces
      for (const fz of [-0.42, 0.42]) {
        this.tmpObj.position.set(0, by, fz);
        this.tmpObj.rotation.set(0, 0, sign * diagAngle);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        diagMesh.setMatrixAt(dIdx++, this.tmpObj.matrix);
      }
      // Left/right faces
      for (const fx of [-0.42, 0.42]) {
        this.tmpObj.position.set(fx, by, 0);
        this.tmpObj.rotation.set(sign * diagAngle, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        diagMesh.setMatrixAt(dIdx++, this.tmpObj.matrix);
      }
    }
    diagMesh.instanceMatrix.needsUpdate = true;
    mastGroup.add(diagMesh);
    group.add(mastGroup);

    const slewGroup = new THREE.Group();
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.18, 1.38, 1.18, 2, 0.06), orangeMat);
    cab.position.set(0.35, 0.65, 0.7);
    cab.castShadow = true;
    slewGroup.add(cab);

    // Glazed operator cab window with warm interior dusk glow
    const cabGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffd292,
      transparent: true,
      opacity: 0.22,
    });
    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.6, 0.1), cabGlowMat);
    glassStrip.position.set(0.35, 0.8, 1.28);
    slewGroup.add(glassStrip);

    const jibLower = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.24, 0.82), orangeMat);
    jibLower.position.set(6.15, 1.15, 0);
    jibLower.castShadow = true;
    slewGroup.add(jibLower);

    const jibUpper = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.16, 0.24), orangeMat);
    jibUpper.position.set(5.85, 1.9, 0);
    jibUpper.castShadow = true;
    slewGroup.add(jibUpper);

    const cjib = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.26, 0.95), orangeMat);
    cjib.position.set(-2.7, 1.15, 0);
    cjib.castShadow = true;
    slewGroup.add(cjib);

    const counterweight = new THREE.Mesh(new RoundedBoxGeometry(1.85, 1.08, 1.2, 2, 0.06), concreteMat);
    counterweight.position.set(-4.45, 1.28, 0);
    counterweight.castShadow = true;
    slewGroup.add(counterweight);

    const apexH = 3.2;
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.65, apexH, 4), orangeMat);
    apex.rotation.y = Math.PI * 0.25;
    apex.position.set(0, 1.2 + apexH * 0.5, 0);
    apex.castShadow = true;
    slewGroup.add(apex);

    const upAxis = new THREE.Vector3(0, 1, 0);
    const makeStay = (from: THREE.Vector3, to: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(to, from);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), steelMat);
      mesh.position.copy(from).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
      return mesh;
    };
    const apexPoint = new THREE.Vector3(0, 1.2 + apexH - 0.15, 0);
    slewGroup.add(makeStay(apexPoint, new THREE.Vector3(9.2, 1.85, 0)));
    slewGroup.add(makeStay(apexPoint, new THREE.Vector3(-4.4, 1.28, 0)));

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff4f24,
      emissive: new THREE.Color(0xff4f24),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beaconMat);
    beacon.position.set(0, 1.2 + apexH + 0.15, 0);
    slewGroup.add(beacon);

    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(7.6, 0.96, 0);
    trolleyGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.72), steelMat));

    const cableGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    cableGeo.translate(0, -0.5, 0);
    const hookCable = new THREE.Mesh(cableGeo, steelMat);
    hookCable.scale.y = 5.0;
    trolleyGroup.add(hookCable);

    // Suspended articulated steel I-beam load
    const hookBlock = new THREE.Group();
    hookBlock.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.3), orangeMat));
    const iBeam = new THREE.Group();
    iBeam.position.y = -0.68;
    const flangeTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 0.32), steelMat);
    flangeTop.position.y = 0.13;
    const web = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.07), steelMat);
    const flangeBot = flangeTop.clone();
    flangeBot.position.y = -0.13;
    iBeam.add(flangeTop, web, flangeBot);
    hookBlock.add(iBeam);
    hookBlock.position.y = -5.0;
    trolleyGroup.add(hookBlock);

    slewGroup.add(trolleyGroup);
    group.add(slewGroup);

    const aoDecal = this.createAoDecal(contactShadowTex, 4.4, 4.4, 0.48);
    aoDecal.position.set(cfg.x, 0.03, cfg.z);
    aoDecal.visible = false;

    return {
      group,
      mastGroup,
      slewGroup,
      trolleyGroup,
      hookCable,
      hookBlock,
      beaconMat,
      cabGlowMat,
      aoDecal,
      baseAngle: cfg.baseAngle,
      slewDir: cfg.slewDir,
      phaseOffset: cfg.phaseOffset,
      mastScaleBase: cfg.mastScaleBase,
    };
  }

  private async tryLoadOptionalGlb(): Promise<void> {
    const loaded = await loadOptionalGlb("/models/8peaks-tower.glb", {
      dracoDecoderPath: "/draco/",
    });
    if (!loaded || this.disposed) {
      if (loaded) disposeObject3D(loaded);
      return;
    }

    const box = new THREE.Box3().setFromObject(loaded);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    loaded.scale.setScalar(TOWER_HEIGHT / maxDim);

    const scaledBox = new THREE.Box3().setFromObject(loaded);
    const center = scaledBox.getCenter(new THREE.Vector3());
    loaded.position.set(-center.x, -scaledBox.min.y, -center.z);
    loaded.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    this.glbGroup = loaded;
    this.scene.add(loaded);
    this.proceduralRoot.visible = false;
    this.applySceneState(this.currentProgress);
    this.renderOnce(0);
  }

  public setTargetProgress(progress: number): void {
    this.targetProgress = clamp01(progress);
    if (this.reducedMotion) {
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    }
  }

  public setReducedMotion(reduced: boolean): void {
    if (this.reducedMotion === reduced) return;
    this.reducedMotion = reduced;
    this.dustPoints.visible = !reduced;
    this.lensflare.visible = !reduced;
    if (reduced) {
      this.stopLoop();
      this.godRayGroup.visible = false;
      this.pointerX = 0;
      this.pointerY = 0;
      this.smoothPointerX = 0;
      this.smoothPointerY = 0;
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    } else if (this.isVisible && this.isPageVisible) {
      this.lastTime = performance.now();
      this.startLoop();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const isMobile = window.innerWidth < 768;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.pipeline.setSize(width, height);
    this.renderOnce(0);
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed || this.reducedMotion) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed || !this.isVisible || !this.isPageVisible || this.reducedMotion) {
        this.rafId = null;
        return;
      }
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.renderFrame(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderOnce(dt: number): void {
    if (this.disposed) return;
    this.pipeline.render(dt);
  }

  private renderFrame(dt: number): void {
    this.elapsed += dt;
    if (this.getProgress) {
      this.targetProgress = clamp01(this.getProgress());
    }
    const damp = 1 - Math.exp(-8 * dt);
    this.currentProgress += (this.targetProgress - this.currentProgress) * damp;
    if (Math.abs(this.targetProgress - this.currentProgress) < 0.0001) {
      this.currentProgress = this.targetProgress;
    }

    const pDamp = 1 - Math.exp(-5 * dt);
    this.smoothPointerX += (this.pointerX - this.smoothPointerX) * pDamp;
    this.smoothPointerY += (this.pointerY - this.smoothPointerY) * pDamp;

    this.applySceneState(this.currentProgress);
    this.renderOnce(dt);
  }

  private applySceneState(p: number): void {
    const telemetry = computeTimelapseTelemetry(p);
    const key = `${telemetry.phase}|${telemetry.day}|${telemetry.elevationLabel}`;
    if (key !== this.lastTelemetryKey) {
      this.lastTelemetryKey = key;
      this.onTelemetry?.(telemetry);
    }

    // 2. Atmospheric sky dome, fog, sun, volumetric god-rays & bloom intensity
    const toMorning = smoothstep(0.18, 0.44, p);
    const toGolden = smoothstep(0.48, 0.72, p);
    const toDusk = smoothstep(0.72, 0.94, p);
    const duskGlow = smoothstep(0.70, 0.92, p);

    this.pipeline.setBloomIntensity(lerp(0.24, 0.72, Math.max(toGolden, duskGlow)));

    this.tmpColor.copy(this.dawnHorizon).lerp(this.morningHorizon, toMorning);
    this.tmpColor.lerp(this.goldenHorizon, toGolden);
    this.tmpColor.lerp(this.duskHorizon, toDusk);
    this.bgColor.copy(this.tmpColor);
    this.fog.color.copy(this.tmpColor);
    this.fog.density = lerp(0.0095, 0.0068, toMorning * 0.5) + toDusk * 0.0024;

    const sunAz = lerp(-0.5, 1.85, p);
    const sunEl = 16 + Math.sin(clamp01(p * 1.15) * Math.PI) * 26 - toDusk * 14;
    this.sunLight.position.set(
      Math.cos(sunAz) * 38,
      Math.max(9, sunEl),
      Math.sin(sunAz) * 32 + 12,
    );
    this.tmpSunDir.copy(this.sunLight.position).normalize();

    this.skyMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
    this.skyMat.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.skyMat.uniforms.uMorning.value = toMorning;
    this.skyMat.uniforms.uGolden.value = toGolden;
    this.skyMat.uniforms.uDusk.value = toDusk;
    this.skyMat.uniforms.uHorizonColor.value.copy(this.tmpColor);

    this.lensflare.visible = !this.reducedMotion && toDusk < 0.78;

    const rayOpacity = this.reducedMotion ? 0 : toGolden * (1 - toDusk * 0.92) * 0.14 * 1.4;
    this.godRayGroup.visible = rayOpacity > 0.005;
    this.godRayMat.uniforms.uOpacity.value = rayOpacity;

    this.dustMat.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.dustMat.uniforms.uColor.value.set(toDusk > 0.5 ? "#9db6e6" : toGolden > 0.4 ? "#ffbf7d" : "#dce6f2");
    this.dustMat.uniforms.uOpacity.value = lerp(0.28, 0.48, toGolden) * (1 - toDusk * 0.4);

    this.tmpColor2.copy(this.dawnSunColor).lerp(this.morningSunColor, toMorning);
    this.tmpColor2.lerp(this.goldenSunColor, toGolden);
    this.tmpColor2.lerp(this.duskSunColor, toDusk);
    this.sunLight.color.copy(this.tmpColor2);
    this.sunLight.intensity = lerp(2.2, 2.85, toMorning) - toDusk * 1.65;

    this.tmpColor2.copy(this.dawnHemiSky).lerp(this.goldenHemiSky, toGolden * (1 - toDusk));
    this.tmpColor2.lerp(this.duskHemiSky, toDusk);
    this.hemiLight.color.copy(this.tmpColor2);
    this.hemiLight.intensity = lerp(0.82, 0.44, toDusk);

    this.rimLight.intensity = lerp(0.8, 1.25, toDusk);
    this.rimLight.color.setHex(toDusk > 0.5 ? 0x6b8fd4 : 0x9ab8e0);

    const matFill = smoothstep(0.18, 0.34, p);
    this.pitLight.intensity = 22 * (1 - matFill);

    this.plazaLight.intensity = 22 * duskGlow;
    this.roadLampLeft.intensity = 18 * duskGlow;
    this.roadLampRight.intensity = 20 * duskGlow;
    this.fieldOfficeGlowMat.opacity = lerp(0.22, 0.96, duskGlow);

    const plazaGlowMat = this.plazaGlowGroup.userData.glowMat as THREE.MeshBasicMaterial | undefined;
    if (plazaGlowMat) plazaGlowMat.opacity = duskGlow * 0.95;
    this.plazaGlowGroup.visible = duskGlow > 0.01;

    const bulbMat = this.roadLampsGroup.userData.bulbMat as THREE.MeshBasicMaterial | undefined;
    const poolMat = this.roadLampsGroup.userData.poolMat as THREE.MeshBasicMaterial | undefined;
    if (bulbMat) bulbMat.opacity = duskGlow;
    if (poolMat) poolMat.opacity = duskGlow * 0.52;

    this.cityWindowsMat.emissiveIntensity = lerp(0.03, 0.28, duskGlow);

    // 3. Camera dual-spline pose + subtle pointer parallax
    this.cameraCurve.getPointAt(p, this.tmpVec);
    this.targetCurve.getPointAt(p, this.tmpTarget);

    if (!this.reducedMotion) {
      this.camRight.subVectors(this.tmpTarget, this.tmpVec).cross(this.worldUp).normalize();
      this.tmpVec.addScaledVector(this.camRight, this.smoothPointerX * 1.45);
      this.tmpVec.y += -this.smoothPointerY * 0.72;
    }

    this.camera.position.copy(this.tmpVec);
    this.camera.lookAt(this.tmpTarget);

    if (this.glbGroup) {
      const rise = smoothstep(0.2, 0.85, p);
      this.glbGroup.scale.setScalar(Math.max(0.01, rise));
      this.glbGroup.visible = rise > 0.01;
      return;
    }

    // 4. Mat foundation, grounded tower AO decal & safety perimeter
    this.matFoundation.visible = matFill > 0.01;
    this.matFoundation.scale.set(1, Math.max(0.01, matFill), 1);
    this.matFoundation.position.y = -PIT_DEPTH + PIT_DEPTH * matFill * 0.5;
    this.towerAoDecal.visible = matFill > 0.45;
    this.safetyFenceGroup.visible = p < 0.72;

    // 5. Climbing concrete shear core
    const coreProgress = smoothstep(0.24, 0.62, p);
    this.coreGroup.visible = coreProgress > 0.005;
    this.coreGroup.scale.set(1, Math.max(0.01, coreProgress * (TOWER_HEIGHT + 1.4)), 1);

    // 6. 28 Instanced micro-beveled composite floor slabs
    const slabProgGlobal = smoothstep(0.28, 0.66, p);
    for (let i = 0; i < TOTAL_FLOORS; i++) {
      const local = easeOutCubic((slabProgGlobal - (i / TOTAL_FLOORS) * 0.88) / 0.14);
      if (local <= 0.001) {
        this.tmpObj.position.set(0, 0, 0);
        this.tmpObj.scale.set(0, 0, 0);
      } else {
        const meta = this.slabMeta[i];
        this.tmpObj.position.set(0, meta.y - meta.sy * 0.5 + (1 - local) * 0.8, 0);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(meta.sx * (0.94 + 0.06 * local), meta.sy, meta.sz * (0.94 + 0.06 * local));
      }
      this.tmpObj.updateMatrix();
      this.slabsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.slabsMesh.instanceMatrix.needsUpdate = true;

    // 7. Instanced perimeter steel columns
    const colProgGlobal = smoothstep(0.26, 0.64, p);
    for (let i = 0; i < this.columnMeta.length; i++) {
      const meta = this.columnMeta[i];
      const local = easeOutCubic((colProgGlobal - (meta.floor / TOTAL_FLOORS) * 0.88) / 0.12);
      if (local <= 0.001) {
        this.tmpObj.scale.set(0, 0, 0);
      } else {
        this.tmpObj.position.set(meta.x, meta.floor * FLOOR_HEIGHT + FLOOR_HEIGHT * local * 0.5, meta.z);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, local, 1);
      }
      this.tmpObj.updateMatrix();
      this.columnsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.columnsMesh.instanceMatrix.needsUpdate = true;

    // 8. Climbing 3D interior-parallax glass curtain wall + warm anodized mullions
    const skinProg = smoothstep(0.46, 0.82, p);
    const skinHeight = skinProg * (TOWER_HEIGHT - FLOOR_HEIGHT * 0.2);
    this.facadeMesh.visible = skinProg > 0.005;
    this.facadeMesh.scale.set(1, Math.max(0.01, skinHeight), 1);

    const windowGlow = smoothstep(0.66, 0.92, p);
    this.facadeParallaxUniforms.uRoomGlow.value = lerp(0.14, 1.65, windowGlow);
    this.facadeParallaxUniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.facadeMat.envMapIntensity = lerp(1.65, 1.12, windowGlow);

    for (let i = 0; i < this.mullionMeta.length; i++) {
      const meta = this.mullionMeta[i];
      const local = easeOutCubic((skinProg - (meta.floor / (TOTAL_FLOORS - 3)) * 0.9) / 0.1);
      if (local <= 0.001) {
        this.tmpObj.scale.set(0, 0, 0);
      } else if (meta.isHorizontal) {
        this.tmpObj.position.set(meta.x, (meta.floor + 1) * FLOOR_HEIGHT, meta.z);
        this.tmpObj.rotation.set(0, meta.rotY, 0);
        this.tmpObj.scale.set(meta.width * local, 0.1, 0.14);
      } else {
        this.tmpObj.position.set(meta.x, meta.floor * FLOOR_HEIGHT + FLOOR_HEIGHT * local * 0.5, meta.z);
        this.tmpObj.rotation.set(0, meta.rotY, 0);
        this.tmpObj.scale.set(meta.width, FLOOR_HEIGHT * local, 0.16);
      }
      this.tmpObj.updateMatrix();
      this.mullionsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.mullionsMesh.instanceMatrix.needsUpdate = true;

    // 9. Crown parapet, rooftop Solar PV & MSPV ground arrays
    const crownReveal = smoothstep(0.64, 0.78, p);
    this.crownGroup.visible = crownReveal > 0.01;
    this.crownGroup.scale.set(1, Math.max(0.01, easeOutCubic(crownReveal)), 1);

    const roofPvReveal = smoothstep(0.66, 0.84, p);
    this.rooftopSolarGroup.visible = roofPvReveal > 0.01;
    this.rooftopSolarGroup.scale.set(1, Math.max(0.01, easeOutCubic(roofPvReveal)), 1);

    for (let i = 0; i < this.mspvRowGroups.length; i++) {
      const start = 0.52 + (i / this.mspvRowGroups.length) * 0.22;
      const local = easeOutCubic((p - start) / 0.1);
      const row = this.mspvRowGroups[i];
      const ao = this.mspvAoDecals[i];
      row.visible = local > 0.01;
      ao.visible = local > 0.05;
      if (local > 0.01) {
        row.scale.set(1, Math.max(0.05, local), 1);
        ao.scale.set(local, local, 1);
      }
    }

    const beaconPulse = this.reducedMotion ? 1.0 : 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.1));
    this.beaconMat.emissiveIntensity = duskGlow * 3.2 * beaconPulse;
    this.crownLight.intensity = duskGlow * 14 * beaconPulse;

    // 10. Twin climbing & slewing safety-orange cranes (retract in Phase 4)
    const craneDeploy = smoothstep(0.14, 0.28, p);
    const craneRetract = smoothstep(0.76, 0.9, p);
    const cranePresence = craneDeploy * (1 - craneRetract);
    const craneClimb = smoothstep(0.24, 0.66, p);

    for (const crane of this.cranes) {
      if (cranePresence <= 0.01) {
        crane.group.visible = false;
        crane.aoDecal.visible = false;
        continue;
      }
      crane.group.visible = true;
      crane.aoDecal.visible = true;
      const targetMastH = lerp(8.5, TOWER_HEIGHT + 6.4, craneClimb) * crane.mastScaleBase;
      const currentMastH = Math.max(0.2, targetMastH * (1 - craneRetract * 0.72));
      crane.mastGroup.scale.set(1, currentMastH, 1);
      crane.slewGroup.position.y = currentMastH;

      const idleSlew = this.reducedMotion
        ? 0
        : Math.sin(this.elapsed * 0.38 + crane.phaseOffset) * 0.24 * crane.slewDir;
      crane.slewGroup.rotation.y = crane.baseAngle + p * Math.PI * 1.15 * crane.slewDir + idleSlew;

      crane.trolleyGroup.position.x = this.reducedMotion
        ? 7.2
        : 6.2 + Math.sin(this.elapsed * 0.55 + crane.phaseOffset) * 2.3;

      const dropLen = this.reducedMotion
        ? 4.6
        : 4.2 + Math.cos(this.elapsed * 0.7 + crane.phaseOffset) * 1.4;
      crane.hookCable.scale.y = dropLen;
      crane.hookBlock.position.y = -dropLen;

      crane.cabGlowMat.opacity = lerp(0.18, 0.92, Math.max(toGolden * 0.6, duskGlow));
      crane.beaconMat.emissiveIntensity = this.reducedMotion
        ? 1.8
        : 1.0 + 1.2 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.4 + crane.phaseOffset));
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);

    this.lensflare.dispose();
    this.pipeline.dispose();
    disposeObject3D(this.scene);
    for (const tex of this.extraTextures) {
      tex.dispose();
    }
    this.envMap.dispose();
    this.renderer.dispose();
  }
}
