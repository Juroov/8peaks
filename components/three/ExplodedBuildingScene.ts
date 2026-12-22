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

// Vertical assembly coordinates (bottom-up flush architectural stack; exact 0.80 gap at explosion=1)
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
  tier_01: { assembledY: -1.75, explodedOffset: -1.15, halfWidth: 1.74, yMin: -1.24, yMax: 0.52 },
  tier_02: { assembledY: -1.35, explodedOffset: -0.35, halfWidth: 1.62, yMin: -0.04, yMax: 1.12 },
  tier_03: { assembledY: -0.29, explodedOffset: 0.45, halfWidth: 1.56, yMin: -0.04, yMax: 0.88 },
  tier_04: { assembledY: 0.53, explodedOffset: 1.25, halfWidth: 1.62, yMin: -0.04, yMax: 1.14 },
  tier_05: { assembledY: 1.61, explodedOffset: 2.05, halfWidth: 1.6, yMin: -0.04, yMax: 1.36 },
};

const BG_COLOR = 0xf2f1ee;
const EDGE_INK = 0x262b33;
const SAFETY_ORANGE = 0xff6b2b;
const DEFAULT_YAW = -0.68;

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

export class ExplodedBuildingScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly turntable: THREE.Group;
  private readonly envMap: THREE.Texture;
  private readonly concreteTextures: ReturnType<typeof createConcreteTextures>;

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
  private targetCameraY = 0.65;
  private currentCameraY = 0.65;
  private selectedTier: TierId;
  private hoveredTier: TierId | null = null;

  private baseDistance = 13.0;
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
  private readonly matSteel: THREE.MeshStandardMaterial;
  private readonly matAluminum: THREE.MeshStandardMaterial;
  private readonly matElastomer: THREE.MeshStandardMaterial;
  private readonly matSafety: THREE.MeshStandardMaterial;
  private readonly matBrass: THREE.MeshStandardMaterial;
  private readonly matPvPanel: THREE.MeshStandardMaterial;
  private readonly matDuct: THREE.MeshStandardMaterial;
  private readonly matPipe: THREE.MeshStandardMaterial;
  private readonly matSoil: THREE.MeshStandardMaterial;

  constructor(options: ExplodedBuildingSceneOptions) {
    this.canvas = options.canvas;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.targetExplosion = clamp(options.initialExplosion ?? 0.65, 0, 1);
    this.currentExplosion = this.targetExplosion;
    this.selectedTier = options.initialSelectedTier ?? "tier_03";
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
    this.scene.fog = new THREE.Fog(BG_COLOR, 22, 46);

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

    // Shared material palette
    this.matConcreteLight = new THREE.MeshStandardMaterial({
      color: 0xe2dfd7,
      map: this.concreteTextures.map,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.016,
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.matConcreteMid = new THREE.MeshStandardMaterial({
      color: 0xcbc6bc,
      map: this.concreteTextures.map,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.02,
      roughnessMap: this.concreteTextures.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    });
    this.matConcreteDark = new THREE.MeshStandardMaterial({
      color: 0x9f9a91,
      bumpMap: this.concreteTextures.bumpMap,
      bumpScale: 0.022,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0x30363e,
      roughness: 0.42,
      metalness: 0.68,
    });
    this.matAluminum = new THREE.MeshStandardMaterial({
      color: 0xcbd0d7,
      roughness: 0.34,
      metalness: 0.72,
    });
    this.matElastomer = new THREE.MeshStandardMaterial({
      color: 0x22252b,
      roughness: 0.82,
      metalness: 0.08,
    });
    this.matSafety = new THREE.MeshStandardMaterial({
      color: SAFETY_ORANGE,
      roughness: 0.42,
      metalness: 0.14,
    });
    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xc5a25d,
      roughness: 0.28,
      metalness: 0.82,
    });
    this.matPvPanel = new THREE.MeshStandardMaterial({
      color: 0x1b2634,
      roughness: 0.22,
      metalness: 0.6,
    });
    this.matDuct = new THREE.MeshStandardMaterial({
      color: 0xb7bcc4,
      roughness: 0.38,
      metalness: 0.62,
    });
    this.matPipe = new THREE.MeshStandardMaterial({
      color: 0x456372,
      roughness: 0.48,
      metalness: 0.42,
    });
    this.matSoil = new THREE.MeshStandardMaterial({
      color: 0x8b8479,
      roughness: 0.96,
      metalness: 0.0,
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

    // Non-blocking optional Blender GLB drop-in hook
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
    this.matConcreteLight.dispose();
    this.matConcreteMid.dispose();
    this.matConcreteDark.dispose();
    this.matSteel.dispose();
    this.matAluminum.dispose();
    this.matElastomer.dispose();
    this.matSafety.dispose();
    this.matBrass.dispose();
    this.matPvPanel.dispose();
    this.matDuct.dispose();
    this.matPipe.dispose();
    this.matSoil.dispose();
    this.guideLinesMat.dispose();
    this.renderer.dispose();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xfdfcf9, 0xc9c3b8, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff9ee, 1.55);
    key.position.set(8.5, 13.5, 9.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 36;
    const d = 6.8;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d + 1.8;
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
    const shadowY = -4.22;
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
    const half = 1.72;
    const positions = [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ];
    const verts: number[] = [];
    for (const [x, z] of positions) {
      verts.push(x, -3.8, z, x, 5.1, z);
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
      // Bottom bracket ticks
      verts.push(cx, yMin, cz, cx + sx * arm, yMin, cz);
      verts.push(cx, yMin, cz, cx, yMin, cz + sz * arm);
      verts.push(cx, yMin, cz, cx, yMin + arm * 0.72, cz);
      // Top bracket ticks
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
      tier_01: (g, e) => this.buildTier01Foundation(g, e),
      tier_02: (g, e) => this.buildTier02Podium(g, e),
      tier_03: (g, e) => this.buildTier03FloorPlate(g, e),
      tier_04: (g, e, gm) => this.buildTier04CurtainWall(g, e, gm),
      tier_05: (g, e) => this.buildTier05Penthouse(g, e),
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

  // Tier 01: Mat Foundation & Caissons (65 MPa Sulfate-Resistant · -14m bedrock)
  private buildTier01Foundation(
    g: THREE.Group,
    edges: TierEdgeRecord[],
  ): void {
    // Sub-grade soil collar slice (subtle perimeter cut)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.48, 0.18, 3.48),
      this.matSoil,
      [0, -0.14, 0],
      { edgeOpacity: 0.28 },
    );

    // Thick reinforced concrete mat raft
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.26, 0.34, 3.26),
      this.matConcreteDark,
      [0, 0.12, 0],
      { edgeOpacity: 0.45 },
    );

    // Stepped perimeter foundation curb
    const curbMat = this.matConcreteMid;
    this.addArchMesh(g, edges, new THREE.BoxGeometry(3.04, 0.12, 3.04), curbMat, [
      0,
      0.34,
      0,
    ]);

    // Central elevator core pit recess / starter wall
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(1.12, 0.22, 1.12),
      this.matConcreteDark,
      [0, 0.45, 0],
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.84, 0.18, 0.42),
      this.matElastomer,
      [0, 0.49, 0.18],
      { skipEdges: true, castShadow: false },
    );

    // 16 drilled caisson piles (4×4 grid) with bedrock bell bases
    const coords = [-1.18, -0.4, 0.4, 1.18];
    const shaftGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.88, 12);
    const bellGeo = new THREE.CylinderGeometry(0.115, 0.19, 0.22, 12);
    for (const x of coords) {
      for (const z of coords) {
        this.addArchMesh(g, edges, shaftGeo, this.matConcreteMid, [x, -0.58, z], {
          edgeThreshold: 38,
          edgeOpacity: 0.26,
        });
        this.addArchMesh(g, edges, bellGeo, this.matConcreteDark, [x, -1.06, z], {
          edgeThreshold: 38,
          edgeOpacity: 0.26,
        });
      }
    }

    // Rebar starter dowels around shear core (signature construction detail)
    const dowelGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.26, 6);
    for (let i = -2; i <= 2; i++) {
      this.addArchMesh(
        g,
        edges,
        dowelGeo,
        this.matSafety,
        [i * 0.21, 0.56, 0.52],
        { skipEdges: true, castShadow: false },
      );
      this.addArchMesh(
        g,
        edges,
        dowelGeo,
        this.matSafety,
        [i * 0.21, 0.56, -0.52],
        { skipEdges: true, castShadow: false },
      );
    }
  }

  // Tier 02: Post-Tensioned Transfer Podium (18m clear span · seismic base isolators)
  private buildTier02Podium(g: THREE.Group, edges: TierEdgeRecord[]): void {
    // 12 Lead-Rubber Seismic Base Isolators under perimeter piers (flush at local y=0)
    const isoPositions: [number, number][] = [
      [-1.32, -1.32],
      [-0.44, -1.32],
      [0.44, -1.32],
      [1.32, -1.32],
      [-1.32, 1.32],
      [-0.44, 1.32],
      [0.44, 1.32],
      [1.32, 1.32],
      [-1.32, -0.44],
      [-1.32, 0.44],
      [1.32, -0.44],
      [1.32, 0.44],
    ];
    const plateGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14);
    const rubberGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.14, 14);
    const collarGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.032, 14);

    for (const [x, z] of isoPositions) {
      this.addArchMesh(g, edges, plateGeo, this.matSteel, [x, 0.02, z], {
        skipEdges: true,
      });
      this.addArchMesh(g, edges, rubberGeo, this.matElastomer, [x, 0.11, z], {
        skipEdges: true,
      });
      this.addArchMesh(g, edges, collarGeo, this.matSafety, [x, 0.11, z], {
        skipEdges: true,
      });
      this.addArchMesh(g, edges, plateGeo, this.matSteel, [x, 0.2, z], {
        skipEdges: true,
      });
    }

    // Corner sculpted concrete podium piers creating wide 18m clear span
    const pierGeo = new THREE.BoxGeometry(0.38, 0.62, 0.38);
    const pierCoords: [number, number][] = [
      [-1.3, -1.3],
      [1.3, -1.3],
      [1.3, 1.3],
      [-1.3, 1.3],
    ];
    for (const [x, z] of pierCoords) {
      this.addArchMesh(g, edges, pierGeo, this.matConcreteLight, [x, 0.53, z]);
    }

    // Central podium shear core section
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.96, 0.64, 0.96),
      this.matConcreteDark,
      [0, 0.54, 0],
    );

    // Deep post-tensioned transfer slab deck (top = local y=1.06)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.12, 0.22, 3.12),
      this.matConcreteLight,
      [0, 0.95, 0],
      { edgeOpacity: 0.42 },
    );

    // Deep perimeter post-tensioned ribs underneath transfer slab
    const beamX = new THREE.BoxGeometry(2.96, 0.14, 0.16);
    const beamZ = new THREE.BoxGeometry(0.16, 0.14, 2.96);
    for (const offset of [-1.26, -0.42, 0.42, 1.26]) {
      this.addArchMesh(g, edges, beamX, this.matConcreteMid, [0, 0.77, offset], {
        edgeOpacity: 0.28,
      });
    }
    for (const offset of [-1.26, 1.26]) {
      this.addArchMesh(g, edges, beamZ, this.matConcreteMid, [offset, 0.77, 0], {
        edgeOpacity: 0.28,
      });
    }

    // Subtle cantilevered entrance canopy blade
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(1.72, 0.06, 0.56),
      this.matSteel,
      [0, 0.62, 1.66],
      { edgeOpacity: 0.45 },
    );
    // Safety-orange post-tension anchor plate accent band along front girder
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.14, 0.07, 0.03),
      this.matSafety,
      [-0.84, 0.95, 1.565],
      { skipEdges: true, castShadow: false },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.14, 0.07, 0.03),
      this.matSafety,
      [0.84, 0.95, 1.565],
      { skipEdges: true, castShadow: false },
    );
  }

  // Tier 03: Typical Structural Floor Plate (Composite steel deck · 9.6m column grid)
  private buildTier03FloorPlate(g: THREE.Group, edges: TierEdgeRecord[]): void {
    // Composite concrete slab (150mm scaled; top = local y=0.82)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.04, 0.14, 3.04),
      this.matConcreteLight,
      [0, 0.75, 0],
      { edgeOpacity: 0.44 },
    );

    // Underside composite steel beam grid (9.6m modular bays)
    const primaryGeo = new THREE.BoxGeometry(2.96, 0.12, 0.09);
    const secondaryGeo = new THREE.BoxGeometry(0.06, 0.08, 2.94);
    for (const z of [-1.24, -0.42, 0.42, 1.24]) {
      this.addArchMesh(g, edges, primaryGeo, this.matSteel, [0, 0.62, z], {
        edgeOpacity: 0.34,
      });
    }
    for (const x of [-1.24, -0.82, -0.42, 0, 0.42, 0.82, 1.24]) {
      this.addArchMesh(g, edges, secondaryGeo, this.matSteel, [x, 0.64, 0], {
        edgeOpacity: 0.2,
      });
    }

    // 12 perimeter structural columns (flush at local y=0)
    const colGeo = new THREE.BoxGeometry(0.12, 0.68, 0.12);
    const colGrid = [-1.24, -0.42, 0.42, 1.24];
    for (const x of colGrid) {
      for (const z of colGrid) {
        if (Math.abs(x) < 0.8 && Math.abs(z) < 0.8) continue;
        this.addArchMesh(g, edges, colGeo, this.matSteel, [x, 0.34, z], {
          edgeOpacity: 0.4,
        });
      }
    }

    // Shear core slice with stairwell opening detail (flush at local y=0)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.92, 0.68, 0.92),
      this.matConcreteDark,
      [0, 0.34, 0],
    );
    // Scissor stair diagonal flight tucked beside core
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.36, 0.04, 0.68),
      this.matConcreteLight,
      [0.64, 0.34, 0],
      { rotation: [0.46, 0, 0], edgeOpacity: 0.35 },
    );

    // Suspended mechanical trunk duct + fire riser highlight
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(2.15, 0.075, 0.18),
      this.matDuct,
      [0, 0.52, -0.82],
      { edgeOpacity: 0.24 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.032, 0.032, 0.68, 8),
      this.matPipe,
      [-0.58, 0.34, -0.58],
      { skipEdges: true },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.024, 0.024, 0.68, 8),
      this.matSafety,
      [-0.58, 0.34, 0.52],
      { skipEdges: true },
    );
  }

  // Tier 04: Double-Skin Curtain Wall (Triple-glazed low-iron · 0.72 U-value)
  private buildTier04CurtainWall(
    g: THREE.Group,
    edges: TierEdgeRecord[],
    glassMaterials: THREE.MeshPhysicalMaterial[],
  ): void {
    const outerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb7ccd9,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.08,
      reflectivity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbe6ec,
      transparent: true,
      opacity: 0.22,
      roughness: 0.16,
      metalness: 0.04,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    glassMaterials.push(outerGlassMat, innerGlassMat);

    const h = 1.08;
    const yMid = 0.54;
    const outerHalf = 1.56;
    const innerHalf = 1.38;

    // 4-face structural wrap with architectural cutaway on front-right (+X / +Z corner)
    const addFacadePanel = (
      width: number,
      x: number,
      z: number,
      rotY: number,
      withLouvers: boolean,
    ) => {
      const facade = new THREE.Group();
      facade.position.set(x, yMid, z);
      facade.rotation.y = rotY;

      // Outer triple-glazed skin
      this.addArchMesh(
        facade,
        edges,
        new THREE.BoxGeometry(width, h, 0.025),
        outerGlassMat,
        [0, 0, 0],
        { castShadow: false, receiveShadow: false, edgeOpacity: 0.3 },
      );

      // Inner thermal glass skin (18cm cavity scaled visually)
      this.addArchMesh(
        facade,
        edges,
        new THREE.BoxGeometry(width - 0.1, h - 0.08, 0.02),
        innerGlassMat,
        [0, 0, -0.17],
        { castShadow: false, receiveShadow: false, edgeOpacity: 0.2 },
      );

      // Spandrel shadow-box bands top & bottom
      this.addArchMesh(
        facade,
        edges,
        new THREE.BoxGeometry(width, 0.1, 0.055),
        this.matSteel,
        [0, h * 0.5 - 0.05, 0],
        { edgeOpacity: 0.35 },
      );
      this.addArchMesh(
        facade,
        edges,
        new THREE.BoxGeometry(width, 0.1, 0.055),
        this.matSteel,
        [0, -h * 0.5 + 0.05, 0],
        { edgeOpacity: 0.35 },
      );

      // Vertical anodized aluminum mullions
      const bayCount = Math.max(2, Math.round(width / 0.52));
      for (let i = 0; i <= bayCount; i++) {
        const mx = -width * 0.5 + (i / bayCount) * width;
        this.addArchMesh(
          facade,
          edges,
          new THREE.BoxGeometry(0.036, h, 0.06),
          this.matAluminum,
          [mx, 0, 0.015],
          { edgeOpacity: 0.25 },
        );
        // Cavity spacer tie struts
        this.addArchMesh(
          facade,
          edges,
          new THREE.BoxGeometry(0.02, 0.02, 0.17),
          this.matSteel,
          [mx, 0, -0.085],
          { skipEdges: true, castShadow: false },
        );
      }

      // Horizontal transom rail
      this.addArchMesh(
        facade,
        edges,
        new THREE.BoxGeometry(width, 0.03, 0.045),
        this.matAluminum,
        [0, 0.08, 0.015],
        { skipEdges: true, castShadow: false },
      );

      // Interstitial solar louver blinds inside ventilated cavity
      if (withLouvers) {
        const louverGeo = new THREE.BoxGeometry(0.016, h - 0.24, 0.085);
        const louverCount = Math.floor(width / 0.26);
        for (let i = 1; i < louverCount; i++) {
          const lx = -width * 0.5 + i * 0.26;
          this.addArchMesh(
            facade,
            edges,
            louverGeo,
            this.matAluminum,
            [lx, 0, -0.085],
            { rotation: [0, 0.38, 0], skipEdges: true, castShadow: false },
          );
        }
      }

      g.add(facade);
    };

    // North (-Z) full facade with louvers
    addFacadePanel(outerHalf * 2, 0, -outerHalf, Math.PI, true);
    // West (-X) full facade
    addFacadePanel(outerHalf * 2, -outerHalf, 0, -Math.PI / 2, false);
    // South (+Z) partially cut away to reveal cavity profile
    addFacadePanel(outerHalf * 1.38, -outerHalf * 0.31, outerHalf, 0, true);
    // East (+X) partially cut away to expose double-skin cross section
    addFacadePanel(outerHalf * 1.38, outerHalf, -outerHalf * 0.31, Math.PI / 2, false);

    // Subtle interior perimeter edge ring referencing floor slab seating (flush at y=0)
    const ringThick = 0.07;
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(innerHalf * 2, 0.05, ringThick),
      this.matAluminum,
      [0, 0.025, -innerHalf],
      { skipEdges: true },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(ringThick, 0.05, innerHalf * 2),
      this.matAluminum,
      [-innerHalf, 0.025, 0],
      { skipEdges: true },
    );

    // Cutaway edge highlight gasket in safety orange
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.03, h, 0.19),
      this.matSafety,
      [outerHalf * 0.38, yMid, outerHalf - 0.085],
      { skipEdges: true, castShadow: false },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.19, h, 0.03),
      this.matSafety,
      [outerHalf - 0.085, yMid, outerHalf * 0.38],
      { skipEdges: true, castShadow: false },
    );
  }

  // Tier 05: Mechanical Penthouse & Crown (Tuned mass damper · photovoltaic parapet)
  private buildTier05Penthouse(g: THREE.Group, edges: TierEdgeRecord[]): void {
    // Structural roof slab (flush at local y=0, top = 0.16)
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(3.04, 0.16, 3.04),
      this.matConcreteLight,
      [0, 0.08, 0],
      { edgeOpacity: 0.44 },
    );

    // Louvered acoustic screen enclosure (back/west full + right partial cutaway)
    const slatGeo = new THREE.BoxGeometry(2.58, 0.045, 0.1);
    for (let i = 0; i < 6; i++) {
      const sy = 0.34 + i * 0.115;
      // Back (-Z)
      this.addArchMesh(g, edges, slatGeo, this.matSteel, [0, sy, -1.22], {
        rotation: [0.35, 0, 0],
        edgeOpacity: 0.22,
      });
      // Left (-X)
      this.addArchMesh(
        g,
        edges,
        new THREE.BoxGeometry(0.1, 0.045, 2.58),
        this.matSteel,
        [-1.22, sy, 0],
        { rotation: [0, 0, -0.35], edgeOpacity: 0.22 },
      );
    }

    // Centerpiece: 280t Tuned Mass Damper (TMD) suspended frame
    const frameCol = new THREE.BoxGeometry(0.08, 0.92, 0.08);
    const frameCorners: [number, number][] = [
      [-0.56, -0.56],
      [0.56, -0.56],
      [0.56, 0.56],
      [-0.56, 0.56],
    ];
    for (const [x, z] of frameCorners) {
      this.addArchMesh(g, edges, frameCol, this.matSteel, [x, 0.62, z]);
    }
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(1.22, 0.08, 1.22),
      this.matSteel,
      [0, 1.1, 0],
    );

    // Brushed brass/steel pendulum mass cylinder
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.36, 0.36, 0.44, 24),
      this.matBrass,
      [0, 0.6, 0],
      { edgeThreshold: 32, edgeOpacity: 0.32 },
    );
    // Hydraulic damper collar
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.39, 0.39, 0.06, 24),
      this.matSafety,
      [0, 0.6, 0],
      { skipEdges: true },
    );
    // 4 diagonal tension suspension rods
    const cableGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.54, 6);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const rod = new THREE.Mesh(cableGeo, this.matAluminum);
      rod.position.set(sx * 0.24, 0.86, sz * 0.24);
      rod.rotation.set(sz * 0.42, 0, -sx * 0.42);
      g.add(rod);
    }

    // Mechanical chiller skid + cooling fan shroud
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.68, 0.44, 0.92),
      this.matDuct,
      [0.82, 0.38, -0.58],
      { edgeOpacity: 0.34 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.22, 0.24, 0.14, 16),
      this.matSteel,
      [0.82, 0.66, -0.58],
      { edgeThreshold: 30, edgeOpacity: 0.28 },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.BoxGeometry(0.86, 0.26, 0.42),
      this.matDuct,
      [-0.78, 0.29, 0.68],
      { edgeOpacity: 0.3 },
    );

    // Photovoltaic angled parapet crown (4 sides framing roof peak)
    const pvLong = new THREE.BoxGeometry(3.16, 0.045, 0.36);
    const pvSide = new THREE.BoxGeometry(0.36, 0.045, 2.52);
    this.addArchMesh(
      g,
      edges,
      pvLong,
      this.matPvPanel,
      [0, 1.18, -1.42],
      { rotation: [0.34, 0, 0], edgeColor: 0x8ea3b8, edgeOpacity: 0.45 },
    );
    this.addArchMesh(
      g,
      edges,
      pvLong,
      this.matPvPanel,
      [0, 1.18, 1.42],
      { rotation: [-0.34, 0, 0], edgeColor: 0x8ea3b8, edgeOpacity: 0.45 },
    );
    this.addArchMesh(
      g,
      edges,
      pvSide,
      this.matPvPanel,
      [-1.42, 1.18, 0],
      { rotation: [0, 0, -0.34], edgeColor: 0x8ea3b8, edgeOpacity: 0.45 },
    );
    this.addArchMesh(
      g,
      edges,
      pvSide,
      this.matPvPanel,
      [1.42, 1.18, 0],
      { rotation: [0, 0, 0.34], edgeColor: 0x8ea3b8, edgeOpacity: 0.45 },
    );

    // Crown parapet steel corner posts
    const postGeo = new THREE.BoxGeometry(0.06, 1.12, 0.06);
    for (const [x, z] of [
      [-1.44, -1.44],
      [1.44, -1.44],
      [1.44, 1.44],
      [-1.44, 1.44],
    ]) {
      this.addArchMesh(g, edges, postGeo, this.matSteel, [x, 0.62, z], {
        edgeOpacity: 0.35,
      });
    }

    // Safety-orange aviation beacon finial at back-left high corner
    this.addArchMesh(
      g,
      edges,
      new THREE.CylinderGeometry(0.018, 0.024, 0.48, 8),
      this.matSteel,
      [-1.44, 1.42, -1.44],
      { skipEdges: true },
    );
    this.addArchMesh(
      g,
      edges,
      new THREE.SphereGeometry(0.052, 12, 12),
      this.matSafety,
      [-1.44, 1.66, -1.44],
      { skipEdges: true, castShadow: false },
    );
  }

  private applyExplosion(t: number): void {
    const eased = t; // direct linear mapping from damped slider value feels immediate
    for (const id of TIER_ORDER) {
      const entry = this.tiers.get(id);
      if (!entry) continue;
      entry.group.position.y =
        entry.assembledY + entry.explodedOffset * eased;
    }
    this.guideLinesMat.opacity = clamp((eased - 0.06) * 0.42, 0, 0.36);
    this.targetCameraY = 0.65 + eased * 0.75;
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
        gMat.opacity = highlight ? 0.42 : 0.3;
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
    this.baseDistance = aspect < 0.85 ? 17.5 : aspect < 1.15 ? 14.8 : 13.0;
  }

  private updateCameraPosition(alpha: number): void {
    const dist = this.baseDistance + this.currentExplosion * 5.2;
    const desiredY = this.targetCameraY;
    this.currentCameraY += (desiredY - this.currentCameraY) * alpha;

    const targetLookY = 0.18 + this.currentExplosion * 0.45;
    this.camera.position.set(0, this.currentCameraY + dist * 0.32, dist * 0.94);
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

      // Clear procedural visuals inside tier group, preserving highlight frame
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

    // Dispose any unmatched GLB nodes
    disposeObject3D(glbRoot);

    if (replaced > 0) {
      this.applyExplosion(this.currentExplosion);
      this.updateTierHighlights();
      this.renderOnce();
    }
  }
}
