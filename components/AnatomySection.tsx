"use client";

import { useCallback, useState } from "react";
import {
  scrollToDocumentProgress,
  setActiveVantage,
  setHighlightedTier,
  type TierId,
  type VantageId,
} from "@/lib/scrollContinuum";
import { ScrollReveal } from "./ScrollReveal";

const TIER_VANTAGE_MAP: Record<TierId, VantageId> = {
  tier_05: "vantage_crown",
  tier_04: "vantage_skybay",
  tier_03: "vantage_portal",
  tier_02: "vantage_mspv",
  tier_01: "vantage_pccp",
};

interface BuildingTierSpec {
  id: TierId;
  index: string;
  elevation: string;
  targetProgress: number;
  title: string;
  badge: string;
  description: string;
  sectorTag: string;
  metrics: readonly { label: string; value: string }[];
}

// Top-to-bottom spatial ordering matching the full-page 3D building climb
const BUILDING_TIERS: readonly BuildingTierSpec[] = [
  {
    id: "tier_05",
    index: "05",
    elevation: "EL +48.0M",
    targetProgress: 0.02,
    title: "Rooftop & MSPV Solar PV Array",
    badge: "Solar PV · Digos, Kidapawan, Isabela & Gapan",
    description:
      "Anodized mounting rails, diagonal structural bracing, tilted dark-blue crystalline photovoltaic modules, and inverter disconnect assemblies installed by our solar field crews.",
    sectorTag: "SOLAR PV · MINDANAO & LUZON",
    metrics: [
      { label: "Sector", value: "Solar PV" },
      { label: "Mounting", value: "MSPV & Rail" },
      { label: "Key Regions", value: "Luzon / Min." },
      { label: "Electrical", value: "Inverter & DC" },
    ],
  },
  {
    id: "tier_04",
    index: "04",
    elevation: "EL +34.0M",
    targetProgress: 0.26,
    title: "Industrial Envelope & Architectural Plastering",
    badge: "Building Works · Field Crew",
    description:
      "Plastered masonry shear walls, industrial louver bays, structural glazing strips, and perimeter weatherproofing executed with coordinated scaffolding and on-site quality logs.",
    sectorTag: "BUILDING · ENVELOPE WORKS",
    metrics: [
      { label: "Sector", value: "Building" },
      { label: "Finish", value: "Plastered CHB" },
      { label: "Openings", value: "Glazing / Louver" },
      { label: "Support", value: "Scaffolding" },
    ],
  },
  {
    id: "tier_03",
    index: "03",
    elevation: "EL +22.0M",
    targetProgress: 0.50,
    title: "RC Structural Frame & Metal Decking",
    badge: "Building Construction · GMA, Cavite",
    description:
      "Reinforced-concrete columns, steel rebar reinforcement cages, composite metal-deck slab pours, and CHB masonry bays supporting multi-storey industrial and commercial builds.",
    sectorTag: "BUILDING · GMA, CAVITE",
    metrics: [
      { label: "Sector", value: "Building" },
      { label: "Structure", value: "RC Framing" },
      { label: "Decking", value: "Metal Deck" },
      { label: "Project Status", value: "Ongoing" },
    ],
  },
  {
    id: "tier_02",
    index: "02",
    elevation: "EL +09.5M",
    targetProgress: 0.74,
    title: "HDPE Conduit & DC Cable Network",
    badge: "Solar Farm Works · Peñaranda, Nueva Ecija",
    description:
      "Excavated trench corridors carrying safety-orange and black HDPE conduit runs, backfilled bedding, DC feeder cable routing, pull vaults, and inverter tie-in junction boxes.",
    sectorTag: "SOLAR PV · NUEVA ECIJA",
    metrics: [
      { label: "Sector", value: "Solar Farm" },
      { label: "Conduit", value: "HDPE Pipe" },
      { label: "Termination", value: "PV & Inverter" },
      { label: "Project Date", value: "Sept 2026" },
    ],
  },
  {
    id: "tier_01",
    index: "01",
    elevation: "EL ±00.0M",
    targetProgress: 0.95,
    title: "PCCP Subbase & Foundation Grouting",
    badge: "Civil Works · Bulacan & Gapan",
    description:
      "Compacted subbase preparation, PCCP concrete slab paving with saw-cut joints, grated stormwater drainage gutter channels, and grouted steel foundation post collars.",
    sectorTag: "CIVIL WORKS · BULACAN & GAPAN",
    metrics: [
      { label: "Sector", value: "Civil Works" },
      { label: "Pavement", value: "PCCP & Gutter" },
      { label: "Foundations", value: "Post Grouting" },
      { label: "Scope", value: "DTI National" },
    ],
  },
];

