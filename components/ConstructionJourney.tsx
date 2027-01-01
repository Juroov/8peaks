"use client";

import { useCallback, useRef } from "react";
import { scrollToAnchor } from "@/lib/scrollContinuum";
import { BlenderScrollStage } from "./BlenderScrollStage";

interface StageSpec {
  id: string;
  index: string;
  label: string;
  title: string;
  summary: string;
  align: "left" | "right";
  rangeLabel: string;
  metrics: readonly { label: string; value: string }[];
}

const STAGES: readonly StageSpec[] = [
  {
    id: "civil",
    index: "01",
    label: "Civil & Foundation",
    title: "Excavation, PCCP & Grouted Base",
    summary:
      "Site grading, diaphragm-walled excavation, reinforced mat foundation pour, saw-cut PCCP concrete pavement with drainage curbs, and grouted solar foundation collars.",
    align: "left",
    rangeLabel: "EL −04.2M → ±00.0M",
    metrics: [
      { label: "Pavement", value: "Wet-Cured PCCP" },
      { label: "Foundation", value: "RC Mat & Piles" },
      { label: "Grouting", value: "MSPV Collars" },
    ],
  },
  {
    id: "structure",
    index: "02",
    label: "Structural Frame",
    title: "RC Core, Slabs & Seismic Bracing",
    summary:
      "Board-formed climbing shear core rising ahead of composite floor slabs, four corner composite megacolumns, exterior steel chevron bracing, and inertial crane hoisting.",
    align: "right",
    rangeLabel: "EL ±00.0M → +29.7M",
    metrics: [
      { label: "Storeys", value: "18 Floors" },
      { label: "Lateral", value: "Steel Chevron" },
      { label: "Equipment", value: "Twin Cranes" },
    ],
  },
  {
    id: "envelope",
    index: "03",
    label: "Envelope & Glazing",
    title: "Low-E Curtain Wall & Brass Fins",
    summary:
      "True double-glazed Low-E architectural glass revealing illuminated 3D office interiors, extruded anodized-brass solar shading fins, and acoustic mechanical louvers.",
    align: "left",
    rangeLabel: "EL +03.3M → +29.7M",
    metrics: [
      { label: "Glazing", value: "IOR 1.52 Low-E" },
      { label: "Shading", value: "Brass Fins" },
      { label: "Interiors", value: "3200K LED Bays" },
    ],
  },
  {
    id: "solar",
    index: "04",
    label: "Crown & Solar PV",
    title: "Rooftop & MSPV Solar Arrays",
    summary:
      "Architectural mechanical penthouse crowned with monocrystalline rooftop PV racks and five ground-mounted galvanized MSPV solar farm rows anchored to grouted site pads.",
    align: "right",
    rangeLabel: "EL +29.7M · COMPLETE",
    metrics: [
      { label: "PV Type", value: "Monocrystalline" },
      { label: "Mounting", value: "MSPV & Rail" },
      { label: "Coverage", value: "Nationwide PH" },
    ],
  },
] as const;

