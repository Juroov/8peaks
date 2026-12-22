"use client";

import { useEffect, useRef, useState } from "react";
import { supportsWebGL } from "@/lib/three/dispose";
import {
  ExplodedBuildingScene,
  type TierId,
} from "@/components/three/ExplodedBuildingScene";

export interface ExplodedBuildingCanvasProps {
  explosion: number;
  selectedTier: TierId;
  onSelectTier: (tierId: TierId) => void;
  resetSignal: number;
  reducedMotion: boolean;
}

const FALLBACK_TIERS: readonly {
  id: TierId;
  label: string;
  baseY: number;
  offset: number;
}[] = [
  { id: "tier_05", label: "05 · SOLAR PV ARRAY", baseY: 96, offset: -54 },
  { id: "tier_04", label: "04 · ENVELOPE & PLASTER", baseY: 162, offset: -26 },
  { id: "tier_03", label: "03 · RC FRAME & DECK", baseY: 228, offset: 0 },
  { id: "tier_02", label: "02 · HDPE & DC CONDUIT", baseY: 294, offset: 28 },
  { id: "tier_01", label: "01 · PCCP & GROUTING", baseY: 360, offset: 56 },
];

function CutawaySvgFallback({
  explosion,
  selectedTier,
  onSelectTier,
}: {
  explosion: number;
  selectedTier: TierId;
  onSelectTier: (tierId: TierId) => void;
}) {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center bg-concrete-light px-4 py-6"
      role="img"
      aria-label="Architectural isometric cutaway diagram of the five 8PEAKS execution layers"
    >
      <svg
        viewBox="0 0 540 490"
        className="h-full max-h-[500px] w-full max-w-[520px]"
        aria-hidden="true"
      >
        {/* Datum crosshair */}
        <line
          x1="240"
          y1="20"
          x2="240"
          y2="470"
          stroke="#c8c4bc"
          strokeDasharray="4 6"
          strokeWidth="1"
        />
        <ellipse
          cx="240"
          cy="432"
          rx="155"
          ry="34"
          fill="none"
          stroke="#c8c4bc"
          strokeWidth="1"
        />

        {FALLBACK_TIERS.map((tier) => {
          const isSelected = tier.id === selectedTier;
          const y = tier.baseY + tier.offset * explosion;
          const stroke = isSelected ? "#ff6b2b" : "#262b33";
          const fillTop = isSelected ? "#ffe7db" : "#e5e2da";
          const fillLeft = isSelected ? "#f6c9b3" : "#ccc8bf";
          const fillRight = isSelected ? "#efa686" : "#b4afa5";

          return (
            <g
              key={tier.id}
              transform={`translate(0, ${y})`}
              className="cursor-pointer transition-transform duration-300"
              onClick={() => onSelectTier(tier.id)}
            >
              {/* Isometric slab */}
              <polygon
                points="240,-24 350,6 240,36 130,6"
                fill={fillTop}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.25}
              />
              <polygon
                points="130,6 240,36 240,56 130,26"
                fill={fillLeft}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.25}
              />
              <polygon
                points="350,6 240,36 240,56 350,26"
                fill={fillRight}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.25}
              />
              {/* Tier 05 PV panel hint */}
              {tier.id === "tier_05" && (
                <>
                  <line x1="175" y1="6" x2="265" y2="-18" stroke="#173258" strokeWidth="5" />
                  <line x1="208" y1="16" x2="298" y2="-8" stroke="#173258" strokeWidth="5" />
                </>
              )}
              {/* Tier 02 HDPE conduit hint */}
              {tier.id === "tier_02" && (
                <>
                  <line x1="168" y1="8" x2="256" y2="30" stroke="#ff6b2b" strokeWidth="3" />
                  <line x1="196" y1="0" x2="284" y2="22" stroke="#1f2329" strokeWidth="3" />
                </>
              )}
              {/* Tier 01 grouted post legs */}
              {tier.id === "tier_01" && (
                <>
                  <line x1="162" y1="36" x2="162" y2="66" stroke={stroke} strokeWidth="6" />
                  <line x1="210" y1="48" x2="210" y2="78" stroke={stroke} strokeWidth="6" />
                  <line x1="270" y1="48" x2="270" y2="78" stroke={stroke} strokeWidth="6" />
                  <line x1="318" y1="36" x2="318" y2="66" stroke={stroke} strokeWidth="6" />
                </>
              )}
              {/* Callout tick */}
              <line
                x1="354"
                y1="14"
                x2="378"
                y2="14"
                stroke={isSelected ? "#ff6b2b" : "#9ba3b0"}
                strokeWidth="1.25"
              />
              <text
                x="384"
                y="18"
                fill={isSelected ? "#121418" : "#4e5561"}
                fontSize="10"
                fontFamily="var(--font-jetbrains-mono), monospace"
                fontWeight={isSelected ? "600" : "400"}
              >
                {tier.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-dark-muted">
        2D Section Mode · WebGL Unavailable
      </p>
    </div>
  );
}

export default function ExplodedBuildingCanvas({
  explosion,
  selectedTier,
  onSelectTier,
  resetSignal,
  reducedMotion,
}: ExplodedBuildingCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ExplodedBuildingScene | null>(null);
  const onSelectRef = useRef(onSelectTier);
  const initialRef = useRef({ explosion, selectedTier, reducedMotion });
  const prevResetRef = useRef(resetSignal);

  const [webglUnavailable, setWebglUnavailable] = useState<boolean>(
    () => typeof window !== "undefined" && !supportsWebGL(),
  );

  useEffect(() => {
    onSelectRef.current = onSelectTier;
  }, [onSelectTier]);

  // Mount & cleanly dispose pure Three.js scene (StrictMode-safe imperative canvas)
  useEffect(() => {
    const container = containerRef.current;
    if (!container || webglUnavailable) return;

    let active = true;
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full outline-none";
    canvas.setAttribute("aria-hidden", "true");
    container.appendChild(canvas);

    let instance: ExplodedBuildingScene | null = null;
    try {
      instance = new ExplodedBuildingScene({
        canvas,
        initialExplosion: initialRef.current.explosion,
        initialSelectedTier: initialRef.current.selectedTier,
        reducedMotion: initialRef.current.reducedMotion,
        onSelectTier: (tierId) => {
          onSelectRef.current(tierId);
        },
        onContextLost: () => {
          if (active) setWebglUnavailable(true);
        },
      });
      sceneRef.current = instance;
    } catch {
      queueMicrotask(() => {
        if (active) setWebglUnavailable(true);
      });
    }

    return () => {
      active = false;
      instance?.dispose();
      sceneRef.current = null;
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [webglUnavailable]);

  // Sync explosion slider smoothly
  useEffect(() => {
    sceneRef.current?.setExplosion(explosion);
  }, [explosion]);

  // Sync selected tier bidirectionally
  useEffect(() => {
    sceneRef.current?.setSelectedTier(selectedTier);
  }, [selectedTier]);

  // Sync reduced motion preference
  useEffect(() => {
    sceneRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  // Sync reset signal
  useEffect(() => {
    if (resetSignal !== prevResetRef.current) {
      prevResetRef.current = resetSignal;
      sceneRef.current?.resetView(0.65);
    }
  }, [resetSignal]);

  if (webglUnavailable) {
    return (
      <CutawaySvgFallback
        explosion={explosion}
        selectedTier={selectedTier}
        onSelectTier={onSelectTier}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden bg-concrete-light"
      aria-hidden="true"
    />
  );
}
