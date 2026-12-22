import * as THREE from "three";
import { disposeObject3D } from "@/lib/three/dispose";
import {
  createArchitecturalEnvMap,
  createConcreteTextures,
} from "@/lib/three/materials";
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

const BG_COLOR = 0xf2f1ee;
const EDGE_INK = 0x262b33;
const SAFETY_ORANGE = 0xff6b2b;
const DEFAULT_YAW = -0.66;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

/** Procedural crisp monocrystalline Solar PV module texture with metallic cell grid lines */
function createSolarPanelTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // Deep crystalline blue silicon base
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#10233f");
    grad.addColorStop(0.5, "#173258");
    grad.addColorStop(1, "#0d1c33");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Anodized silver outer perimeter frame
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    // Inner cell grid (10 × 6 solar cells)
    const cols = 10;
    const rows = 6;
    const pad = 12;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;
    const cellW = innerW / cols;
    const cellH = innerH / rows;

    ctx.strokeStyle = "rgba(196, 214, 232, 0.72)";
    ctx.lineWidth = 1.6;
    for (let c = 1; c < cols; c++) {
      const x = pad + c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, height - pad);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      const y = pad + r * cellH;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(width - pad, y);
      ctx.stroke();
    }

    // Subtle thin horizontal silver busbar lines inside each row
    ctx.strokeStyle = "rgba(180, 204, 228, 0.28)";
    ctx.lineWidth = 0.8;
    for (let r = 0; r < rows; r++) {
      const y1 = pad + r * cellH + cellH * 0.34;
      const y2 = pad + r * cellH + cellH * 0.66;
      ctx.beginPath();
      ctx.moveTo(pad, y1);
      ctx.lineTo(width - pad, y1);
      ctx.moveTo(pad, y2);
      ctx.lineTo(width - pad, y2);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export class ExplodedBuildingScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly turntable: THREE.Group;
  private readonly envMap: THREE.Texture;
  private readonly concreteTextures: ReturnType<typeof createConcreteTextures>;
  private readonly solarPanelTex: THREE.CanvasTexture;

  private readonly tiers = new Map<TierId, TierEntry>();
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly guideLinesMat: THREE.LineBasicMaterial;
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
  private readonly matPlaster: THREE.MeshStandardMaterial;
  private readonly matChb: THREE.MeshStandardMaterial;
  private readonly matSteel: THREE.MeshStandardMaterial;
  private readonly matGalvanized: THREE.MeshStandardMaterial;
  private readonly matAluminum: THREE.MeshStandardMaterial;
  private readonly matHdpeBlack: THREE.MeshStandardMaterial;
  private readonly matSafety: THREE.MeshStandardMaterial;
  private readonly matCopper: THREE.MeshStandardMaterial;
  private readonly matPvPanel: THREE.MeshStandardMaterial;
  private readonly matPvBack: THREE.MeshStandardMaterial;
  private readonly matSoil: THREE.MeshStandardMaterial;
  private readonly matGrout: THREE.MeshStandardMaterial;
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

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Scene & fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG_COLOR);
    this.scene.fog = new THREE.Fog(BG_COLOR, 20, 44);

    // Studio Environment Map
    this.envMap = createArchitecturalEnvMap(this.renderer, "studio");
    this.scene.environment = this.envMap;

    // Camera (architectural telephoto focal length)
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.2, 80);

    // Concrete textures
    this.concreteTextures = createConcreteTextures();
    for (const tex of [
      this.concreteTextures.map,
      this.concreteTextures.bumpMap,
      this.concreteTextures.roughnessMap,
    ]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1.6, 1.6);
    }

    // Procedural Solar PV panel cell-grid texture
    this.solarPanelTex = createSolarPanelTexture();

    // Shared material palette
    this.matConcreteLight = new THREE.MeshStandardMaterial({
      color: 0xdedad2,
      map: this.concreteTextures.map,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.016,
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.matConcreteMid = new THREE.MeshStandardMaterial({
      color: 0xc5c0b6,
      map: this.concreteTextures.map,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.02,
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.matConcreteDark = new THREE.MeshStandardMaterial({
      color: 0x979289,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.022,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.matPlaster = new THREE.MeshStandardMaterial({
      color: 0xebe8e1,
      roughness: 0.86,
      metalness: 0.01,
    });
    this.matChb = new THREE.MeshStandardMaterial({
      color: 0xaba79f,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.028,
      roughness: 0.94,
      metalness: 0.02,
    });
    this.matGrout = new THREE.MeshStandardMaterial({
      color: 0x87837c,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0x343a43,
      roughness: 0.42,
      metalness: 0.68,
    });
    this.matGalvanized = new THREE.MeshStandardMaterial({
      color: 0xaab2bc,
      roughness: 0.36,
      metalness: 0.76,
    });
    this.matAluminum = new THREE.MeshStandardMaterial({
      color: 0xd0d5dc,
      roughness: 0.3,
      metalness: 0.78,
    });
    this.matHdpeBlack = new THREE.MeshStandardMaterial({
      color: 0x1f2329,
      roughness: 0.56,
      metalness: 0.14,
    });
    this.matSafety = new THREE.MeshStandardMaterial({
      color: SAFETY_ORANGE,
      roughness: 0.4,
      metalness: 0.12,
    });
    this.matCopper = new THREE.MeshStandardMaterial({
      color: 0xb87333,
      roughness: 0.34,
      metalness: 0.8,
    });
    this.matPvPanel = new THREE.MeshStandardMaterial({
      map: this.solarPanelTex,
      roughness: 0.18,
      metalness: 0.52,
    });
    this.matPvBack = new THREE.MeshStandardMaterial({
      color: 0xcbd1d8,
      roughness: 0.45,
      metalness: 0.5,
    });
    this.matSoil = new THREE.MeshStandardMaterial({
      color: 0x877f71,
      roughness: 0.97,
      metalness: 0.0,
    });
    this.matEnclosure = new THREE.MeshStandardMaterial({
      color: 0xd2d6dc,
      roughness: 0.4,
      metalness: 0.45,
    });

    // Studio lighting rig
    this.setupLights();

    // Turntable root
    this.turntable = new THREE.Group();
    this.turntable.rotation.y = this.currentYaw;
    this.scene.add(this.turntable);

    // Subtle ground datum grid + shadow plane
    this.buildDatumFloor();

    // Vertical explosion alignment guide rods
    this.guideLinesMat = new THREE.LineBasicMaterial({
      color: 0x5c626d,
      transparent: true,
      opacity: 0.25,
    });
    this.buildGuideRods();

    // Build all 5 procedural tiers
    this.buildAllTiers();
    this.applyExplosion(this.currentExplosion);
    this.updateTierHighlights();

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
    const host = this.canvas.parentElement ?? this.canvas;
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

    disposeObject3D(this.scene);
    this.envMap.dispose();
    this.concreteTextures.map.dispose();
    this.concreteTextures.bumpMap.dispose();
    this.concreteTextures.roughnessMap.dispose();
    this.solarPanelTex.dispose();
    this.matConcreteLight.dispose();
    this.matConcreteMid.dispose();
    this.matConcreteDark.dispose();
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
    this.matEnclosure.dispose();
    this.guideLinesMat.dispose();
    this.renderer.dispose();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xfdfcf9, 0xc9c3b8, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff9ee, 1.6);
    key.position.set(8.5, 13.5, 9.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 36;
    const d = 6.4;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d + 1.5;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 3;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xd9e4f1, 0.58);
    rim.position.set(-9, 7, -7.5);
    this.scene.add(rim);

    const bounce = new THREE.DirectionalLight(0xf6ede0, 0.35);
    bounce.position.set(0, -6, 6);
    this.scene.add(bounce);
  }

  private buildDatumFloor(): void {
    const shadowY = -3.72;
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 32),
      new THREE.ShadowMaterial({ color: 0x3b3832, opacity: 0.14 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = shadowY;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);

    // Subtle architectural drafting crosshair + datum ring
    const ringPts: number[] = [];
    const segments = 64;
    const r = 3.15;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      ringPts.push(
        Math.cos(a0) * r,
        shadowY + 0.01,
        Math.sin(a0) * r,
        Math.cos(a1) * r,
        shadowY + 0.01,
        Math.sin(a1) * r,
      );
    }
    const crossLen = 4.25;
    ringPts.push(
      -crossLen,
      shadowY + 0.01,
      0,
      crossLen,
      shadowY + 0.01,
      0,
      0,
      shadowY + 0.01,
      -crossLen,
      0,
      shadowY + 0.01,
      crossLen,
    );
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(ringPts, 3));
    const gridLine = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({
        color: 0xc2beb5,
        transparent: true,
        opacity: 0.55,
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
        options?.edgeThreshold ?? 24,
      );
      const baseColor = new THREE.Color(options?.edgeColor ?? EDGE_INK);
      const baseOpacity = options?.edgeOpacity ?? 0.36;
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
    const geom = new THREE.BoxGeometry(thickness, len, thickness);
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
      ) => void
    > = {
      tier_01: (g, e) => this.buildTier01PccpAndGrouting(g, e),
      tier_02: (g, e) => this.buildTier02HdpeConduits(g, e),
      tier_03: (g, e) => this.buildTier03RcFrameAndDeck(g, e),
      tier_04: (g, e, gm) => this.buildTier04EnvelopeAndPlaster(g, e, gm),
      tier_05: (g, e) => this.buildTier05SolarPvArray(g, e),
    };

    for (const id of TIER_ORDER) {
      const cfg = TIER_CONFIG[id];
      const group = new THREE.Group();
      group.name = id;
      group.userData.tierId = id;

      const edges: TierEdgeRecord[] = [];
      const glassMaterials: THREE.MeshPhysicalMaterial[] = [];

      builders[id](group, edges, glassMaterials);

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
      });
    }
  }

  // Tier 01: PCCP Subbase & Foundation Grouting (Civil Works · Bulacan & Gapan)
  private buildTier01PccpAndGrouting(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // Compacted aggregate subbase layer (bottom = -0.34)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.48, 0.24, 3.48),
      this.matSoil,
      [0, -0.22, 0],
      { edgeOpacity: 0.28 },
    );

    // PCCP concrete roadway / industrial slab (inset back slightly for front drainage gutter)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.26, 0.28, 2.78),
      this.matConcreteLight,
      [0, 0.04, -0.24],
      { edgeOpacity: 0.42 },
    );

    // PCCP saw-cut expansion joints on top of slab
    const jointMat = this.matSteel;
    for (const x of [-0.75, 0.0, 0.75]) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.025, 0.012, 2.76),
        jointMat,
        [x, 0.184, -0.24],
        { skipEdges: true, castShadow: false },
      );
    }
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.24, 0.012, 0.025),
      jointMat,
      [0, 0.184, -0.24],
      { skipEdges: true, castShadow: false },
    );

    // Recessed concrete drainage gutter channel along front (+Z) edge
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.26, 0.12, 0.5),
      this.matConcreteDark,
      [0, -0.04, 1.38],
      { edgeOpacity: 0.4 },
    );
    // Front & rear gutter curb lips
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.26, 0.24, 0.08),
      this.matConcreteMid,
      [0, 0.06, 1.59],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.26, 0.24, 0.08),
      this.matConcreteMid,
      [0, 0.06, 1.17],
    );
    // Dark recessed stormwater trough liner + steel grate slats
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

    // 4×3 Grouted steel foundation post collars (top of grout pads seats tier_02 at y=0.26)
    const groutFootGeo = new THREE.CylinderGeometry(0.14, 0.19, 0.38, 12);
    const groutPadGeo = new THREE.BoxGeometry(0.32, 0.08, 0.32);
    const postStubGeo = new THREE.BoxGeometry(0.095, 0.24, 0.095);
    const collarGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.035, 12);

    const xs = [-1.22, -0.4, 0.4, 1.22];
    const zs = [-1.18, -0.24, 0.7];
    for (const x of xs) {
      for (const z of zs) {
        // Drilled grouted pier extending through subbase
        this.addArchMesh(g, edges, groutFootGeo, this.matGrout, [x, -0.28, z], {
          edgeThreshold: 38,
          edgeOpacity: 0.25,
        });
        // Grout leveling pad at slab top (y=0.18..0.26)
        this.addArchMesh(g, edges, groutPadGeo, this.matGrout, [x, 0.22, z], {
          edgeOpacity: 0.34,
        });
        // Embedded galvanized steel post stub + safety-orange bolt collar
        this.addArchMesh(
          g,
          edges,
          postStubGeo,
          this.matGalvanized,
          [x, 0.34, z],
          { edgeOpacity: 0.36 },
        );
        this.addArchMesh(g, edges, collarGeo, this.matSafety, [x, 0.275, z], {
          skipEdges: true,
          castShadow: false,
        });
      }
    }
  }

  // Tier 02: HDPE Conduit & DC Cable Network (Solar Farm Works · Peñaranda, Nueva Ecija)
  private buildTier02HdpeConduits(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // Open trench cutaway soil/bedding base (flush at local y=0)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.2, 0.14, 3.2),
      this.matSoil,
      [0, 0.07, 0],
      { edgeOpacity: 0.34 },
    );

    // Concrete trench curbing framing the exposed cable bed (rear/left borders)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.2, 0.26, 0.2),
      this.matConcreteMid,
      [0, 0.27, -1.5],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.2, 0.26, 3.0),
      this.matConcreteMid,
      [-1.5, 0.27, 0.1],
    );

    // Four corner concrete transfer piers supporting tier_03 (top = local y=0.62)
    const pierGeo = new THREE.BoxGeometry(0.24, 0.48, 0.24);
    for (const [x, z] of [
      [-1.34, -1.34],
      [1.34, -1.34],
      [1.34, 1.34],
      [-1.34, 1.34],
    ]) {
      this.addArchMesh(g, edges, pierGeo, this.matConcreteLight, [x, 0.38, z]);
    }
    // Perimeter structural frame rim cap at top (y=0.58..0.62)
    const capX = new THREE.BoxGeometry(2.92, 0.06, 0.12);
    const capZ = new THREE.BoxGeometry(0.12, 0.06, 2.92);
    this.addArchMesh(g, edges, capX, this.matSteel, [0, 0.59, -1.34], {
      edgeOpacity: 0.34,
    });
    this.addArchMesh(g, edges, capX, this.matSteel, [0, 0.59, 1.34], {
      edgeOpacity: 0.34,
    });
    this.addArchMesh(g, edges, capZ, this.matSteel, [-1.34, 0.59, 0], {
      edgeOpacity: 0.34,
    });
    this.addArchMesh(g, edges, capZ, this.matSteel, [1.34, 0.59, 0], {
      edgeOpacity: 0.34,
    });

    // Sand bedding strip under HDPE conduits
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(2.74, 0.04, 1.15),
      new THREE.MeshStandardMaterial({ color: 0xb9aa90, roughness: 0.96 }),
      [-0.08, 0.16, 0.2],
      { skipEdges: true, receiveShadow: true, castShadow: false },
    );

    // Parallel routed HDPE conduits along X-axis (safety-orange & dark charcoal)
    const pipeXGeo = new THREE.CylinderGeometry(0.068, 0.068, 2.68, 14);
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

    // Cross-trench Z-axis feeder conduits branching cleanly toward junction boxes
    const pipeZGeo = new THREE.CylinderGeometry(0.058, 0.058, 1.56, 12);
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

    // Exposed DC copper feeder loops rising cleanly into the primary junction box
    const riserGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.28, 10);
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

    // Conduit saddle clamps holding the orange & black pipe bundle
    const clampGeo = new THREE.BoxGeometry(0.08, 0.16, 1.02);
    for (const cx of [-1.02, -0.1, 0.82]) {
      this.addArchMesh(g, edges, clampGeo, this.matSteel, [cx, 0.24, 0.18], {
        edgeOpacity: 0.32,
      });
    }

    // Primary Inverter Tie-In Junction Box (back-right, clearly visible from 3/4 view)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.76, 0.44, 0.48),
      this.matEnclosure,
      [0.46, 0.36, -0.94],
      { edgeOpacity: 0.42 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.68, 0.06, 0.03),
      this.matSafety,
      [0.46, 0.48, -0.69],
      { skipEdges: true, castShadow: false },
    );

    // Secondary Concrete Pull Vault (front-left)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.56, 0.32, 0.56),
      this.matConcreteMid,
      [-0.74, 0.3, 0.94],
      { edgeOpacity: 0.4 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.46, 0.04, 0.46),
      this.matSteel,
      [-0.74, 0.47, 0.94],
      { edgeOpacity: 0.34 },
    );
  }

  // Tier 03: RC Structural Frame & Metal Decking (Building Construction · GMA, Cavite)
  private buildTier03RcFrameAndDeck(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // 12 reinforced-concrete structural columns (flush at local y=0..0.68)
    const colGeo = new THREE.BoxGeometry(0.16, 0.68, 0.16);
    const colGrid = [-1.32, -0.44, 0.44, 1.32];
    for (const x of colGrid) {
      for (const z of colGrid) {
        if (Math.abs(x) < 0.8 && Math.abs(z) < 0.8) continue;
        this.addArchMesh(g, edges, colGeo, this.matConcreteLight, [x, 0.34, z], {
          edgeOpacity: 0.42,
        });
      }
    }

    // CHB masonry infill wall bays along back-left perimeter
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(1.74, 0.62, 0.16),
      this.matChb,
      [-0.44, 0.31, -1.32],
      { edgeOpacity: 0.36 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.16, 0.62, 1.74),
      this.matChb,
      [-1.32, 0.31, -0.44],
      { edgeOpacity: 0.36 },
    );
    // Horizontal CHB mortar course ticks on interior face for scale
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

    // Central RC shear core / stairwell shaft
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.86, 0.68, 0.86),
      this.matConcreteDark,
      [0, 0.34, 0],
    );

    // Corrugated steel metal-deck ribs underneath floor slab
    const primaryBeamGeo = new THREE.BoxGeometry(2.96, 0.11, 0.12);
    for (const z of [-1.32, -0.44, 0.44, 1.32]) {
      this.addArchMesh(g, edges, primaryBeamGeo, this.matConcreteMid, [0, 0.62, z], {
        edgeOpacity: 0.35,
      });
    }
    const deckRibGeo = new THREE.BoxGeometry(0.08, 0.06, 2.86);
    for (let x = -1.26; x <= 1.27; x += 0.24) {
      this.addArchMesh(g, edges, deckRibGeo, this.matGalvanized, [x, 0.66, 0], {
        edgeOpacity: 0.18,
      });
    }

    // Concrete topping slab (partially cut away on front-right corner to expose rebar + metal deck!)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.04, 0.14, 2.02),
      this.matConcreteLight,
      [0, 0.77, -0.51],
      { edgeOpacity: 0.44 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(2.02, 0.14, 1.02),
      this.matConcreteLight,
      [-0.51, 0.77, 1.01],
      { edgeOpacity: 0.44 },
    );

    // Exposed rebar mesh grid inside the front-right slab pour cutaway (iconic real build detail!)
    const rebarMat = this.matCopper;
    const barXGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.0, 6);
    const barZGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.0, 6);
    for (let i = 0; i < 6; i++) {
      const z = 0.56 + i * 0.16;
      this.addArchMesh(
        g,
        edges,
        barXGeo,
        rebarMat,
        [0.98, 0.76, z],
        { rotation: [0, 0, Math.PI / 2], skipEdges: true, castShadow: false },
      );
      const x = 0.56 + i * 0.16;
      this.addArchMesh(
        g,
        edges,
        barZGeo,
        rebarMat,
        [x, 0.79, 0.98],
        { rotation: [Math.PI / 2, 0, 0], skipEdges: true, castShadow: false },
      );
    }
    // Thin perimeter beam framing the rebar cutaway zone
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(1.04, 0.14, 0.08),
      this.matConcreteMid,
      [1.0, 0.77, 1.48],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.08, 0.14, 1.04),
      this.matConcreteMid,
      [1.48, 0.77, 1.0],
    );

    // Safety-orange column rebar dowels on front corner pier
    const dowelGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.24, 6);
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
  }

  // Tier 04: Industrial Envelope & Architectural Plastering (Building Works · Field Crew)
  private buildTier04EnvelopeAndPlaster(
    g: THREE.Group,
    edges: TierEdgeRecord[],
    glassMaterials: THREE.MeshPhysicalMaterial[],
  ): void {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb7ccd9,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.08,
      reflectivity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    glassMaterials.push(glassMat);

    const h = 1.06;
    const yMid = 0.53;
    const half = 1.54;

    // North (-Z) full plastered masonry shear wall with recessed reveal joints + base plinth
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(half * 2, h, 0.14),
      this.matPlaster,
      [0, yMid, -half + 0.07],
      { edgeOpacity: 0.38 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(half * 2 + 0.04, 0.14, 0.16),
      this.matConcreteDark,
      [0, 0.07, -half + 0.07],
      { edgeOpacity: 0.32 },
    );
    // Horizontal industrial louver band inset near top of North wall
    for (let i = 0; i < 3; i++) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(2.4, 0.04, 0.16),
        this.matSteel,
        [0, 0.72 + i * 0.085, -half + 0.07],
        { rotation: [0.32, 0, 0], edgeOpacity: 0.24 },
      );
    }

    // West (-X) plastered masonry wall with wide horizontal industrial window strip
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.14, 0.34, half * 2),
      this.matPlaster,
      [-half + 0.07, 0.17, 0],
      { edgeOpacity: 0.36 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.14, 0.24, half * 2),
      this.matPlaster,
      [-half + 0.07, 0.94, 0],
      { edgeOpacity: 0.36 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.04, 0.48, half * 2 - 0.18),
      glassMat,
      [-half + 0.07, 0.58, 0],
      { castShadow: false, receiveShadow: false, edgeOpacity: 0.3 },
    );
    for (const mz of [-0.96, -0.32, 0.32, 0.96]) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.09, 0.48, 0.05),
        this.matAluminum,
        [-half + 0.07, 0.58, mz],
        { edgeOpacity: 0.26 },
      );
    }

    // South (+Z) partially cut-away glazed facade with plastered corner pier
    const southWidth = 2.02;
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(southWidth, 0.16, 0.14),
      this.matPlaster,
      [-half + southWidth * 0.5, 0.08, half - 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(southWidth, 0.16, 0.14),
      this.matPlaster,
      [-half + southWidth * 0.5, 0.98, half - 0.07],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(southWidth - 0.06, 0.74, 0.04),
      glassMat,
      [-half + southWidth * 0.5, 0.53, half - 0.07],
      { castShadow: false, receiveShadow: false, edgeOpacity: 0.3 },
    );
    for (const mx of [-1.42, -0.9, -0.38, 0.14, 0.46]) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.05, 0.74, 0.09),
        this.matAluminum,
        [mx, 0.53, half - 0.07],
        { edgeOpacity: 0.26 },
      );
    }

    // East (+X) partially cut-away louver + weatherproofing wall section
    const eastLen = 1.98;
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.14, h, eastLen),
      this.matPlaster,
      [half - 0.07, yMid, -half + eastLen * 0.5],
      { edgeOpacity: 0.38 },
    );
    for (let i = 0; i < 4; i++) {
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.17, 0.045, 1.38),
        this.matSteel,
        [half - 0.07, 0.36 + i * 0.12, -half + 0.88],
        { rotation: [0, 0, 0.32], edgeOpacity: 0.24 },
      );
    }

    // Top perimeter weatherproofing metal flashing trim (back & left)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(half * 2 + 0.06, 0.05, 0.2),
      this.matSteel,
      [0, h - 0.025, -half + 0.07],
      { edgeOpacity: 0.36 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.2, 0.05, half * 2 + 0.06),
      this.matSteel,
      [-half + 0.07, h - 0.025, 0],
      { edgeOpacity: 0.36 },
    );

    // Cutaway edge highlight gasket in safety orange exposing plastered wall section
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
  }

  // Tier 05: Rooftop & MSPV Solar PV Array (Digos, Kidapawan, Isabela & Gapan)
  private buildTier05SolarPvArray(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // Roof slab with raised perimeter waterproof parapet curb (flush at local y=0..0.16)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.08, 0.16, 3.08),
      this.matConcreteLight,
      [0, 0.08, 0],
      { edgeOpacity: 0.44 },
    );
    const curbH = 0.14;
    const curbT = 0.1;
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.08, curbH, curbT),
      this.matConcreteMid,
      [0, 0.16 + curbH * 0.5, -1.49],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.08, curbH, curbT),
      this.matConcreteMid,
      [0, 0.16 + curbH * 0.5, 1.49],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(curbT, curbH, 2.88),
      this.matConcreteMid,
      [-1.49, 0.16 + curbH * 0.5, 0],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(curbT, curbH, 2.88),
      this.matConcreteMid,
      [1.49, 0.16 + curbH * 0.5, 0],
    );

    // 3 rows of MSPV tilted dark-blue crystalline Solar PV module arrays with galvanized rails & diagonal bracing
    const tilt = 0.36; // ~21° optimal Philippine solar tilt
    const rowZs = [-0.9, -0.02, 0.86];
    const rowWidth = 2.48;
    const panelGeo = new THREE.BoxGeometry(0.58, 0.036, 0.66);
    const railGeo = new THREE.BoxGeometry(rowWidth, 0.038, 0.042);

    const panelMats = [
      this.matAluminum,
      this.matAluminum,
      this.matPvPanel, // top crystalline surface
      this.matPvBack,
      this.matAluminum,
      this.matAluminum,
    ];

    for (const rz of rowZs) {
      const rack = new THREE.Group();
      rack.position.set(-0.1, 0.16, rz);

      // Front low galvanized legs & rear tall legs
      const legXs = [-1.1, -0.36, 0.36, 1.1];
      const frontY = 0.24;
      const rearY = 0.49;
      const frontZ = 0.24;
      const rearZ = -0.24;

      for (const lx of legXs) {
        // Concrete ballast footing block
        this.addArchMesh(
          rack,
          edges,
          new THREE.BoxGeometry(0.14, 0.05, 0.66),
          this.matGrout,
          [lx, 0.025, 0],
          { skipEdges: true },
        );
        // Front vertical post
        this.addStrut(
          rack,
          this.matGalvanized,
          new THREE.Vector3(lx, 0.05, frontZ),
          new THREE.Vector3(lx, frontY, frontZ),
          0.038,
        );
        // Rear vertical post
        this.addStrut(
          rack,
          this.matGalvanized,
          new THREE.Vector3(lx, 0.05, rearZ),
          new THREE.Vector3(lx, rearY, rearZ),
          0.038,
        );
        // Diagonal structural bracing strut connecting front base to rear top
        this.addStrut(
          rack,
          this.matAluminum,
          new THREE.Vector3(lx, 0.08, frontZ),
          new THREE.Vector3(lx, rearY - 0.04, rearZ),
          0.022,
        );
      }

      // Cross X-bracing between outer bays on rear line for authentic MSPV frame read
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

      // Tilted purlin rail assembly + 4 crystalline PV modules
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

        // Crisp architectural edge around panel perimeter
        const eGeo = new THREE.EdgesGeometry(panelGeo, 28);
        const eColor = new THREE.Color(0x9fb4cc);
        const eMat = new THREE.LineBasicMaterial({
          color: eColor,
          transparent: true,
          opacity: 0.45,
        });
        const eLines = new THREE.LineSegments(eGeo, eMat);
        eLines.raycast = () => {};
        panel.add(eLines);
        edges.push({ material: eMat, baseOpacity: 0.45, baseColor: eColor });
      }

      rack.add(arrayPlane);
      g.add(rack);
    }

    // String Inverter Skid & DC Disconnect Switch on right edge
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.24, 0.48, 0.48),
      this.matEnclosure,
      [1.28, 0.4, -0.9],
      { edgeOpacity: 0.4 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.06, 0.16, 0.14),
      this.matSafety,
      [1.38, 0.46, -0.9],
      { skipEdges: true, castShadow: false },
    );
    // Surface DC conduit run connecting rows to inverter
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.025, 0.025, 1.9, 8),
      this.matSafety,
      [1.22, 0.2, 0.0],
      { rotation: [Math.PI / 2, 0, 0], skipEdges: true },
    );
  }

  private applyExplosion(t: number): void {
    for (const id of TIER_ORDER) {
      const entry = this.tiers.get(id);
      if (!entry) continue;
      entry.group.position.y = entry.assembledY + entry.explodedOffset * t;
    }
    this.guideLinesMat.opacity = clamp((t - 0.06) * 0.42, 0, 0.36);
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

    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Gently pull camera back on tall/narrow mobile viewports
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
    this.renderer.render(this.scene, this.camera);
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
    this.renderer.render(this.scene, this.camera);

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
        (child) => child !== entry.frame.group,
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
          const edgeGeo = new THREE.EdgesGeometry(obj.geometry, 26);
          const baseColor = new THREE.Color(EDGE_INK);
          const edgeMat = new THREE.LineBasicMaterial({
            color: baseColor,
            transparent: true,
            opacity: 0.34,
          });
          const lines = new THREE.LineSegments(edgeGeo, edgeMat);
          lines.raycast = () => {};
          obj.add(lines);
          entry.edges.push({
            material: edgeMat,
            baseOpacity: 0.34,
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
