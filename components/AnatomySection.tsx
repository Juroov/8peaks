"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useSyncExternalStore } from "react";
import type { TierId } from "@/components/three/ExplodedBuildingScene";

interface BuildingTierSpec {
  id: TierId;
  index: string;
  title: string;
  badge: string;
  description: string;
  sectorTag: string;
  metrics: readonly { label: string; value: string }[];
}

// Top-to-bottom spatial ordering matching the physical 3D cutaway section
const BUILDING_TIERS: readonly BuildingTierSpec[] = [
  {
    id: "tier_05",
    index: "05",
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

const DEFAULT_EXPLOSION_PCT = 65;

const ExplodedBuildingCanvas = dynamic(
  () => import("./three/ExplodedBuildingCanvas"),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full w-full items-center justify-center bg-transparent"
        aria-hidden="true"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 border border-white/10 bg-slate-deep/40" />
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted">
            Loading Section Model
          </span>
        </div>
      </div>
    ),
  },
);

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function AnatomySection() {
  const [explosionPct, setExplosionPct] = useState<number>(DEFAULT_EXPLOSION_PCT);
  const [selectedTier, setSelectedTier] = useState<TierId>("tier_05");
  const [resetSignal, setResetSignal] = useState<number>(0);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const activeSpec =
    BUILDING_TIERS.find((t) => t.id === selectedTier) ?? BUILDING_TIERS[0];

  const handleSelectTier = useCallback((tierId: TierId) => {
    setSelectedTier(tierId);
  }, []);

  const handleResetView = useCallback(() => {
    setExplosionPct(DEFAULT_EXPLOSION_PCT);
    setResetSignal((n) => n + 1);
  }, []);

  return (
    <section
      id="anatomy"
      aria-labelledby="anatomy-heading"
      className="relative overflow-x-clip bg-transparent text-ink-light"
    >
      {/* Soft ambient basalt studio light halo that melts invisibly into #0c0e12 on all edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_56%_at_34%_54%,rgba(28,35,48,0.52)_0%,rgba(12,14,18,0)_74%)]"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-6 py-24 sm:px-8 lg:px-12 lg:py-32">
        {/* Open architectural elevation header (no template section labels, no boxed border) */}
        <div className="mb-12 flex flex-col gap-6 pb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-3 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-safety tabular-nums">
              <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
              <span>El. ±0.00m → +18.40m · Structural Cutaway</span>
            </p>
            <h2
              id="anatomy-heading"
              className="font-display text-[clamp(3rem,6.6vw,5.5rem)] font-bold uppercase leading-[0.88] tracking-[-0.02em] text-ink-light"
            >
              Open the Section
            </h2>
          </div>

          <p className="max-w-[46ch] text-[15px] leading-[1.6] text-ink-light-muted md:text-right">
            Separate our real execution stack from PCCP subbase and grouted
            posts through HDPE conduits, RC framing, and tilted Solar PV arrays.
            Drag horizontally to orbit or select any layer.
          </p>
        </div>

        {/* Seamless dark-basalt workbench — zero visible canvas box border */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.32fr)_minmax(340px,0.68fr)] lg:items-start lg:gap-12">
          {/* Left column: Borderless floating 3D Stage + minimal control rail */}
          <div className="flex flex-col gap-5">
            <div className="relative h-[460px] w-full overflow-hidden sm:h-[540px] lg:h-[640px]">
              {/* Top-left elevation metadata floating cleanly in studio space */}
              <div className="pointer-events-none absolute left-2 top-3 z-10 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted tabular-nums">
                <span className="inline-block h-1.5 w-1.5 bg-safety" aria-hidden="true" />
                <span>SEC A-A · PH</span>
                <span className="text-white/20">|</span>
                <span className="text-amber/90">{activeSpec.sectorTag}</span>
              </div>

              {/* Top-right active tier readout */}
              <div className="pointer-events-none absolute right-2 top-3 z-10 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-light tabular-nums">
                {activeSpec.index} / 05
              </div>

              {/* Client-only dark-basalt WebGL cutaway stage with true-alpha radial feather */}
              <div
                className="h-full w-full"
                style={{
                  maskImage:
                    "radial-gradient(ellipse 68% 66% at 50% 50%, #000 54%, rgba(0,0,0,0.65) 78%, transparent 100%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 68% 66% at 50% 50%, #000 54%, rgba(0,0,0,0.65) 78%, transparent 100%)",
                }}
              >
                <ExplodedBuildingCanvas
                  explosion={explosionPct / 100}
                  selectedTier={selectedTier}
                  onSelectTier={handleSelectTier}
                  resetSignal={resetSignal}
                  reducedMotion={reducedMotion}
                />
              </div>

              {/* Quiet interaction cue */}
              <div className="pointer-events-none absolute bottom-3 left-2 z-10 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-light-muted/85">
                Drag to orbit · Click tier to inspect
              </div>
            </div>

            {/* Minimal Control Rail: Continuous Assembled ↔ Exploded slider + Reset */}
            <div className="flex flex-col gap-4 border-t border-white/[0.08] bg-slate-deep/40 px-4 py-4 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="anatomy-explosion-range"
                    className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-light"
                  >
                    Section Separation
                  </label>
                  <output
                    htmlFor="anatomy-explosion-range"
                    className="font-mono text-xs font-medium text-amber tabular-nums"
                  >
                    {explosionPct}%
                  </output>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light-muted">
                    Assembled
                  </span>
                  <input
                    id="anatomy-explosion-range"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={explosionPct}
                    onChange={(e) => setExplosionPct(Number(e.target.value))}
                    aria-label="Assembled to exploded building separation"
                    className="range-architectural flex-1"
                  />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light-muted">
                    Exploded
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center border border-white/15 bg-transparent px-4 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-light transition-colors hover:border-safety hover:bg-safety hover:text-ink-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
              >
                Reset View
              </button>
            </div>
          </div>

          {/* Right column: 5 Keyboard-Accessible Dark-Mode Tier Selectors + Smoked-Slate Spec Card */}
          <div className="flex flex-col gap-7">
            {/* Open typographic tier selector list */}
            <div>
              <p className="mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-ink-light-muted">
                Execution Layers (Solar Array → PCCP Base)
              </p>
              <div
                role="group"
                aria-label="Select execution layer to inspect"
                className="flex flex-col border-t border-white/[0.08]"
              >
                {BUILDING_TIERS.map((tier) => {
                  const isActive = tier.id === selectedTier;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleSelectTier(tier.id)}
                      className={`group relative flex w-full cursor-pointer items-center gap-3.5 border-b border-white/[0.08] px-3 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-safety ${
                        isActive
                          ? "bg-white/[0.06] text-ink-light"
                          : "bg-transparent text-ink-light-muted hover:bg-white/[0.03] hover:text-ink-light"
                      }`}
                    >
                      {/* Crisp left safety bar for active layer */}
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-0 left-0 w-[2px] transition-opacity ${
                          isActive ? "bg-safety opacity-100" : "bg-safety opacity-0"
                        }`}
                      />

                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-mono text-xs font-medium tabular-nums transition-colors ${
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
                            isActive ? "text-amber" : "text-ink-light-muted/80"
                          }`}
                        >
                          {tier.sectorTag}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`font-mono text-xs transition-opacity ${
                          isActive
                            ? "text-safety opacity-100"
                            : "opacity-0 group-hover:opacity-60"
                        }`}
                      >
                        →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live smoked-slate scope spec card */}
            <div
              aria-live="polite"
              aria-atomic="true"
              className="relative overflow-hidden border border-white/[0.08] bg-slate-deep/65 p-6 backdrop-blur-md shadow-[0_24px_64px_-28px_rgba(0,0,0,0.85)]"
            >
              {/* Subtle top specular rim highlight */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
              />

              <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-ink-light tabular-nums">
                  Layer {activeSpec.index} — 05
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted tabular-nums">
                  {activeSpec.id.toUpperCase()}
                </span>
              </div>

              <h3 className="font-display text-3xl font-bold uppercase leading-[0.94] tracking-[-0.015em] text-ink-light">
                {activeSpec.title}
              </h3>

              {/* High-contrast scope badge (ink-dark on safety: 6.7:1) */}
              <div className="mt-3 inline-block bg-safety px-2.5 py-1 font-mono text-[11px] font-medium text-ink-dark">
                {activeSpec.badge}
              </div>

              <p className="mt-4 max-w-[46ch] text-sm leading-[1.6] text-ink-light-muted">
                {activeSpec.description}
              </p>

              {/* Open hairline metric readout grid */}
              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/[0.08] pt-5">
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
        </div>
      </div>
    </section>
  );
}
