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
    label: "Bedrock & Excavation",
    shortLabel: "Excavation",
    targetProgress: 0.2,
    title: "Bedrock & Excavation",
    note: "Secant retaining walls, 20 drilled caissons, and structural mudslab anchored 14m below grade.",
  },
  {
    index: "02",
    label: "Core & Twin Cranes",
    shortLabel: "Core & Cranes",
    targetProgress: 0.44,
    title: "Core & Twin Cranes",
    note: "Slip-formed shear core leads composite steel plates while dual climbing cranes hoist 28 decks.",
  },
  {
    index: "03",
    label: "Curtain Wall & Envelope",
    shortLabel: "Envelope",
    targetProgress: 0.67,
    title: "Curtain Wall & Envelope",
    note: "Triple-glazed low-iron panels and warm anodized mullions seal the facade floor by floor.",
  },
  {
    index: "04",
    label: "Dusk Commissioning",
    shortLabel: "Commissioning",
    targetProgress: 0.96,
    title: "ONE UNBROKEN BUILD.",
    serifBeat: "Zero handoffs.",
    note: "Cranes retracted, systems balanced, and parapet beacon lit — 28 stories delivered as one team.",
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
  const railFillRef = useRef<HTMLDivElement | null>(null);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [telemetry, setTelemetry] = useState<TimelapseTelemetry>({
    phase: 0,
    day: 1,
    elevationLabel: "-14M",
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
      const stencilT = clamp01(p / 0.125);
      // Scale exponentially so the giant knockout letterforms sweep cleanly past viewport edges
      const scale = 1 + Math.pow(stencilT, 1.85) * 14.5;
      const opacity = stencilT >= 0.99 ? 0 : 1 - Math.pow(stencilT, 3.2);
      stencilRef.current.style.transform = `scale(${scale.toFixed(4)})`;
      stencilRef.current.style.opacity = opacity.toFixed(4);
      stencilRef.current.style.visibility = opacity <= 0.005 ? "hidden" : "visible";
    }

    if (stencilCueRef.current && !reducedMotion) {
      const cueOpacity = clamp01(1 - p / 0.045);
      stencilCueRef.current.style.opacity = cueOpacity.toFixed(3);
      stencilCueRef.current.style.visibility = cueOpacity <= 0.01 ? "hidden" : "visible";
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
      className="relative h-[500vh] bg-obsidian text-ink-light"
    >
      <div className="sticky top-0 h-dvh w-full overflow-hidden bg-obsidian">
        {/* Full-bleed live 3D scroll-driven tower timelapse */}
        <TowerTimelapseCanvas
          progressRef={progressRef}
          reducedMotion={reducedMotion}
          syncVersion={syncVersion}
          onTelemetry={handleTelemetry}
        />

        {/* Subtle architectural edge scrims for razor HUD contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,rgba(12,14,18,0.52)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[44vh] bg-gradient-to-t from-obsidian/85 via-obsidian/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[34vw] min-w-[200px] bg-gradient-to-l from-obsidian/65 via-obsidian/20 to-transparent"
        />

        {/* Semantic accessible hero heading visible cleanly alongside phase readout */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end gap-5 px-5 pb-7 sm:px-8 sm:pb-10 lg:flex-row lg:items-end lg:justify-between lg:px-12 lg:pb-12">
          {/* Bottom-left active phase callout */}
          <div className="max-w-xl">
            <div className="mb-3 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-safety">
              <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
              <span className="tabular-nums">
                {activePhase.index} · {activePhase.label}
              </span>
            </div>

            <h1
              id="timelapse-heading"
              className="font-display text-[clamp(2.4rem,6vw,5.1rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-ink-light"
            >
              {activePhase.title}
              {activePhase.serifBeat ? (
                <span className="ml-2 block font-serif text-[0.78em] font-normal normal-case italic tracking-normal text-amber sm:inline sm:ml-3">
                  {activePhase.serifBeat}
                </span>
              ) : null}
            </h1>

            <p className="mt-3 max-w-[48ch] text-sm leading-[1.55] text-ink-light-muted sm:text-[15px]">
              {activePhase.note}
            </p>
          </div>

          {/* Bottom-right mobile phase stepper (desktop uses mid-right rail) */}
          <nav
            aria-label="Timelapse build phases"
            className="pointer-events-auto flex flex-wrap items-center gap-2 lg:hidden"
          >
            {PHASES.map((phase, idx) => {
              const isActive = telemetry.phase === idx;
              return (
                <button
                  key={phase.index}
                  type="button"
                  onClick={() => scrollToPhase(phase.targetProgress)}
                  aria-current={isActive ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isActive
                      ? "border-safety bg-obsidian/90 text-safety"
                      : "border-slate-line bg-obsidian/70 text-ink-light-muted hover:border-ink-light/40 hover:text-ink-light"
                  }`}
                >
                  <span>{phase.index}</span>
                  <span className="hidden sm:inline">{phase.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Mid-right oversized tabular telemetry counter & 4-station desktop phase rail */}
        <div className="pointer-events-none absolute right-5 top-24 z-20 flex flex-col items-end text-right sm:right-8 sm:top-28 lg:right-12 lg:top-1/2 lg:-translate-y-1/2">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-ink-light-muted">
            Site Schedule
          </p>
          <div
            className="mt-1 font-mono text-[clamp(2rem,4.4vw,3.75rem)] font-medium leading-none tracking-[-0.03em] text-ink-light tabular-nums"
            aria-live="off"
          >
            DAY {String(telemetry.day).padStart(3, "0")}
          </div>
          <div className="mt-2 font-mono text-sm font-medium tracking-[0.16em] text-amber tabular-nums sm:text-base">
            {telemetry.elevationLabel}
          </div>

          {/* Desktop 4-station vertical stepper rail */}
          <nav
            aria-label="Timelapse build phases"
            className="pointer-events-auto mt-8 hidden items-stretch gap-4 lg:flex"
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
                      className={`border px-1.5 py-0.5 text-[10px] ${
                        isActive
                          ? "border-safety bg-obsidian/80 text-safety"
                          : "border-slate-line text-ink-light-muted group-hover:border-ink-light/50 group-hover:text-ink-light"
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

        {/* Act 1 Opening Stencil Mask (giant knockout 8PEAKS framing the live pit; skipped under reduced motion) */}
        {!reducedMotion ? (
          <>
            <div
              ref={stencilRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 origin-center will-change-transform"
              style={{ transform: "scale(1)", opacity: 1 }}
            >
              <svg
                viewBox="0 0 1600 900"
                preserveAspectRatio="xMidYMid slice"
                className="h-full w-full"
              >
                <defs>
                  <mask id="eightpeaks-knockout-mask">
                    <rect width="1600" height="900" fill="#ffffff" />
                    <text
                      x="800"
                      y="540"
                      textAnchor="middle"
                      fill="#000000"
                      fontFamily="var(--font-barlow-condensed), 'Barlow Condensed', Impact, sans-serif"
                      fontWeight="800"
                      fontSize="410"
                      letterSpacing="-14"
                    >
                      8PEAKS
                    </text>
                  </mask>
                </defs>
                <rect
                  width="1600"
                  height="900"
                  fill="#0c0e12"
                  mask="url(#eightpeaks-knockout-mask)"
                />
                {/* Crisp subtle hairline framing the knockout wordmark */}
                <text
                  x="800"
                  y="540"
                  textAnchor="middle"
                  fill="none"
                  stroke="#2c333f"
                  strokeWidth="1.5"
                  fontFamily="var(--font-barlow-condensed), 'Barlow Condensed', Impact, sans-serif"
                  fontWeight="800"
                  fontSize="410"
                  letterSpacing="-14"
                >
                  8PEAKS
                </text>
              </svg>
            </div>

            <div
              ref={stencilCueRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-8 z-40 flex flex-col items-center gap-2 text-center"
            >
              <span className="font-mono text-[11px] uppercase tracking-[0.26em] text-ink-light-muted">
                Scroll to Raise · 01 → 04
              </span>
              <span className="block h-7 w-px bg-gradient-to-b from-safety to-transparent" />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
