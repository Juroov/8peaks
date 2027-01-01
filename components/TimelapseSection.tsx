"use client";

import { useEffect, useRef, useState } from "react";
import {
  getLastBuildingTelemetry,
  scrollToDocumentProgress,
  setActiveVantage,
  subscribeBuildingTelemetry,
  subscribeScrollFrame,
  type BuildingTelemetry,
  type VantageId,
} from "@/lib/scrollContinuum";

const PHASE_VANTAGE_MAP: Record<0 | 1 | 2 | 3, VantageId> = {
  0: "vantage_portal",
  1: "vantage_skybay",
  2: "vantage_mspv",
  3: "vantage_pccp",
};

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
    label: "Crown & Rooftop Solar PV",
    shortLabel: "Solar PV",
    targetProgress: 0.02,
    title: "BUILT FOR FIELD EXECUTION.",
    serifBeat: "Civil, building & solar — nationwide.",
    note: "Scroll down from the rooftop solar crown through curtain-wall floors and RC framing all the way to ground-level civil & PCCP works.",
  },
  {
    index: "02",
    label: "Envelope & Curtain Wall",
    shortLabel: "Envelope",
    targetProgress: 0.34,
    title: "Envelope & Curtain Wall",
    note: "Anodized brass mullions, multi-Kelvin interior-parallax glazing, projecting slab-edge spandrels, and penthouse louvers.",
  },
  {
    index: "03",
    label: "RC Frame & Podium Structure",
    shortLabel: "Structure",
    targetProgress: 0.64,
    title: "RC Frame & Podium Structure",
    note: "Reinforced-concrete framing, rebar cages, metal-deck slabs, CHB masonry, and structural hoisting.",
  },
  {
    index: "04",
    label: "Civil, PCCP & Groundworks",
    shortLabel: "Ground",
    targetProgress: 0.94,
    title: "Civil, PCCP & Groundworks",
    note: "Subbase compaction, PCCP roadway & drainage gutter, wet-road site access, HDPE trenching, and grouted foundation posts.",
  },
];