export function ConstructionJourney() {
  const journeyRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const dotRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleProgress = useCallback((p: number) => {
    if (pctRef.current) {
      pctRef.current.textContent = `${Math.round(p * 100)}%`;
    }
    const activeStage = Math.min(
      STAGES.length - 1,
      Math.max(0, Math.floor((p - 0.14) / 0.22)),
    );
    for (let i = 0; i < dotRefs.current.length; i++) {
      const btn = dotRefs.current[i];
      if (!btn) continue;
      btn.dataset.active = i === activeStage && p > 0.12 ? "true" : "false";
    }
  }, []);

  return (
    <div
      ref={journeyRef}
      className="relative bg-[#0e1014] text-white"
    >
      {/* Sticky full-viewport sharp Blender Cycles render */}
      <div className="pointer-events-none absolute inset-0">
        <BlenderScrollStage
          journeyRef={journeyRef}
          onProgress={handleProgress}
        />
      </div>

      {/* Minimal fixed stage rail while inside the construction sequence */}
      <aside
        aria-label="Construction stages"
        className="pointer-events-none sticky top-0 z-20 hidden h-0 xl:block"
      >
        <div className="flex h-[100svh] items-center justify-end pr-6">
          <div className="pointer-events-auto flex flex-col items-end gap-3 rounded-[4px] border border-white/12 bg-[#0e1014]/65 px-3 py-3.5 backdrop-blur-md">
            <span
              ref={pctRef}
              className="font-mono text-[11px] font-medium tabular-nums text-white"
            >
              0%
            </span>
            <div className="h-px w-5 bg-white/20" aria-hidden="true" />
            {STAGES.map((st, idx) => (
              <button
                key={st.id}
                ref={(el) => {
                  dotRefs.current[idx] = el;
                }}
                type="button"
                data-active="false"
                onClick={() => scrollToAnchor(st.id)}
                className="group flex cursor-pointer items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/55 transition-colors hover:text-white data-[active=true]:text-[#ff7a3d]"
              >
                <span className="tabular-nums">{st.index}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-current transition-transform group-data-[active=true]:scale-125" />
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Scrolling Section Overlays */}
      <div className="relative z-10">
        {/* 00 — Clean Hero */}
        <section
          id="overview"
          aria-labelledby="hero-heading"
          className="relative flex min-h-[100svh] flex-col justify-end px-6 pb-14 pt-28 sm:px-10 lg:px-14 lg:pb-16"
        >
          {/* Localized bottom-left legibility scrim so 85% of the Cycles render stays razor-clear */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-[#0e1014]/78 via-[#0e1014]/28 to-transparent"
          />

          <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="mb-3 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-[#ff7a3d]">
                <span className="inline-block h-px w-6 bg-[#ff7a3d]" aria-hidden="true" />
                <span>8PEAKS · Industrial Facilities Construction</span>
              </p>
              <h1
                id="hero-heading"
                className="font-display text-[clamp(3rem,6.8vw,5.8rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-white"
              >
                Built From
                <span className="mt-1 block font-serif text-[0.72em] font-normal italic normal-case tracking-normal text-[#f2d6a2]">
                  ground to solar crown.
                </span>
              </h1>
              <p className="mt-4 max-w-[48ch] text-sm leading-[1.6] text-white/82 sm:text-[15px]">
                Civil &amp; PCCP roadways, reinforced-concrete buildings, and
                rooftop or ground-mounted Solar PV delivered across the
                Philippines.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToAnchor("civil")}
                className="pressable inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-[#111318] transition-colors hover:bg-[#f2f1ee]"
              >
                <span>Scroll Sequence</span>
                <span aria-hidden="true">↓</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToAnchor("contact")}
                className="pressable inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/30 bg-[#0e1014]/55 px-5 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-white backdrop-blur-md transition-colors hover:border-[#e85d1a] hover:bg-[#e85d1a]"
              >
                <span>Request Quote</span>
              </button>
            </div>
          </div>
        </section>

        {/* 01–04 — Clean Alternating Construction Scroll Sections */}
        {STAGES.map((stage) => {
          const alignClass =
            stage.align === "right" ? "lg:justify-end" : "lg:justify-start";

          return (
            <section
              key={stage.id}
              id={stage.id}
              aria-labelledby={`stage-heading-${stage.id}`}
              className="flex min-h-[115svh] items-center px-6 py-24 sm:px-10 lg:px-14"
            >
              <div className={`mx-auto flex w-full max-w-7xl ${alignClass}`}>
                <article className="w-full max-w-md rounded-[4px] border border-white/14 bg-[#0e1014]/72 p-7 backdrop-blur-md sm:p-8">
                  <div className="mb-4 flex items-center justify-between border-b border-white/12 pb-3 font-mono text-[10px] uppercase tracking-[0.18em]">
                    <span className="text-[#ff7a3d] tabular-nums">
                      Stage {stage.index} · {stage.label}
                    </span>
                    <span className="text-white/60 tabular-nums">
                      {stage.rangeLabel}
                    </span>
                  </div>

                  <h2
                    id={`stage-heading-${stage.id}`}
                    className="font-display text-3xl font-bold uppercase leading-[0.95] tracking-[-0.015em] text-white sm:text-4xl"
                  >
                    {stage.title}
                  </h2>

                  <p className="mt-3.5 text-sm leading-[1.65] text-white/78">
                    {stage.summary}
                  </p>

                  <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-white/12 pt-4">
                    {stage.metrics.map((m) => (
                      <div key={m.label}>
                        <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/50">
                          {m.label}
                        </dt>
                        <dd className="mt-1 font-mono text-[11px] font-medium text-white tabular-nums">
                          {m.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </article>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
