export type TierId = "tier_01" | "tier_02" | "tier_03" | "tier_04" | "tier_05";

export type VantageId =
  | "vantage_crown"
  | "vantage_skybay"
  | "vantage_portal"
  | "vantage_mspv"
  | "vantage_pccp";

export interface VantageStation {
  id: VantageId;
  code: string;
  label: string;
  shortLabel: string;
  elevation: string;
  focalMm: number;
  fov: number;
  tierId: TierId;
  scrollAnchorProgress: number;
  position: readonly [number, number, number];
  lookAt: readonly [number, number, number];
  pinWorldPos: readonly [number, number, number];
  enclosedExposureBoost?: number;
}

export const VANTAGE_STATIONS: readonly VantageStation[] = [
  {
    id: "vantage_crown",
    code: "V-01",
    label: "Crown Solar Deck",
    shortLabel: "Solar Deck",
    elevation: "EL +48.2M",
    focalMm: 26,
    fov: 46,
    tierId: "tier_05",
    scrollAnchorProgress: 0.03,
    position: [3.4, 36.65, 3.6],
    lookAt: [-7.7, 36.8, -4.8],
    pinWorldPos: [2.8, 36.2, 3.2],
  },
  {
    id: "vantage_skybay",
    code: "V-02",
    label: "Sky-Floor Glazing Bay",
    shortLabel: "Sky Glazing",
    elevation: "EL +27.3M",
    focalMm: 32,
    fov: 41,
    tierId: "tier_04",
    scrollAnchorProgress: 0.32,
    position: [8.6, 24.4, 8.2],
    lookAt: [-0.5, 23.2, 0.0],
    pinWorldPos: [5.4, 24.2, 4.2],
  },
  {
    id: "vantage_portal",
    code: "V-03",
    label: "Podium Tunnel Walkout",
    shortLabel: "Portal Walkout",
    elevation: "EL +02.2M",
    focalMm: 24,
    fov: 50,
    tierId: "tier_03",
    scrollAnchorProgress: 0.88,
    position: [0.0, 2.05, 3.6],
    lookAt: [0.0, 2.35, 16.5],
    pinWorldPos: [0.0, 3.4, 7.6],
    enclosedExposureBoost: 1.24,
  },
  {
    id: "vantage_mspv",
    code: "V-04",
    label: "MSPV Solar Farm Aisle",
    shortLabel: "MSPV Aisle",
    elevation: "EL +01.8M",
    focalMm: 28,
    fov: 45,
    tierId: "tier_02",
    scrollAnchorProgress: 0.74,
    position: [11.4, 1.85, 3.2],
    lookAt: [16.8, 1.65, -2.2],
    pinWorldPos: [14.6, 2.4, 1.2],
  },
  {
    id: "vantage_pccp",
    code: "V-05",
    label: "Wet PCCP Forecourt",
    shortLabel: "PCCP Road",
    elevation: "EL +01.6M",
    focalMm: 30,
    fov: 43,
    tierId: "tier_01",
    scrollAnchorProgress: 0.96,
    position: [-9.8, 1.65, 10.2],
    lookAt: [0.0, 13.5, 0.0],
    pinWorldPos: [-5.6, 1.2, 9.8],
  },
] as const;

export const TIER_ELEVATION_BANDS: Record<
  TierId,
  { yCenter: number; halfHeight: number }
> = {
  tier_05: { yCenter: 35.8, halfHeight: 2.6 },
  tier_04: { yCenter: 24.8, halfHeight: 5.5 },
  tier_03: { yCenter: 13.0, halfHeight: 5.5 },
  tier_02: { yCenter: 2.2, halfHeight: 2.4 },
  tier_01: { yCenter: 0.15, halfHeight: 1.6 },
};

export interface ProjectedVantagePin {
  id: VantageId;
  x: number;
  y: number;
  visible: boolean;
}

export interface VantageHudFrame {
  activeId: VantageId | null;
  blend: number;
  azimuthDeg: number;
  compassLabel: string;
  pitchDeg: number;
  pins: readonly ProjectedVantagePin[];
}

export interface ArchitecturalChapter {
  id: string;
  href: string;
  label: string;
  index: string;
  datum: string;
}

export const CHAPTERS: readonly ArchitecturalChapter[] = [
  {
    id: "timelapse",
    href: "#timelapse",
    label: "Timelapse",
    index: "01",
    datum: "EL +48.0M",
  },
  {
    id: "anatomy",
    href: "#anatomy",
    label: "Anatomy",
    index: "02",
    datum: "EL +24.0M",
  },
  {
    id: "services",
    href: "#services",
    label: "Capabilities",
    index: "03",
    datum: "EL +12.0M",
  },
  {
    id: "timeline",
    href: "#timeline",
    label: "Projects",
    index: "04",
    datum: "EL +04.5M",
  },
  {
    id: "craft",
    href: "#craft",
    label: "Field Craft",
    index: "05",
    datum: "EL ±00.0M",
  },
  {
    id: "contact",
    href: "#contact",
    label: "Site Quote",
    index: "06",
    datum: "EL −02.4M",
  },
] as const;

export const NAV_CHAPTERS = CHAPTERS.slice(0, 5);

export interface BuildingTelemetry {
  phase: 0 | 1 | 2 | 3;
  day: number;
  elevationLabel: string;
}

export interface ScrollFrameSnapshot {
  progress: number;
  velocity: number;
  velocityAbs: number;
  scrollY: number;
  limit: number;
}

type ScrollFrameListener = (snapshot: ScrollFrameSnapshot) => void;
type BuildingTelemetryListener = (telemetry: BuildingTelemetry) => void;
type AnchorScrollHandler = (target: HTMLElement | number, offset: number) => void;

