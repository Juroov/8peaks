"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { playConcreteKnock } from "@/lib/audio/concreteKnock";
import type { ConcreteKnockEvent } from "./three/ConcreteWallCanvas";

const ConcreteWallCanvas = dynamic(() => import("./three/ConcreteWallCanvas"), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-full w-full bg-[#24282e]"
      style={{
        backgroundImage:
          "repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 92px, rgba(0,0,0,0.28) 93px, rgba(0,0,0,0.28) 96px)",
      }}
    />
  ),
});

const RESONANCE_READINGS = [108, 104, 111, 106, 113, 109] as const;

export function MaterialWallSection() {
  const wallRef = useRef<HTMLDivElement | null>(null);
  const lightTargetRef = useRef({ x: 0.5, y: 0.55, active: false });
  const flashTimerRef = useRef<number | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [knockEvent, setKnockEvent] = useState<ConcreteKnockEvent | null>(null);
  const [knockCount, setKnockCount] = useState(0);
  const [flashing, setFlashing] = useState(false);
  const [lastHz, setLastHz] = useState(108);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const triggerKnock = useCallback(
    (u = 0.5, v = 0.5) => {
      const nextCount = knockCount + 1;
      const hz = RESONANCE_READINGS[nextCount % RESONANCE_READINGS.length];
      setKnockCount(nextCount);
      setLastHz(hz);
      setKnockEvent({ id: nextCount, u, v });
      setFlashing(true);

      if (soundEnabled) {
        playConcreteKnock(0.95);
      }

      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlashing(false);
      }, 900);
    },
    [knockCount, soundEnabled]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const wall = wallRef.current;
      if (!wall) return;
      const rect = wall.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const u = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const v = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
      lightTargetRef.current = { x: u, y: v, active: true };
    },
    []
  );

  const handlePointerLeave = useCallback(() => {
    lightTargetRef.current = { x: 0.5, y: 0.55, active: false };
  }, []);

  const handleWallClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      const wall = wallRef.current;
      if (!wall) {
        triggerKnock(0.5, 0.5);
        return;
      }
      const rect = wall.getBoundingClientRect();
      // Keyboard activation reports clientX === 0 && clientY === 0
      if (e.detail === 0 || rect.width <= 0 || rect.height <= 0) {
        triggerKnock(0.5, 0.5);
        return;
      }
      const u = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const v = Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height));
      lightTargetRef.current = { x: u, y: v, active: true };
      triggerKnock(u, v);
    },
    [triggerKnock]
  );

  return (
    <section
      id="craft"
      aria-labelledby="craft-heading"
      className="relative bg-transparent text-ink-light"
    >
      {/* Seamless Intro Header */}
      <div className="mx-auto max-w-7xl px-6 md:px-10 pt-20 pb-10 md:pt-28 md:pb-12">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="mb-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-safety">
              <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
              <span>Board-Formed Cast · Field Spec</span>
            </p>
            <h2
              id="craft-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.4rem,5.5vw,4.8rem)] text-ink-light"
            >
              Field-cast concrete &amp; grout
            </h2>
            <p className="mt-4 text-base md:text-lg text-ink-light-muted leading-[1.55] max-w-[56ch]">
              Sweep a site lamp across board-formed concrete. Click or press
              Space to test the density.
            </p>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-4">
            {/* Understated Material Spec Metadata */}
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted tabular-nums">
              PCCP Pavement · RC Framing · Solar Foundation Grouting
            </div>

            {/* Explicit Mute / Sound Toggle */}
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-2.5 px-4 py-2 text-xs font-mono uppercase tracking-[0.14em] border transition-colors cursor-pointer backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                soundEnabled
                  ? "border-amber/60 text-amber bg-slate-deep/60 hover:bg-slate-surface/80"
                  : "border-white/15 text-ink-light-muted bg-transparent hover:text-ink-light hover:border-white/30"
              }`}
            >
              {soundEnabled ? (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              )}
              <span>{soundEnabled ? "Sound: On" : "Sound: Muted"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Full-Bleed Borderless Concrete Relief Wall with true-alpha vertical feather over ScrollContinuum */}
      <div
        ref={wallRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="relative w-full h-[68vh] min-h-[480px] max-h-[780px] overflow-hidden bg-transparent"
      >
        <div
          className="h-full w-full"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.72) 11%, #000 22%, #000 76%, rgba(0,0,0,0.72) 89%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.72) 11%, #000 22%, #000 76%, rgba(0,0,0,0.72) 89%, transparent 100%)",
          }}
        >
          <ConcreteWallCanvas
            lightTargetRef={lightTargetRef}
            knockEvent={knockEvent}
            reducedMotion={reducedMotion}
            className="pointer-events-none"
          />
        </div>

        {/* Full-Surface Interactive Knock Trigger (click, tap, Space, Enter) */}
        <button
          type="button"
          onClick={handleWallClick}
          aria-label="Knock on board-formed architectural concrete wall to test its acoustic density"
          className="absolute inset-0 z-10 h-full w-full cursor-crosshair bg-transparent focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-safety"
        />

        {/* Top Micro Architectural Formwork Labels */}
        <div className="pointer-events-none absolute top-8 left-6 right-6 z-20 flex items-center justify-between font-mono text-[10px] md:text-[11px] uppercase tracking-[0.18em] text-ink-light/70">
          <span>Civil · Building · Solar Footings</span>
          <span className="hidden sm:inline tabular-nums">
            Cast-in-Place Formwork
          </span>
        </div>

        {/* Giant Embossed Centerpiece Typography */}
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center select-none">
          <span
            aria-hidden="true"
            className={`font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.86] text-[clamp(4rem,13vw,11.5rem)] transition-transform duration-150 ${
              flashing && !reducedMotion ? "scale-[0.985]" : "scale-100"
            }`}
            style={{
              color: "rgba(24, 27, 32, 0.56)",
              textShadow:
                "0 2px 0 rgba(255, 240, 218, 0.22), 0 -1px 2px rgba(0, 0, 0, 0.65)",
            }}
          >
            Knock on it
          </span>
          <span className="mt-4 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-light/85 bg-obsidian/55 backdrop-blur-md border border-white/10 px-4 py-1.5">
            Click, tap, or press Space
          </span>
        </div>

        {/* Bottom Telemetry & Live Acoustic Readout */}
        <div className="pointer-events-none absolute bottom-8 left-6 right-6 z-20 flex flex-wrap items-center justify-between gap-3">
          <div className="font-mono text-[10px] md:text-[11px] uppercase tracking-[0.16em] text-ink-light/70">
            Move cursor to rake site lamp
          </div>

          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2.5 border px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] tabular-nums transition-all duration-150 backdrop-blur-md ${
              flashing
                ? `border-safety bg-obsidian/90 text-safety ${reducedMotion ? "" : "scale-[1.03]"}`
                : "border-white/12 bg-obsidian/70 text-ink-light"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full transition-colors ${
                flashing ? "bg-safety" : "bg-amber"
              }`}
            />
            <span>
              {knockCount === 0
                ? "READY · 108 HZ NOMINAL"
                : `${lastHz} HZ · SOLID CAST`}
            </span>
            {knockCount > 0 && (
              <span className="text-ink-light-muted ml-1">
                #{String(knockCount).padStart(2, "0")}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
