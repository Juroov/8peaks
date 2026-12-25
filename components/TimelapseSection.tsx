"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { TimelapseTelemetry } from "./three/TowerTimelapseScene";

const TowerTimelapseCanvas = dynamic(
  () => import("./three/TowerTimelapseCanvas"),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full w-full items-center justify-center bg-obsidian"
        aria-hidden="true"
      >
        <div className="h-16 w-px bg-slate-line" />
      </div>
    ),
  },
);

interface PhaseCopy {
  index: string;
  label: string;
  shortLabel: string;
  targetProgress: number;
  title: string;
  serifBeat?: string;
  note: string;
}

const PHASES: readonly PhaseCopy[] = [
  {
    index: "01",
    label: "Civil, PCCP & Grouting",
    shortLabel: "Civil",
    targetProgress: 0.26,
    title: "Civil, PCCP & Grouting",
    note: "Subbase compaction, PCCP roadway & drainage gutter, HDPE trenching, and grouted foundation posts.",
  },
  {
    index: "02",
    label: "RC Frame & Masonry",
    shortLabel: "Building",
    targetProgress: 0.48,
    title: "RC Frame & Masonry",
    note: "Reinforced-concrete framing, rebar cages, metal-deck slabs, CHB masonry, and structural hoisting.",
  },
  {
    index: "03",
    label: "Rooftop & MSPV Solar PV",
    shortLabel: "Solar PV",
    targetProgress: 0.71,
    title: "Rooftop & MSPV Solar PV",
    note: "Galvanized MSPV mounting structures, bracing alignment, rooftop PV rails, and DC conduit termination.",
  },
  {
    index: "04",
    label: "Commissioned Nationwide",
    shortLabel: "National",
    targetProgress: 0.95,
    title: "BUILT FOR FIELD EXECUTION.",
    serifBeat: "Civil, building & solar — nationwide.",
    note: "DTI BN No. 7604551 · National Scope — active crews delivering across Luzon and Mindanao.",
  },
];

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

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function TimelapseSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const progressRef = useRef<number>(0);
  const stencilRef = useRef<HTMLDivElement | null>(null);
  const stencilCueRef = useRef<HTMLDivElement | null>(null);
  const leftHudRef = useRef<HTMLDivElement | null>(null);
  const rightHudRef = useRef<HTMLDivElement | null>(null);
  const railFillRef = useRef<HTMLDivElement | null>(null);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [telemetry, setTelemetry] = useState<TimelapseTelemetry>({
    phase: 0,
    day: 0,
    elevationLabel: "CIVIL",
  });
  const [syncVersion, setSyncVersion] = useState(0);

  const handleTelemetry = useCallback((next: TimelapseTelemetry) => {
    setTelemetry((prev) => {
      if (
        prev.phase === next.phase &&
        prev.day === next.day &&
        prev.elevationLabel === next.elevationLabel
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const syncDomFromScroll = useCallback(() => {
    const el = sectionRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const p = clamp01(-rect.top / scrollable);
    progressRef.current = p;

    // Update stencil mask transform directly via DOM (zero React re-renders per frame)
    if (stencilRef.current && !reducedMotion) {
      const stencilT = clamp01(p / 0.16);
      const scale = 1 + Math.pow(stencilT, 1.65) * 18.0;
      const opacity = stencilT >= 0.99 ? 0 : 1 - Math.pow(stencilT, 2.75);
      stencilRef.current.style.transform = `scale(${scale.toFixed(4)})`;
      stencilRef.current.style.opacity = opacity.toFixed(4);
      stencilRef.current.style.visibility = opacity <= 0.005 ? "hidden" : "visible";
    }

    if (stencilCueRef.current && !reducedMotion) {
      const cueOpacity = clamp01(1 - p / 0.06);
      stencilCueRef.current.style.opacity = cueOpacity.toFixed(3);
      stencilCueRef.current.style.visibility = cueOpacity <= 0.01 ? "hidden" : "visible";
    }

    // Keep phase HUD & counter hidden behind the stencil at scroll 0; reveal smoothly after p > 0.10
    const hudOpacity = reducedMotion ? 1 : clamp01((p - 0.1) / 0.08);
    const hudVisible = hudOpacity > 0.01;
    const hudTranslate = reducedMotion ? 0 : (1 - hudOpacity) * 14;

    if (leftHudRef.current) {
      leftHudRef.current.style.opacity = hudOpacity.toFixed(3);
      leftHudRef.current.style.visibility = hudVisible ? "visible" : "hidden";
      leftHudRef.current.style.transform = `translate3d(0, ${hudTranslate.toFixed(2)}px, 0)`;
      leftHudRef.current.style.pointerEvents = hudOpacity > 0.35 ? "auto" : "none";
    }

    if (rightHudRef.current) {
      rightHudRef.current.style.opacity = hudOpacity.toFixed(3);
      rightHudRef.current.style.visibility = hudVisible ? "visible" : "hidden";
      rightHudRef.current.style.transform = `translate3d(0, ${hudTranslate.toFixed(2)}px, 0)`;
      rightHudRef.current.style.pointerEvents = hudOpacity > 0.35 ? "auto" : "none";
    }

    if (railFillRef.current) {
      railFillRef.current.style.transform = `scaleY(${p.toFixed(4)})`;
    }
  }, [reducedMotion]);

  useEffect(() => {
    syncDomFromScroll();
    const onScrollOrResize = () => {
      syncDomFromScroll();
      if (reducedMotion) {
        setSyncVersion((v) => v + 1);
      }
    };
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [syncDomFromScroll, reducedMotion]);

  const scrollToPhase = useCallback(
    (targetProgress: number) => {
      const el = sectionRef.current;
      if (!el) return;
      const scrollable = Math.max(0, el.offsetHeight - window.innerHeight);
      const top = el.offsetTop + scrollable * targetProgress;

      progressRef.current = targetProgress;
      setSyncVersion((v) => v + 1);

      window.scrollTo({
        top,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    },
    [reducedMotion],
  );

  const activePhase = PHASES[telemetry.phase];

  return (
    <section
      id="timelapse"
      ref={sectionRef}
      aria-labelledby="timelapse-heading"
      className="relative h-[240vh] bg-obsidian text-ink-light"
    >
      <div className="sticky top-0 h-dvh w-full overflow-hidden bg-obsidian">
        {/* Full-bleed live 3D scroll-driven timelapse */}
        <TowerTimelapseCanvas
          progressRef={progressRef}
          reducedMotion={reducedMotion}
          syncVersion={syncVersion}
          onTelemetry={handleTelemetry}
        />

        {/* Subtle architectural edge scrims for razor HUD contrast & seamless exit */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(12,14,18,0.58)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[52vh] bg-gradient-to-t from-obsidian via-obsidian/55 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[34vw] min-w-[200px] bg-gradient-to-l from-obsidian/68 via-obsidian/22 to-transparent"
        />

        {/* Bottom-left phase callout & mobile stepper (hidden behind stencil until p > 0.09) */}
        <div
          ref={leftHudRef}
          style={{
            opacity: reducedMotion ? 1 : 0,
            visibility: reducedMotion ? "visible" : "hidden",
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end gap-5 px-5 pb-7 transition-none sm:px-8 sm:pb-10 lg:flex-row lg:items-end lg:justify-between lg:px-12 lg:pb-12"
        >
          <div className="max-w-xl">
            <div className="mb-3 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-safety">
              <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
              <span className="tabular-nums">
                {activePhase.index} · {activePhase.label}
              </span>
            </div>

            <h1
              id="timelapse-heading"
              className="font-display text-[clamp(2.35rem,5.8vw,4.9rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-ink-light"
            >
              {activePhase.title}
              {activePhase.serifBeat ? (
                <span className="mt-1 block font-serif text-[0.7em] font-normal normal-case italic tracking-normal text-amber sm:mt-1.5">
                  {activePhase.serifBeat}
                </span>
              ) : null}
            </h1>

            <p className="mt-3 max-w-[48ch] text-sm leading-[1.55] text-ink-light-muted sm:text-[15px]">
              {activePhase.note}
            </p>
          </div>

          {/* Bottom-right mobile phase stepper */}
          <nav
            aria-label="Timelapse execution phases"
            className="flex flex-wrap items-center gap-2 lg:hidden"
          >
            {PHASES.map((phase, idx) => {
              const isActive = telemetry.phase === idx;
              return (
                <button
                  key={phase.index}
                  type="button"
                  onClick={() => scrollToPhase(phase.targetProgress)}
                  aria-current={isActive ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums backdrop-blur-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isActive
                      ? "border-b-2 border-safety bg-obsidian/80 text-safety"
                      : "border-b border-white/15 bg-obsidian/55 text-ink-light-muted hover:text-ink-light"
                  }`}
                >
                  <span>{phase.index}</span>
                  <span className="hidden sm:inline">{phase.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Mid-right tabular completion counter & 4-station desktop phase rail (hidden behind stencil until p > 0.09) */}
        <div
          ref={rightHudRef}
          style={{
            opacity: reducedMotion ? 1 : 0,
            visibility: reducedMotion ? "visible" : "hidden",
          }}
          className="pointer-events-none absolute right-5 top-24 z-20 flex flex-col items-end text-right sm:right-8 sm:top-28 lg:right-12 lg:top-1/2 lg:-translate-y-1/2"
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-ink-light-muted">
            Field Progress
          </p>
          <div
            className="mt-1 font-mono text-[clamp(2.1rem,4.4vw,3.85rem)] font-medium leading-none tracking-[-0.03em] text-ink-light tabular-nums"
            aria-live="off"
          >
            {telemetry.day}%
          </div>
          <div className="mt-2 font-mono text-xs font-medium tracking-[0.18em] text-amber tabular-nums sm:text-sm">
            {telemetry.elevationLabel}
          </div>

          {/* Desktop 4-station vertical stepper rail */}
          <nav
            aria-label="Timelapse execution phases"
            className="mt-8 hidden items-stretch gap-4 lg:flex"
          >
            <div className="flex flex-col justify-between gap-3 text-right">
              {PHASES.map((phase, idx) => {
                const isActive = telemetry.phase === idx;
                return (
                  <button
                    key={phase.index}
                    type="button"
                    onClick={() => scrollToPhase(phase.targetProgress)}
                    aria-current={isActive ? "step" : undefined}
                    className={`group flex items-center justify-end gap-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.16em] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-safety ${
                      isActive
                        ? "text-safety"
                        : "text-ink-light-muted hover:text-ink-light"
                    }`}
                  >
                    <span className="transition-opacity group-hover:opacity-100">
                      {phase.shortLabel}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] transition-colors ${
                        isActive
                          ? "bg-safety/15 text-safety"
                          : "text-ink-light-muted/80 group-hover:text-ink-light"
                      }`}
                    >
                      {phase.index}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Continuous progress hairline */}
            <div
              aria-hidden="true"
              className="relative w-px overflow-hidden bg-slate-line"
            >
              <div
                ref={railFillRef}
                className="h-full w-full origin-top bg-safety"
                style={{ transform: "scaleY(0)" }}
              />
            </div>
          </nav>
        </div>

        {/* Act 1 Opening Stencil Mask — responsive knockout 8PEAKS fitting cleanly on 390px mobile through ultrawide */}
        {!reducedMotion ? (
          <>
            <div
              ref={stencilRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 origin-center will-change-transform"
              style={{ transform: "scale(1)", opacity: 1 }}
            >
              <svg
                width="100%"
                height="100%"
                className="block h-full w-full"
              >
                <defs>
                  <mask id="eightpeaks-knockout-mask">
                    <rect width="100%" height="100%" fill="#ffffff" />
                    <text
                      x="50%"
                      y="50%"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#000000"
                      style={{
                        fontFamily:
                          "var(--font-barlow-condensed), 'Barlow Condensed', Impact, sans-serif",
                        fontWeight: 800,
                        fontSize: "clamp(4.9rem, 23.5vw, 24rem)",
                        letterSpacing: "-0.025em",
                      }}
                    >
                      8PEAKS
                    </text>
                  </mask>
                </defs>
                <rect
                  width="100%"
                  height="100%"
                  fill="#0c0e12"
                  mask="url(#eightpeaks-knockout-mask)"
                />
                {/* Crisp subtle hairline framing the knockout wordmark */}
                <text
                  x="50%"
                  y="50%"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="none"
                  stroke="#2c333f"
                  strokeWidth="1.25"
                  style={{
                    fontFamily:
                      "var(--font-barlow-condensed), 'Barlow Condensed', Impact, sans-serif",
                    fontWeight: 800,
                    fontSize: "clamp(4.9rem, 23.5vw, 24rem)",
                    letterSpacing: "-0.025em",
                  }}
                >
                  8PEAKS
                </text>
              </svg>
            </div>

            <div
              ref={stencilCueRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-8 z-40 flex flex-col items-center gap-2 px-4 text-center"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-ink-light-muted sm:text-[11px] sm:tracking-[0.26em]">
                Industrial Facilities Construction · Philippines
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.26em] text-amber">
                Scroll to Build · 01 → 04
              </span>
              <span className="block h-6 w-px bg-gradient-to-b from-safety to-transparent" />
            </div>
          </>
        ) : null}
      </div>
      {/* Deep seamless atmospheric dissolve into #0c0e12 behind HUD (z-10 < z-20) so Phase 04 stays razor legible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-44 bg-gradient-to-t from-obsidian via-obsidian/80 to-transparent"
      />
    </section>
  );
}