export function AnatomySection() {
  const [selectedTier, setSelectedTier] = useState<TierId>("tier_05");

  const activeSpec =
    BUILDING_TIERS.find((t) => t.id === selectedTier) ?? BUILDING_TIERS[0];

  const handleSelectTier = useCallback((tierId: TierId) => {
    setSelectedTier(tierId);
    setHighlightedTier(tierId);
  }, []);

  const handleJumpToElevation = useCallback((targetProgress: number) => {
    scrollToDocumentProgress(targetProgress);
  }, []);

  return (
    <section
      id="anatomy"
      aria-labelledby="anatomy-heading"
      className="relative overflow-x-clip bg-transparent text-ink-light"
    >
      <div className="relative z-10 mx-auto max-w-7xl px-6 py-24 sm:px-8 lg:px-12 lg:py-36">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start lg:gap-12">
          {/* Left 5 Columns: Wide-open viewing window onto the live rising 3D building */}
          <ScrollReveal className="flex flex-col justify-between lg:col-span-5 lg:sticky lg:top-28">
            <div>
              <p className="mb-3 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-safety tabular-nums text-over-scene">
                <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
                <span>El. ±00.0m → +48.0m · Execution Stack</span>
              </p>
              <h2
                id="anatomy-heading"
                className="font-display text-[clamp(3rem,6.2vw,5.2rem)] font-bold uppercase leading-[0.88] tracking-[-0.02em] text-ink-light text-over-scene"
              >
                Read the
                <span className="block text-amber font-serif font-normal italic normal-case tracking-normal text-[0.78em] mt-1">
                  Elevation.
                </span>
              </h2>
              <p className="mt-5 max-w-[40ch] text-[15px] leading-[1.65] text-ink-light/85 text-over-scene">
                Inspect every layer of the active 3D structure behind this
                pane—from PCCP subbase and grouted foundations up to RC
                framing, envelope finishes, and rooftop Solar PV arrays.
              </p>
            </div>

            {/* Minimal floating elevation readout */}
            <div className="mt-10 hidden lg:flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-light-muted tabular-nums text-over-scene">
              <span className="h-2 w-2 rounded-full bg-safety shadow-[0_0_10px_rgba(255,107,43,0.85)]" aria-hidden="true" />
              <span className="text-amber">{activeSpec.elevation}</span>
              <span className="text-white/25">·</span>
              <span>Layer {activeSpec.index} / 05</span>
            </div>
          </ScrollReveal>

          {/* Right 7 Columns: Translucent Smoked-Glass Execution Stack & Live Spec Card */}
          <ScrollReveal delayMs={80} className="flex flex-col gap-6 lg:col-span-7">
            <div className="surface-glass-panel rounded-[4px] p-5 sm:p-7">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink-light-muted">
                  Execution Layers (Solar Array → PCCP Base)
                </p>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-amber tabular-nums">
                  {activeSpec.index} / 05
                </span>
              </div>

              <div
                role="group"
                aria-label="Select execution layer to inspect"
                className="flex flex-col border-t border-white/[0.1]"
              >
                {BUILDING_TIERS.map((tier) => {
                  const isActive = tier.id === selectedTier;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleSelectTier(tier.id)}
                      onPointerEnter={() => setHighlightedTier(tier.id)}
                      onPointerLeave={() => setHighlightedTier(null)}
                      onFocus={() => setHighlightedTier(tier.id)}
                      onBlur={() => setHighlightedTier(null)}
                      className={`pressable group relative flex w-full cursor-pointer items-center gap-3.5 border-b border-white/[0.1] px-3 py-3.5 text-left transition-[background-color,color,transform] duration-180 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-safety ${
                        isActive
                          ? "bg-white/[0.08] text-ink-light"
                          : "bg-transparent text-ink-light-muted hover:bg-white/[0.04] hover:text-ink-light"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 w-[2px] transition-opacity ${
                          isActive ? "bg-safety opacity-100" : "bg-safety opacity-0"
                        }`}
                      />

                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] font-mono text-xs font-medium tabular-nums transition-colors ${
                          isActive
                            ? "bg-safety text-ink-dark"
                            : "text-ink-light-muted group-hover:text-ink-light"
                        }`}
                      >
                        {tier.index}
                      </span>

                      <span className="flex min-w-0 flex-1 flex-col">
                        <span
                          className={`truncate font-sans text-sm font-semibold leading-tight ${
                            isActive ? "text-ink-light" : "text-ink-light/85"
                          }`}
                        >
                          {tier.title}
                        </span>
                        <span
                          className={`mt-0.5 truncate font-mono text-[10px] uppercase tracking-[0.12em] tabular-nums ${
                            isActive ? "text-amber" : "text-ink-light-muted/85"
                          }`}
                        >
                          {tier.elevation} · {tier.sectorTag}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`font-mono text-xs transition-opacity ${
                          isActive
                            ? "text-safety opacity-100"
                            : "opacity-0 group-hover:opacity-65"
                        }`}
                      >
                        →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live smoked-glass scope spec card with subtle blur-masked swap */}
            <div
              aria-live="polite"
              aria-atomic="true"
              className="surface-glass-panel relative overflow-hidden rounded-[4px] p-6 sm:p-8"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber/40 to-transparent"
              />

              <div key={activeSpec.id} className="emil-swap-in">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.1] pb-3.5">
                  <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-ink-light tabular-nums">
                    Layer {activeSpec.index} — {activeSpec.elevation}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveVantage(TIER_VANTAGE_MAP[activeSpec.id])}
                      className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-safety/60 bg-safety/15 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-safety transition-[background-color,border-color,color,transform] duration-180 ease-[var(--ease-out)] hover:bg-safety hover:text-ink-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                    >
                      Enter Layer POV
                      <span aria-hidden="true">⊙</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleJumpToElevation(activeSpec.targetProgress)}
                      className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber/45 bg-obsidian/45 px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-amber transition-[background-color,border-color,color,transform] duration-180 ease-[var(--ease-out)] hover:border-safety hover:bg-safety hover:text-ink-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                    >
                      Jump to Elevation
                      <span aria-hidden="true">↗</span>
                    </button>
                  </div>
                </div>

                <h3 className="font-display text-3xl font-bold uppercase leading-[0.94] tracking-[-0.015em] text-ink-light sm:text-4xl">
                  {activeSpec.title}
                </h3>

                <div className="mt-3 inline-block rounded-[2px] bg-safety px-2.5 py-1 font-mono text-[11px] font-medium text-ink-dark">
                  {activeSpec.badge}
                </div>

                <p className="mt-4 max-w-[54ch] text-sm leading-[1.65] text-ink-light/82">
                  {activeSpec.description}
                </p>

                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/[0.1] pt-5 sm:grid-cols-4">
                  {activeSpec.metrics.map((metric) => (
                    <div key={metric.label}>
                      <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light-muted">
                        {metric.label}
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-medium text-ink-light tabular-nums">
                        {metric.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