const frameListeners = new Set<ScrollFrameListener>();
const telemetryListeners = new Set<BuildingTelemetryListener>();
let anchorScrollHandler: AnchorScrollHandler | null = null;

let lastSnapshot: ScrollFrameSnapshot = {
  progress: 0,
  velocity: 0,
  velocityAbs: 0,
  scrollY: 0,
  limit: 1,
};

let lastTelemetry: BuildingTelemetry = {
  phase: 0,
  day: 0,
  elevationLabel: "CIVIL",
};

export function subscribeScrollFrame(listener: ScrollFrameListener): () => void {
  frameListeners.add(listener);
  listener(lastSnapshot);
  return () => {
    frameListeners.delete(listener);
  };
}

export function publishScrollFrame(snapshot: ScrollFrameSnapshot): void {
  lastSnapshot = snapshot;
  frameListeners.forEach((listener) => listener(snapshot));
}

export function getLastScrollFrame(): ScrollFrameSnapshot {
  return lastSnapshot;
}

export function subscribeBuildingTelemetry(
  listener: BuildingTelemetryListener,
): () => void {
  telemetryListeners.add(listener);
  listener(lastTelemetry);
  return () => {
    telemetryListeners.delete(listener);
  };
}

export function publishBuildingTelemetry(telemetry: BuildingTelemetry): void {
  if (
    lastTelemetry.phase === telemetry.phase &&
    lastTelemetry.day === telemetry.day &&
    lastTelemetry.elevationLabel === telemetry.elevationLabel
  ) {
    return;
  }
  lastTelemetry = telemetry;
  telemetryListeners.forEach((listener) => listener(telemetry));
}

export function getLastBuildingTelemetry(): BuildingTelemetry {
  return lastTelemetry;
}

export function registerAnchorScrollHandler(
  handler: AnchorScrollHandler | null,
): void {
  anchorScrollHandler = handler;
}

export function scrollToDocumentProgress(targetProgress: number): boolean {
  if (typeof window === "undefined") return false;
  const clamped = clamp01(targetProgress);
  const scrollable = Math.max(
    0,
    document.documentElement.scrollHeight - window.innerHeight,
  );
  const top = Math.round(scrollable * clamped);
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  if (anchorScrollHandler && !reducedMotion) {
    anchorScrollHandler(top, 0);
  } else {
    window.scrollTo({ top, behavior: "auto" });
  }

  return true;
}

export function resolveAnchorOffset(id: string): number {
  if (id === "timelapse" || id === "main-content") {
    return 0;
  }
  return -64;
}

export function scrollToAnchor(hashOrId: string): boolean {
  if (typeof window === "undefined") return false;
  const id = hashOrId.replace(/^#/, "");
  if (!id) return false;

  const target = document.getElementById(id);
  if (!target) return false;

  const offset = resolveAnchorOffset(id);
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  if (anchorScrollHandler && !reducedMotion) {
    anchorScrollHandler(target, offset);
  } else {
    const top = Math.max(
      0,
      target.getBoundingClientRect().top + window.scrollY + offset,
    );
    window.scrollTo({ top, behavior: "auto" });
  }

  return true;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothBell(p: number, center: number, halfWidth: number): number {
  const dist = Math.abs(p - center) / halfWidth;
  if (dist >= 1) return 0;
  const t = 1 - dist;
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------
// Spatial Vantage POV, Tier Laser-Scan & Zero-Rerender HUD Channel
// ---------------------------------------------------------------------------

type SimpleListener = () => void;
type VantageHudListener = (frame: VantageHudFrame) => void;

const activeVantageListeners = new Set<SimpleListener>();
const highlightedTierListeners = new Set<SimpleListener>();
const vantageHudListeners = new Set<VantageHudListener>();

let currentActiveVantage: VantageId | null = null;
let currentHighlightedTier: TierId | null = null;

let lastVantageHudFrame: VantageHudFrame = {
  activeId: null,
  blend: 0,
  azimuthDeg: 0,
  compassLabel: "N",
  pitchDeg: 0,
  pins: VANTAGE_STATIONS.map((s) => ({
    id: s.id,
    x: 0,
    y: 0,
    visible: false,
  })),
};

export function getActiveVantage(): VantageId | null {
  return currentActiveVantage;
}

export function setActiveVantage(id: VantageId | null): void {
  if (currentActiveVantage === id) return;
  currentActiveVantage = id;
  activeVantageListeners.forEach((listener) => listener());
}

export function subscribeActiveVantage(listener: SimpleListener): () => void {
  activeVantageListeners.add(listener);
  return () => {
    activeVantageListeners.delete(listener);
  };
}

export function getHighlightedTier(): TierId | null {
  return currentHighlightedTier;
}

export function setHighlightedTier(id: TierId | null): void {
  if (currentHighlightedTier === id) return;
  currentHighlightedTier = id;
  highlightedTierListeners.forEach((listener) => listener());
}

export function subscribeHighlightedTier(listener: SimpleListener): () => void {
  highlightedTierListeners.add(listener);
  return () => {
    highlightedTierListeners.delete(listener);
  };
}

export function getLastVantageHudFrame(): VantageHudFrame {
  return lastVantageHudFrame;
}

export function publishVantageHudFrame(frame: VantageHudFrame): void {
  lastVantageHudFrame = frame;
  vantageHudListeners.forEach((listener) => listener(frame));
}

export function subscribeVantageHudFrame(
  listener: VantageHudListener,
): () => void {
  vantageHudListeners.add(listener);
  listener(lastVantageHudFrame);
  return () => {
    vantageHudListeners.delete(listener);
  };
}
