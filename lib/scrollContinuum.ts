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

export interface ScrollFrameSnapshot {
  progress: number;
  velocity: number;
  velocityAbs: number;
  scrollY: number;
  limit: number;
}

type ScrollFrameListener = (snapshot: ScrollFrameSnapshot) => void;
type AnchorScrollHandler = (target: HTMLElement, offset: number) => void;

const frameListeners = new Set<ScrollFrameListener>();
let anchorScrollHandler: AnchorScrollHandler | null = null;

let lastSnapshot: ScrollFrameSnapshot = {
  progress: 0,
  velocity: 0,
  velocityAbs: 0,
  scrollY: 0,
  limit: 1,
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

export function registerAnchorScrollHandler(
  handler: AnchorScrollHandler | null,
): void {
  anchorScrollHandler = handler;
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
