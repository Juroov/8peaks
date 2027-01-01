"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CHAPTERS,
  publishBuildingTelemetry,
  subscribeScrollFrame,
  type ScrollFrameSnapshot,
} from "@/lib/scrollContinuum";
import type { TowerSceneInteractionHandle } from "./three/TowerTimelapseCanvas";
import { VantageHudOverlay } from "./VantageHudOverlay";

const TowerTimelapseCanvas = dynamic(
  () => import("./three/TowerTimelapseCanvas"),
  {
    ssr: false,
    loading: () => (
      <div className="h-full w-full bg-obsidian" aria-hidden="true" />
    ),
  },
);

const MINERAL_GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")";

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

export function ScrollContinuum() {
  const progressRef = useRef(0);
  const interactionRef = useRef<TowerSceneInteractionHandle | null>(null);
  const datumRailRef = useRef<HTMLDivElement | null>(null);
  const datumTrackRef = useRef<HTMLDivElement | null>(null);
  const datumFillRef = useRef<HTMLDivElement | null>(null);
  const datumCursorRef = useRef<HTMLSpanElement | null>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [syncVersion, setSyncVersion] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  // Spawn interactive 3D wet-concrete ripples & Verlet cable plucks on open-canvas clicks
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "button, a, input, textarea, select, label, [role='tab'], [role='button'], [role='application']",
        )
      ) {
        return;
      }
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      interactionRef.current?.triggerClickImpulse(
        event.clientX / w,
        event.clientY / h,
      );
    };

    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  // Zero-re-render continuous sync pushing global scroll progress straight into the 3D building ref
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const applyFrame = ({ progress }: ScrollFrameSnapshot) => {
      progressRef.current = progress;

      if (motionQuery.matches) {
        setSyncVersion((v) => v + 1);
      }

      if (datumFillRef.current) {
        datumFillRef.current.style.transform = `scaleY(${progress.toFixed(4)})`;
      }
      if (datumCursorRef.current && datumTrackRef.current) {
        const trackH = datumTrackRef.current.clientHeight;
        datumCursorRef.current.style.transform = `translate3d(-50%, ${(progress * trackH).toFixed(1)}px, 0)`;
      }
      if (datumRailRef.current) {
        const introFade = motionQuery.matches
          ? 1
          : Math.min(1, Math.max(0.42, (progress + 0.02) / 0.12));
        datumRailRef.current.style.opacity = introFade.toFixed(3);
      }
    };

    const unsubscribe = subscribeScrollFrame(applyFrame);
    return () => {
      unsubscribe();
    };
  }, []);

  // Discrete chapter detection for the subtle left elevation datum readout
  useEffect(() => {
    let rafId = 0;

    const evaluateChapter = () => {
      rafId = 0;
      const probeY = window.innerHeight * 0.38;

      let nextIdx = 0;
      for (let i = 0; i < CHAPTERS.length; i++) {
        const el = document.getElementById(CHAPTERS[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= probeY) {
          nextIdx = i;
        }
      }

      setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(evaluateChapter);
    };

    evaluateChapter();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const currentChapter = CHAPTERS[activeIndex] ?? CHAPTERS[0];

  return (
    <>
      {/* Full-viewport live 3D building occupying 100% of the background across the entire scroll length */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-obsidian"
      >
        <div
          className={`h-full w-full transition-opacity duration-[520ms] ease-[var(--ease-out)] ${
            sceneReady ? "opacity-100" : "opacity-0"
          }`}
        >
          <TowerTimelapseCanvas
            progressRef={progressRef}
            reducedMotion={reducedMotion}
            syncVersion={syncVersion}
            onTelemetry={publishBuildingTelemetry}
            onReady={handleSceneReady}
            interactionRef={interactionRef}
          />
        </div>

        {/* Whisper-light readability feather — keeps center crystal-clear so 3D building, wet reflections & foliage shine */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 88% 82% at 50% 46%, rgba(8, 10, 14, 0) 0%, rgba(8, 10, 14, 0.08) 64%, rgba(8, 10, 14, 0.28) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(8, 10, 14, 0.18) 0%, transparent 15%, transparent 78%, rgba(8, 10, 14, 0.26) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(8, 10, 14, 0.14) 0%, transparent 18%, transparent 82%, rgba(8, 10, 14, 0.16) 100%)",
          }}
        />

        {/* Ultra-fine mineral micro-grain complementing postprocessing film grain */}
        <div
          className="absolute inset-0 opacity-[0.014]"
          style={{
            backgroundImage: MINERAL_GRAIN_SVG,
            backgroundRepeat: "repeat",
            backgroundSize: "220px 220px",
          }}
        />
      </div>

      {/* Continuous vertical elevation / datum thread along the left viewport margin */}
      <div
        ref={datumRailRef}
        aria-hidden="true"
        className="continuum-datum-rail pointer-events-none fixed left-3 2xl:left-6 top-24 bottom-10 z-30 hidden xl:flex flex-col items-center gap-3 transition-opacity duration-500"
      >
        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-light-muted/80 tabular-nums text-over-scene">
          {currentChapter.index}
        </span>

        <div ref={datumTrackRef} className="relative flex-1 w-4 flex justify-center">
          <div className="h-full w-px bg-ink-light/[0.14]" />
          <div
            ref={datumFillRef}
            style={{ transform: "scaleY(0)" }}
            className="absolute top-0 w-px h-full origin-top bg-gradient-to-b from-amber/85 via-safety/90 to-safety will-change-transform"
          />

          {CHAPTERS.map((chapter, idx) => {
            const pct = (idx / (CHAPTERS.length - 1)) * 100;
            const isActive = idx === activeIndex;
            return (
              <span
                key={chapter.id}
                style={{ top: `${pct}%` }}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-px w-3 origin-center transition-[transform,background-color] duration-200 ease-[var(--ease-out)] ${
                  isActive
                    ? "scale-x-100 bg-safety shadow-[0_0_6px_rgba(255,107,43,0.7)]"
                    : "scale-x-50 bg-ink-light/30"
                }`}
              />
            );
          })}

          <span
            ref={datumCursorRef}
            style={{ transform: "translate3d(-50%, 0px, 0)" }}
            className="absolute top-0 left-1/2 -mt-[3px] h-1.5 w-1.5 rounded-full bg-safety shadow-[0_0_8px_rgba(255,107,43,0.85)] will-change-transform"
          />
        </div>

        <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-ink-light-muted/75 tabular-nums [writing-mode:vertical-rl] rotate-180 text-over-scene">
          {currentChapter.datum}
        </span>
      </div>

      {/* Spatial 3D Vantage Hotspot Pins & 1st-Person Drag-to-Look Sightline HUD */}
      <VantageHudOverlay interactionRef={interactionRef} />
    </>
  );
}
