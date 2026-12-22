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
  elevation: string;
  metrics: readonly { label: string; value: string }[];
}

// Top-to-bottom spatial ordering matching the physical 3D cutaway section
const BUILDING_TIERS: readonly BuildingTierSpec[] = [
  {
    id: "tier_05",
    index: "05",
    title: "Mechanical Penthouse & Crown",
    badge: "Tuned mass damper · photovoltaic parapet",
    description:
      "Acoustic louver screens enclose heat-recovery chillers, a 280-tonne pendulum tuned mass damper, and an angled monocrystalline solar parapet crowning the skyline.",
    elevation: "+112.0 m",
    metrics: [
      { label: "Mass Damper", value: "280 t TMD" },
      { label: "PV Parapet", value: "148 kWp" },
      { label: "Peak Sway", value: "-38%" },
      { label: "Screen Rating", value: "52 dBA" },
    ],
  },
  {
    id: "tier_04",
    index: "04",
    title: "Double-Skin Curtain Wall",
    badge: "Triple-glazed low-iron · 0.72 U-value",
    description:
      "Unitized anodized aluminum frames create a naturally ventilated solar cavity with interstitial louvers, cutting cooling demand across all four compass exposures.",
    elevation: "+16.0 – 106.0 m",
    metrics: [
      { label: "U-Value", value: "0.72 W/m²K" },
      { label: "Solar Cavity", value: "420 mm" },
      { label: "Acoustic Rw", value: "46 dB" },
      { label: "SHGC Rating", value: "0.24" },
    ],
  },
  {
    id: "tier_03",
    index: "03",
    title: "Typical Structural Floor Plate",
    badge: "Composite steel deck · 9.6m column grid",
    description:
      "Wide-flange structural beams act compositely with a 150mm concrete topping tied back to the rigid shear core, creating open column-free floor plates with disciplined vibration damping.",
    elevation: "+12.0 – 102.0 m",
    metrics: [
      { label: "Column Grid", value: "9.6 × 9.6 m" },
      { label: "Slab Topping", value: "150 mm" },
      { label: "Live Load", value: "5.0 kPa" },
      { label: "Steel Grade", value: "S355J2" },
    ],
  },
  {
    id: "tier_02",
    index: "02",
    title: "Post-Tensioned Transfer Podium",
    badge: "18m clear span · seismic base isolators",
    description:
      "Deep post-tensioned transfer girders rest on lead-rubber elastomeric isolators, decoupling tower acceleration from ground motion while framing an uninterrupted civic lobby.",
    elevation: "0.0 – +12.0 m",
    metrics: [
      { label: "Clear Span", value: "18.0 m" },
      { label: "Isolators", value: "16 LRB" },
      { label: "Drift Limit", value: "0.008 rad" },
      { label: "Tendons", value: "1,860 MPa" },
    ],
  },
  {
    id: "tier_01",
    index: "01",
    title: "Mat Foundation & Caissons",
    badge: "65 MPa Sulfate-Resistant · -14m bedrock",
    description:
      "A 2.4m-thick reinforced concrete raft anchors the core into fractured granite via 24 drilled rock-socketed caissons, carrying full overturning loads below the water table.",
    elevation: "-14.0 – 0.0 m",
    metrics: [
      { label: "Concrete Mix", value: "65 MPa" },
      { label: "Bedrock Depth", value: "-14.0 m" },
      { label: "Bearing Cap.", value: "1,450 kPa" },
      { label: "Drilled Shafts", value: "24 × Ø1.2m" },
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
        className="flex h-full w-full items-center justify-center bg-concrete-light"
        aria-hidden="true"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-12 w-12 border border-concrete-mid bg-white/60" />
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-dark-muted">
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
  const [selectedTier, setSelectedTier] = useState<TierId>("tier_03");
  const [resetSignal, setResetSignal] = useState<number>(0);

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const activeSpec =
    BUILDING_TIERS.find((t) => t.id === selectedTier) ?? BUILDING_TIERS[2];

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
      className="relative overflow-x-clip border-y border-concrete-mid bg-concrete-light text-ink-dark"
    >
      {/* Subtle architectural drafting ticks along top edge */}
      <div className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-12 lg:py-28">
        {/* Section header */}
        <div className="mb-10 flex flex-col gap-6 border-b border-concrete-mid pb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-3 font-mono text-xs font-medium uppercase tracking-[0.18em] text-ink-dark-muted tabular-nums">
              Section 03 · Structural Anatomy · Rev 04
            </p>
            <h2
              id="anatomy-heading"
              className="font-display text-[clamp(3rem,6.6vw,5.5rem)] font-bold uppercase leading-[0.88] tracking-[-0.02em] text-ink-dark"
            >
              Open the Section
            </h2>
          </div>

          <p className="max-w-[44ch] text-[15px] leading-[1.6] text-ink-dark-muted md:text-right">
            Pull the structural stack apart from bedrock caissons to tuned mass
            damper. Drag horizontally to orbit or select any tier to inspect
            load and envelope specifications.
          </p>
        </div>

        {/* Main interactive workbench grid */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.28fr)_minmax(340px,0.72fr)] lg:items-start lg:gap-10">
          {/* Left column: 3D Stage + Explosion Slider + Reset */}
          <div className="flex flex-col gap-4">
            <div className="relative h-[440px] w-full overflow-hidden border border-concrete-mid bg-concrete-light sm:h-[520px] lg:h-[620px]">
              {/* Top-left drawing metadata */}
              <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-dark-muted tabular-nums">
                <span className="inline-block h-1.5 w-1.5 bg-safety" aria-hidden="true" />
                <span>SEC A-A · 1:200</span>
                <span className="text-concrete-mid">|</span>
                <span>{activeSpec.elevation}</span>
              </div>

              {/* Top-right active tier readout */}
              <div className="pointer-events-none absolute right-4 top-4 z-10 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-dark tabular-nums">
                {activeSpec.index} / 05
              </div>

              {/* Corner crosshair ticks */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 left-3 z-10 h-3 w-3 border-b border-l border-ink-dark/30"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-3 z-10 h-3 w-3 border-b border-r border-ink-dark/30"
              />

              {/* Client-only WebGL cutaway stage */}
              <ExplodedBuildingCanvas
                explosion={explosionPct / 100}
                selectedTier={selectedTier}
                onSelectTier={handleSelectTier}
                resetSignal={resetSignal}
                reducedMotion={reducedMotion}
              />

              {/* Quiet interaction cue */}
              <div className="pointer-events-none absolute bottom-4 left-4 z-10 bg-concrete-light/85 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-dark-muted backdrop-blur-[2px]">
                Drag to orbit · Click tier to inspect
              </div>
            </div>

            {/* Control Bar: Continuous Assembled ↔ Exploded slider + Reset */}
            <div className="flex flex-col gap-4 border border-concrete-mid bg-white/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="anatomy-explosion-range"
                    className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-dark"
                  >
                    Section Separation
                  </label>
                  <output
                    htmlFor="anatomy-explosion-range"
                    className="font-mono text-xs font-medium text-ink-dark tabular-nums"
                  >
                    {explosionPct}%
                  </output>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-dark-muted">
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
                    className="range-architectural range-architectural--light flex-1"
                  />
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-dark-muted">
                    Exploded
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex shrink-0 items-center justify-center border border-ink-dark bg-transparent px-4 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-dark transition-colors hover:bg-ink-dark hover:text-concrete-light"
              >
                Reset View
              </button>
            </div>
          </div>

          {/* Right column: 5 Keyboard-Accessible Tier Selectors + Live Spec Card */}
          <div className="flex flex-col gap-6">
            {/* Tier selector buttons */}
            <div>
              <p className="mb-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-dark-muted">
                Structural Tiers (Top → Foundation)
              </p>
              <div
                role="group"
                aria-label="Select building tier to inspect"
                className="flex flex-col border border-concrete-mid bg-white/50"
              >
                {BUILDING_TIERS.map((tier, idx) => {
                  const isActive = tier.id === selectedTier;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleSelectTier(tier.id)}
                      className={`group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors ${
                        idx !== BUILDING_TIERS.length - 1
                          ? "border-b border-concrete-mid"
                          : ""
                      } ${
                        isActive
                          ? "bg-ink-dark text-ink-light"
                          : "bg-transparent text-ink-dark hover:bg-white/90"
                      }`}
                    >
                      <span
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-mono text-xs font-medium tabular-nums transition-colors ${
                          isActive
                            ? "bg-safety text-ink-dark"
                            : "border border-concrete-mid bg-concrete-light text-ink-dark group-hover:border-ink-dark"
                        }`}
                      >
                        {tier.index}
                      </span>

                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-sans text-sm font-semibold leading-tight">
                          {tier.title}
                        </span>
                        <span
                          className={`mt-0.5 truncate font-mono text-[10px] uppercase tracking-[0.1em] tabular-nums ${
                            isActive
                              ? "text-ink-light-muted"
                              : "text-ink-dark-muted"
                          }`}
                        >
                          {tier.elevation}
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

            {/* Live engineering spec card */}
            <div
              aria-live="polite"
              aria-atomic="true"
              className="border border-ink-dark bg-white/85 p-6 shadow-[0_12px_36px_-22px_rgba(18,20,24,0.28)]"
            >
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-concrete-mid pb-3">
                <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-ink-dark tabular-nums">
                  Tier {activeSpec.index} — 05
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-dark-muted tabular-nums">
                  {activeSpec.id.toUpperCase()}
                </span>
              </div>

              <h3 className="font-display text-3xl font-bold uppercase leading-[0.94] tracking-[-0.015em] text-ink-dark">
                {activeSpec.title}
              </h3>

              {/* High-contrast structural spec badge (ink-dark on safety: 6.7:1) */}
              <div className="mt-3 inline-block bg-safety px-2.5 py-1 font-mono text-[11px] font-medium text-ink-dark">
                {activeSpec.badge}
              </div>

              <p className="mt-4 max-w-[46ch] text-sm leading-[1.6] text-ink-dark-muted">
                {activeSpec.description}
              </p>

              {/* Tabular engineering metrics grid */}
              <dl className="mt-6 grid grid-cols-2 border-t border-l border-concrete-mid">
                {activeSpec.metrics.map((metric) => (
                  <div
                    key={metric.label}
                    className="border-r border-b border-concrete-mid px-3.5 py-3"
                  >
                    <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-dark-muted">
                      {metric.label}
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-ink-dark tabular-nums">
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