export function TimelapseSection() {
  const railFillRef = useRef<HTMLDivElement | null>(null);
  const [telemetry, setTelemetry] = useState<BuildingTelemetry>(
    getLastBuildingTelemetry,
  );

  useEffect(() => {
    const unsubTelemetry = subscribeBuildingTelemetry(setTelemetry);
    const unsubScroll = subscribeScrollFrame(({ progress }) => {
      if (railFillRef.current) {
        railFillRef.current.style.transform = `scaleY(${progress.toFixed(4)})`;
      }
    });
    return () => {
      unsubTelemetry();
      unsubScroll();
    };
  }, []);

  const activePhase = PHASES[telemetry.phase] ?? PHASES[0];

  return (
    <section
      id="timelapse"
      aria-labelledby="timelapse-heading"
      className="relative flex min-h-[100svh] flex-col justify-end bg-transparent text-ink-light px-5 pb-10 pt-28 sm:px-8 sm:pb-12 lg:px-12 lg:pb-16"
    >
      {/* Mid-right floating completion counter & phase jump rail */}
      <div className="mb-10 flex flex-col items-start lg:mb-0 lg:items-end lg:text-right lg:absolute lg:right-12 lg:top-1/2 lg:-translate-y-1/2">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-ink-light-muted text-over-scene">
          Elevation Descent
        </p>
        <div
          className="mt-1 font-mono text-[clamp(2.4rem,4.6vw,4.1rem)] font-medium leading-none tracking-[-0.03em] text-ink-light tabular-nums text-over-scene"
          aria-live="off"
        >
          {telemetry.day}%
        </div>
        <div className="mt-2 font-mono text-xs font-medium tracking-[0.18em] text-amber tabular-nums sm:text-sm text-over-scene">
          {telemetry.elevationLabel}
        </div>

        {/* Desktop 4-station vertical jump rail */}
        <nav
          aria-label="Building elevation phases"
          className="mt-8 hidden items-stretch gap-4 lg:flex"
        >
          <div className="flex flex-col justify-between gap-3 text-right">
            {PHASES.map((phase, idx) => {
              const isActive = telemetry.phase === idx;
              return (
                <button
                  key={phase.index}
                  type="button"
                  onClick={() => scrollToDocumentProgress(phase.targetProgress)}
                  aria-current={isActive ? "step" : undefined}
                  className={`pressable group flex cursor-pointer items-center justify-end gap-2.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.16em] tabular-nums transition-[color,transform] duration-180 ease-[var(--ease-out)] text-over-scene focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-safety ${
                    isActive
                      ? "text-safety"
                      : "text-ink-light-muted hover:text-ink-light"
                  }`}
                >
                  <span>{phase.shortLabel}</span>
                  <span
                    className={`rounded-[2px] px-1.5 py-0.5 text-[10px] transition-colors ${
                      isActive
                        ? "bg-safety/20 text-safety ring-1 ring-safety/50"
                        : "bg-obsidian/40 text-ink-light-muted/90 backdrop-blur-sm group-hover:text-ink-light"
                    }`}
                  >
                    {phase.index}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            aria-hidden="true"
            className="relative w-px overflow-hidden bg-ink-light/20"
          >
            <div
              ref={railFillRef}
              style={{ transform: "scaleY(0)" }}
              className="h-full w-full origin-top bg-safety will-change-transform"
            />
          </div>
        </nav>
      </div>

      {/* Bottom-left hero copy & scroll cue floating cleanly over the open 3D building */}
      <div className="flex flex-col justify-end gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="emil-hero-deco mb-3.5 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-safety text-over-scene">
            <span className="inline-block h-px w-7 bg-safety" aria-hidden="true" />
            <span className="tabular-nums">
              {activePhase.index} · {activePhase.label}
            </span>
          </div>

          <h1
            id="timelapse-heading"
            className="emil-hero-lead font-display text-[clamp(2.8rem,6.4vw,5.6rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-ink-light text-over-scene"
          >
            {activePhase.title}
            {activePhase.serifBeat ? (
              <span className="mt-1.5 block font-serif text-[0.68em] font-normal normal-case italic tracking-normal text-amber sm:mt-2">
                {activePhase.serifBeat}
              </span>
            ) : null}
          </h1>

          <p className="emil-hero-support-1 mt-4 max-w-[50ch] text-sm leading-[1.6] text-ink-light/85 sm:text-[15px] text-over-scene">
            {activePhase.note}
          </p>

          <div className="emil-hero-support-2 mt-7 flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.22em] text-amber/95 text-over-scene sm:text-[11px]">
            <div className="flex items-center gap-4">
              <span className="inline-block h-7 w-px bg-gradient-to-b from-safety via-amber/70 to-transparent" aria-hidden="true" />
              <span>Scroll Down the Structure · Crown → Ground</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveVantage(PHASE_VANTAGE_MAP[telemetry.phase])}
              className="pressable surface-glass-panel inline-flex cursor-pointer items-center gap-2 rounded-full border-amber/45 px-4 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-amber transition-[background-color,border-color,color,transform] duration-180 ease-[var(--ease-out)] hover:border-safety hover:bg-safety hover:text-ink-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-safety shadow-[0_0_8px_rgba(255,107,43,0.9)]"
              />
              <span>Walk Out · 1st-Person POV</span>
            </button>
          </div>
        </div>

        {/* Mobile phase jump stepper */}
        <nav
          aria-label="Building elevation phases"
          className="flex flex-wrap items-center gap-2 lg:hidden"
        >
          {PHASES.map((phase, idx) => {
            const isActive = telemetry.phase === idx;
            return (
              <button
                key={phase.index}
                type="button"
                onClick={() => scrollToDocumentProgress(phase.targetProgress)}
                aria-current={isActive ? "step" : undefined}
                className={`pressable surface-glass-panel inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] tabular-nums transition-[color,border-color,transform] duration-180 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                  isActive
                    ? "border-safety/70 text-safety"
                    : "text-ink-light-muted hover:text-ink-light"
                }`}
              >
                <span>{phase.index}</span>
                <span className="hidden sm:inline">{phase.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
