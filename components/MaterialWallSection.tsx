"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { playConcreteKnock } from "@/lib/audio/concreteKnock";
import type { ConcreteKnockEvent } from "./three/ConcreteWallCanvas";
import { ScrollReveal } from "./ScrollReveal";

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
      className="relative bg-transparent text-ink-light py-24 md:py-36 overflow-x-clip"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left 5 Columns: Intro, Sound Toggle & Live Acoustic Readout */}
          <ScrollReveal className="lg:col-span-5 flex flex-col items-start gap-6">
            <div>
              <p className="mb-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-safety text-over-scene">
                <span className="inline-block h-px w-6 bg-safety" aria-hidden="true" />
                <span>Board-Formed Cast · Field Spec</span>
              </p>
              <h2
                id="craft-heading"
                className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.6rem,5.2vw,4.5rem)] text-ink-light text-over-scene"
              >
                Field-cast concrete &amp; grout
              </h2>
              <p className="mt-4 text-base text-ink-light/82 leading-[1.6] max-w-[44ch] text-over-scene">
                Sweep a site lamp across our board-formed concrete specimen.
                Click, tap, or press Space to test the acoustic density.
              </p>
            </div>

            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted tabular-nums text-over-scene">
              PCCP Pavement · RC Framing · Solar Foundation Grouting
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Explicit Mute / Sound Toggle */}
              <button
                type="button"
                aria-pressed={soundEnabled}
                onClick={() => setSoundEnabled((prev) => !prev)}
                className={`pressable surface-glass-panel inline-flex items-center gap-2.5 rounded-[3px] px-4 py-2.5 text-xs font-mono uppercase tracking-[0.14em] transition-[border-color,color,transform] duration-180 ease-[var(--ease-out)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                  soundEnabled
                    ? "border-amber/55 text-amber hover:text-amber-hover"
                    : "text-ink-light-muted hover:text-ink-light"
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

              {/* Live Acoustic Readout */}
              <div
                role="status"
                aria-live="polite"
                className={`surface-glass-panel inline-flex items-center gap-2.5 rounded-[3px] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] tabular-nums transition-[border-color,color,transform] duration-150 ease-[var(--ease-out)] ${
                  flashing
                    ? `border-safety/80 text-safety ${reducedMotion ? "" : "scale-[1.03]"}`
                    : "text-ink-light"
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
                    ? "READY · 108 HZ"
                    : `${lastHz} HZ · SOLID CAST`}
                </span>
                {knockCount > 0 && (
                  <span className="text-ink-light-muted ml-1">
                    #{String(knockCount).padStart(2, "0")}
                  </span>
                )}
              </div>
            </div>
          </ScrollReveal>

          {/* Right 7 Columns: Framed Architectural Concrete Specimen (live building stays visible around it) */}
          <ScrollReveal delayMs={80} className="lg:col-span-7">
            <div
              ref={wallRef}
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              className="relative aspect-[16/10] min-h-[380px] w-full overflow-hidden rounded-[6px] bg-[#1c1f24] ring-1 ring-white/15 shadow-[0_38px_96px_-28px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.16)]"
            >
              <ConcreteWallCanvas
                lightTargetRef={lightTargetRef}
                knockEvent={knockEvent}
                reducedMotion={reducedMotion}
                className="pointer-events-none"
              />

              {/* Full-Surface Interactive Knock Trigger (click, tap, Space, Enter) */}
              <button
                type="button"
                onClick={handleWallClick}
                aria-label="Knock on board-formed architectural concrete specimen to test its acoustic density"
                className="absolute inset-0 z-10 h-full w-full cursor-crosshair bg-transparent focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-safety"
              />

              {/* Top Micro Architectural Formwork Labels */}
              <div className="pointer-events-none absolute top-4 left-5 right-5 z-20 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light/75">
                <span>Specimen · Cast-in-Place Formwork</span>
                <span className="hidden sm:inline tabular-nums">
                  Civil · Building · Solar
                </span>
              </div>

              {/* Embossed Centerpiece Typography */}
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center select-none">
                <span
                  aria-hidden="true"
                  className={`font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.86] text-[clamp(3.2rem,7.2vw,6.4rem)] transition-transform duration-150 ease-[var(--ease-out)] ${
                    flashing && !reducedMotion ? "scale-[0.98]" : "scale-100"
                  }`}
                  style={{
                    color: "rgba(24, 27, 32, 0.56)",
                    textShadow:
                      "0 2px 0 rgba(255, 240, 218, 0.22), 0 -1px 2px rgba(0, 0, 0, 0.65)",
                  }}
                >
                  Knock on it
                </span>
                <span className="mt-4 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-light/85 bg-obsidian/55 backdrop-blur-md border border-white/12 px-3.5 py-1.5 rounded-[2px]">
                  Click, tap, or press Space
                </span>
              </div>

              {/* Bottom Specimen Cue */}
              <div className="pointer-events-none absolute bottom-4 left-5 right-5 z-20 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-ink-light/75">
                <span>Move cursor to rake site lamp</span>
                <span className="hidden sm:inline text-amber/90 tabular-nums">
                  {knockCount === 0 ? "Nominal Cast" : `Tap #${String(knockCount).padStart(2, "0")}`}
                </span>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
