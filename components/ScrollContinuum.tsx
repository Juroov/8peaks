"use client";

import { useEffect, useRef, useState } from "react";
import {
  CHAPTERS,
  getLastScrollFrame,
  smoothBell,
  subscribeScrollFrame,
  type ScrollFrameSnapshot,
} from "@/lib/scrollContinuum";

const MINERAL_GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220' viewBox='0 0 220 220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E\")";

export function ScrollContinuum() {
  const duskRef = useRef<HTMLDivElement | null>(null);
  const basaltRef = useRef<HTMLDivElement | null>(null);
  const ironSlateRef = useRef<HTMLDivElement | null>(null);
  const emberRef = useRef<HTMLDivElement | null>(null);
  const datumRailRef = useRef<HTMLDivElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [overFooter, setOverFooter] = useState(false);

  // Zero-re-render continuous atmospheric lighting choreography driven by shared Lenis/rAF frames
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const applyAtmosphere = ({ progress, velocity }: ScrollFrameSnapshot) => {
      const reducedMotion = motionQuery.matches;
      const driftScale = reducedMotion ? 0 : 1;
      const velShift = velocity * 18 * driftScale;

      // 1. Deep Obsidian Dusk (0.00 -> 0.30)
      if (duskRef.current) {
        const w = Math.max(smoothBell(progress, 0.04, 0.32), progress < 0.04 ? 1 : 0);
        duskRef.current.style.opacity = (0.18 + w * 0.82).toFixed(3);
        duskRef.current.style.transform = `translate3d(0, ${((-progress * 110 + velShift * 0.5) * driftScale).toFixed(1)}px, 0)`;
      }

      // 2. Warm Basalt Studio (0.18 -> 0.56, cradling #anatomy)
      if (basaltRef.current) {
        const w = smoothBell(progress, 0.34, 0.28);
        basaltRef.current.style.opacity = (w * 0.95).toFixed(3);
        basaltRef.current.style.transform = `translate3d(0, ${(((0.34 - progress) * 140 + velShift * 0.7) * driftScale).toFixed(1)}px, 0)`;
      }

      // 3. Iron-Slate Field (0.44 -> 0.82, spanning #services & #timeline)
      if (ironSlateRef.current) {
        const w = smoothBell(progress, 0.62, 0.28);
        ironSlateRef.current.style.opacity = (w * 0.92).toFixed(3);
        ironSlateRef.current.style.transform = `translate3d(0, ${(((0.62 - progress) * 130 + velShift * 0.6) * driftScale).toFixed(1)}px, 0)`;
      }

      // 4. Warm Concrete Ember (0.72 -> 1.00, flowing through #craft, #contact -> BrutalistFooter)
      if (emberRef.current) {
        const w = progress > 0.9 ? 1 : smoothBell(progress, 0.9, 0.28);
        emberRef.current.style.opacity = (w * 0.95).toFixed(3);
        emberRef.current.style.transform = `translate3d(0, ${(((0.9 - progress) * 110 + velShift * 0.4) * driftScale).toFixed(1)}px, 0)`;
      }

      // Keep the left datum thread discreet during the initial opening stencil
      if (datumRailRef.current) {
        const introFade = reducedMotion
          ? 1
          : Math.min(1, Math.max(0.28, (progress - 0.015) / 0.07));
        datumRailRef.current.style.setProperty(
          "--datum-intro-opacity",
          introFade.toFixed(3),
        );
      }
    };

    const handleMotionChange = () => {
      applyAtmosphere(getLastScrollFrame());
    };

    const unsubscribe = subscribeScrollFrame(applyAtmosphere);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      unsubscribe();
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  // Discrete chapter + footer detection (triggers React update only on boundary crossing)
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

      const safetyFooter = document.querySelector<HTMLElement>(
        '[data-surface="safety"]',
      );
      if (safetyFooter) {
        const footerRect = safetyFooter.getBoundingClientRect();
        const isOver = footerRect.top < window.innerHeight * 0.68;
        setOverFooter((prev) => (prev === isOver ? prev : isOver));
      } else {
        setOverFooter((prev) => (prev ? false : prev));
      }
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
      {/* Unified continuous architectural backdrop behind the full document length */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-obsidian"
      >
        {/* Zone 0: Deep Obsidian Dusk */}
        <div
          ref={duskRef}
          className="absolute -inset-[12%] will-change-transform"
          style={{
            opacity: 1,
            background:
              "radial-gradient(68% 54% at 50% 18%, rgba(36, 52, 74, 0.26) 0%, rgba(21, 27, 38, 0.12) 48%, transparent 78%), radial-gradient(46% 34% at 78% 72%, rgba(232, 201, 136, 0.085) 0%, transparent 72%)",
          }}
        />

        {/* Zone 1: Warm Basalt Studio */}
        <div
          ref={basaltRef}
          className="absolute -inset-[12%] will-change-transform"
          style={{
            opacity: 0,
            background:
              "radial-gradient(58% 48% at 24% 34%, rgba(232, 201, 136, 0.105) 0%, rgba(168, 138, 92, 0.035) 45%, transparent 76%), radial-gradient(54% 52% at 82% 62%, rgba(62, 79, 102, 0.18) 0%, transparent 74%)",
          }}
        />

        {/* Zone 2: Iron-Slate Field */}
        <div
          ref={ironSlateRef}
          className="absolute -inset-[12%] will-change-transform"
          style={{
            opacity: 0,
            background:
              "radial-gradient(64% 52% at 72% 28%, rgba(44, 56, 72, 0.25) 0%, rgba(26, 32, 42, 0.1) 52%, transparent 78%), radial-gradient(48% 42% at 18% 74%, rgba(255, 107, 43, 0.06) 0%, transparent 74%)",
          }}
        />

        {/* Zone 3: Warm Concrete Ember */}
        <div
          ref={emberRef}
          className="absolute -inset-[12%] will-change-transform"
          style={{
            opacity: 0,
            background:
              "radial-gradient(56% 48% at 32% 38%, rgba(232, 201, 136, 0.09) 0%, transparent 72%), radial-gradient(72% 50% at 52% 94%, rgba(255, 107, 43, 0.16) 0%, rgba(186, 76, 32, 0.06) 46%, transparent 78%)",
          }}
        />

        {/* Whisper-fine architectural structural elevation rails */}
        <div
          className="mx-auto h-full max-w-7xl border-x border-ink-light/[0.025]"
          style={{
            backgroundImage:
              "linear-gradient(to right, transparent 33.33%, rgba(245, 246, 247, 0.018) 33.33%, rgba(245, 246, 247, 0.018) calc(33.33% + 1px), transparent calc(33.33% + 1px), transparent 66.66%, rgba(245, 246, 247, 0.018) 66.66%, rgba(245, 246, 247, 0.018) calc(66.66% + 1px), transparent calc(66.66% + 1px))",
          }}
        />

        {/* Ultra-subtle static mineral/concrete micro-grain */}
        <div
          className="absolute inset-0 opacity-[0.036]"
          style={{
            backgroundImage: MINERAL_GRAIN_SVG,
            backgroundRepeat: "repeat",
            backgroundSize: "220px 220px",
          }}
        />

        {/* Soft architectural perimeter vignette */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 84% 78% at 50% 44%, transparent 48%, rgba(6, 8, 11, 0.56) 100%)",
          }}
        />
      </div>

      {/* Delicate continuous vertical elevation / datum thread along the left viewport margin */}
      <div
        ref={datumRailRef}
        aria-hidden="true"
        data-over-footer={overFooter ? "true" : "false"}
        className="continuum-datum-rail pointer-events-none fixed left-3 2xl:left-6 top-24 bottom-10 z-30 hidden xl:flex flex-col items-center gap-3 transition-opacity duration-500"
      >
        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-light-muted/60 tabular-nums">
          {currentChapter.index}
        </span>

        <div className="relative flex-1 w-4 flex justify-center">
          {/* Hairline vertical track */}
          <div className="h-full w-px bg-ink-light/[0.09]" />

          {/* Continuous GPU-driven scroll progress filament */}
          <div
            className="continuum-datum-fill absolute top-0 w-px h-full bg-gradient-to-b from-amber/85 via-safety/90 to-safety"
          />

          {/* Subtle chapter station ticks */}
          {CHAPTERS.map((chapter, idx) => {
            const pct = (idx / (CHAPTERS.length - 1)) * 100;
            const isActive = idx === activeIndex;
            return (
              <span
                key={chapter.id}
                style={{ top: `${pct}%` }}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-300 ${
                  isActive
                    ? "h-px w-3 bg-safety shadow-[0_0_6px_rgba(255,107,43,0.6)]"
                    : "h-px w-1.5 bg-ink-light/20"
                }`}
              />
            );
          })}

          {/* Continuous traveling vernier indicator */}
          <span className="continuum-datum-cursor absolute left-1/2 -translate-x-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-safety shadow-[0_0_8px_rgba(255,107,43,0.75)]" />
        </div>

        <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-ink-light-muted/55 tabular-nums [writing-mode:vertical-rl] rotate-180">
          {currentChapter.datum}
        </span>
      </div>
    </>
  );
}
