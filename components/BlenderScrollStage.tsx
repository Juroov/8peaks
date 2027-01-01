"use client";

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { clamp01 } from "@/lib/scrollContinuum";

export const TOTAL_SEQUENCE_FRAMES = 72;
const ANCHOR_FRAMES = [1, 12, 24, 36, 48, 60, 72] as const;

function frameUrl(index1Based: number): string {
  return `/sequence/frame_${String(index1Based).padStart(4, "0")}.webp`;
}

function subscribeReducedMotion(callback: () => void) {
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

type DecodedFrame = ImageBitmap | HTMLImageElement;

export interface BlenderScrollStageProps {
  journeyRef: RefObject<HTMLElement | null>;
  onProgress?: (progress: number) => void;
}

/**
 * Razor-sharp, zero-shake, zero-overshoot High-DPI 2D canvas scrubber for the
 * Blender Cycles raytraced WebP construction sequence.
 */
export function BlenderScrollStage({
  journeyRef,
  onProgress,
}: BlenderScrollStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const onProgressRef = useRef(onProgress);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const journeyEl = journeyRef.current;
    if (!canvas || !journeyEl) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const frames = new Array<DecodedFrame | null>(TOTAL_SEQUENCE_FRAMES).fill(null);
    const loading = new Set<number>();
    let disposed = false;

    let displayFrame = 0; // 0-indexed continuous float
    let targetFrame = 0;
    let lastDrawnIndex = -1;
    let lastTime = performance.now();
    let rafId = 0;
    let viewportW = 1;
    let viewportH = 1;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
      const h = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewportW = w;
      viewportH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      lastDrawnIndex = -1;
      drawFrameIndex(Math.round(displayFrame), true);
    };

    const findNearestLoaded = (idx: number): DecodedFrame | null => {
      if (frames[idx]) return frames[idx];
      for (let d = 1; d < TOTAL_SEQUENCE_FRAMES; d++) {
        if (idx - d >= 0 && frames[idx - d]) return frames[idx - d];
        if (idx + d < TOTAL_SEQUENCE_FRAMES && frames[idx + d]) {
          return frames[idx + d];
        }
      }
      return null;
    };

    const drawFrameIndex = (idx: number, force = false) => {
      const clamped = Math.max(0, Math.min(TOTAL_SEQUENCE_FRAMES - 1, idx));
      if (!force && clamped === lastDrawnIndex) return;
      const img = findNearestLoaded(clamped);
      if (!img) return;

      const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
      const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
      if (iw <= 0 || ih <= 0) return;

      // Exact cover-fit crop preserving razor-sharp native pixels
      const scale = Math.max(viewportW / iw, viewportH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (viewportW - dw) * 0.5;
      const dy = (viewportH - dh) * 0.5;

      ctx.fillStyle = "#0e1014";
      ctx.fillRect(0, 0, viewportW, viewportH);
      ctx.drawImage(img, dx, dy, dw, dh);
      lastDrawnIndex = frames[clamped] ? clamped : -1;
    };

    const loadFrame = (index1Based: number) => {
      const idx = index1Based - 1;
      if (disposed || frames[idx] || loading.has(idx)) return;
      loading.add(idx);

      const img = new Image();
      img.decoding = "async";
      img.src = frameUrl(index1Based);
      img.onload = () => {
        if (disposed) return;
        const finalize = (decoded: DecodedFrame) => {
          if (disposed) {
            if ("close" in decoded) decoded.close();
            return;
          }
          frames[idx] = decoded;
          loading.delete(idx);
          const curIdx = Math.round(displayFrame);
          if (lastDrawnIndex === -1 || curIdx === idx) {
            drawFrameIndex(curIdx, true);
          }
        };

        if (typeof createImageBitmap === "function") {
          createImageBitmap(img)
            .then(finalize)
            .catch(() => finalize(img));
        } else {
          finalize(img);
        }
      };
      img.onerror = () => {
        loading.delete(idx);
      };
    };

    const computeScrollProgress = (): number => {
      const rect = journeyEl.getBoundingClientRect();
      const scrollable = Math.max(1, journeyEl.offsetHeight - window.innerHeight);
      return clamp01(-rect.top / scrollable);
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const p = computeScrollProgress();
      targetFrame = p * (TOTAL_SEQUENCE_FRAMES - 1);

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      onProgressRef.current?.(p);

      if (reducedMotion) {
        displayFrame = targetFrame;
      } else {
        // Critically-damped exponential approach: zero overshoot, zero shake
        const k = 1 - Math.exp(-12 * dt);
        displayFrame += (targetFrame - displayFrame) * k;
        if (Math.abs(targetFrame - displayFrame) < 0.01) {
          displayFrame = targetFrame;
        }
      }

      drawFrameIndex(Math.round(displayFrame));
      rafId = window.requestAnimationFrame(tick);
    };

    resize();
    // 1. Paint anchor keyframes first for instant sharp display
    for (const af of ANCHOR_FRAMES) {
      loadFrame(af);
    }
    // 2. Progressively fill remaining frames in small batches
    let nextCursor = 1;
    const fillTimer = window.setInterval(() => {
      if (disposed) {
        window.clearInterval(fillTimer);
        return;
      }
      let issued = 0;
      while (nextCursor <= TOTAL_SEQUENCE_FRAMES && issued < 6) {
        if (!frames[nextCursor - 1] && !loading.has(nextCursor - 1)) {
          loadFrame(nextCursor);
          issued++;
        }
        nextCursor++;
      }
      if (nextCursor > TOTAL_SEQUENCE_FRAMES) {
        window.clearInterval(fillTimer);
      }
    }, 60);

    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.clearInterval(fillTimer);
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        if (f && "close" in f && typeof f.close === "function") {
          f.close();
        }
        frames[i] = null;
      }
    };
  }, [journeyRef, reducedMotion]);

  return (
    <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#0e1014]">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block h-full w-full"
      />

      {/* Minimal bottom-edge sequence progress hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-white/12"
      >
        <div
          ref={progressBarRef}
          style={{ transform: "scaleX(0)" }}
          className="h-full w-full origin-left bg-[#e85d1a] will-change-transform"
        />
      </div>
    </div>
  );
}
