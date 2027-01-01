export interface ArchitecturalChapter {
  id: string;
  href: string;
  label: string;
  index: string;
  tone: "dark" | "light";
}

export const CHAPTERS: readonly ArchitecturalChapter[] = [
  { id: "overview", href: "#overview", label: "Overview", index: "00", tone: "dark" },
  { id: "civil", href: "#civil", label: "Civil Works", index: "01", tone: "dark" },
  { id: "structure", href: "#structure", label: "Structure", index: "02", tone: "dark" },
  { id: "envelope", href: "#envelope", label: "Envelope", index: "03", tone: "dark" },
  { id: "solar", href: "#solar", label: "Solar PV", index: "04", tone: "dark" },
  { id: "services", href: "#services", label: "Capabilities", index: "05", tone: "light" },
  { id: "timeline", href: "#timeline", label: "Compare", index: "06", tone: "light" },
  { id: "contact", href: "#contact", label: "Site Quote", index: "07", tone: "light" },
] as const;

export const NAV_CHAPTERS = [
  CHAPTERS[1],
  CHAPTERS[2],
  CHAPTERS[3],
  CHAPTERS[4],
  CHAPTERS[5],
  CHAPTERS[6],
] as const;

export interface ScrollFrameSnapshot {
  progress: number;
  velocity: number;
  velocityAbs: number;
  scrollY: number;
  limit: number;
}

type ScrollFrameListener = (snapshot: ScrollFrameSnapshot) => void;
type AnchorScrollHandler = (target: HTMLElement | number, offset: number) => void;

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
  if (id === "overview" || id === "main-content") {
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
