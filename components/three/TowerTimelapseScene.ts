import * as THREE from "three";
import { disposeObject3D } from "@/lib/three/dispose";
import {
  createArchitecturalEnvMap,
  createConcreteTextures,
  createWindowGlowTexture,
} from "@/lib/three/materials";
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
    const pct = Math.round(lerp(0, 30, local));
    return { phase: 0, day: pct, elevationLabel: "CIVIL" };
  }

  if (p < 0.56) {
    const local = (p - 0.30) / 0.26;
    const pct = Math.round(lerp(31, 60, local));
    return { phase: 1, day: pct, elevationLabel: "BUILDING" };
  }

  if (p < 0.80) {
    const local = (p - 0.56) / 0.24;
    const pct = Math.round(lerp(61, 89, local));
    return { phase: 2, day: pct, elevationLabel: "SOLAR PV" };
  }

  // Reaches crisp 100% completion cleanly by progress >= 0.92
  const local = clamp01((p - 0.80) / 0.12);
  const pct = Math.min(100, Math.round(lerp(90, 100, local)));
  const elevationLabel = pct >= 100 ? "08 SITES · NATIONAL" : "COMMISSIONING";
  return { phase: 3, day: pct, elevationLabel };
}

export class TowerTimelapseScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly getProgress?: () => number;
  private readonly onTelemetry?: (data: TimelapseTelemetry) => void;
  private readonly onContextLost?: () => void;

  private readonly envMap: THREE.Texture;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color("#131924");

  // Lighting colors
  private readonly dawnBg = new THREE.Color("#182130");
  private readonly morningBg = new THREE.Color("#283548");
  private readonly goldenBg = new THREE.Color("#2e2428");
  private readonly duskBg = new THREE.Color("#0c0e12");

  private readonly dawnSunColor = new THREE.Color("#c8d7ea");
  private readonly morningSunColor = new THREE.Color("#eef2f8");
  private readonly goldenSunColor = new THREE.Color("#ffb973");
  private readonly duskSunColor = new THREE.Color("#6e84ad");

  private readonly dawnHemiSky = new THREE.Color("#6f82a1");
  private readonly goldenHemiSky = new THREE.Color("#d99c72");
  private readonly duskHemiSky = new THREE.Color("#25304d");

  private readonly tmpColor = new THREE.Color();
  private readonly tmpColor2 = new THREE.Color();
  private readonly tmpObj = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly pitLight: THREE.PointLight;
  private readonly plazaLight: THREE.PointLight;
  private readonly crownLight: THREE.PointLight;

  // Procedural assembly references
  private readonly proceduralRoot = new THREE.Group();
  private readonly towerGroup = new THREE.Group();
  private readonly matFoundation: THREE.Mesh;
  private readonly coreGroup: THREE.Group;
  private readonly coreMesh: THREE.Mesh;
  private readonly slabsMesh: THREE.InstancedMesh;
  private readonly slabMeta: SlabMeta[] = [];
  private readonly columnsMesh: THREE.InstancedMesh;
  private readonly columnMeta: ColumnMeta[] = [];
  private readonly facadeMesh: THREE.Mesh;
  private readonly facadeMat: THREE.MeshStandardMaterial;
  private readonly windowGlowTex: THREE.CanvasTexture;
  private readonly mullionsMesh: THREE.InstancedMesh;
  private readonly mullionMeta: MullionMeta[] = [];
  private readonly crownGroup: THREE.Group;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly plazaGlowGroup: THREE.Group;
  private readonly safetyFenceGroup: THREE.Group;
  private readonly mspvRowGroups: THREE.Group[] = [];
  private readonly rooftopSolarGroup: THREE.Group;
  private readonly cranes: CraneRig[] = [];
  private readonly cityWindowsMat: THREE.MeshStandardMaterial;

  // Optional GLB override
  private glbGroup: THREE.Group | null = null;

  // Dual spline curves for camera & look-at target
  private readonly cameraCurve: THREE.CatmullRomCurve3;
  private readonly targetCurve: THREE.CatmullRomCurve3;

  // Runtime state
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

  // Observers & bound listeners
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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2("#182130", 0.0115);
    this.scene.fog = this.fog;

    this.envMap = createArchitecturalEnvMap(this.renderer, "dusk");
    this.scene.environment = this.envMap;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 260);
    this.renderer.setSize(width, height, false);

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x6f82a1, 0x1a1e26, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xc8d7ea, 2.2);
    this.sunLight.position.set(28, 18, 22);
    this.sunLight.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 120;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = 46;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x7ca2d8, 0.85);
    this.rimLight.position.set(-28, 24, -26);
    this.scene.add(this.rimLight);

    this.pitLight = new THREE.PointLight(0xffad66, 18, 26, 1.8);
    this.pitLight.position.set(-4.5, -1.6, 3.2);
    this.scene.add(this.pitLight);

    this.plazaLight = new THREE.PointLight(0xf3c98a, 0, 26, 1.6);
    this.plazaLight.position.set(0, 2.6, 7.6);
    this.scene.add(this.plazaLight);

    this.crownLight = new THREE.PointLight(0xff6b2b, 0, 28, 1.8);
    this.crownLight.position.set(0, TOWER_HEIGHT + 2.5, 0);
    this.scene.add(this.crownLight);

    // Shared procedural textures
    const concrete = createConcreteTextures();
    concrete.map.repeat.set(2, 6);
    concrete.bumpMap.repeat.set(2, 6);
    concrete.roughnessMap.repeat.set(2, 6);

    this.windowGlowTex = createWindowGlowTexture();
    this.windowGlowTex.wrapS = THREE.RepeatWrapping;
    this.windowGlowTex.wrapT = THREE.RepeatWrapping;
    this.windowGlowTex.repeat.set(1, 1.75);

    const pitConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x6f7378,
      map: concrete.map,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.06,
      roughnessMap: concrete.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    });

    const coreConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x8a8f96,
      map: concrete.map,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.05,
      roughnessMap: concrete.roughnessMap,
      roughness: 0.85,
      metalness: 0.06,
    });

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xa2a7ad,
      roughness: 0.78,
      metalness: 0.14,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2c333e,
      roughness: 0.42,
      metalness: 0.76,
    });

    const safetyOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      roughness: 0.42,
      metalness: 0.32,
    });

    const brassMullionMat = new THREE.MeshStandardMaterial({
      color: 0xc2a36e,
      roughness: 0.36,
      metalness: 0.78,
    });

    const cityGlowTex = this.windowGlowTex.clone();
    cityGlowTex.needsUpdate = true;
    cityGlowTex.repeat.set(1, 1);

    this.cityWindowsMat = new THREE.MeshStandardMaterial({
      color: 0x222936,
      emissive: new THREE.Color(0xe8c988),
      emissiveMap: cityGlowTex,
      emissiveIntensity: 0.08,
      roughness: 0.55,
      metalness: 0.4,
    });

    // Build ground, recessed pit, caissons, retaining walls, PCCP roadway & city context
    this.buildSiteAndExcavation(pitConcreteMat, steelMat, safetyOrangeMat);
    this.buildPccpRoadwayAndGrouting(coreConcreteMat, steelMat, safetyOrangeMat);
    this.safetyFenceGroup = this.buildSafetyPerimeter(safetyOrangeMat, steelMat);
    this.scene.add(this.safetyFenceGroup);
    this.buildSurroundingCity();

    // Shared procedural photovoltaic panel material for MSPV ground arrays & rooftop Solar PV
    const solarTex = this.createSolarPanelTexture();
    const solarPanelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: solarTex,
      roughness: 0.22,
      metalness: 0.68,
      envMapIntensity: 1.25,
    });
    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      roughness: 0.38,
      metalness: 0.82,
    });
    this.buildGroundMspvArrays(solarPanelMat, galvSteelMat, coreConcreteMat);

    // Procedural tower root
    this.scene.add(this.proceduralRoot);
    this.proceduralRoot.add(this.towerGroup);

    // Mat foundation rising inside the excavation pit
    const matGeo = new THREE.BoxGeometry(PIT_WIDTH - 0.6, PIT_DEPTH, PIT_LENGTH - 0.6);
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

    // Subtle elevator shaft reveal ribs on the core
    const ribGeo = new THREE.BoxGeometry(0.18, 1, 2.84);
    ribGeo.translate(0, 0.5, 0);
    const ribOffsets = [-0.95, 0, 0.95];
    for (const ox of ribOffsets) {
      const rib = new THREE.Mesh(ribGeo, steelMat);
      rib.position.x = ox;
      this.coreGroup.add(rib);
    }
    this.towerGroup.add(this.coreGroup);

    // 28 Instanced composite floor slabs
    const slabGeo = new THREE.BoxGeometry(1, 1, 1);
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

    // Instanced perimeter steel columns (16 per floor × 28 floors = 448 in 1 draw call)
    const colOffsets: [number, number][] = [];
    const hx = TOWER_W * 0.5 - 0.35;
    const hz = TOWER_D * 0.5 - 0.35;
    const xSteps = [-hx, -hx * 0.5, 0, hx * 0.5, hx];
    for (const x of xSteps) {
      colOffsets.push([x, hz]);
      colOffsets.push([x, -hz]);
    }
    const zSteps = [-hz * 0.34, hz * 0.34];
    for (const z of zSteps) {
      colOffsets.push([hx, z]);
      colOffsets.push([-hx, z]);
    }
    // 14 unique perimeter columns per floor
    const colGeo = new THREE.BoxGeometry(0.28, FLOOR_HEIGHT, 0.28);
    this.columnsMesh = new THREE.InstancedMesh(
      colGeo,
      steelMat,
      colOffsets.length * TOTAL_FLOORS,
    );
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

    // Climbing dark glass curtain wall with dusk window glow map
    const facadeGeo = new THREE.BoxGeometry(TOWER_W + 0.14, 1, TOWER_D + 0.14);
    facadeGeo.translate(0, 0.5, 0);
    this.facadeMat = new THREE.MeshStandardMaterial({
      color: 0x162231,
      roughness: 0.14,
      metalness: 0.82,
      emissive: new THREE.Color(0xf6c978),
      emissiveMap: this.windowGlowTex,
      emissiveIntensity: 0.0,
      envMapIntensity: 1.35,
    });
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

    // Instanced warm anodized vertical mullions & horizontal spandrel transoms
    const mullionBaseW = 0.09;
    const fhx = (TOWER_W + 0.22) * 0.5;
    const fhz = (TOWER_D + 0.22) * 0.5;
    const vCountX = 7;
    const vCountZ = 5;
    for (let f = 0; f < TOTAL_FLOORS - 3; f++) {
      // Verticals along north/south faces
      for (let i = 0; i < vCountX; i++) {
        const x = lerp(-fhx, fhx, i / (vCountX - 1));
        this.mullionMeta.push({ x, z: fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x, z: -fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      // Verticals along east/west faces (interior bays)
      for (let i = 1; i < vCountZ - 1; i++) {
        const z = lerp(-fhz, fhz, i / (vCountZ - 1));
        this.mullionMeta.push({ x: fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x: -fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      // Horizontal transoms (4 faces)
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

    // Rooftop Solar PV array mounted on crown deck around mechanical penthouse
    this.rooftopSolarGroup = this.buildRooftopSolarArray(solarPanelMat, galvSteelMat);
    this.rooftopSolarGroup.position.y = TOWER_HEIGHT + 0.14;
    this.towerGroup.add(this.rooftopSolarGroup);

    // Warm plaza entrance glow bollards (appear in Phase 4)
    this.plazaGlowGroup = this.buildPlazaLights();
    this.scene.add(this.plazaGlowGroup);

    // Twin articulated safety-orange tower cranes
    const craneA = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, {
      x: -7.7,
      z: -4.8,
      baseAngle: 0.55,
      slewDir: 1,
      phaseOffset: 0.2,
      mastScaleBase: 1.0,
    });
    const craneB = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, {
      x: 7.9,
      z: 5.0,
      baseAngle: -2.45,
      slewDir: -1,
      phaseOffset: 1.65,
      mastScaleBase: 0.86,
    });
    this.cranes.push(craneA, craneB);
    this.proceduralRoot.add(craneA.group, craneB.group);

    // Dual CatmullRomCurve3 camera & look-at spline across progress 0..1
    this.cameraCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19.5, 22.0, 21.5), // t=0.00 Stencil opening: dramatic look into pit
      new THREE.Vector3(-18.5, 11.5, 19.0), // t=0.18 Phase 1: rim sweep into caissons
      new THREE.Vector3(24.0, 14.5, 23.0),  // t=0.40 Phase 2: core + cranes climbing
      new THREE.Vector3(31.0, 24.5, 29.0),  // t=0.64 Phase 3: golden-hour curtain wall ¾ hero
      new THREE.Vector3(-27.5, 20.0, 44.0), // t=0.86 Phase 4: twilight ascent pullback
      new THREE.Vector3(-26.0, 18.5, 48.0), // t=1.00 Settled hero composition (room for HUD)
    ]);

    this.targetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -3.2, 0.0),  // Look deep into excavation pit
      new THREE.Vector3(0.0, -1.8, 0.0),  // Retaining walls & caissons
      new THREE.Vector3(0.5, 11.0, 0.0),  // Rising core & cranes
      new THREE.Vector3(0.0, 15.8, 0.0),  // Curtain wall facade
      new THREE.Vector3(1.8, 16.5, 0.0),  // Slightly right-shifted target keeps tower balanced with HUD
      new THREE.Vector3(2.2, 16.8, 0.0),
    ]);

    // Optional non-blocking Blender GLB drop-in hook
    this.tryLoadOptionalGlb();

    // Event bindings & observers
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

    // Apply initial pose & emit initial telemetry
    this.applySceneState(this.currentProgress);
    this.renderOnce();
    if (!this.reducedMotion) {
      this.startLoop();
    }
  }

  private buildSiteAndExcavation(
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
  ): void {
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x1c2028,
      roughness: 0.94,
      metalness: 0.05,
    });

    const outer = 110;
    const hw = PIT_WIDTH * 0.5;
    const hd = PIT_LENGTH * 0.5;

    // 4 surrounding ground slabs leaving an exact open hole for the excavation pit
    const northSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), deckMat);
    northSlab.position.set(0, -0.3, -(hd + (outer - hd) * 0.5));
    northSlab.receiveShadow = true;

    const southSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), deckMat);
    southSlab.position.set(0, -0.3, hd + (outer - hd) * 0.5);
    southSlab.receiveShadow = true;

    const westSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), deckMat);
    westSlab.position.set(-(hw + (outer - hw) * 0.5), -0.3, 0);
    westSlab.receiveShadow = true;

    const eastSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), deckMat);
    eastSlab.position.set(hw + (outer - hw) * 0.5, -0.3, 0);
    eastSlab.receiveShadow = true;

    this.scene.add(northSlab, southSlab, westSlab, eastSlab);

    // Subtle site sidewalk / podium apron curbing
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x313742,
      roughness: 0.85,
      metalness: 0.12,
    });
    const apronW = PIT_WIDTH + 4.4;
    const curbThickness = 2.2;
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(apronW, 0.12, curbThickness), curbMat);
    curbN.position.set(0, 0.06, -(hd + curbThickness * 0.5));
    curbN.receiveShadow = true;
    const curbS = curbN.clone();
    curbS.position.z = hd + curbThickness * 0.5;
    const curbW = new THREE.Mesh(new THREE.BoxGeometry(curbThickness, 0.12, PIT_LENGTH), curbMat);
    curbW.position.set(-(hw + curbThickness * 0.5), 0.06, 0);
    curbW.receiveShadow = true;
    const curbE = curbW.clone();
    curbE.position.x = hw + curbThickness * 0.5;
    this.scene.add(curbN, curbS, curbW, curbE);

    // Recessed bedrock pit mudslab floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.96,
      metalness: 0.02,
    });
    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(PIT_WIDTH + 0.4, 0.5, PIT_LENGTH + 0.4), floorMat);
    pitFloor.position.y = -PIT_DEPTH - 0.25;
    pitFloor.receiveShadow = true;
    this.scene.add(pitFloor);

    // 4 concrete retaining walls around excavation pit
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

    // Horizontal steel waling beams & vertical soldier piles
    const waleLevels = [-1.4, -3.2];
    const waleXGeo = new THREE.BoxGeometry(PIT_WIDTH - 0.2, 0.28, 0.3);
    const waleZGeo = new THREE.BoxGeometry(0.3, 0.28, PIT_LENGTH - 0.2);
    for (const wy of waleLevels) {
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

    // Diagonal corner bracing struts (classic deep-excavation engineering detail!)
    const strutGeo = new THREE.BoxGeometry(4.6, 0.22, 0.22);
    const corners: [number, number, number][] = [
      [-hw + 1.4, -hd + 1.4, Math.PI * 0.25],
      [hw - 1.4, -hd + 1.4, -Math.PI * 0.25],
      [-hw + 1.4, hd - 1.4, -Math.PI * 0.25],
      [hw - 1.4, hd - 1.4, Math.PI * 0.25],
    ];
    for (const [cx, cz, ry] of corners) {
      const strut = new THREE.Mesh(strutGeo, steelMat);
      strut.position.set(cx, -1.4, cz);
      strut.rotation.y = ry;
      strut.castShadow = true;
      this.scene.add(strut);
    }

    // 20 Drilled caisson foundation piles on pit floor (InstancedMesh)
    const caissonGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10);
    const caissonCount = 20;
    const caissons = new THREE.InstancedMesh(caissonGeo, concreteMat, caissonCount);
    caissons.castShadow = true;
    caissons.receiveShadow = true;
    let cIdx = 0;
    for (let ix = 0; ix < 5; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        const px = lerp(-6.2, 6.2, ix / 4);
        const pz = lerp(-4.5, 4.5, iz / 3);
        this.tmpObj.position.set(px, -PIT_DEPTH + 0.75, pz);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        caissons.setMatrixAt(cIdx++, this.tmpObj.matrix);
      }
    }
    caissons.instanceMatrix.needsUpdate = true;
    this.scene.add(caissons);

    // Subtle excavation pit rebar orange caps on select piles
    const capGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.65, 8);
    const rebarCaps = new THREE.InstancedMesh(capGeo, orangeMat, 6);
    const capPositions: [number, number][] = [
      [-6.2, -4.5],
      [6.2, -4.5],
      [-6.2, 4.5],
      [6.2, 4.5],
      [0, -1.5],
      [0, 1.5],
    ];
    capPositions.forEach(([px, pz], idx) => {
      this.tmpObj.position.set(px, -PIT_DEPTH + 1.65, pz);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      rebarCaps.setMatrixAt(idx, this.tmpObj.matrix);
    });
    rebarCaps.instanceMatrix.needsUpdate = true;
    this.scene.add(rebarCaps);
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

    // Corner stanchion posts
    const postGeo = new THREE.BoxGeometry(0.12, railH + 0.1, 0.12);
    const posts: [number, number][] = [
      [-hw, -hd], [0, -hd], [hw, -hd],
      [-hw, hd], [0, hd], [hw, hd],
      [-hw, 0], [hw, 0],
    ];
    for (const [px, pz] of posts) {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(px, railH * 0.5, pz);
      group.add(p);
    }

    return group;
  }

  private buildSurroundingCity(): void {
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    blockGeo.translate(0, 0.5, 0);

    // Deterministic pseudo-random helper so SSR/CSR & rebuilds always match
    let seed = 4208;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const blocks: { x: number; z: number; sx: number; sy: number; sz: number }[] = [];
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        // Keep central construction site & foreground camera corridor clear
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
        if (gx === -2 && gz === 2) continue;
        if (gx === -2 && gz === 3) continue;
        if (gx === 2 && gz === 2) continue;

        const dist = Math.hypot(gx, gz);
        if (dist > 5.6) continue;

        const x = gx * 14.5 + (rand() - 0.5) * 2.2;
        const z = gz * 13.8 + (rand() - 0.5) * 2.2;
        const sx = 6.5 + rand() * 5.2;
        const sz = 6.5 + rand() * 5.2;
        const tallFactor = dist < 2.9 ? 0.55 : dist < 4.2 ? 0.85 : 1.0;
        const sy = (4.5 + rand() * 21.0) * tallFactor;
        blocks.push({ x, z, sx, sy, sz });
      }
    }

    const cityMesh = new THREE.InstancedMesh(blockGeo, this.cityWindowsMat, blocks.length);
    cityMesh.receiveShadow = true;
    cityMesh.castShadow = false;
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

    // Mechanical penthouse box
    const pent = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 4.9), concreteMat);
    pent.position.y = 1.1;
    pent.castShadow = true;
    group.add(pent);

    // Parapet perimeter brass fins / crown halo
    const cw = TOWER_W - 1.15;
    const cd = TOWER_D - 0.85;
    const parapetH = 1.75;
    const railThick = 0.22;
    const pN = new THREE.Mesh(new THREE.BoxGeometry(cw, parapetH, railThick), steelMat);
    pN.position.set(0, parapetH * 0.5, -cd * 0.5);
    const pS = pN.clone();
    pS.position.z = cd * 0.5;
    const pW = new THREE.Mesh(new THREE.BoxGeometry(railThick, parapetH, cd), steelMat);
    pW.position.set(-cw * 0.5, parapetH * 0.5, 0);
    const pE = pW.clone();
    pE.position.x = cw * 0.5;
    group.add(pN, pS, pW, pE);

    // Glowing architectural top crown trim strip (brass accent)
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

    // Roof beacon spire
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 4.4, 8), steelMat);
    spire.position.set(0, 2.2 + 2.2, 0);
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

    // Deep crystalline silicon photovoltaic base
    const grad = ctx.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, "#0e2240");
    grad.addColorStop(0.5, "#15325b");
    grad.addColorStop(1, "#0b1b33");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Metallic cell grid lines
    const cols = 10;
    const rows = 4;
    const cw = 512 / cols;
    const ch = 256 / rows;

    ctx.strokeStyle = "rgba(182, 206, 232, 0.55)";
    ctx.lineWidth = 2;
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 256);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(512, r * ch);
      ctx.stroke();
    }

    // Fine internal silver busbars
    ctx.strokeStyle = "rgba(210, 224, 240, 0.18)";
    ctx.lineWidth = 1;
    for (let c = 0; c < cols; c++) {
      const bx1 = c * cw + cw * 0.33;
      const bx2 = c * cw + cw * 0.66;
      ctx.beginPath();
      ctx.moveTo(bx1, 0);
      ctx.lineTo(bx1, 256);
      ctx.moveTo(bx2, 0);
      ctx.lineTo(bx2, 256);
      ctx.stroke();
    }

    // Anodized aluminum outer perimeter frame
    ctx.strokeStyle = "#b4beca";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildPccpRoadwayAndGrouting(
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
  ): void {
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x62676f,
      roughness: 0.9,
      metalness: 0.05,
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: 0x252a32,
      roughness: 0.95,
    });

    // Ground-level PCCP concrete roadway running along the south site frontage
    const roadW = 46;
    const roadD = 4.6;
    const roadZ = 11.4;
    const pccpRoad = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.16, roadD), roadMat);
    pccpRoad.position.set(0, 0.08, roadZ);
    pccpRoad.receiveShadow = true;
    this.scene.add(pccpRoad);

    // PCCP transverse expansion joint lines across the poured slabs
    const jointGeo = new THREE.BoxGeometry(0.1, 0.02, roadD - 0.1);
    const jointCount = 11;
    const joints = new THREE.InstancedMesh(jointGeo, jointMat, jointCount);
    for (let i = 0; i < jointCount; i++) {
      const jx = lerp(-20, 20, i / (jointCount - 1));
      this.tmpObj.position.set(jx, 0.17, roadZ);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      joints.setMatrixAt(i, this.tmpObj.matrix);
    }
    joints.instanceMatrix.needsUpdate = true;
    this.scene.add(joints);

    // Drainage gutter curb & recessed channel along north edge of PCCP roadway
    const gutterCurb = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.24, 0.55), concreteMat);
    gutterCurb.position.set(0, 0.12, roadZ - roadD * 0.5 - 0.28);
    gutterCurb.receiveShadow = true;
    this.scene.add(gutterCurb);

    const gutterChannel = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.06, 0.42), jointMat);
    gutterChannel.position.set(0, 0.03, roadZ - roadD * 0.5 - 0.72);
    this.scene.add(gutterChannel);

    // Subtle high-vis safety stripe on road edge near site gate
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.02, 0.16), orangeMat);
    stripe.position.set(0, 0.17, roadZ - roadD * 0.5 + 0.22);
    this.scene.add(stripe);

    // Foundation grouting pedestals with steel anchor collars flanking east & west pads
    const padCoords: [number, number][] = [];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) {
        padCoords.push([12.6 + ix * 3.4, -3.6 + iz * 4.2]);
      }
    }
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) {
        padCoords.push([-16.8 + ix * 3.8, -1.8 + iz * 4.4]);
      }
    }

    const groutGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.46, 10);
    const collarGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.16, 8);
    const grouts = new THREE.InstancedMesh(groutGeo, concreteMat, padCoords.length);
    const collars = new THREE.InstancedMesh(collarGeo, steelMat, padCoords.length);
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

  private buildGroundMspvArrays(
    solarPanelMat: THREE.MeshStandardMaterial,
    galvMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
  ): void {
    const buildMspvRow = (cx: number, cz: number, width: number) => {
      const row = new THREE.Group();
      row.position.set(cx, 0, cz);

      // Galvanized support posts & diagonal bracing struts
      const postPositions = [-width * 0.36, 0, width * 0.36];
      for (const px of postPositions) {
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

        // Diagonal cross-brace connecting rear post to front rafter
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 0.06), galvMat);
        brace.position.set(px, 1.05, 0);
        brace.rotation.x = 0.85;
        row.add(brace);
      }

      // Tilted MSPV rack frame + photovoltaic panel modules facing south (+Z)
      const tiltGroup = new THREE.Group();
      tiltGroup.position.set(0, 1.68, 0);
      tiltGroup.rotation.x = 0.38;

      const railGeo = new THREE.BoxGeometry(width + 0.3, 0.08, 0.1);
      const railFront = new THREE.Mesh(railGeo, galvMat);
      railFront.position.set(0, -0.05, 0.65);
      const railRear = new THREE.Mesh(railGeo, galvMat);
      railRear.position.set(0, -0.05, -0.65);
      tiltGroup.add(railFront, railRear);

      const panelMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.06, 2.35),
        solarPanelMat,
      );
      panelMesh.castShadow = true;
      panelMesh.receiveShadow = true;
      tiltGroup.add(panelMesh);

      row.add(tiltGroup);
      row.visible = false;
      this.scene.add(row);
      this.mspvRowGroups.push(row);
    };

    // 3 rows on East-Southeast solar pad (visible prominently in Phase 2, 3 & 4)
    buildMspvRow(16.0, -3.6, 8.2);
    buildMspvRow(16.0, 0.6, 8.2);
    buildMspvRow(16.0, 4.8, 8.2);

    // 2 rows on West solar pad
    buildMspvRow(-14.9, -1.8, 6.2);
    buildMspvRow(-14.9, 2.6, 6.2);
  }

  private buildRooftopSolarArray(
    solarPanelMat: THREE.MeshStandardMaterial,
    galvMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    const rowOffsetsZ = [-2.95, 2.95];

    for (const rz of rowOffsetsZ) {
      const rack = new THREE.Group();
      rack.position.set(0, 0, rz);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.16), galvMat);
      rail.position.y = 0.25;
      rack.add(rail);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.06, 1.35), solarPanelMat);
      panel.position.y = 0.56;
      panel.rotation.x = 0.28;
      panel.castShadow = true;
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

    const positions: [number, number][] = [
      [-5.2, 6.2],
      [-2.2, 6.2],
      [2.2, 6.2],
      [5.2, 6.2],
      [-7.2, 2.8],
      [7.2, -2.8],
    ];
    for (const [x, z] of positions) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), postMat);
      post.position.set(x, 0.575, z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), glowMat);
      cap.position.set(x, 1.18, z);
      group.add(post, cap);
    }

    // Store material reference via userData for easy opacity animation
    group.userData.glowMat = glowMat;
    return group;
  }

  private buildTowerCrane(
    orangeMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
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

    // Concrete crane plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.2, 1.9), concreteMat);
    plinth.position.y = -0.3;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Lattice mast group (scaled vertically along Y from 0 to climb)
    const mastGroup = new THREE.Group();
    const mastH = 1.0;
    const chordOffset = 0.42;
    const chordGeo = new THREE.BoxGeometry(0.14, mastH, 0.14);
    chordGeo.translate(0, mastH * 0.5, 0);
    const chordCoords: [number, number][] = [
      [-chordOffset, -chordOffset],
      [chordOffset, -chordOffset],
      [-chordOffset, chordOffset],
      [chordOffset, chordOffset],
    ];
    for (const [cx, cz] of chordCoords) {
      const chord = new THREE.Mesh(chordGeo, orangeMat);
      chord.position.set(cx, 0, cz);
      chord.castShadow = true;
      mastGroup.add(chord);
    }
    // Cross-collar rings along unit height
    const ringGeo = new THREE.BoxGeometry(0.98, 0.08, 0.98);
    for (const ry of [0.25, 0.5, 0.75, 0.98]) {
      const ring = new THREE.Mesh(ringGeo, steelMat);
      ring.position.y = ry;
      mastGroup.add(ring);
    }
    group.add(mastGroup);

    // Slewing upper assembly
    const slewGroup = new THREE.Group();

    // Operator cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 1.15), orangeMat);
    cab.position.set(0.35, 0.65, 0.7);
    cab.castShadow = true;
    slewGroup.add(cab);

    const glassStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.6, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x111a26, roughness: 0.15, metalness: 0.85 }),
    );
    glassStrip.position.set(0.35, 0.8, 1.26);
    slewGroup.add(glassStrip);

    // Main horizontal jib (pointing along +X)
    const jibLen = 13.5;
    const jibLower = new THREE.Mesh(new THREE.BoxGeometry(jibLen, 0.24, 0.82), orangeMat);
    jibLower.position.set(jibLen * 0.5 - 0.6, 1.15, 0);
    jibLower.castShadow = true;
    slewGroup.add(jibLower);

    const jibUpper = new THREE.Mesh(new THREE.BoxGeometry(jibLen - 1.2, 0.16, 0.24), orangeMat);
    jibUpper.position.set(jibLen * 0.5 - 0.9, 1.9, 0);
    jibUpper.castShadow = true;
    slewGroup.add(jibUpper);

    // Counter-jib (-X) + concrete counterweight blocks
    const cjibLen = 5.4;
    const cjib = new THREE.Mesh(new THREE.BoxGeometry(cjibLen, 0.26, 0.95), orangeMat);
    cjib.position.set(-cjibLen * 0.5, 1.15, 0);
    cjib.castShadow = true;
    slewGroup.add(cjib);

    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 1.15), concreteMat);
    counterweight.position.set(-cjibLen + 0.95, 1.28, 0);
    counterweight.castShadow = true;
    slewGroup.add(counterweight);

    // A-frame apex cathead
    const apexH = 3.2;
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.65, apexH, 4), orangeMat);
    apex.rotation.y = Math.PI * 0.25;
    apex.position.set(0, 1.2 + apexH * 0.5, 0);
    apex.castShadow = true;
    slewGroup.add(apex);

    // Exact stay cables from apex (0, 4.3, 0) to jib (9.2, 1.5, 0) & counter-jib (-4.3, 1.4, 0)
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

    // Aviation warning beacon on crane apex
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff4f24,
      emissive: new THREE.Color(0xff4f24),
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beaconMat);
    beacon.position.set(0, 1.2 + apexH + 0.15, 0);
    slewGroup.add(beacon);

    // Trolley & hoist cable + hook load
    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(7.6, 0.96, 0);
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.72), steelMat);
    trolleyGroup.add(trolley);

    const cableGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    cableGeo.translate(0, -0.5, 0);
    const hookCable = new THREE.Mesh(cableGeo, steelMat);
    hookCable.scale.y = 5.0;
    trolleyGroup.add(hookCable);

    const hookBlock = new THREE.Group();
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.3), orangeMat);
    const beamLoad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.26), steelMat);
    beamLoad.position.y = -0.65;
    hookBlock.add(hook, beamLoad);
    hookBlock.position.y = -5.0;
    trolleyGroup.add(hookBlock);

    slewGroup.add(trolleyGroup);
    group.add(slewGroup);

    return {
      group,
      mastGroup,
      slewGroup,
      trolleyGroup,
      hookCable,
      hookBlock,
      beaconMat,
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

    // Normalize optional Blender export onto the site origin
    const box = new THREE.Box3().setFromObject(loaded);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetScale = TOWER_HEIGHT / maxDim;
    loaded.scale.setScalar(targetScale);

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
    this.renderOnce();
  }

  public setTargetProgress(progress: number): void {
    this.targetProgress = clamp01(progress);
    if (this.reducedMotion) {
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    if (this.reducedMotion === reduced) return;
    this.reducedMotion = reduced;
    if (reduced) {
      this.stopLoop();
      this.pointerX = 0;
      this.pointerY = 0;
      this.smoothPointerX = 0;
      this.smoothPointerY = 0;
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce();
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
    this.renderOnce();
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

  private renderOnce(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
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
    this.renderOnce();
  }

  private applySceneState(p: number): void {
    // 1. Emit discrete telemetry only when values actually change
    const telemetry = computeTimelapseTelemetry(p);
    const key = `${telemetry.phase}|${telemetry.day}|${telemetry.elevationLabel}`;
    if (key !== this.lastTelemetryKey) {
      this.lastTelemetryKey = key;
      this.onTelemetry?.(telemetry);
    }

    // 2. Sky, fog, and lighting progression: dawn -> morning -> golden hour -> twilight dusk
    const toMorning = smoothstep(0.18, 0.44, p);
    const toGolden = smoothstep(0.48, 0.72, p);
    const toDusk = smoothstep(0.72, 0.94, p);

    this.tmpColor.copy(this.dawnBg).lerp(this.morningBg, toMorning);
    this.tmpColor.lerp(this.goldenBg, toGolden);
    this.tmpColor.lerp(this.duskBg, toDusk);
    this.bgColor.copy(this.tmpColor);
    this.fog.color.copy(this.tmpColor);
    this.fog.density = lerp(0.012, 0.0085, toMorning * 0.5) + toDusk * 0.003;

    // Sun position arcs cleanly from dawn east -> high midday -> low golden west -> moonlight dusk
    const sunAz = lerp(-0.5, 1.85, p);
    const sunEl = 16 + Math.sin(clamp01(p * 1.15) * Math.PI) * 26 - toDusk * 14;
    this.sunLight.position.set(
      Math.cos(sunAz) * 38,
      Math.max(9, sunEl),
      Math.sin(sunAz) * 32 + 12,
    );

    this.tmpColor2.copy(this.dawnSunColor).lerp(this.morningSunColor, toMorning);
    this.tmpColor2.lerp(this.goldenSunColor, toGolden);
    this.tmpColor2.lerp(this.duskSunColor, toDusk);
    this.sunLight.color.copy(this.tmpColor2);
    this.sunLight.intensity = lerp(2.1, 2.7, toMorning) - toDusk * 1.65;

    this.tmpColor2.copy(this.dawnHemiSky).lerp(this.goldenHemiSky, toGolden * (1 - toDusk));
    this.tmpColor2.lerp(this.duskHemiSky, toDusk);
    this.hemiLight.color.copy(this.tmpColor2);
    this.hemiLight.intensity = lerp(0.78, 0.42, toDusk);

    this.rimLight.intensity = lerp(0.75, 1.15, toDusk);
    this.rimLight.color.setHex(toDusk > 0.5 ? 0x6b8fd4 : 0x9ab8e0);

    // Pit construction floodlight fades out as foundation slab seals the excavation
    const matFill = smoothstep(0.18, 0.34, p);
    this.pitLight.intensity = 22 * (1 - matFill);

    // Plaza & dusk glow lights
    const duskGlow = smoothstep(0.74, 0.94, p);
    this.plazaLight.intensity = 20 * duskGlow;
    const plazaGlowMat = this.plazaGlowGroup.userData.glowMat as THREE.MeshBasicMaterial | undefined;
    if (plazaGlowMat) {
      plazaGlowMat.opacity = duskGlow * 0.95;
    }
    this.plazaGlowGroup.visible = duskGlow > 0.01;
    this.cityWindowsMat.emissiveIntensity = lerp(0.03, 0.36, duskGlow);

    // 3. Camera dual-spline pose + subtle pointer parallax
    this.cameraCurve.getPointAt(p, this.tmpVec);
    this.targetCurve.getPointAt(p, this.tmpTarget);

    if (!this.reducedMotion) {
      this.camRight
        .subVectors(this.tmpTarget, this.tmpVec)
        .cross(this.worldUp)
        .normalize();
      this.tmpVec.addScaledVector(this.camRight, this.smoothPointerX * 1.45);
      this.tmpVec.y += -this.smoothPointerY * 0.72;
    }

    this.camera.position.copy(this.tmpVec);
    this.camera.lookAt(this.tmpTarget);

    // If an optional GLB replaced the procedural tower, animate simple vertical rise
    if (this.glbGroup) {
      const rise = smoothstep(0.2, 0.85, p);
      this.glbGroup.scale.setScalar(Math.max(0.01, rise));
      this.glbGroup.visible = rise > 0.01;
      return;
    }

    // 4. Mat foundation & safety perimeter
    this.matFoundation.visible = matFill > 0.01;
    this.matFoundation.scale.set(1, Math.max(0.01, matFill), 1);
    this.matFoundation.position.y = -PIT_DEPTH + (PIT_DEPTH * matFill) * 0.5;
    this.safetyFenceGroup.visible = p < 0.72;

    // 5. Climbing concrete shear core (leads floor slabs slightly!)
    const coreProgress = smoothstep(0.24, 0.62, p);
    const coreHeight = coreProgress * (TOWER_HEIGHT + 1.4);
    this.coreGroup.visible = coreProgress > 0.005;
    this.coreGroup.scale.set(1, Math.max(0.01, coreHeight), 1);

    // 6. 28 Instanced composite floor slabs
    const slabProgGlobal = smoothstep(0.28, 0.66, p);
    for (let i = 0; i < TOTAL_FLOORS; i++) {
      const thresholdStart = (i / TOTAL_FLOORS) * 0.88;
      const local = easeOutCubic((slabProgGlobal - thresholdStart) / 0.14);
      if (local <= 0.001) {
        this.tmpObj.position.set(0, 0, 0);
        this.tmpObj.scale.set(0, 0, 0);
      } else {
        const meta = this.slabMeta[i];
        const dropOffset = (1 - local) * 0.8;
        this.tmpObj.position.set(0, meta.y - meta.sy * 0.5 + dropOffset, 0);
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
      const thresholdStart = (meta.floor / TOTAL_FLOORS) * 0.88;
      const local = easeOutCubic((colProgGlobal - thresholdStart) / 0.12);
      if (local <= 0.001) {
        this.tmpObj.scale.set(0, 0, 0);
      } else {
        const colY = meta.floor * FLOOR_HEIGHT + (FLOOR_HEIGHT * local) * 0.5;
        this.tmpObj.position.set(meta.x, colY, meta.z);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, local, 1);
      }
      this.tmpObj.updateMatrix();
      this.columnsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.columnsMesh.instanceMatrix.needsUpdate = true;

    // 8. Climbing glass curtain wall + warm anodized mullions + dusk window glow
    const skinProg = smoothstep(0.46, 0.82, p);
    const skinHeight = skinProg * (TOWER_HEIGHT - FLOOR_HEIGHT * 0.2);
    this.facadeMesh.visible = skinProg > 0.005;
    this.facadeMesh.scale.set(1, Math.max(0.01, skinHeight), 1);
    this.windowGlowTex.repeat.set(1, Math.max(0.18, (skinHeight / TOWER_HEIGHT) * 1.75));

    const windowGlow = smoothstep(0.72, 0.94, p);
    this.facadeMat.emissiveIntensity = windowGlow * 1.45;
    this.facadeMat.envMapIntensity = lerp(1.35, 0.95, windowGlow);

    for (let i = 0; i < this.mullionMeta.length; i++) {
      const meta = this.mullionMeta[i];
      const thresholdStart = (meta.floor / (TOTAL_FLOORS - 3)) * 0.9;
      const local = easeOutCubic((skinProg - thresholdStart) / 0.1);
      if (local <= 0.001) {
        this.tmpObj.scale.set(0, 0, 0);
      } else if (meta.isHorizontal) {
        this.tmpObj.position.set(meta.x, (meta.floor + 1) * FLOOR_HEIGHT, meta.z);
        this.tmpObj.rotation.set(0, meta.rotY, 0);
        this.tmpObj.scale.set(meta.width * local, 0.1, 0.14);
      } else {
        const y = meta.floor * FLOOR_HEIGHT + (FLOOR_HEIGHT * local) * 0.5;
        this.tmpObj.position.set(meta.x, y, meta.z);
        this.tmpObj.rotation.set(0, meta.rotY, 0);
        this.tmpObj.scale.set(meta.width, FLOOR_HEIGHT * local, 0.16);
      }
      this.tmpObj.updateMatrix();
      this.mullionsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.mullionsMesh.instanceMatrix.needsUpdate = true;

    // 9. Crown parapet, rooftop Solar PV & aviation beacon
    const crownReveal = smoothstep(0.64, 0.78, p);
    this.crownGroup.visible = crownReveal > 0.01;
    this.crownGroup.scale.set(1, Math.max(0.01, easeOutCubic(crownReveal)), 1);

    const roofPvReveal = smoothstep(0.66, 0.84, p);
    this.rooftopSolarGroup.visible = roofPvReveal > 0.01;
    this.rooftopSolarGroup.scale.set(1, Math.max(0.01, easeOutCubic(roofPvReveal)), 1);

    // Ground-mounted MSPV solar array rows assemble sequentially during Phase 3
    for (let i = 0; i < this.mspvRowGroups.length; i++) {
      const start = 0.52 + (i / this.mspvRowGroups.length) * 0.22;
      const local = easeOutCubic((p - start) / 0.10);
      const row = this.mspvRowGroups[i];
      row.visible = local > 0.01;
      if (local > 0.01) {
        row.scale.set(1, Math.max(0.05, local), 1);
      }
    }

    const beaconPulse = this.reducedMotion
      ? 1.0
      : 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.1));
    this.beaconMat.emissiveIntensity = duskGlow * 2.4 * beaconPulse;
    this.crownLight.intensity = duskGlow * 14 * beaconPulse;

    // 10. Twin climbing & slewing safety-orange cranes (retract during Phase 4)
    const craneDeploy = smoothstep(0.14, 0.28, p);
    const craneRetract = smoothstep(0.76, 0.90, p);
    const cranePresence = craneDeploy * (1 - craneRetract);
    const craneClimb = smoothstep(0.24, 0.66, p);

    for (const crane of this.cranes) {
      if (cranePresence <= 0.01) {
        crane.group.visible = false;
        continue;
      }
      crane.group.visible = true;
      const targetMastH = lerp(8.5, TOWER_HEIGHT + 6.4, craneClimb) * crane.mastScaleBase;
      const currentMastH = Math.max(0.2, targetMastH * (1 - craneRetract * 0.72));
      crane.mastGroup.scale.set(1, currentMastH, 1);
      crane.slewGroup.position.y = currentMastH;

      const scrollSlew = p * Math.PI * 1.15 * crane.slewDir;
      const idleSlew = this.reducedMotion
        ? 0
        : Math.sin(this.elapsed * 0.38 + crane.phaseOffset) * 0.24 * crane.slewDir;
      crane.slewGroup.rotation.y = crane.baseAngle + scrollSlew + idleSlew;

      const trolleyX = this.reducedMotion
        ? 7.2
        : 6.2 + Math.sin(this.elapsed * 0.55 + crane.phaseOffset) * 2.3;
      crane.trolleyGroup.position.x = trolleyX;

      const dropLen = this.reducedMotion
        ? 4.6
        : 4.2 + Math.cos(this.elapsed * 0.7 + crane.phaseOffset) * 1.4;
      crane.hookCable.scale.y = dropLen;
      crane.hookBlock.position.y = -dropLen;

      const cranePulse = this.reducedMotion
        ? 1.1
        : 0.75 + 0.6 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.4 + crane.phaseOffset));
      crane.beaconMat.emissiveIntensity = cranePulse;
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

    disposeObject3D(this.scene);
    this.envMap.dispose();
    this.windowGlowTex.dispose();
    this.renderer.dispose();
  }
}
